import { execFileSync } from 'node:child_process'
import { verifyLocalSupabaseTarget } from './localSupabaseTarget'

vi.mock('node:child_process', () => {
  const execFileSync = vi.fn()
  return { execFileSync, default: { execFileSync } }
})

const docker = vi.mocked(execFileSync)
const databaseId = 'a'.repeat(64)
const defaultProject = 'airforce-calendar'
const defaultStatus = {
  API_URL: 'http://127.0.0.1:54321',
  DB_URL: 'postgresql://postgres:local@127.0.0.1:54322/postgres',
}
const isolatedStatus = {
  API_URL: 'http://localhost:55321',
  DB_URL: 'postgresql://postgres:local@127.0.0.1:55322/postgres',
}

function container(project: string, port: string, hostPort: string, running = true) {
  return { id: databaseId, running, project, ports: { [port]: [{ HostIp: '0.0.0.0', HostPort: hostPort }] } }
}

function mockDocker(database: object, gateway: object) {
  docker.mockReturnValueOnce('desktop-linux')
    .mockReturnValueOnce('unix:///run/docker.sock')
    .mockReturnValueOnce([database, gateway].map(value => JSON.stringify(value)).join('\n'))
}

beforeEach(() => docker.mockReset())

it('selects the repository project when the override is omitted', () => {
  mockDocker(container(defaultProject, '5432/tcp', '54322'), container(defaultProject, '8000/tcp', '54321'))
  const target = verifyLocalSupabaseTarget(defaultStatus)
  expect(target).toMatchObject({ dockerContext: 'desktop-linux', databaseId })
  expect(target.apiUrl.href).toBe('http://127.0.0.1:54321/')
  expect(docker.mock.calls[2]?.[1]).toEqual([
    '--context', 'desktop-linux', 'inspect', '--type', 'container', '--format', expect.any(String),
    'supabase_db_airforce-calendar', 'supabase_kong_airforce-calendar',
  ])
})

it('accepts an isolated project when both published ports match', () => {
  mockDocker(container('isolated', '5432/tcp', '55322'), container('isolated', '8000/tcp', '55321'))
  expect(verifyLocalSupabaseTarget(isolatedStatus, 'isolated').apiUrl.href).toBe('http://127.0.0.1:55321/')
})

it('rejects isolated status paired with the default project when the override is omitted', () => {
  mockDocker(container(defaultProject, '5432/tcp', '54322'), container(defaultProject, '8000/tcp', '54321'))
  expect(() => verifyLocalSupabaseTarget(isolatedStatus)).toThrow('status URLs do not match')
})

it.each([
  ['DB port differs', container(defaultProject, '5432/tcp', '55322'), container(defaultProject, '8000/tcp', '54321')],
  ['API port differs', container(defaultProject, '5432/tcp', '54322'), container(defaultProject, '8000/tcp', '55321')],
  ['DB belongs to another project', container('isolated', '5432/tcp', '54322'), container(defaultProject, '8000/tcp', '54321')],
  ['gateway is stopped', container(defaultProject, '5432/tcp', '54322'), container(defaultProject, '8000/tcp', '54321', false)],
  ['DB port is unpublished', { ...container(defaultProject, '5432/tcp', '54322'), ports: {} }, container(defaultProject, '8000/tcp', '54321')],
])('rejects the stack when %s', (_reason, database, gateway) => {
  mockDocker(database, gateway)
  expect(() => verifyLocalSupabaseTarget(defaultStatus)).toThrow('status URLs do not match')
  expect(docker).toHaveBeenCalledTimes(3)
})

it('fails before inspecting containers if either status URL is nonlocal', () => {
  expect(() => verifyLocalSupabaseTarget({ ...defaultStatus, API_URL: 'https://example.com' })).toThrow('loopback HTTP')
  expect(() => verifyLocalSupabaseTarget({ ...defaultStatus, DB_URL: 'postgresql://example.com/postgres' })).toThrow('loopback Postgres')
  expect(docker).not.toHaveBeenCalled()
})

it('fails closed when Docker is unavailable', () => {
  docker.mockImplementationOnce(() => { throw new Error('Docker is unavailable') })
  expect(() => verifyLocalSupabaseTarget(defaultStatus)).toThrow('Cannot verify local Supabase Docker project')
})

it('fails closed when Docker points at a remote daemon', () => {
  docker.mockReturnValueOnce('remote').mockReturnValueOnce('ssh://example.com')
  expect(() => verifyLocalSupabaseTarget(defaultStatus)).toThrow('Cannot verify local Supabase Docker project')
  expect(docker).toHaveBeenCalledTimes(2)
})
