import { useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { CalendarGrid } from '../components/CalendarGrid'
import { CalendarLegend } from '../components/CalendarLegend'
import { CalendarMonthHeader } from '../components/CalendarMonthHeader'
import { LeaveUsageDetailCard } from '../components/LeaveUsageDetailCard'
import { LeaveUsageCreateForm } from '../components/LeaveUsageCreateForm'
import { LeaveRegistrationActions } from '../components/LeaveRegistrationActions'
import { LeaveUsageEditForm } from '../components/LeaveUsageEditForm'
import { OutingDetailCard } from '../components/OutingDetailCard'
import { OutingFormPanel } from '../components/OutingFormPanel'
import {
  createCalendarDayItems,
  createCalendarLegend,
  createLeaveGrantOptions,
} from '../components/calendarViewModel'
import {
  createMonthGrid,
  formatCalendarDate,
  getCalendarMonth,
  getInclusiveDayCount,
  getKstToday,
  isCalendarDate,
  moveCalendarMonth,
  orderCalendarRange,
  type CalendarDate,
} from '../domain/calendarDate'
import { getLeaveTypeLabel } from '../domain/leave'
import {
  createContinuousLeaveSchedules,
  getContinuousLeaveScheduleForUsage,
  planLeaveRegistration,
  validateLeaveRange,
  validateLeaveUsage,
  type LeaveAllocation,
  type LeaveUsage,
} from '../domain/leaveUsage'
import { validateOuting, type Outing } from '../domain/outing'
import type { AppAction } from '../store/appReducer'
import { useAppDispatch, useAppState } from '../store/appStateContext'

const textButton = 'min-h-11 whitespace-nowrap rounded-xl px-3 text-sm font-semibold text-brand-700 hover:bg-brand-50'
const primaryButton = 'min-h-11 whitespace-nowrap rounded-xl bg-brand-600 px-3 text-sm font-semibold text-white hover:bg-brand-700'

function formatPeriod(start: CalendarDate, end: CalendarDate) {
  const first = formatCalendarDate(start)
  if (start === end) return first

  const last = formatCalendarDate(end)
  return `${first} ~ ${start.slice(0, 4) === end.slice(0, 4) ? last.split(' ').slice(1).join(' ') : last}`
}

export function CalendarPage() {
  const { leaveGrants, leaveUsages, outings } = useAppState()
  const dispatch = useAppDispatch()
  const [searchParams, setSearchParams] = useSearchParams()
  const today = useMemo(() => getKstToday(), [])
  const linkedStartDate = isCalendarDate(searchParams.get('start'))
    ? searchParams.get('start') as CalendarDate
    : null
  const linkedLeaveUsage = leaveUsages.find(
    (usage) => usage.id === searchParams.get('usage') && !usage.canceled,
  )
  const [visibleMonth, setVisibleMonth] = useState(() =>
    getCalendarMonth(linkedLeaveUsage?.startDate ?? linkedStartDate ?? today),
  )
  const [activeDate, setActiveDate] = useState<CalendarDate | null>(
    linkedLeaveUsage?.startDate ?? null,
  )
  const [showDetails, setShowDetails] = useState(Boolean(linkedLeaveUsage))
  const [isLeaveFormOpen, setIsLeaveFormOpen] = useState(false)
  const panelRef = useRef<HTMLElement>(null)
  const registrationButtonRef = useRef<HTMLButtonElement>(null)
  const [startDate, setStartDate] = useState<CalendarDate | null>(linkedStartDate)
  const [endDate, setEndDate] = useState<CalendarDate | null>(null)
  const [selectedLeaveUsageId, setSelectedLeaveUsageId] = useState<string | null>(
    linkedLeaveUsage?.id ?? null,
  )
  const [selectedOutingId, setSelectedOutingId] = useState<string | null>(null)
  const [editingOutingId, setEditingOutingId] = useState<string | null>(null)
  const [outingReason, setOutingReason] = useState('')
  const [editingLeaveUsageId, setEditingLeaveUsageId] = useState<string | null>(null)
  const [selectedLeaveGrantId, setSelectedLeaveGrantId] = useState('')
  const [allocations, setAllocations] = useState<LeaveAllocation[]>([])
  const [isSavingRegistration, setIsSavingRegistration] = useState(false)
  const savingRegistrationRef = useRef(false)
  const registrationAttempt = useRef<{
    key: string
    action: Extract<AppAction, { type: 'leaveUsage/registered' }>
  } | null>(null)
  const [interactionMode, setInteractionMode] = useState<'browse' | 'choose' | 'leave' | 'outing'>(
    linkedStartDate || searchParams.get('register') === 'leave' ? 'leave' : 'browse',
  )
  const [formMessage, setFormMessage] = useState<{ type: 'error' | 'success'; text: string } | null>(null)
  const monthGrid = useMemo(() => createMonthGrid(visibleMonth), [visibleMonth])
  const legend = createCalendarLegend(
    monthGrid,
    leaveGrants,
    leaveUsages,
    outings,
  )
  const continuousSchedules = useMemo(
    () => createContinuousLeaveSchedules(leaveUsages, leaveGrants),
    [leaveGrants, leaveUsages],
  )
  const editingLeaveUsage = leaveUsages.find(
    (leaveUsage) => leaveUsage.id === editingLeaveUsageId && !leaveUsage.canceled,
  )
  const availableLeaveGrantOptions = createLeaveGrantOptions(
    leaveGrants,
    leaveUsages,
    editingLeaveUsageId,
  )
  const selectedLeaveUsage = leaveUsages.find(
    (leaveUsage) => leaveUsage.id === selectedLeaveUsageId && !leaveUsage.canceled,
  )
  const selectedUsageGrant = selectedLeaveUsage
    ? leaveGrants.find(
        (leaveGrant) => leaveGrant.id === selectedLeaveUsage.leaveGrantId,
      )
    : undefined
  const selectedContinuousSchedule = selectedLeaveUsage
    ? getContinuousLeaveScheduleForUsage(
        continuousSchedules,
        selectedLeaveUsage.id,
      )
    : undefined
  const selectedOuting = outings.find(
    (outing) => outing.id === selectedOutingId && !outing.canceled,
  )
  const editingOuting = outings.find(
    (outing) => outing.id === editingOutingId && !outing.canceled,
  )

  const isEditing = Boolean(editingLeaveUsageId || editingOutingId)
  const isRegistering = interactionMode !== 'browse'
  const canChooseDate = !isEditing && !isLeaveFormOpen
  const isOutingFormVisible = Boolean(startDate && (interactionMode === 'outing' || editingOuting))
  const registration = interactionMode === 'leave' && startDate && endDate
    ? { startDate, endDate, allocations }
    : null
  const rangeValidation = registration && !isLeaveFormOpen
    ? validateLeaveRange(registration, leaveUsages, outings)
    : null
  const rangeError = rangeValidation?.valid === false ? rangeValidation.message : undefined
  const registrationPlan = registration && isLeaveFormOpen
    ? planLeaveRegistration(registration, leaveGrants, leaveUsages, outings)
    : null

  function focusPanel() {
    requestAnimationFrame(() => {
      const panel = panelRef.current
      panel?.focus({ preventScroll: true })
      panel?.scrollIntoView?.({ block: 'nearest' })
    })
  }

  function clearRegistration() {
    setStartDate(null)
    setEndDate(null)
    setSelectedLeaveGrantId('')
    setAllocations([])
    registrationAttempt.current = null
    setIsLeaveFormOpen(false)
    setOutingReason('')
    setFormMessage(null)
  }

  function toggleRegistration() {
    clearRegistration()
    setInteractionMode(isRegistering ? 'browse' : 'choose')

    if (!isRegistering && (selectedLeaveUsage || selectedOuting)) {
      setActiveDate(null)
      setSelectedLeaveUsageId(null)
      setSelectedOutingId(null)
      setShowDetails(false)
      setSearchParams({}, { replace: true })
    }
    if (isRegistering && (searchParams.has('start') || searchParams.has('register'))) {
      setSearchParams({}, { replace: true })
    }
    if (isRegistering) {
      requestAnimationFrame(() => registrationButtonRef.current?.focus({ preventScroll: true }))
    } else {
      focusPanel()
    }
  }

  function chooseRegistrationType(mode: 'leave' | 'outing') {
    clearRegistration()
    setInteractionMode(mode)
    if (monthGrid.some((day) => day?.date === activeDate)) setStartDate(activeDate)
    focusPanel()
  }

  function selectDate(date: CalendarDate) {
    if (!canChooseDate) return

    const savedUsage = leaveUsages.find(
      (usage) => !usage.canceled && usage.startDate <= date && date <= usage.endDate,
    )
    const savedOuting = outings.find(
      (outing) => !outing.canceled && outing.date === date,
    )

    if (interactionMode === 'browse') {
      setActiveDate(date)
      setSelectedLeaveUsageId(savedUsage?.id ?? null)
      setSelectedOutingId(savedUsage ? null : savedOuting?.id ?? null)
      setShowDetails(false)
      setSearchParams(savedUsage ? { usage: savedUsage.id } : {}, { replace: true })
      setFormMessage(null)
      return
    }

    if (savedUsage || savedOuting) {
      setFormMessage({
        type: 'error',
        text: `${formatCalendarDate(date)}에는 이미 ${savedUsage ? '휴가가' : '외출이'} 등록되어 있습니다. 다른 날짜를 선택하세요.`,
      })
      return
    }

    setFormMessage(null)
    if (interactionMode === 'choose') {
      setActiveDate(date)
      return
    }

    if (interactionMode === 'outing' || !startDate || leaveGrants.length === 0) {
      setStartDate(date)
      setEndDate(null)
      setSelectedLeaveGrantId('')
      return
    }

    const range = orderCalendarRange(startDate, date)
    setStartDate(range.startDate)
    setEndDate(range.endDate)
  }

  async function saveOuting() {
    if (!startDate) return

    const validation = validateOuting(
      { date: startDate, reason: outingReason },
      outings,
      leaveUsages,
      editingOutingId ?? undefined,
    )

    if (!validation.valid) {
      setFormMessage({ type: 'error', text: validation.message })
      return
    }

    const now = new Date().toISOString()
    const outing: Outing = {
      id: editingOuting?.id ?? crypto.randomUUID(),
      date: startDate,
      reason: outingReason.trim(),
      canceled: editingOuting?.canceled ?? false,
      canceledAt: editingOuting?.canceledAt ?? null,
      createdAt: editingOuting?.createdAt ?? now,
      updatedAt: now,
    }

    const result = await dispatch({
      type: editingOuting ? 'outing/updated' : 'outing/added',
      payload: outing,
    })
    if (!result.ok) {
      setFormMessage({ type: 'error', text: result.message })
      return
    }
    clearRegistration()
    setInteractionMode('browse')
    setSelectedOutingId(outing.id)
    setEditingOutingId(null)
    setActiveDate(outing.date)
    setShowDetails(false)
    setVisibleMonth(getCalendarMonth(outing.date))
    setFormMessage({
      type: 'success',
      text: editingOuting
        ? '외출 일정이 수정되었습니다.'
        : '외출 일정이 저장되었습니다.',
    })
    focusPanel()
  }

  function editSelectedOuting() {
    if (!selectedOuting) return

    setEditingOutingId(selectedOuting.id)
    setSelectedOutingId(null)
    setStartDate(selectedOuting.date)
    setEndDate(null)
    setOutingReason(selectedOuting.reason)
    setFormMessage(null)
    focusPanel()
  }

  function stopEditingOuting() {
    setSelectedOutingId(editingOutingId)
    setEditingOutingId(null)
    clearRegistration()
    setShowDetails(false)
    focusPanel()
  }

  function closeOutingForm() {
    setActiveDate(startDate)
    clearRegistration()
    setInteractionMode('browse')
    focusPanel()
  }

  async function cancelSelectedOuting() {
    if (!selectedOuting) return

    if (!window.confirm('이 외출 일정을 취소할까요?')) return

    const result = await dispatch({
      type: 'outing/canceled',
      payload: { id: selectedOuting.id, canceledAt: new Date().toISOString() },
    })
    if (!result.ok) {
      setFormMessage({ type: 'error', text: result.message })
      return
    }
    setSelectedOutingId(null)
    setShowDetails(false)
    setFormMessage({ type: 'success', text: '외출 일정이 취소되었습니다.' })
  }

  async function saveLeaveRegistration() {
    if (savingRegistrationRef.current || !registration || !registrationPlan?.canSave) return

    const key = JSON.stringify(registration)
    const attempt = registrationAttempt.current?.key === key
      ? registrationAttempt.current
      : {
          key,
          action: {
            type: 'leaveUsage/registered' as const,
            requestId: crypto.randomUUID(),
            registration: {
              ...registration,
              allocations: registration.allocations.map((allocation) => ({
                ...allocation,
                id: crypto.randomUUID(),
              })),
            },
            createdAt: new Date().toISOString(),
          },
        }
    registrationAttempt.current = attempt
    savingRegistrationRef.current = true
    setIsSavingRegistration(true)
    setFormMessage(null)
    try {
      const result = await dispatch(attempt.action)
      if (!result.ok) {
        if (result.code !== 'NETWORK_ERROR') registrationAttempt.current = null
        setFormMessage({ type: 'error', text: result.message })
        return
      }
      showSavedLeaveUsage(attempt.action.registration.allocations[0].id, registration.startDate)
    } catch {
      setFormMessage({ type: 'error', text: '저장 결과를 확인하지 못했습니다. 다시 저장해주세요.' })
    } finally {
      savingRegistrationRef.current = false
      setIsSavingRegistration(false)
    }
  }

  async function saveLeaveUsage() {
    if (!editingLeaveUsage) return
    if (!startDate || !endDate) {
      setFormMessage({
        type: 'error',
        text: '시작일과 종료일을 모두 선택해주세요.',
      })
      return
    }

    if (endDate < startDate) {
      setFormMessage({
        type: 'error',
        text: '종료일은 시작일보다 빠를 수 없습니다.',
      })
      return
    }

    const validation = validateLeaveUsage(
      { leaveGrantId: selectedLeaveGrantId, startDate, endDate },
      leaveGrants,
      leaveUsages,
      editingLeaveUsageId ?? undefined,
      outings,
    )

    if (!validation.valid) {
      setFormMessage({ type: 'error', text: validation.message })
      return
    }

    const now = new Date().toISOString()
    const leaveUsage: LeaveUsage = {
      ...editingLeaveUsage,
      leaveGrantId: selectedLeaveGrantId,
      startDate,
      endDate,
      updatedAt: now,
    }

    const result = await dispatch({
      type: 'leaveUsage/updated',
      payload: leaveUsage,
    })
    if (!result.ok) {
      setFormMessage({ type: 'error', text: result.message })
      return
    }
    showSavedLeaveUsage(leaveUsage.id, leaveUsage.startDate, true)
  }

  function showSavedLeaveUsage(id: string, savedStartDate: CalendarDate, edited = false) {
    clearRegistration()
    setInteractionMode('browse')
    setSelectedLeaveUsageId(id)
    setSearchParams({ usage: id }, { replace: true })
    setEditingLeaveUsageId(null)
    setActiveDate(savedStartDate)
    setShowDetails(false)
    setVisibleMonth(getCalendarMonth(savedStartDate))
    setFormMessage({
      type: 'success',
      text: edited ? '휴가 사용 일정이 수정되었습니다.' : '휴가 사용 일정이 저장되었습니다.',
    })
    focusPanel()
  }

  function editSelectedLeaveUsage() {
    if (!selectedLeaveUsage) return

    setStartDate(selectedLeaveUsage.startDate)
    setEndDate(selectedLeaveUsage.endDate)
    setSelectedLeaveGrantId(selectedLeaveUsage.leaveGrantId)
    setEditingLeaveUsageId(selectedLeaveUsage.id)
    setSelectedLeaveUsageId(null)
    setSearchParams({}, { replace: true })
    setFormMessage(null)
    focusPanel()
  }

  function stopEditingLeaveUsage() {
    setSelectedLeaveUsageId(editingLeaveUsageId)
    if (editingLeaveUsageId) {
      setSearchParams({ usage: editingLeaveUsageId }, { replace: true })
    }
    setEditingLeaveUsageId(null)
    clearRegistration()
    setShowDetails(false)
    focusPanel()
  }

  function resetLeaveUsageSelection() {
    clearRegistration()
    setActiveDate(null)
    setSearchParams({}, { replace: true })
  }

  async function cancelSelectedLeaveUsage() {
    if (!selectedLeaveUsage) return

    const shouldCancel = window.confirm(
      '이 휴가 일정을 취소할까요? 취소하면 사용 가능 일수가 복구됩니다.',
    )

    if (!shouldCancel) return

    const result = await dispatch({
      type: 'leaveUsage/canceled',
      payload: { id: selectedLeaveUsage.id, canceledAt: new Date().toISOString() },
    })
    if (!result.ok) {
      setFormMessage({ type: 'error', text: result.message })
      return
    }
    setSelectedLeaveUsageId(null)
    setShowDetails(false)
    setSearchParams({}, { replace: true })
    setFormMessage({ type: 'success', text: '휴가 사용 일정이 취소되었습니다.' })
  }

  function toggleDetails() {
    setShowDetails(!showDetails)
    setFormMessage(null)
    focusPanel()
  }

  const calendarDays = createCalendarDayItems({
    monthGrid,
    today,
    startDate,
    endDate,
    leaveGrants,
    leaveUsages,
    outings,
    schedules: continuousSchedules,
  })

  let panelTitle = '선택한 일정'
  if (editingLeaveUsageId) panelTitle = '휴가 일정 수정'
  else if (editingOutingId) panelTitle = '외출 일정 수정'
  else if (interactionMode === 'choose') panelTitle = '등록할 일정 종류'
  else if (interactionMode === 'outing') panelTitle = startDate ? '외출 등록' : '외출 날짜 선택'
  else if (interactionMode === 'leave') {
    if (leaveGrants.length === 0) panelTitle = '먼저 보유 휴가를 추가하세요'
    else if (endDate) panelTitle = isLeaveFormOpen ? '③ 보유 휴가 선택' : '③ 선택 기간 확인'
    else panelTitle = startDate ? '② 종료일 선택' : '① 시작일 선택'
  } else if (selectedLeaveUsage) panelTitle = '등록된 휴가 일정'
  else if (selectedOuting) panelTitle = '등록된 외출 일정'

  const leaveReturnTo = startDate ? `/calendar?start=${startDate}` : '/calendar?register=leave'
  const isReviewingSchedule = !isRegistering && !isEditing && Boolean(selectedLeaveUsage || selectedOuting)

  return (
    <div className="calendar-page relative flex min-h-0 flex-1 flex-col">
      <div className="calendar-scroll-content min-h-0 flex-1 overflow-y-auto px-5 pt-8 pb-4">
        <h1 className="flex min-h-11 items-center text-2xl font-bold tracking-tight text-slate-950">달력</h1>

        <section aria-label="월간 달력" className="mt-2 -mx-1 rounded-2xl border border-slate-200 bg-white px-2 py-2">
          <CalendarMonthHeader
            onMonthJump={setVisibleMonth}
            onNextMonth={() => setVisibleMonth((month) => moveCalendarMonth(month, 1))}
            onPreviousMonth={() => setVisibleMonth((month) => moveCalendarMonth(month, -1))}
            onToday={() => setVisibleMonth(getCalendarMonth(today))}
            visibleMonth={visibleMonth}
          />
          <CalendarGrid
            activeDate={interactionMode === 'browse' || interactionMode === 'choose' ? activeDate : null}
            days={calendarDays}
            disabled={!canChooseDate}
            onSelectDate={selectDate}
          />
        </section>

        <section
          aria-labelledby="calendar-schedule-title"
          className="mt-3 rounded-xl bg-slate-50 px-3 py-3"
          id="calendar-schedule"
          ref={panelRef}
          tabIndex={-1}
        >
          <div aria-live="polite">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-brand-700" id="calendar-schedule-title">{panelTitle}</h2>
              {isRegistering && !isEditing && (
                <button
                  aria-controls="calendar-schedule"
                  aria-expanded="true"
                  className={`${textButton} disabled:opacity-60`}
                  disabled={isSavingRegistration}
                  onClick={toggleRegistration}
                  type="button"
                >
                  등록 닫기
                </button>
              )}
            </div>
            {isReviewingSchedule && !showDetails && selectedLeaveUsage && selectedUsageGrant && (
              <>
                <p className="mt-1 font-semibold text-slate-900">
                  {getLeaveTypeLabel(selectedUsageGrant.type)} · {getInclusiveDayCount(selectedLeaveUsage.startDate, selectedLeaveUsage.endDate)}일
                </p>
                <p className="mt-1 text-sm text-slate-600">
                  {formatPeriod(selectedLeaveUsage.startDate, selectedLeaveUsage.endDate)}
                </p>
              </>
            )}
            {isReviewingSchedule && !showDetails && selectedOuting && (
              <>
                <p className="mt-1 line-clamp-2 break-words font-semibold text-slate-900">{selectedOuting.reason}</p>
                <p className="mt-1 text-sm text-slate-600">{formatCalendarDate(selectedOuting.date)}</p>
              </>
            )}
            {!isEditing && interactionMode === 'browse' && !isReviewingSchedule && (
              <p className="mt-1 text-sm text-slate-600">
                {activeDate ? `${formatCalendarDate(activeDate)}에는 등록된 일정이 없습니다.` : '날짜를 누르면 등록된 일정을 볼 수 있어요.'}
              </p>
            )}
            {interactionMode === 'choose' && activeDate && (
              <p className="mt-1 text-sm text-slate-600">{formatCalendarDate(activeDate)}</p>
            )}
            {interactionMode === 'leave' && leaveGrants.length === 0 && (
              <p className="mt-1 text-sm text-slate-600">
                {startDate ? `보유 휴가를 추가하면 ${formatCalendarDate(startDate)}부터 이어서 등록할 수 있어요.` : '보유 휴가를 추가하거나 달력에서 시작일을 먼저 고르세요.'}
              </p>
            )}
            {interactionMode === 'leave' && leaveGrants.length > 0 && !endDate && (
              <p className="mt-1 text-sm text-slate-600">
                {startDate ? `시작일 ${formatCalendarDate(startDate)}. 하루 휴가라면 같은 날을 다시 누르세요.` : '달력에서 휴가를 시작할 날짜를 누르세요.'}
              </p>
            )}
            {interactionMode === 'leave' && startDate && endDate && !isLeaveFormOpen && (
              <p className="mt-1 text-sm text-slate-700">
                {formatPeriod(startDate, endDate)} · 주말과 공휴일을 포함해 총 <strong>{getInclusiveDayCount(startDate, endDate)}일</strong>이에요.
              </p>
            )}
            {interactionMode === 'outing' && !startDate && (
              <p className="mt-1 text-sm text-slate-600">외출은 하루만 선택합니다.</p>
            )}
          </div>

          {isReviewingSchedule && !showDetails && (
            <div className="mt-1 flex flex-wrap gap-x-1">
              <button className={textButton} onClick={toggleDetails} type="button">상세 보기</button>
              <button
                className={textButton}
                onClick={selectedOuting ? editSelectedOuting : editSelectedLeaveUsage}
                type="button"
              >
                {selectedOuting ? '외출 수정' : '일정 수정'}
              </button>
            </div>
          )}
          {isReviewingSchedule && showDetails && selectedOuting && (
            <OutingDetailCard
              onCancel={cancelSelectedOuting}
              onClose={toggleDetails}
              onEdit={editSelectedOuting}
              outing={selectedOuting}
            />
          )}
          {isReviewingSchedule && showDetails && selectedLeaveUsage && selectedUsageGrant && (
            <LeaveUsageDetailCard
              grant={selectedUsageGrant}
              leaveGrants={leaveGrants}
              onCancel={cancelSelectedLeaveUsage}
              onClose={toggleDetails}
              onEdit={editSelectedLeaveUsage}
              schedule={selectedContinuousSchedule}
              today={today}
              usage={selectedLeaveUsage}
            />
          )}

          {interactionMode === 'choose' && (
            <div aria-label="등록할 일정 종류" className="mt-2 grid grid-cols-2 gap-2" role="group">
              <button className={primaryButton} onClick={() => chooseRegistrationType('leave')} type="button">휴가</button>
              <button className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700" onClick={() => chooseRegistrationType('outing')} type="button">외출</button>
            </div>
          )}
          {interactionMode === 'leave' && leaveGrants.length === 0 && (
            <Link
              className={`${textButton} mt-1 inline-flex items-center`}
              to={`/leave/new?returnTo=${encodeURIComponent(leaveReturnTo)}`}
            >
              보유 휴가 추가
            </Link>
          )}
          {interactionMode === 'leave' && leaveGrants.length > 0 && startDate && !isLeaveFormOpen && (
            <div className="mt-2">
              {endDate ? (
                <LeaveRegistrationActions
                  disabled={Boolean(rangeError)}
                  label="휴가 선택하기"
                  onAction={() => {
                    setIsLeaveFormOpen(true)
                    setFormMessage(null)
                    focusPanel()
                  }}
                  onReset={resetLeaveUsageSelection}
                />
              ) : (
                <button className={textButton} onClick={resetLeaveUsageSelection} type="button">
                  선택 취소
                </button>
              )}
            </div>
          )}
          {registration && registrationPlan && (
            <LeaveUsageCreateForm
              errorMessage={formMessage?.type === 'error' ? formMessage.text : undefined}
              grants={leaveGrants}
              isSaving={isSavingRegistration}
              leaveReturnTo={leaveReturnTo}
              onChange={(nextAllocations) => {
                setAllocations(nextAllocations)
                setFormMessage(null)
              }}
              onReset={resetLeaveUsageSelection}
              onSave={saveLeaveRegistration}
              plan={registrationPlan}
              registration={registration}
            />
          )}
          {editingLeaveUsage && (
            <LeaveUsageEditForm
              endDate={endDate}
              errorMessage={formMessage?.type === 'error' ? formMessage.text : undefined}
              grantId={selectedLeaveGrantId}
              grantOptions={availableLeaveGrantOptions}
              onCancel={stopEditingLeaveUsage}
              onEndDateChange={(date) => {
                setEndDate(date)
                setFormMessage(null)
              }}
              onGrantChange={(grantId) => {
                setSelectedLeaveGrantId(grantId)
                setFormMessage(null)
              }}
              onSave={saveLeaveUsage}
              onStartDateChange={(date) => {
                setStartDate(date)
                setFormMessage(null)
              }}
              startDate={startDate}
            />
          )}
          {isOutingFormVisible && startDate && (
            <OutingFormPanel
              date={startDate}
              errorMessage={formMessage?.type === 'error' ? formMessage.text : undefined}
              isEditing={Boolean(editingOuting)}
              onCancel={editingOuting ? stopEditingOuting : closeOutingForm}
              onDateChange={(date) => {
                setStartDate(date)
                setFormMessage(null)
              }}
              onReasonChange={(reason) => {
                setOutingReason(reason)
                setFormMessage(null)
              }}
              onSave={saveOuting}
              reason={outingReason}
            />
          )}
          {canChooseDate && !isOutingFormVisible && (formMessage?.type === 'error' || rangeError) && (
            <p className="mt-2 text-sm font-medium text-red-600" role="alert">
              {formMessage?.type === 'error' ? formMessage.text : rangeError}
            </p>
          )}
          {formMessage?.type === 'success' && (
            <p className="mt-2 text-sm font-semibold text-emerald-700" role="status">{formMessage.text}</p>
          )}
        </section>

        <CalendarLegend hasOuting={legend.hasOuting} items={legend.items} />
      </div>

      {!isRegistering && !isEditing && (
        <button
          aria-controls="calendar-schedule"
          aria-expanded="false"
          className="calendar-registration-fab inline-flex items-center gap-2 rounded-full bg-brand-600 px-4 text-sm font-semibold text-white shadow-md transition-colors hover:bg-brand-700 active:bg-brand-700"
          onClick={toggleRegistration}
          ref={registrationButtonRef}
          type="button"
        >
          <svg aria-hidden="true" className="size-5 fill-none stroke-current stroke-2" viewBox="0 0 24 24">
            <path d="M12 5v14M5 12h14" strokeLinecap="round" />
          </svg>
          일정 등록
        </button>
      )}
    </div>
  )
}
