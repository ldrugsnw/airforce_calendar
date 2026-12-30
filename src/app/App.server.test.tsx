import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { App } from './App'
import type { AuthStatus } from '../auth/authContext'
import type { AppSnapshot, MutationResult } from '../server/appSnapshot'
import { saveAppState, ONBOARDING_STORAGE_KEY } from '../store/appStorage'

const mocks = vi.hoisted(() => ({
  load: vi.fn(), save: vi.fn(), plan: vi.fn(), migrate: vi.fn(), mutate: vi.fn(),
  authStatus: 'authenticated' as AuthStatus,
  userId: '00000000-0000-4000-8000-000000000001',
}))
vi.mock('../server/supabaseClient', () => ({ isServerMode: true, supabase: null }))
vi.mock('../server/appRepository', async (original) => ({
  ...await original<typeof import('../server/appRepository')>(),
  serverAppRepository: { loadSnapshot: mocks.load, migrateLocalData: mocks.migrate, mutate: mocks.mutate },
  saveServerOnboarding: mocks.save,
  saveServerOnboardingPlan: mocks.plan,
}))
vi.mock('../auth/AuthProvider', async () => {
  const { AuthContext } = await import('../auth/authContext')
  return { AuthProvider: ({ children }: { children: React.ReactNode }) => (
    <AuthContext value={{ status: mocks.authStatus, user: mocks.authStatus === 'authenticated' ? { id: mocks.userId } as never : null,
      signInWithGoogle: async () => ({ ok: true }), signOut: async () => {} }}>
      {children}
    </AuthContext>
  ) }
})

function empty(): AppSnapshot {
  return {
    account: { userId: mocks.userId, status: 'active', localMigrationCompletedAt: null,
      localMigrationFingerprint: null, onboardingCompletedAt: null, onboardingGrantIds: null },
    leaveGrants: [], leaveUsages: [], outings: [], syncedAt: new Date().toISOString(),
  }
}
const ids = { annual: '00000000-0000-4000-8000-000000000002', performance: '00000000-0000-4000-8000-000000000003' }
function completed(annual = 24, performance: number | null = 7): AppSnapshot {
  const snapshot = empty()
  snapshot.account.onboardingCompletedAt = new Date().toISOString()
  snapshot.account.onboardingGrantIds = ids
  snapshot.leaveGrants = (['annual', 'performance'] as const).flatMap((type) => {
    const days = type === 'annual' ? annual : performance
    return days === null ? [] : [{ id: ids[type], type, days, acquiredDate: null, reason: '', memo: '',
      createdAt: snapshot.syncedAt, updatedAt: snapshot.syncedAt, revision: 1 }]
  })
  return snapshot
}
const introduction = '공군 휴가, 받는 날부터 쓰는 날까지'
const leaveSetup = '지금 가지고 있는 휴가를 알려주세요'
const existingChoice = '기존 기록이 있어요'

function mount(path = '/') { return render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>) }
function days(label: string, value: number) {
  fireEvent.change(screen.getByRole('spinbutton', { name: `${label} 보유 일수` }), { target: { value: String(value) } })
}
async function start() {
  await screen.findByRole('heading', { name: leaveSetup })
  days('연가', 24)
  fireEvent.click(screen.getByRole('checkbox', { name: '성과제 등록' }))
  days('성과제', 7)
}
function submit() { fireEvent.click(screen.getByRole('button', { name: '이 휴가로 시작하기' })) }
async function summary() { await screen.findByRole('heading', { name: '기본 휴가 설정을 완료했어요' }) }

beforeEach(() => {
  mocks.authStatus = 'authenticated'
  mocks.userId = '00000000-0000-4000-8000-000000000001'
  mocks.load.mockReset().mockResolvedValue(empty())
  mocks.save.mockReset()
  mocks.plan.mockReset()
  mocks.migrate.mockReset()
  mocks.mutate.mockReset()
})

it('서버 저장 실패 시 배정을 유지하고 같은 제출만 같은 요청 ID로 재시도한다', async () => {
  mocks.load.mockResolvedValue(completed(1, 3))
  let resolve!: (result: MutationResult) => void
  mocks.mutate
    .mockImplementationOnce(() => new Promise<MutationResult>((done) => { resolve = done }))
    .mockResolvedValueOnce({ ok: false, code: 'NETWORK_ERROR', message: '연결 실패' })
    .mockResolvedValueOnce({ ok: false, code: 'OUTING_OVERLAP', message: '외출과 겹칩니다.' })
  render(<MemoryRouter initialEntries={['/calendar?start=2026-12-30']}><App /></MemoryRouter>)

  fireEvent.click(await screen.findByRole('button', { name: '다음 달' }))
  fireEvent.click(screen.getByRole('button', { name: '2027년 1월 1일' }))
  fireEvent.click(screen.getByRole('button', { name: '휴가 선택하기' }))
  fireEvent.change(screen.getByLabelText('사용할 보유 휴가'), { target: { value: ids.annual } })
  fireEvent.change(screen.getByLabelText('휴가 배정 추가'), { target: { value: ids.performance } })
  const save = screen.getByRole('button', { name: '휴가 일정 저장' })
  fireEvent.click(save)
  fireEvent.click(save)
  expect(mocks.mutate).toHaveBeenCalledTimes(1)
  expect(screen.getByRole('button', { name: '저장 중…' })).toBeDisabled()

  await act(async () => resolve({ ok: false, code: 'NETWORK_ERROR', message: '연결 실패' }))
  expect(screen.getByLabelText('1번째 배정 일수')).toHaveValue(1)
  expect(screen.getByLabelText('2번째 배정 일수')).toHaveValue(2)
  fireEvent.click(save)
  await waitFor(() => expect(save).toBeEnabled())
  expect(mocks.mutate.mock.calls[1][0]).toEqual(mocks.mutate.mock.calls[0][0])

  fireEvent.click(screen.getByRole('button', { name: '2번째 배정 위로 이동' }))
  fireEvent.click(save)
  expect(await screen.findByRole('alert')).toHaveTextContent('외출과 겹칩니다.')
  expect(screen.getByLabelText('1번째 배정 일수')).toHaveValue(2)
  expect(screen.getByLabelText('2번째 배정 일수')).toHaveValue(1)
  const retried = mocks.mutate.mock.calls[1][0]
  const revised = mocks.mutate.mock.calls[2][0]
  expect(revised.requestId).not.toBe(retried.requestId)
  expect(revised.registration.allocations.map(({ leaveGrantId }: { leaveGrantId: string }) => leaveGrantId))
    .toEqual([ids.performance, ids.annual])
})

describe('로그인 계정의 서버 온보딩', () => {
  it('완료 계정도 범위 밖 획득일을 원본 그대로 검토하고 날짜만 정정할 수 있다', async () => {
    const snapshot = completed()
    snapshot.leaveGrants[0].acquiredDate = '9999-01-01'
    mocks.load.mockResolvedValue(snapshot)
    const corrected = completed()
    corrected.leaveGrants[0].acquiredDate = '2026-09-01'
    mocks.plan.mockResolvedValue({ ok: true, snapshot: corrected })
    mount()
    fireEvent.click(await screen.findByRole('button', { name: '기존 기록 이어 쓰기' }))
    expect(screen.getByText(/획득일 9999-01-01/)).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: '연가 등록' })).toBeDisabled()
    expect(screen.getByLabelText('연가 획득일')).toHaveValue('')
    submit()
    expect(screen.getByRole('alert')).toHaveTextContent('올바른 날짜')
    expect(mocks.plan).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('연가 획득일'), { target: { value: '2026-09-01' } })
    submit()
    expect(screen.getByRole('list', { name: '변경 범위' })).toHaveTextContent('획득일 9999-01-01 → 2026-09-01')
    expect(mocks.plan).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '변경 내용을 확인했고 저장합니다' }))
    await summary()
    expect(mocks.plan.mock.calls[0][1]).toMatchObject({ confirmed: true, items: [
      { id: ids.annual, days: 24, acquiredDate: '2026-09-01' }, { id: ids.performance, days: 7 },
    ] })
  })

  it('로그인 상태 확인 후 소개를 표시하고 로그인하면 휴가 설정으로 바로 이동한다', async () => {
    mocks.authStatus = 'initializing'
    const tree = <MemoryRouter><App /></MemoryRouter>
    const view = render(tree)
    expect(screen.getByRole('status')).toHaveTextContent('로그인 상태를 확인하는 중')
    expect(screen.queryByRole('heading', { name: introduction })).not.toBeInTheDocument()

    mocks.authStatus = 'unauthenticated'
    view.rerender(<MemoryRouter><App /></MemoryRouter>)
    expect(screen.getByRole('heading', { name: introduction })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Google 계정으로 시작하기' })).toBeInTheDocument()
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
    expect(mocks.load).not.toHaveBeenCalled()

    mocks.authStatus = 'authenticated'
    view.rerender(<MemoryRouter><App /></MemoryRouter>)
    expect(await screen.findByRole('heading', { name: leaveSetup })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: introduction })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '이전 단계로 돌아가기' })).not.toBeInTheDocument()
  })

  it('서버 로딩이 끝나기 전에는 신규 사용자라고 판단하지 않는다', async () => {
    let resolve!: (snapshot: AppSnapshot) => void
    mocks.load.mockImplementation(() => new Promise<AppSnapshot>((done) => { resolve = done }))
    mount()
    expect(screen.getByRole('status')).toHaveTextContent('데이터를 불러오는 중')
    expect(screen.queryByRole('heading', { name: leaveSetup })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: introduction })).not.toBeInTheDocument()
    await waitFor(() => expect(mocks.load).toHaveBeenCalledOnce())
    await act(async () => resolve(empty()))
    expect(await screen.findByRole('heading', { name: leaveSetup })).toBeInTheDocument()
  })

  it('최초 저장·수정·선택 해제를 같은 서버 항목에 적용하고 달력으로 이동한다', async () => {
    mocks.save.mockResolvedValueOnce({ ok: true, snapshot: completed() })
    mocks.plan.mockResolvedValueOnce({ ok: true, snapshot: completed(20, 5) })
      .mockResolvedValueOnce({ ok: true, snapshot: completed(20, null) })
    mount()
    await start()
    submit()
    await summary()
    expect(mocks.save.mock.calls[0]).toEqual([expect.any(String), { annual: 24, performance: 7 }, { annual: 0, performance: 0 }])
    expect(localStorage.getItem(ONBOARDING_STORAGE_KEY)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '연가·성과제 일수 수정하기' }))
    days('연가', 20); days('성과제', 5); submit()
    fireEvent.click(screen.getByRole('button', { name: '변경 내용을 확인했고 저장합니다' }))
    await summary()
    expect(mocks.plan.mock.calls[0][1]).toMatchObject({ confirmed: true, items: [
      { id: ids.annual, type: 'annual', days: 20 }, { id: ids.performance, type: 'performance', days: 5 },
    ] })
    fireEvent.click(screen.getByRole('button', { name: '이전 단계로 돌아가기' }))
    fireEvent.click(screen.getByRole('checkbox', { name: '성과제 등록' }))
    submit()
    fireEvent.click(screen.getByRole('button', { name: '변경 내용을 확인했고 저장합니다' }))
    await summary()
    expect(mocks.plan.mock.calls[1][1].items[1]).toMatchObject({ id: ids.performance, days: null })
    fireEvent.click(screen.getByRole('button', { name: '첫 휴가 계획하기' }))
    expect(await screen.findByRole('heading', { name: '달력' })).toBeInTheDocument()
  })

  it('빠른 중복 클릭을 막고 실패 후 같은 요청 ID로 재시도한다', async () => {
    let resolve!: (result: MutationResult) => void
    mocks.save.mockImplementationOnce(() => new Promise<MutationResult>((done) => { resolve = done }))
      .mockResolvedValueOnce({ ok: true, snapshot: completed() })
    mount(); await start()
    const submitButton = screen.getByRole('button', { name: '이 휴가로 시작하기' })
    fireEvent.click(submitButton); fireEvent.click(submitButton)
    expect(mocks.save).toHaveBeenCalledOnce()
    expect(screen.getByRole('checkbox', { name: '성과제 등록' })).toBeDisabled()
    await act(async () => resolve({ ok: false, code: 'NETWORK_ERROR', message: '저장 실패' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('저장 실패')
    expect(screen.queryByRole('heading', { name: '기본 휴가 설정을 완료했어요' })).not.toBeInTheDocument()
    submit(); await summary()
    expect(mocks.save.mock.calls[0]).toEqual(mocks.save.mock.calls[1])
  })

  it('응답 유실 후 입력을 바꾼 재시도는 최신 revision을 읽고 입력을 유지한다', async () => {
    mocks.save.mockResolvedValueOnce({ ok: false, code: 'NETWORK_ERROR', message: '응답 유실' })
      .mockResolvedValueOnce({ ok: false, code: 'REVISION_CONFLICT', message: '최신 내용을 다시 불러왔습니다.' })
    mocks.plan.mockResolvedValueOnce({ ok: true, snapshot: completed(20, 7) })
    mount(); await start(); submit()
    await screen.findByRole('alert')
    mocks.load.mockResolvedValue(completed())
    days('연가', 20); submit()
    expect(await screen.findByRole('alert')).toHaveTextContent('최신 내용을 다시 불러왔습니다')
    expect(screen.getByRole('spinbutton', { name: '연가 보유 일수' })).toHaveValue(20)
    expect(screen.queryByRole('heading', { name: '기본 휴가 설정을 완료했어요' })).not.toBeInTheDocument()
    submit()
    fireEvent.click(screen.getByRole('button', { name: '변경 내용을 확인했고 저장합니다' }))
    await summary()
    expect(mocks.plan.mock.calls[0][1].items[0]).toMatchObject({ id: ids.annual, days: 20 })
    expect(mocks.save.mock.calls[1][0]).not.toBe(mocks.save.mock.calls[0][0])
  })

  it('브라우저 캐시 쓰기가 차단돼도 서버 저장 성공으로 완료한다', async () => {
    const storage = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Storage blocked') })
    mocks.save.mockResolvedValue({ ok: true, snapshot: completed() })
    try {
      mount(); await start(); submit(); await summary()
      expect(screen.getByText('24일')).toBeInTheDocument()
    } finally { storage.mockRestore() }
  })

  it.each([
    ['기존 휴가', existingChoice],
    ['이전 완료', leaveSetup],
  ])('%s가 있는 미완료 계정은 필요한 설정부터 시작한다', async (kind, heading) => {
    const snapshot = empty()
    if (kind === '기존 휴가') snapshot.leaveGrants = completed().leaveGrants
    if (kind === '이전 완료') snapshot.account.localMigrationCompletedAt = snapshot.syncedAt
    mocks.load.mockResolvedValue(snapshot)
    localStorage.setItem(ONBOARDING_STORAGE_KEY, JSON.stringify({ version: 1, branch: 'air_force', leaveSetupCompletedAt: snapshot.syncedAt }))
    mount()
    expect(await screen.findByRole('heading', { name: heading })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: introduction })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '소개로 돌아가기' })).not.toBeInTheDocument()
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
  })

  it('실제로 새 온보딩을 완료한 계정은 기록이 비어 있어도 건너뛴다', async () => {
    const snapshot = empty()
    snapshot.account.onboardingCompletedAt = snapshot.syncedAt
    saveAppState({ leaveGrants: completed().leaveGrants, leaveUsages: [], outings: [] })
    mocks.load.mockResolvedValue(snapshot)
    mount()
    expect(await screen.findByRole('heading', { name: '홈' })).toBeInTheDocument()
  })

  it('설정 완료 계정은 원래 요청한 경로를 연다', async () => {
    mocks.load.mockResolvedValue(completed())
    mount('/calendar')
    expect(await screen.findByRole('heading', { name: '달력' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: introduction })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: leaveSetup })).not.toBeInTheDocument()
  })

  it('이전 완료 계정의 기록이 비어 있어도 새 온보딩에서 휴가를 저장할 수 있다', async () => {
    const snapshot = empty()
    snapshot.account.localMigrationCompletedAt = snapshot.syncedAt
    mocks.load.mockResolvedValue(snapshot)
    mocks.plan.mockResolvedValue({ ok: true, snapshot: completed() })
    mount(); await start(); submit(); await summary()
    expect(mocks.plan).toHaveBeenCalledOnce()
    expect(mocks.save).not.toHaveBeenCalled()
  })

  it('새로고침과 다른 계정 로그인은 해당 계정 서버 완료 상태를 다시 확인한다', async () => {
    mocks.load.mockResolvedValue(completed())
    const view = mount()
    expect(await screen.findByRole('heading', { name: '홈' })).toBeInTheDocument()
    view.unmount()
    mocks.userId = '00000000-0000-4000-8000-000000000004'
    mocks.load.mockResolvedValue(empty())
    mount()
    expect(await screen.findByRole('heading', { name: leaveSetup })).toBeInTheDocument()
  })

  it('같은 계정의 인증 객체 갱신에는 입력을 유지하고 계정이 바뀌면 서버 상태부터 읽는다', async () => {
    const view = mount()
    await start()
    view.rerender(<MemoryRouter><App /></MemoryRouter>)
    expect(screen.getByRole('spinbutton', { name: '연가 보유 일수' })).toHaveValue(24)
    expect(mocks.load).toHaveBeenCalledOnce()
    mocks.userId = '00000000-0000-4000-8000-000000000004'
    mocks.load.mockResolvedValue(empty())
    view.rerender(<MemoryRouter><App /></MemoryRouter>)
    expect(screen.getByRole('status')).toHaveTextContent('데이터를 불러오는 중')
    expect(await screen.findByRole('heading', { name: leaveSetup })).toBeInTheDocument()
    expect(screen.getByRole('spinbutton', { name: '연가 보유 일수' })).toHaveValue(null)
    expect(mocks.load).toHaveBeenCalledTimes(2)
  })

  it('기기 기록을 바로 이어 쓰고 원본을 보존하며 설정을 완료한다', async () => {
    const local = { leaveGrants: completed().leaveGrants, leaveUsages: [], outings: [] }
    saveAppState(local)
    const before = localStorage.getItem('airforce-calendar:data')
    mocks.migrate.mockResolvedValue({ ok: true, snapshot: completed() })
    mocks.plan.mockResolvedValue({ ok: true, snapshot: completed() })
    mount()
    expect(await screen.findByRole('heading', { name: existingChoice })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '기존 기록 이어 쓰기' }))
    expect(await screen.findByRole('spinbutton', { name: '연가 보유 일수' })).toHaveValue(24)
    expect(screen.queryByRole('button', { name: '이전 단계로 돌아가기' })).not.toBeInTheDocument()
    expect(mocks.migrate).toHaveBeenCalledOnce()
    expect(localStorage.getItem('airforce-calendar:data')).toBe(before)
    submit(); await summary()
  })

  it('기기 기록에서 새로 설정하기를 선택하면 이전이나 삭제 없이 빈 입력부터 시작한다', async () => {
    saveAppState({ leaveGrants: completed().leaveGrants, leaveUsages: [], outings: [] })
    const before = localStorage.getItem('airforce-calendar:data')
    mount()
    fireEvent.click(await screen.findByRole('button', { name: '새로 설정하기' }))
    expect(screen.getByRole('spinbutton', { name: '연가 보유 일수' })).toHaveValue(null)
    expect(mocks.migrate).not.toHaveBeenCalled()
    expect(localStorage.getItem('airforce-calendar:data')).toBe(before)
  })

  it('기존 서버 기록을 새로 설정해도 확인 전에는 변경하지 않고 취소할 수 있다', async () => {
    const snapshot = completed()
    snapshot.account.onboardingCompletedAt = null
    snapshot.account.onboardingGrantIds = null
    mocks.load.mockResolvedValue(snapshot)
    mocks.plan.mockResolvedValue({ ok: true, snapshot: completed(20, null) })
    mount()
    fireEvent.click(await screen.findByRole('button', { name: '새로 설정하기' }))
    expect(screen.getByRole('spinbutton', { name: '연가 보유 일수' })).toHaveValue(null)
    expect(screen.getByRole('spinbutton', { name: '성과제 보유 일수' })).toHaveValue(null)
    expect(mocks.plan).not.toHaveBeenCalled()
    days('연가', 20)
    fireEvent.click(screen.getByRole('checkbox', { name: '성과제 등록' }))
    submit()
    expect(screen.getByRole('heading', { name: '기존 기록 변경 확인' })).toBeInTheDocument()
    expect(screen.getByRole('list', { name: '변경 범위' })).toHaveTextContent('연가: 24일 → 20일')
    expect(screen.getByRole('list', { name: '변경 범위' })).toHaveTextContent('성과제: 7일 → 삭제')
    expect(mocks.plan).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '입력으로 돌아가기' }))
    expect(screen.getByRole('spinbutton', { name: '연가 보유 일수' })).toHaveValue(20)
    submit()
    fireEvent.click(screen.getByRole('button', { name: '변경 내용을 확인했고 저장합니다' }))
    await summary()
    expect(mocks.plan.mock.calls[0][1]).toMatchObject({ confirmed: true, items: [
      { id: ids.annual, days: 20 }, { id: ids.performance, days: null },
    ] })
  })

  it('같은 종류가 여러 건이면 각각 입력하고 포상휴가는 그대로 둔다', async () => {
    const snapshot = completed()
    snapshot.account.onboardingCompletedAt = null
    snapshot.account.onboardingGrantIds = null
    const second = { ...snapshot.leaveGrants[0], id: crypto.randomUUID(), days: 10, reason: '추가 연가' }
    const reward = { ...second, id: crypto.randomUUID(), type: 'reward' as const, days: 3 }
    snapshot.leaveGrants.push(second, reward)
    mocks.load.mockResolvedValue(snapshot)
    mount()
    fireEvent.click(await screen.findByRole('button', { name: '기존 기록 이어 쓰기' }))
    expect(screen.getByRole('spinbutton', { name: '연가 1 보유 일수' })).toHaveValue(24)
    expect(screen.getByRole('spinbutton', { name: '연가 2 보유 일수' })).toHaveValue(10)
    expect(screen.getByText('그대로 유지되는 휴가: 포상휴가 3일')).toBeInTheDocument()
    days('연가 2', 9); submit()
    expect(screen.getByRole('list', { name: '변경 범위' })).toHaveTextContent('연가 2: 10일 → 9일')
    expect(mocks.plan).not.toHaveBeenCalled()
  })

  it('연결된 사용·예정 일수보다 작게 입력하거나 사용 중인 휴가를 선택 해제하면 막는다', async () => {
    const snapshot = completed()
    snapshot.account.onboardingCompletedAt = null
    snapshot.leaveUsages = [{ id: crypto.randomUUID(), leaveGrantId: ids.annual, startDate: '2026-10-10',
      endDate: '2026-10-12', canceled: false, canceledAt: null, revision: 1,
      createdAt: snapshot.syncedAt, updatedAt: snapshot.syncedAt }]
    mocks.load.mockResolvedValue(snapshot)
    mount()
    fireEvent.click(await screen.findByRole('button', { name: '기존 기록 이어 쓰기' }))
    days('연가', 2); submit()
    expect(screen.getByRole('alert')).toHaveTextContent('사용·예정 3일 이상')
    fireEvent.click(screen.getByRole('checkbox', { name: '연가 등록' })); submit()
    expect(screen.getByRole('alert')).toHaveTextContent('사용·예정 일정 1건이 있어 삭제할 수 없습니다')
    expect(mocks.plan).not.toHaveBeenCalled()
  })

  it('확인 후 저장 실패는 완료하지 않으며 중복 클릭·재시도는 같은 요청을 사용한다', async () => {
    const snapshot = completed()
    snapshot.account.onboardingCompletedAt = null
    mocks.load.mockResolvedValue(snapshot)
    let resolve!: (result: MutationResult) => void
    mocks.plan.mockImplementationOnce(() => new Promise<MutationResult>((done) => { resolve = done }))
      .mockResolvedValueOnce({ ok: true, snapshot: completed(20, 7) })
    mount()
    fireEvent.click(await screen.findByRole('button', { name: '기존 기록 이어 쓰기' }))
    days('연가', 20); submit()
    const confirm = screen.getByRole('button', { name: '변경 내용을 확인했고 저장합니다' })
    fireEvent.click(confirm); fireEvent.click(confirm)
    expect(mocks.plan).toHaveBeenCalledOnce()
    await act(async () => resolve({ ok: false, code: 'NETWORK_ERROR', message: '저장 실패' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('저장 실패')
    expect(screen.queryByRole('heading', { name: '기본 휴가 설정을 완료했어요' })).not.toBeInTheDocument()
    fireEvent.click(confirm); await summary()
    expect(mocks.plan.mock.calls[0]).toEqual(mocks.plan.mock.calls[1])
  })

  it('오프라인 캐시가 빈 계정이어도 쓰기 온보딩을 열지 않는다', async () => {
    localStorage.setItem(`airforce-calendar:server-cache:${mocks.userId}`, JSON.stringify(empty()))
    mocks.load.mockRejectedValue(new Error('offline'))
    mount()
    expect(await screen.findByRole('heading', { name: '홈' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('읽기 전용')
    expect(screen.queryByRole('heading', { name: leaveSetup })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: existingChoice })).not.toBeInTheDocument()
  })
})
