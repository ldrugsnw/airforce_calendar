import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

type LocalSupabaseStatus = { API_URL: string; DB_URL: string }
type PublishedPort = { HostIp: string; HostPort: string }
type Container = {
  id: string
  running: boolean
  project: string
  ports: Record<string, PublishedPort[] | null>
}

const inspectFormat = '{"id":{{json .Id}},"running":{{json .State.Running}},"project":{{json (index .Config.Labels "com.supabase.cli.project")}},"ports":{{json .NetworkSettings.Ports}}}'

function readDocker(...args: string[]) {
  return execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
}

function publishes(container: Container | undefined, internalPort: string, url: URL) {
  const hostPort = url.port || (url.protocol === 'http:' ? '80' : '5432')
  const ips = url.hostname === '[::1]' ? ['::', '::1'] : ['0.0.0.0', '127.0.0.1']
  return container?.ports?.[internalPort]?.some(port =>
    port.HostPort === hostPort && ips.includes(port.HostIp))
}

export function verifyLocalSupabaseTarget(status: LocalSupabaseStatus, projectOverride?: string) {
  const apiUrl = new URL(status.API_URL)
  const dbUrl = new URL(status.DB_URL)
  const localHosts = ['127.0.0.1', 'localhost', '[::1]']
  if (apiUrl.protocol !== 'http:' || !localHosts.includes(apiUrl.hostname) ||
      apiUrl.username || apiUrl.password || apiUrl.pathname !== '/' || apiUrl.search || apiUrl.hash) {
    throw new Error('A loopback HTTP API URL is required for local Supabase')
  }
  if (!['postgresql:', 'postgres:'].includes(dbUrl.protocol) ||
      !localHosts.includes(dbUrl.hostname) || dbUrl.pathname !== '/postgres') {
    throw new Error('A loopback Postgres DB_URL for the postgres database is required for local Supabase')
  }
  // Resolve from the project root used to run Vitest. Vite can rewrite import.meta.url in jsdom.
  const projectId = projectOverride ??
    readFileSync('supabase/config.toml', 'utf8').match(/^project_id\s*=\s*"([^"]+)"/m)?.[1]
  if (!projectId || !/^[a-zA-Z0-9_-]+$/.test(projectId)) {
    throw new Error('A valid local Supabase project ID is required for the Docker fixture')
  }

  let dockerContext: string
  let database: Container
  let gateway: Container
  try {
    dockerContext = readDocker('context', 'show')
    if (!dockerContext) throw new Error('Missing Docker context')
    const endpoint = readDocker('context', 'inspect', dockerContext, '--format', '{{.Endpoints.docker.Host}}')
    if (!endpoint.startsWith('unix:///') && !endpoint.startsWith('npipe:////./pipe/')) {
      throw new Error('Docker context must use a local socket')
    }
    const [databaseJson, gatewayJson] = readDocker('--context', dockerContext, 'inspect', '--type',
      'container', '--format', inspectFormat, `supabase_db_${projectId}`, `supabase_kong_${projectId}`).split('\n')
    database = JSON.parse(databaseJson)
    gateway = JSON.parse(gatewayJson)
  } catch {
    throw new Error(`Cannot verify local Supabase Docker project "${projectId}"`)
  }
  if (!database?.running || !gateway?.running || database.project !== projectId || gateway.project !== projectId ||
      !/^[a-f0-9]{64}$/.test(database.id) ||
      !publishes(database, '5432/tcp', dbUrl) || !publishes(gateway, '8000/tcp', apiUrl)) {
    throw new Error(`Supabase status URLs do not match Docker project "${projectId}". Use the same stack for AIRFORCE_LOCAL_SUPABASE_STATUS and AIRFORCE_LOCAL_SUPABASE_PROJECT_ID.`)
  }

  // Pin localhost to the IPv4 address checked against the Docker port binding above.
  if (apiUrl.hostname === 'localhost') apiUrl.hostname = '127.0.0.1'
  return { apiUrl, dockerContext, databaseId: database.id }
}
