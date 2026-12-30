import type { ReactNode } from 'react'

export function ServiceIntroductionHero({ children, variant }: {
  children: ReactNode
  variant: 'login' | 'local'
}) {
  const isLogin = variant === 'login'

  return (
    <main className={`relative isolate min-h-dvh overflow-x-clip bg-slate-950 text-white ${isLogin
      ? 'service-login-hero'
      : 'px-5 pb-[calc(1.5rem_+_env(safe-area-inset-bottom,0px))] pt-[calc(1.5rem_+_env(safe-area-inset-top,0px))] sm:px-8 sm:pb-10 sm:pt-[calc(2.5rem_+_env(safe-area-inset-top,0px))]'
    }`}>
      <div className="pointer-events-none absolute -left-24 top-1/4 size-72 rounded-full bg-brand-600/20 blur-3xl" />
      <div className="pointer-events-none absolute -right-32 -top-24 size-80 rounded-full bg-blue-400/15 blur-3xl" />

      <div className={`onboarding-hero-layout relative mx-auto w-full ${isLogin
        ? ''
        : 'min-h-[calc(100dvh-3rem-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] max-w-6xl sm:min-h-[calc(100dvh-5rem-env(safe-area-inset-top,0px))]'
      }`}>
        <div className={`onboarding-hero-copy ${isLogin ? '' : 'self-start lg:self-center'}`}>
          {isLogin ? (
            <>
              <p className="text-sm font-semibold text-blue-200">공군 휴가 캘린더</p>
              <h1 className="service-login-title mt-3 font-bold text-white">
                공군 휴가,<br />{' '}받는 날부터 쓰는 날까지
              </h1>
              <p className="mt-3 text-sm leading-relaxed break-keep text-slate-300 sm:text-base">
                보유 휴가를 기록하고 쓸 날짜를 계획하세요.
              </p>
            </>
          ) : (
            <>
              <p className="mb-5 inline-flex items-center gap-2 text-sm font-medium text-blue-200">
                <span aria-hidden="true" className="size-1.5 rounded-full bg-blue-400" />
                1/3 · 시작
              </p>
              <h1 className="max-w-xl text-balance text-[2rem] font-bold leading-[1.22] tracking-tight text-white sm:text-5xl sm:leading-[1.15]">
                공군 휴가, 받는 날부터 쓰는 날까지
              </h1>
              <p className="mt-4 max-w-lg text-base leading-7 text-slate-300 sm:mt-5 sm:text-lg sm:leading-8">
                보유 휴가를 기록하고 전역 전까지 사용할 날짜를 한눈에 계획해보세요.
              </p>
            </>
          )}
        </div>

        <div aria-hidden="true" className={`onboarding-hero-visual relative mx-auto w-full ${isLogin
          ? ''
          : 'h-64 max-w-sm sm:h-72 lg:h-[25rem] lg:max-w-lg'
        }`}>
          <div className="absolute inset-x-5 bottom-3 top-5 rotate-[-4deg] rounded-[2rem] border border-white/10 bg-white/[0.07] p-4 shadow-2xl shadow-blue-950/40 backdrop-blur-sm sm:inset-x-8 sm:p-5 lg:inset-x-10 lg:bottom-10 lg:top-10">
            <div className="flex items-center gap-2 border-b border-white/10 pb-3">
              <span className="size-2 rounded-full bg-red-400/80" />
              <span className="size-2 rounded-full bg-amber-300/80" />
              <span className="size-2 rounded-full bg-green-400/80" />
              <span className="ml-auto h-2 w-16 rounded-full bg-white/10" />
            </div>
            <div className="mt-4 grid grid-cols-7 gap-2 sm:gap-2.5">
              {Array.from({ length: 28 }, (_, index) => (
                <span
                  className={`aspect-square rounded-md ${[8, 15, 18, 23].includes(index) ? 'bg-blue-400/25 ring-1 ring-inset ring-blue-300/20' : 'bg-white/[0.06]'}`}
                  key={index}
                />
              ))}
            </div>
          </div>

          <div className="onboarding-float absolute right-0 top-1 flex min-w-28 items-center gap-2.5 rounded-2xl bg-blue-500 px-4 py-3 font-bold text-white shadow-xl shadow-blue-950/40 sm:right-2 sm:top-3">
            <span className="size-3 rounded bg-white/35" />
            연가
          </div>
          <div className="onboarding-float onboarding-float-delay-1 absolute left-0 top-[43%] flex min-w-28 items-center gap-2.5 rounded-2xl bg-green-500 px-4 py-3 font-bold text-white shadow-xl shadow-green-950/30 sm:left-1">
            <span className="size-3 rounded bg-white/35" />
            성과제
          </div>
          <div className="onboarding-float onboarding-float-delay-2 absolute bottom-1 right-4 flex min-w-32 items-center gap-2.5 rounded-2xl bg-red-500 px-4 py-3 font-bold text-white shadow-xl shadow-red-950/30 sm:bottom-3 sm:right-7 lg:bottom-8">
            <span className="size-3 rounded bg-white/35" />
            포상 휴가
          </div>
        </div>

        <div className={`onboarding-hero-actions w-full ${isLogin ? '' : 'justify-self-center self-start sm:max-w-sm lg:self-center'}`}>
          {children}
        </div>
      </div>
    </main>
  )
}
