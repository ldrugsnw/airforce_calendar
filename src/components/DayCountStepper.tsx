import type { ReactNode } from 'react'

type DayCountStepperProps = {
  children: ReactNode
  label: string
  onStep: (delta: -1 | 1) => void
  decreaseDisabled?: boolean
}

const stepButton = 'min-h-11 rounded-xl border border-slate-300 bg-white text-xl font-bold text-slate-700 disabled:opacity-40'

export function DayCountStepper({ children, label, onStep, decreaseDisabled }: DayCountStepperProps) {
  return (
    <div className="grid grid-cols-[3.5rem_minmax(0,1fr)_3.5rem] gap-2">
      <button
        aria-label={`${label} 1일 줄이기`}
        className={stepButton}
        disabled={decreaseDisabled}
        onClick={() => onStep(-1)}
        type="button"
      >
        −
      </button>
      {children}
      <button
        aria-label={`${label} 1일 늘리기`}
        className={stepButton}
        onClick={() => onStep(1)}
        type="button"
      >
        +
      </button>
    </div>
  )
}
