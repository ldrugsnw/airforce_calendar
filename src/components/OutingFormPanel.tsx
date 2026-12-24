import {
  formatCalendarDate,
  MAX_CALENDAR_DATE,
  MIN_CALENDAR_DATE,
  type CalendarDate,
} from '../domain/calendarDate'
import { MAX_OUTING_REASON_LENGTH } from '../domain/outing'

type OutingFormPanelProps = {
  date: CalendarDate
  isEditing: boolean
  reason: string
  errorMessage?: string
  onDateChange: (date: CalendarDate) => void
  onReasonChange: (reason: string) => void
  onSave: () => void
  onCancel: () => void
}

export function OutingFormPanel({
  date,
  isEditing,
  reason,
  errorMessage,
  onDateChange,
  onReasonChange,
  onSave,
  onCancel,
}: OutingFormPanelProps) {
  return (
    <div className="mt-2">
      {!isEditing && <p className="font-semibold text-slate-900">{formatCalendarDate(date)}</p>}
      {isEditing && (
        <label
          className="block text-sm font-semibold text-slate-800"
          htmlFor="outing-date"
        >
          외출 날짜
          <input
            className="calendar-date-input calendar-date-input-centered mt-2 h-14 w-full rounded-2xl border border-slate-300 bg-white px-4 text-base font-normal text-slate-900 outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100"
            id="outing-date"
            max={MAX_CALENDAR_DATE}
            min={MIN_CALENDAR_DATE}
            onChange={(event) => {
              if (event.target.value) {
                onDateChange(event.target.value as CalendarDate)
              }
            }}
            type="date"
            value={date}
          />
        </label>
      )}
      <label
        className="block text-sm font-semibold text-slate-800"
        htmlFor="outing-reason"
      >
        외출 사유
        <input
          className={`${isEditing ? 'mt-4' : 'mt-2'} h-14 w-full rounded-2xl border border-slate-300 bg-white px-4 text-base font-normal text-slate-900 outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100`}
          id="outing-reason"
          maxLength={MAX_OUTING_REASON_LENGTH}
          onChange={(event) => onReasonChange(event.target.value)}
          placeholder="예: 개인 용무"
          type="text"
          value={reason}
        />
      </label>
      {errorMessage && (
        <p className="mt-2 text-sm font-medium text-red-600" role="alert">
          {errorMessage}
        </p>
      )}
      <div className="mt-4 grid grid-cols-2 gap-2">
        <button
          className="min-h-12 rounded-2xl bg-orange-700 px-4 text-sm font-semibold text-white shadow-sm"
          onClick={onSave}
          type="button"
        >
          {isEditing ? '변경사항 저장' : '외출 저장'}
        </button>
        <button
          className="min-h-12 rounded-2xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700"
          onClick={onCancel}
          type="button"
        >
          {isEditing ? '수정 취소' : '등록 취소'}
        </button>
      </div>
    </div>
  )
}
