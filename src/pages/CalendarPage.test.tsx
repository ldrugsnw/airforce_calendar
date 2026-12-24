import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { App } from '../app/App'
import type { LeaveGrant } from '../domain/leave'
import type { LeaveUsage } from '../domain/leaveUsage'
import { APP_STORAGE_KEY, saveAppState } from '../store/appStorage'

async function clickAndFlush(button: HTMLElement) {
  await act(async () => {
    fireEvent.click(button)
    await Promise.resolve()
  })
}

function startRegistration(type: '휴가' | '외출') {
  fireEvent.click(screen.getByRole('button', { name: '일정 등록' }))
  fireEvent.click(screen.getByRole('button', { name: type }))
}

describe('월간 달력', () => {
  afterEach(() => vi.useRealTimers())
  beforeEach(() => saveAppState({ leaveGrants: [], leaveUsages: [], outings: [] }))

  it('달력과 일정 패널 아래의 FAB로 등록을 열고 닫는다', () => {
    render(<MemoryRouter initialEntries={['/calendar']}><App /></MemoryRouter>)

    const panel = screen.getByRole('region', { name: '선택한 일정' })
    const fab = screen.getByRole('button', { name: '일정 등록' })
    expect(panel.compareDocumentPosition(fab) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(fab).toHaveAttribute('aria-controls', panel.id)
    expect(fab).toHaveAttribute('aria-expanded', 'false')

    fireEvent.click(fab)
    expect(fab).not.toBeInTheDocument()
    const close = within(panel).getByRole('button', { name: '등록 닫기' })
    expect(close).toHaveAttribute('aria-expanded', 'true')
    expect(within(panel).getByRole('group', { name: '등록할 일정 종류' })).toBeInTheDocument()

    fireEvent.click(close)
    expect(screen.getByRole('button', { name: '일정 등록' })).toHaveAttribute('aria-expanded', 'false')
    expect(within(panel).queryByRole('group', { name: '등록할 일정 종류' })).not.toBeInTheDocument()
  })

  it('FAB에서 시작해 연도를 넘겨 배정하고 재정렬·삭제한 뒤 전체 기간을 한 번에 저장한다', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-14T00:00:00.000Z'))
    const grants: LeaveGrant[] = [
      { id: 'official', type: 'official', days: 1, acquiredDate: null, reason: '', memo: '', createdAt: '', updatedAt: '' },
      { id: 'annual', type: 'annual', days: 4, acquiredDate: null, reason: '정기 연가', memo: '', createdAt: '', updatedAt: '' },
    ]
    saveAppState({ leaveGrants: grants, leaveUsages: [], outings: [] })
    render(<MemoryRouter initialEntries={['/calendar']}><App /></MemoryRouter>)

    startRegistration('휴가')
    fireEvent.click(screen.getByRole('button', { name: '2026년 12월 30일' }))
    fireEvent.click(screen.getByRole('button', { name: '다음 달' }))
    fireEvent.click(screen.getByRole('button', { name: '2027년 1월 2일' }))
    expect(screen.queryByRole('button', { name: '일정 등록' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '휴가 선택하기' }))
    const save = screen.getByRole('button', { name: '휴가 일정 저장' })
    expect(screen.queryByRole('button', { name: '일정 등록' })).not.toBeInTheDocument()
    expect(save).toBeDisabled()
    fireEvent.change(screen.getByLabelText('사용할 보유 휴가'), { target: { value: 'official' } })
    expect(screen.getByText('총 4일 · 미배정 3일')).toBeInTheDocument()
    expect(save).toBeDisabled()
    fireEvent.change(screen.getByLabelText('휴가 배정 추가'), { target: { value: 'annual' } })
    const allocations = screen.getByRole('list', { name: '휴가 배정 순서' })
    const secondAllocation = within(allocations).getAllByRole('listitem')[1]
    expect(within(secondAllocation).getByText('2026년 12월 31일')).toHaveAttribute('datetime', '2026-12-31')
    expect(within(secondAllocation).getByText('2027년 1월 2일')).toHaveAttribute('datetime', '2027-01-02')
    fireEvent.click(screen.getByRole('button', { name: '2번째 배정 위로 이동' }))
    const firstAllocation = within(allocations).getAllByRole('listitem')[0]
    expect(within(firstAllocation).getByText('2026년 12월 30일')).toBeInTheDocument()
    expect(within(firstAllocation).getByText('2027년 1월 1일')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '2번째 배정 삭제' }))
    expect(save).toBeDisabled()
    fireEvent.change(screen.getByLabelText('휴가 배정 추가'), { target: { value: 'official' } })
    expect(screen.getByText('총 4일 · 미배정 0일')).toBeInTheDocument()
    expect(save).toBeEnabled()

    const days = screen.getByRole('spinbutton', { name: '2번째 배정 일수' })
    const increase = screen.getByRole('button', { name: '2번째 배정 일수 1일 늘리기' })
    const decrease = screen.getByRole('button', { name: '2번째 배정 일수 1일 줄이기' })
    expect(days).toHaveAttribute('inputmode', 'numeric')
    expect(decrease).toBeDisabled()
    fireEvent.change(days, { target: { value: '0' } })
    expect(screen.getByRole('alert')).toHaveTextContent('배정 일수는 1일 이상')
    expect(save).toBeDisabled()
    fireEvent.click(increase)
    expect(days).toHaveValue(1)
    expect(save).toBeEnabled()
    fireEvent.click(increase)
    expect(days).toHaveValue(2)
    expect(screen.getByRole('alert')).toHaveTextContent('전체 휴가 기간을 초과해 배정했습니다')
    expect(save).toBeDisabled()
    fireEvent.click(decrease)
    fireEvent.change(days, { target: { value: '2' } })
    expect(screen.getByRole('alert')).toHaveTextContent('전체 휴가 기간을 초과해 배정했습니다')
    expect(save).toBeDisabled()
    fireEvent.click(decrease)
    expect(save).toBeEnabled()

    const write = vi.spyOn(Storage.prototype, 'setItem')
    try {
      write.mockImplementationOnce(() => { throw new DOMException('full', 'QuotaExceededError') })
      await clickAndFlush(save)
      expect(screen.getByRole('alert')).toHaveTextContent('기기에 저장하지 못했습니다')
      expect(screen.getByRole('list', { name: '휴가 배정 순서' })).toBeInTheDocument()
      expect(screen.getByLabelText('1번째 배정 일수')).toHaveValue(3)
      expect(JSON.parse(localStorage.getItem(APP_STORAGE_KEY)!).leaveUsages).toEqual([])

      write.mockClear()
      await clickAndFlush(save)
      expect(write).toHaveBeenCalledTimes(1)
      expect(JSON.parse(localStorage.getItem(APP_STORAGE_KEY)!).leaveUsages).toMatchObject([
        { leaveGrantId: 'annual', startDate: '2026-12-30', endDate: '2027-01-01' },
        { leaveGrantId: 'official', startDate: '2027-01-02', endDate: '2027-01-02' },
      ])
    } finally {
      write.mockRestore()
    }
  })

  it('양 끝 날짜가 비어 있어도 내부의 기존 외출을 계속 단계 전에 알려준다', () => {
    saveAppState({
      leaveGrants: [{ id: 'annual', type: 'annual', days: 5, acquiredDate: null, reason: '', memo: '', createdAt: '', updatedAt: '' }],
      leaveUsages: [],
      outings: [{ id: 'outing', date: '2026-12-31', reason: '개인 용무', canceled: false, canceledAt: null, createdAt: '', updatedAt: '' }],
    })
    render(<MemoryRouter initialEntries={['/calendar?start=2026-12-30']}><App /></MemoryRouter>)
    fireEvent.click(screen.getByRole('button', { name: '다음 달' }))
    fireEvent.click(screen.getByRole('button', { name: '2027년 1월 1일' }))
    expect(screen.getByRole('alert')).toHaveTextContent('2026-12-31에 외출이 등록되어')
    expect(screen.getByRole('button', { name: '휴가 선택하기' })).toBeDisabled()
  })

  it('제목에서 연도와 월만 선택해 이동하고 선택 중인 휴가 시작일을 유지한다', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-08-05T15:00:00.000Z'))
    saveAppState({
      leaveGrants: [{
        id: 'month-jump', type: 'annual', days: 365, acquiredDate: null,
        reason: '', memo: '', createdAt: '', updatedAt: '',
      }],
      leaveUsages: [],
      outings: [],
    })
    render(<MemoryRouter initialEntries={['/calendar']}><App /></MemoryRouter>)

    expect(screen.queryByLabelText('날짜로 이동')).not.toBeInTheDocument()
    startRegistration('휴가')
    fireEvent.click(screen.getByRole('button', { name: '2026년 8월 12일' }))
    fireEvent.click(screen.getByRole('button', { name: '2026년 8월, 연도와 월 선택' }))
    fireEvent.change(screen.getByLabelText('연도'), { target: { value: '2027' } })
    fireEvent.click(screen.getByRole('button', { name: '3월' }))

    expect(screen.getByRole('heading', { level: 2, name: /\d{4}년 \d{1,2}월/ })).toHaveTextContent('2027년 3월')
    expect(screen.getByText('② 종료일 선택')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '오늘' }))
    expect(screen.getByRole('button', { name: '2026년 8월 12일' })).toHaveAttribute('aria-pressed', 'true')
    vi.useRealTimers()
  })

  it('조회가 기본이며 기존 일정과 충돌해도 달력 아래의 등록 초안을 유지한다', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-08-05T15:00:00.000Z'))
    const leaveGrant: LeaveGrant = {
      id: 'leave-guide', type: 'annual', days: 3, acquiredDate: null,
      reason: '', memo: '', createdAt: '', updatedAt: '',
    }
    saveAppState({
      leaveGrants: [leaveGrant],
      leaveUsages: [{
        id: 'saved', leaveGrantId: leaveGrant.id, startDate: '2026-08-09', endDate: '2026-08-09',
        canceled: false, canceledAt: null, createdAt: '', updatedAt: '',
      }],
      outings: [],
    })
    render(<MemoryRouter initialEntries={['/calendar']}><App /></MemoryRouter>)

    const date = screen.getByRole('button', { name: '2026년 8월 8일' })
    const scheduled = screen.getByRole('button', { name: '2026년 8월 9일, 연가' })
    expect(screen.queryByRole('group', { name: '등록할 일정 종류' })).not.toBeInTheDocument()
    fireEvent.click(scheduled)
    expect(scheduled).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('등록된 휴가 일정')).toBeInTheDocument()
    expect(screen.queryByText('획득 기록')).not.toBeInTheDocument()

    fireEvent.click(date)
    expect(screen.getByText(/8월 8일에는 등록된 일정이 없습니다/)).toBeInTheDocument()
    startRegistration('휴가')
    const endStep = screen.getByText('② 종료일 선택')
    expect(date.compareDocumentPosition(endStep) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByText(/하루 휴가라면 같은 날을 다시 누르세요/)).toBeInTheDocument()

    fireEvent.click(scheduled)
    expect(screen.getByRole('alert')).toHaveTextContent('이미 휴가가 등록되어 있습니다.')
    expect(date).toHaveAttribute('aria-pressed', 'true')
    expect(endStep).toBeInTheDocument()

    fireEvent.click(date)
    expect(screen.getByText('③ 선택 기간 확인')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('사용할 보유 휴가')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '2026년 8월 7일' }))
    expect(screen.getByText('③ 선택 기간 확인')).toBeInTheDocument()
    expect(date).toHaveAttribute('aria-pressed', 'true')

    fireEvent.click(screen.getByRole('button', { name: '휴가 선택하기' }))
    expect(screen.getByText('③ 보유 휴가 선택')).toBeInTheDocument()
    expect(screen.getByLabelText('사용할 보유 휴가')).toBeInTheDocument()
  })

  it('보유 휴가가 없으면 등록 후 선택한 날짜로 복귀한다', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-08-05T15:00:00.000Z'))
    render(<MemoryRouter initialEntries={['/calendar']}><App /></MemoryRouter>)

    startRegistration('휴가')
    fireEvent.click(screen.getByRole('button', { name: '2026년 8월 12일' }))
    fireEvent.click(screen.getByRole('link', { name: '보유 휴가 추가' }))
    expect(screen.getByRole('heading', { name: '보유 휴가 추가' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: '연가' }))
    fireEvent.click(screen.getByRole('button', { name: '획득 일수 1일 늘리기' }))
    await clickAndFlush(screen.getByRole('button', { name: '저장' }))

    expect(screen.getByRole('heading', { name: '달력', level: 1 })).toBeInTheDocument()
    expect(screen.getByText('② 종료일 선택')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '2026년 8월 12일' })).toHaveAttribute('aria-pressed', 'true')
    vi.useRealTimers()
  })

  it('월을 이동하고 두 날짜를 이른 순서로 선택해 포함 일수를 보여준다', () => {
    vi.useFakeTimers()
    // 다음 달의 8~10일은 같은 주에 속한다.
    vi.setSystemTime(new Date('2026-08-15T00:00:00.000Z'))
    saveAppState({
      leaveGrants: [{
        id: 'grant', type: 'annual', days: 10, acquiredDate: null, reason: '', memo: '',
        createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
      }],
      leaveUsages: [],
      outings: [],
    })
    render(
      <MemoryRouter initialEntries={['/calendar']}>
        <App />
      </MemoryRouter>,
    )

    startRegistration('휴가')

    const currentMonth = screen.getByRole('heading', { level: 2, name: /\d{4}년 \d{1,2}월/ }).textContent
    fireEvent.click(screen.getByRole('button', { name: '다음 달' }))
    expect(screen.getByRole('heading', { level: 2, name: /\d{4}년 \d{1,2}월/ })).not.toHaveTextContent(currentMonth ?? '')

    const dateButtons = screen
      .getAllByRole('button')
      .filter((button) => /^\d{4}년 \d{1,2}월 \d{1,2}일/.test(button.getAttribute('aria-label') ?? ''))
    const eighth = dateButtons.find((button) => button.textContent === '8')
    const tenth = dateButtons.find((button) => button.textContent === '10')

    if (!eighth || !tenth) throw new Error('테스트할 날짜 버튼을 찾지 못했습니다.')

    fireEvent.click(tenth)
    fireEvent.click(eighth)

    expect(screen.getByText(/주말과 공휴일을 포함해 총/)).toHaveTextContent('총 3일이에요.')
    expect(eighth).toHaveAttribute('aria-pressed', 'true')
    expect(tenth).toHaveAttribute('aria-pressed', 'true')
    expect(eighth).toHaveClass('bg-blue-100', 'rounded-r-none')
    expect(tenth).toHaveClass('bg-blue-100', 'rounded-l-none')
    expect(eighth).not.toHaveClass('ring-2', 'ring-offset-1')
  })

  it('빈 날짜를 한 번 눌러 외출 사유를 저장하고 주황색 점으로 표시한다', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-08-05T15:00:00.000Z'))

    render(<MemoryRouter initialEntries={['/calendar']}><App /></MemoryRouter>)

    startRegistration('외출')
    const outingDate = screen.getByRole('button', { name: '2026년 8월 12일' })
    fireEvent.click(outingDate)
    fireEvent.change(screen.getByLabelText('외출 사유'), {
      target: { value: '개인 용무' },
    })
    const saveOutingButton = screen.getByRole('button', { name: '외출 저장' })
    expect(saveOutingButton).toHaveClass('bg-orange-700', 'text-white')
    await clickAndFlush(saveOutingButton)

    expect(screen.getByRole('status')).toHaveTextContent(
      '외출 일정이 저장되었습니다.',
    )
    expect(outingDate).toHaveAccessibleName(/외출/)
    expect(outingDate.querySelector('.bg-orange-500')).toBeInTheDocument()
    expect(screen.getAllByText('외출').length).toBeGreaterThan(0)

    fireEvent.click(outingDate)
    expect(screen.getByText('등록된 외출 일정')).toBeInTheDocument()
    expect(screen.getByText('개인 용무')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '외출 수정' }))
    expect(screen.queryByRole('button', { name: '일정 등록' })).not.toBeInTheDocument()
    expect(outingDate).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: '수정 취소' }))
    expect(outingDate).toBeEnabled()
    expect(screen.getByText('등록된 외출 일정')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '외출 수정' }))
    expect(screen.getByLabelText('외출 날짜')).toHaveValue('2026-08-12')
    expect(screen.getByLabelText('외출 사유')).toHaveValue('개인 용무')
    fireEvent.change(screen.getByLabelText('외출 날짜'), {
      target: { value: '2026-08-13' },
    })
    fireEvent.change(screen.getByLabelText('외출 사유'), {
      target: { value: '병원 진료' },
    })
    const saveOutingChanges = screen.getByRole('button', { name: '변경사항 저장' })
    expect(saveOutingChanges).toHaveClass('bg-orange-700', 'text-white')
    await clickAndFlush(saveOutingChanges)

    expect(screen.getByRole('status')).toHaveTextContent(
      '외출 일정이 수정되었습니다.',
    )
    expect(screen.getByText('병원 진료')).toBeInTheDocument()
    expect(outingDate).not.toHaveAccessibleName(/외출/)
    const updatedOutingDate = screen.getByRole('button', {
      name: /2026년 8월 13일, 외출/,
    })

    fireEvent.click(screen.getByRole('button', { name: '상세 보기' }))
    expect(screen.getByRole('button', { name: '외출 수정' })).toHaveClass('bg-orange-700', 'text-white')
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    await clickAndFlush(screen.getByRole('button', { name: '외출 취소' }))

    expect(screen.getByRole('status')).toHaveTextContent(
      '외출 일정이 취소되었습니다.',
    )
    expect(updatedOutingDate).not.toHaveAccessibleName(/외출/)

    vi.useRealTimers()

    await waitFor(() => {
      const storedData = JSON.parse(localStorage.getItem(APP_STORAGE_KEY) ?? '{}')
      expect(storedData.outings[0]).toMatchObject({
        date: '2026-08-13',
        reason: '병원 진료',
        canceled: true,
      })
    })

  })

  it('선택한 기간과 보유 휴가를 저장하고 달력에 종류를 표시한다', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-08-08T03:00:00.000Z'))

    const leaveGrant: LeaveGrant = {
      id: 'leave-grant-1',
      type: 'annual',
      days: 10,
      acquiredDate: '2026-08-01',
      reason: '정기 연가',
      memo: '',
      createdAt: '2026-08-01T00:00:00.000Z',
      updatedAt: '2026-08-01T00:00:00.000Z',
    }
    saveAppState({ leaveGrants: [leaveGrant], leaveUsages: [], outings: [] })

    render(
      <MemoryRouter initialEntries={['/calendar']}>
        <App />
      </MemoryRouter>,
    )

    const dateButtons = screen
      .getAllByRole('button')
      .filter((button) => /^\d{4}년 \d{1,2}월 \d{1,2}일/.test(button.getAttribute('aria-label') ?? ''))
    const eighth = dateButtons.find((button) => button.textContent === '8')
    const tenth = dateButtons.find((button) => button.textContent === '10')

    if (!eighth || !tenth) throw new Error('테스트할 날짜 버튼을 찾지 못했습니다.')

    startRegistration('휴가')
    fireEvent.click(eighth)
    fireEvent.click(tenth)
    expect(eighth).toHaveAttribute('aria-current', 'date')
    expect(eighth).toHaveClass('bg-blue-100')
    expect(eighth.querySelector('.underline')).toHaveTextContent('8')
    fireEvent.click(screen.getByRole('button', { name: '휴가 선택하기' }))
    expect(screen.getByLabelText('사용할 보유 휴가')).toHaveClass(
      'h-14',
      'appearance-none',
    )
    fireEvent.change(screen.getByLabelText('사용할 보유 휴가'), {
      target: { value: leaveGrant.id },
    })
    await clickAndFlush(screen.getByRole('button', { name: '휴가 일정 저장' }))

    expect(screen.getByRole('status')).toHaveTextContent('휴가 사용 일정이 저장되었습니다.')
    expect(eighth).toHaveAccessibleName(/연가/)
    expect(eighth).toHaveAttribute('aria-current', 'date')
    expect(eighth).toHaveClass('bg-blue-600')
    expect(eighth.querySelector('.underline')).toHaveTextContent('8')

    fireEvent.click(eighth)

    expect(screen.getByText('등록된 휴가 일정')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '상세 보기' }))
    expect(screen.getByText('획득 기록')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '일정 수정' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '일정 취소' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '상세 닫기' })).toBeInTheDocument()
    expect(screen.queryByLabelText('사용할 보유 휴가')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '상세 닫기' }))
    expect(screen.getByText('등록된 휴가 일정')).toBeInTheDocument()
    expect(screen.queryByText('획득 기록')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '일정 수정' }))
    expect(screen.getByLabelText('사용할 보유 휴가')).toHaveValue(leaveGrant.id)
    expect(eighth).toBeDisabled()

    const startInput = screen.getByLabelText('시작일')
    let endInput = screen.getByLabelText('종료일')
    expect(startInput).toHaveClass(
      'h-14',
      'min-w-0',
      'max-w-full',
      'calendar-date-input',
      'calendar-date-input-centered',
    )
    expect(endInput).toHaveClass(
      'h-14',
      'min-w-0',
      'max-w-full',
      'calendar-date-input',
      'calendar-date-input-centered',
    )
    expect(screen.getByLabelText('사용할 보유 휴가')).toHaveClass(
      'h-14',
      'appearance-none',
    )
    const yearMonth = (startInput as HTMLInputElement).value.slice(0, 8)

    fireEvent.change(endInput, { target: { value: `${yearMonth}11` } })
    fireEvent.click(screen.getByRole('button', { name: '수정 취소' }))
    expect(screen.getByText('등록된 휴가 일정')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '일정 수정' }))
    endInput = screen.getByLabelText('종료일')
    expect(endInput).toHaveValue(`${yearMonth}10`)

    fireEvent.change(endInput, { target: { value: `${yearMonth}07` } })
    await clickAndFlush(screen.getByRole('button', { name: '변경사항 저장' }))
    expect(screen.getByRole('alert')).toHaveTextContent(
      '종료일은 시작일보다 빠를 수 없습니다.',
    )

    fireEvent.change(endInput, { target: { value: `${yearMonth}12` } })
    expect(screen.getByText('변경할 휴가 일수').parentElement).toHaveTextContent('5일')
    await clickAndFlush(screen.getByRole('button', { name: '변경사항 저장' }))
    expect(screen.getByRole('status')).toHaveTextContent('휴가 사용 일정이 수정되었습니다.')

    fireEvent.click(eighth)
    fireEvent.click(screen.getByRole('button', { name: '상세 보기' }))
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    await clickAndFlush(screen.getByRole('button', { name: '일정 취소' }))

    expect(screen.getByRole('status')).toHaveTextContent('휴가 사용 일정이 취소되었습니다.')
    expect(eighth).not.toHaveAccessibleName(/연가/)

    await waitFor(() => {
      const storedData = JSON.parse(localStorage.getItem(APP_STORAGE_KEY) ?? '{}')
      expect(storedData.leaveUsages).toHaveLength(1)
      expect(storedData.leaveUsages[0]).toMatchObject({
        leaveGrantId: leaveGrant.id,
        endDate: `${yearMonth}12`,
        canceled: true,
      })
    })
  })

  it('종류별 색상을 유지하면서 인접한 기록의 경계를 연결한다', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-08-05T15:00:00.000Z'))
    const leaveGrants: LeaveGrant[] = [
      {
        id: 'annual', type: 'annual', days: 3, acquiredDate: '2026-08-01', reason: '정기 연가', memo: '',
        createdAt: '2026-08-01T00:00:00.000Z', updatedAt: '2026-08-01T00:00:00.000Z',
      },
      {
        id: 'consolation', type: 'consolation', days: 2, acquiredDate: '2026-08-01', reason: '근무 위로', memo: '',
        createdAt: '2026-08-01T00:00:00.000Z', updatedAt: '2026-08-01T00:00:00.000Z',
      },
    ]
    const baseUsage: LeaveUsage = {
      id: 'annual-usage', leaveGrantId: 'annual', startDate: '2026-08-08', endDate: '2026-08-10',
      canceled: false, canceledAt: null, createdAt: '2026-08-01T00:00:00.000Z', updatedAt: '2026-08-01T00:00:00.000Z',
    }
    saveAppState({
      leaveGrants,
      leaveUsages: [
        baseUsage,
        { ...baseUsage, id: 'consolation-usage', leaveGrantId: 'consolation', startDate: '2026-08-11', endDate: '2026-08-12' },
      ],
      outings: [],
    })

    render(<MemoryRouter initialEntries={['/calendar']}><App /></MemoryRouter>)

    const annualEnd = screen.getByRole('button', { name: /2026년 8월 10일, 연가/ })
    const consolationStart = screen.getByRole('button', { name: /2026년 8월 11일, 위로휴가/ })
    expect(annualEnd).toHaveClass('bg-blue-600', 'rounded-r-none')
    expect(consolationStart).toHaveClass('bg-amber-300', 'rounded-l-none')

    fireEvent.click(annualEnd)
    fireEvent.click(screen.getByRole('button', { name: '상세 보기' }))
    expect(screen.getByText('연결된 전체 일정')).toBeInTheDocument()
    expect(screen.getByText('총 5일 · 연가 3일 + 위로휴가 2일')).toBeInTheDocument()
    expect(screen.getByText(/\(선택한 기록\)/)).toBeInTheDocument()
    expect(screen.queryByText('선택한 개별 기록')).not.toBeInTheDocument()

    vi.spyOn(window, 'confirm').mockReturnValue(true)
    await clickAndFlush(screen.getByRole('button', { name: '일정 취소' }))
    fireEvent.click(consolationStart)
    fireEvent.click(screen.getByRole('button', { name: '상세 보기' }))

    expect(screen.getByText('총 2일 · 위로휴가 2일')).toBeInTheDocument()
    expect(screen.queryByText('총 5일 · 연가 3일 + 위로휴가 2일')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('link', { name: '홈' }))
    expect(screen.getByText('다음 휴가까지 D-5')).toBeInTheDocument()
    expect(screen.getByText('총 2일')).toBeInTheDocument()

    vi.useRealTimers()
  })

  it('표시 월에 겹치는 사용 기록만 범례에 표시하고 확정된 종류별 색상을 적용한다', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-08-05T15:00:00.000Z'))
    const leaveGrants: LeaveGrant[] = [
      ['annual', 'annual', '정기 연가'],
      ['reward', 'reward', '우수 포상'],
      ['consolation', 'consolation', '근무 위로'],
      ['official', 'official', '공무 수행'],
      ['petition', 'petition', '가족 행사'],
      ['performance', 'performance', '성과 보상'],
      ['other', 'other', '기타 사유'],
    ].map(([id, type, reason]) => ({
      id,
      type: type as LeaveGrant['type'],
      days: 3,
      acquiredDate: '2026-08-01',
      reason,
      memo: '',
      createdAt: '2026-08-01T00:00:00.000Z',
      updatedAt: '2026-08-01T00:00:00.000Z',
    }))
    const baseUsage: LeaveUsage = {
      id: 'annual-usage',
      leaveGrantId: 'annual',
      startDate: '2026-08-01',
      endDate: '2026-08-01',
      canceled: false,
      canceledAt: null,
      createdAt: '2026-08-01T00:00:00.000Z',
      updatedAt: '2026-08-01T00:00:00.000Z',
    }
    saveAppState({
      leaveGrants,
      leaveUsages: [
        baseUsage,
        { ...baseUsage, id: 'reward-usage', leaveGrantId: 'reward', startDate: '2026-08-02', endDate: '2026-08-02' },
        { ...baseUsage, id: 'consolation-usage', leaveGrantId: 'consolation', startDate: '2026-08-03', endDate: '2026-08-03' },
        { ...baseUsage, id: 'petition-usage', leaveGrantId: 'petition', startDate: '2026-08-04', endDate: '2026-08-04' },
        { ...baseUsage, id: 'official-usage', leaveGrantId: 'official', startDate: '2026-08-05', endDate: '2026-08-05' },
        { ...baseUsage, id: 'performance-usage', leaveGrantId: 'performance', startDate: '2026-09-01', endDate: '2026-09-01' },
        { ...baseUsage, id: 'other-usage', leaveGrantId: 'other', startDate: '2026-08-31', endDate: '2026-09-02' },
        { ...baseUsage, id: 'canceled-annual-usage', startDate: '2026-09-03', endDate: '2026-09-03', canceled: true },
      ],
      outings: [],
    })

    render(<MemoryRouter initialEntries={['/calendar']}><App /></MemoryRouter>)

    expect(screen.getByRole('button', { name: /2026년 8월 1일, 연가/ })).toHaveClass('bg-blue-600')
    expect(screen.getByRole('button', { name: /2026년 8월 2일, 포상휴가/ })).toHaveClass('bg-red-600')
    expect(screen.getByRole('button', { name: /2026년 8월 3일, 위로휴가/ })).toHaveClass('bg-amber-300')
    expect(screen.getByRole('button', { name: /2026년 8월 4일, 청원휴가/ })).toHaveClass('bg-slate-950')
    expect(screen.getByRole('button', { name: /2026년 8월 5일, 공가/ })).toHaveClass('bg-violet-600')
    expect(screen.getByRole('button', { name: /2026년 8월 31일, 기타/ })).toHaveClass('bg-slate-600')
    const annualLegendText = screen.getByText('연가 · 정기 연가')
    expect(annualLegendText).toHaveClass('min-w-0', 'break-words')
    expect(annualLegendText.previousElementSibling).toHaveClass('shrink-0')
    expect(screen.getByText('위로휴가 · 근무 위로').previousElementSibling).toHaveClass('bg-amber-300')
    expect(screen.getByText('기타 · 기타 사유')).toBeInTheDocument()
    expect(screen.queryByText('성과제 · 성과 보상')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '다음 달' }))

    expect(screen.getByRole('button', { name: /2026년 9월 1일, 성과제/ })).toHaveClass('bg-green-600', 'text-black')
    expect(screen.getByText('성과제 · 성과 보상')).toBeInTheDocument()
    expect(screen.getByText('기타 · 기타 사유')).toBeInTheDocument()
    expect(screen.queryByText('연가 · 정기 연가')).not.toBeInTheDocument()

    vi.useRealTimers()
  })
})
