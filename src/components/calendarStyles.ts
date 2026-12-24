import type { LeaveType } from '../domain/leave'

export const LEAVE_TYPE_BACKGROUND_STYLES: Record<LeaveType, string> = {
  annual: 'bg-blue-600',
  reward: 'bg-red-600',
  consolation: 'bg-amber-300',
  official: 'bg-violet-600',
  petition: 'bg-slate-950',
  performance: 'bg-green-600',
  other: 'bg-slate-600',
}

export const LEAVE_TYPE_STYLES: Record<LeaveType, string> = {
  annual: `${LEAVE_TYPE_BACKGROUND_STYLES.annual} text-white`,
  reward: `${LEAVE_TYPE_BACKGROUND_STYLES.reward} text-white`,
  consolation: `calendar-consolation ${LEAVE_TYPE_BACKGROUND_STYLES.consolation}`,
  official: `${LEAVE_TYPE_BACKGROUND_STYLES.official} text-white`,
  petition: `${LEAVE_TYPE_BACKGROUND_STYLES.petition} text-white`,
  performance: `${LEAVE_TYPE_BACKGROUND_STYLES.performance} text-white`,
  other: `${LEAVE_TYPE_BACKGROUND_STYLES.other} text-white`,
}

export const CALENDAR_LEAVE_TYPE_STYLES: Record<LeaveType, string> = {
  ...LEAVE_TYPE_STYLES,
  performance: `${LEAVE_TYPE_BACKGROUND_STYLES.performance} text-black`,
}

export const LEAVE_TYPE_HEATMAP_STYLES: Record<LeaveType, string> = {
  ...LEAVE_TYPE_BACKGROUND_STYLES,
  consolation: 'bg-amber-400',
}
