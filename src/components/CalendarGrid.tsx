import {
  CalendarDayButton,
  type CalendarDayItem,
} from './CalendarDayButton'
import type { CalendarDate } from '../domain/calendarDate'

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토']

type CalendarGridProps = {
  activeDate: CalendarDate | null
  days: Array<CalendarDayItem | null>
  disabled: boolean
  onSelectDate: (date: CalendarDate) => void
}

export function CalendarGrid({
  activeDate,
  days,
  disabled,
  onSelectDate,
}: CalendarGridProps) {
  let visibleDayCount = days.length
  while (visibleDayCount >= 7 && days.slice(visibleDayCount - 7, visibleDayCount).every((day) => day === null)) {
    visibleDayCount -= 7
  }

  return (
    <>
      <div className="mt-2 grid grid-cols-7 text-center text-xs font-semibold text-slate-600">
        {WEEKDAYS.map((weekday, index) => (
          <div
            className={
              index === 0
                ? 'text-red-700'
                : index === 6
                  ? 'text-blue-700'
                  : ''
            }
            key={weekday}
          >
            {weekday}
          </div>
        ))}
      </div>

      <div className="mt-2 grid grid-cols-7 gap-y-1">
        {days.slice(0, visibleDayCount).map((day, index) =>
          day ? (
            <CalendarDayButton
              {...day}
              disabled={disabled}
              isActive={day.date === activeDate}
              key={day.date}
              onSelect={onSelectDate}
            />
          ) : (
            <div
              aria-hidden="true"
              className="h-10"
              key={`empty-${index}`}
            />
          ),
        )}
      </div>
    </>
  )
}
