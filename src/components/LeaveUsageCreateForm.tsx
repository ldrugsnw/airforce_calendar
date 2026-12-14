import { Link } from 'react-router'
import { formatCalendarDate } from '../domain/calendarDate'
import { getLeaveTypeLabel, type LeaveGrant } from '../domain/leave'
import {
  type LeaveAllocation,
  type LeaveRegistration,
  type planLeaveRegistration,
} from '../domain/leaveUsage'
import { LeaveGrantSelect } from './LeaveGrantSelect'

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
          <ol aria-label="휴가 배정 순서">
            {allocations.map((allocation, index) => {
              const { id, leaveGrantId, days } = allocation
              const range = plan.segments[index].range
              const label = index === 0 ? '사용할 보유 휴가' : `${index + 1}번째 보유 휴가`
              return (
                <li className="border-b border-slate-200 py-2 first:pt-0 last:border-b-0 last:pb-0" key={id}>
                  <LeaveGrantSelect
                    allowClear={false}
                    compact
                    id={`leave-grant-${id}`}
                    label={label}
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
                    <p className="mt-1 text-sm tabular-nums text-slate-700">
                      {range.startDate}{range.endDate !== range.startDate && ` ~ ${range.endDate}`}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-x-2">
                    {plan.totalDays > 1 && (
                      <label className="flex items-center gap-1 text-sm font-medium text-slate-700">
                        배정
                        <input
                          aria-label={`${index + 1}번째 배정 일수`}
                          className="h-11 w-17 rounded-lg border border-slate-300 bg-white px-2 text-base tabular-nums text-slate-900"
                          inputMode="numeric"
                          min={1}
                          onChange={(event) => changeAllocation(id, { days: event.currentTarget.valueAsNumber || 0 })}
                          step={1}
                          type="number"
                          value={days || ''}
                        />
                        일
                      </label>
                    )}
                    <div className="ml-auto flex flex-wrap justify-end">
                      {allocations.length > 1 && (
                        <>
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
                        </>
                      )}
                      <button
                        aria-label={`${index + 1}번째 배정 삭제`}
                        className={rowButton}
                        onClick={() => onChange(allocations.filter((row) => row.id !== id))}
                        type="button"
                      >
                        삭제
                      </button>
                    </div>
                  </div>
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
        <div className="flex flex-wrap items-center gap-2">
          <button
            className="min-h-11 flex-1 rounded-xl bg-brand-600 px-3 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
            disabled={!plan.canSave || isSaving}
            onClick={onSave}
            type="button"
          >
            {isSaving ? '저장 중…' : '휴가 일정 저장'}
          </button>
          <button className={rowButton} onClick={onReset} type="button">기간 다시 선택</button>
        </div>
      </fieldset>
    </div>
  )
}
