import { Link } from 'react-router'
import { formatCalendarDate } from '../domain/calendarDate'
import { getLeaveTypeLabel, type LeaveGrant } from '../domain/leave'
import {
  type LeaveAllocation,
  type LeaveRegistration,
  type planLeaveRegistration,
} from '../domain/leaveUsage'
import { LeaveGrantSelect } from './LeaveGrantSelect'
import { DayCountStepper } from './DayCountStepper'
import { LeaveRegistrationActions } from './LeaveRegistrationActions'

type LeaveUsageCreateFormProps = {
  registration: LeaveRegistration
  grants: LeaveGrant[]
  plan: ReturnType<typeof planLeaveRegistration>
  leaveReturnTo: string
  errorMessage?: string
  isSaving: boolean
  onChange: (allocations: LeaveAllocation[]) => void
  onSave: () => void
  onReset: () => void
}

const rowButton = 'min-h-11 rounded-lg px-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40'

export function LeaveUsageCreateForm({
  registration: { startDate, endDate, allocations },
  grants,
  plan,
  leaveReturnTo,
  errorMessage,
  isSaving,
  onChange,
  onSave,
  onReset,
}: LeaveUsageCreateFormProps) {
  function remainingForGrant(grantId: string) {
    return (plan.availableByGrant.get(grantId) ?? 0) - (plan.assignedByGrant.get(grantId) ?? 0)
  }

  function grantOptions(current?: LeaveAllocation) {
    const options = grants.map((grant) => {
      const remaining = remainingForGrant(grant.id)
      return {
        id: grant.id,
        label: `${getLeaveTypeLabel(grant.type)} · 잔여 ${Math.max(0, remaining)}일${grant.reason ? ` · ${grant.reason}` : ''}`,
        disabled: remaining <= 0 && current?.leaveGrantId !== grant.id,
      }
    })
    if (current && !grants.some((grant) => grant.id === current.leaveGrantId)) {
      options.push({ id: current.leaveGrantId, label: '삭제된 보유 휴가', disabled: false })
    }
    return options
  }

  function addAllocation(leaveGrantId: string) {
    const days = Math.min(plan.unassignedDays, remainingForGrant(leaveGrantId))
    if (days > 0) {
      const id = crypto.randomUUID()
      onChange([...allocations, { id, leaveGrantId, days }])
      requestAnimationFrame(() => document.getElementById(`leave-grant-${id}`)?.focus())
    }
  }

  function changeAllocation(id: string, change: Partial<Pick<LeaveAllocation, 'leaveGrantId' | 'days'>>) {
    onChange(allocations.map((allocation) => allocation.id === id ? { ...allocation, ...change } : allocation))
  }

  function moveAllocation(index: number, offset: -1 | 1) {
    const next = [...allocations]
    const target = index + offset
    next[index] = allocations[target]
    next[target] = allocations[index]
    onChange(next)
  }

  const message = errorMessage ?? plan.errorMessage
  return (
    <div className="mt-2">
      <p className="flex flex-wrap gap-x-1.5 font-semibold text-slate-900">
        <span>{formatCalendarDate(startDate)}</span>
        {endDate !== startDate && <span>~ {formatCalendarDate(endDate)}</span>}
      </p>
      <p aria-live="polite" className="mt-1 text-sm font-medium tabular-nums text-slate-700">
        총 {plan.totalDays}일 · {plan.unassignedDays < 0
          ? `${-plan.unassignedDays}일 초과 배정`
          : `미배정 ${plan.unassignedDays}일`}
      </p>

      <fieldset className="mt-3 min-w-0 space-y-3" disabled={isSaving}>
        {allocations.length > 0 && (
          <ol aria-label="휴가 배정 순서" className="space-y-3">
            {allocations.map((allocation, index) => {
              const { id, leaveGrantId, days } = allocation
              const range = plan.segments[index].range
              const label = index === 0 ? '사용할 보유 휴가' : `${index + 1}번째 보유 휴가`
              const daysLabel = `${index + 1}번째 배정 일수`
              const daysInputId = `leave-days-${id}`
              const updateDays = (nextDays: number) => changeAllocation(id, { days: nextDays })
              return (
                <li className="min-w-0 rounded-xl border border-slate-200 bg-white px-3 pt-1 pb-3" key={id}>
                  <LeaveGrantSelect
                    allowClear={false}
                    compact
                    id={`leave-grant-${id}`}
                    label={label}
                    labelAction={(
                      <button
                        aria-label={`${index + 1}번째 배정 삭제`}
                        className={rowButton}
                        onClick={() => onChange(allocations.filter((row) => row.id !== id))}
                        type="button"
                      >
                        삭제
                      </button>
                    )}
                    onChange={(grantId) => {
                      if (grantId === leaveGrantId) return
                      changeAllocation(id, {
                        leaveGrantId: grantId,
                        days: Math.min(Math.max(days, 1), remainingForGrant(grantId)),
                      })
                    }}
                    options={grantOptions(allocation)}
                    value={leaveGrantId}
                  />
                  {range && (
                    <p className="mt-3 flex items-start gap-2 rounded-lg bg-slate-50 px-2 py-2 text-sm font-medium tabular-nums text-slate-700">
                      <svg aria-hidden="true" className="mt-0.5 size-4 shrink-0 fill-none stroke-current" viewBox="0 0 24 24" strokeWidth="1.75">
                        <rect x="3" y="5" width="18" height="16" rx="2" />
                        <path d="M8 3v4m8-4v4M3 10h18" strokeLinecap="round" />
                      </svg>
                      <span className="flex min-w-0 flex-wrap gap-x-1">
                        <time dateTime={range.startDate}>{formatCalendarDate(range.startDate)}</time>
                        {range.endDate !== range.startDate && (
                          <span>~ <time dateTime={range.endDate}>{formatCalendarDate(range.endDate)}</time></span>
                        )}
                      </span>
                    </p>
                  )}
                  {plan.totalDays > 1 && (
                    <div className="mt-3">
                      <label className="mb-2 block text-sm font-semibold text-slate-800" htmlFor={daysInputId}>배정 일수</label>
                      <DayCountStepper
                        decreaseDisabled={days <= 1}
                        label={daysLabel}
                        onStep={(delta) => updateDays(Math.max(1, Math.trunc(days) + delta))}
                      >
                        <input
                          aria-label={daysLabel}
                          className="h-11 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-2 text-center text-base tabular-nums text-slate-900 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                          id={daysInputId}
                          inputMode="numeric"
                          min={1}
                          onChange={(event) => updateDays(event.currentTarget.valueAsNumber || 0)}
                          step={1}
                          type="number"
                          value={days || ''}
                        />
                      </DayCountStepper>
                    </div>
                  )}
                  {allocations.length > 1 && (
                    <div className="mt-1 flex flex-wrap justify-end gap-1">
                      <button
                        aria-label={`${index + 1}번째 배정 위로 이동`}
                        className={rowButton}
                        disabled={index === 0}
                        onClick={() => moveAllocation(index, -1)}
                        type="button"
                      >
                        위로
                      </button>
                      <button
                        aria-label={`${index + 1}번째 배정 아래로 이동`}
                        className={rowButton}
                        disabled={index === allocations.length - 1}
                        onClick={() => moveAllocation(index, 1)}
                        type="button"
                      >
                        아래로
                      </button>
                    </div>
                  )}
                </li>
              )
            })}
          </ol>
        )}

        {plan.unassignedDays > 0 && (
          <LeaveGrantSelect
            id="leave-grant"
            label={allocations.length === 0 ? '사용할 보유 휴가' : '휴가 배정 추가'}
            onChange={addAllocation}
            options={grantOptions()}
            value=""
          />
        )}
        {plan.unassignedDays > 0 && grantOptions().every((option) => option.disabled) && (
          <p className="text-sm text-slate-600">
            배정할 잔여 휴가가 없습니다.{' '}
            <Link className="font-semibold text-brand-700 underline" to={`/leave/new?returnTo=${encodeURIComponent(leaveReturnTo)}`}>
              보유 휴가 추가
            </Link>
          </p>
        )}
        {message && <p className="text-sm font-medium text-red-600" role="alert">{message}</p>}
        <LeaveRegistrationActions
          disabled={!plan.canSave || isSaving}
          label={isSaving ? '저장 중…' : '휴가 일정 저장'}
          onAction={onSave}
          onReset={onReset}
        />
      </fieldset>
    </div>
  )
}
