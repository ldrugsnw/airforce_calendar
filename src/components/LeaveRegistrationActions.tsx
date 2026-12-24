type LeaveRegistrationActionsProps = {
  label: string
  disabled: boolean
  onAction: () => void
  onReset: () => void
}

const actionButton = 'min-h-12 min-w-0 rounded-xl px-2 py-2 text-sm font-semibold transition-colors'

export function LeaveRegistrationActions({ label, disabled, onAction, onReset }: LeaveRegistrationActionsProps) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <button
        className={`${actionButton} bg-brand-600 text-white hover:bg-brand-700 disabled:opacity-50`}
        disabled={disabled}
        onClick={onAction}
        type="button"
      >
        {label}
      </button>
      <button
        className={`${actionButton} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50`}
        onClick={onReset}
        type="button"
      >
        기간 다시 선택
      </button>
    </div>
  )
}
