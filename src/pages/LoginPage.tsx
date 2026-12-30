import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../auth/authContext'
import { ServiceIntroductionHero } from '../components/ServiceIntroductionHero'

function getOAuthCallbackMessage() {
  const query = new URLSearchParams(window.location.search)
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''))
  const error = query.get('error') ?? hash.get('error')
  const errorCode = query.get('error_code') ?? hash.get('error_code')

  if (!error && !errorCode) return null
  if (error === 'access_denied' || errorCode === 'access_denied') {
    return 'Google 로그인이 취소되었습니다. 다시 시도할 수 있습니다.'
  }
  return 'Google 로그인 중 문제가 발생했습니다. 잠시 후 다시 시도해주세요.'
}

export function LoginPage() {
  const { signInWithGoogle } = useAuth()
  const [message, setMessage] = useState<string | null>(getOAuthCallbackMessage)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const submitting = useRef(false)

  useEffect(() => {
    function restoreLoginButton(event: PageTransitionEvent) {
      if (!event.persisted) return
      submitting.current = false
      setIsSubmitting(false)
    }

    window.addEventListener('pageshow', restoreLoginButton)
    return () => window.removeEventListener('pageshow', restoreLoginButton)
  }, [])

  async function startGoogleLogin() {
    if (submitting.current) return
    submitting.current = true
    setIsSubmitting(true)
    setMessage(null)
    const result = await signInWithGoogle()
    if (!result.ok) {
      submitting.current = false
      setIsSubmitting(false)
      setMessage(result.message ?? '요청을 처리하지 못했습니다.')
    }
  }

  return (
    <ServiceIntroductionHero variant="login">
      <button
        className="service-login-button flex min-h-14 w-full items-center justify-center gap-3 rounded-2xl px-5 py-3 text-base font-semibold shadow-lg shadow-blue-950/30 motion-safe:transition-colors"
        aria-busy={isSubmitting}
        disabled={isSubmitting}
        onClick={() => void startGoogleLogin()}
        type="button"
      >
        <span aria-hidden="true" className="service-login-mark font-bold">G</span>
        {isSubmitting ? 'Google로 이동 중…' : 'Google 계정으로 시작하기'}
      </button>
      {message && (
        <p className="service-login-status mt-3 rounded-xl border px-4 py-3 text-sm leading-relaxed break-keep" role="status">
          {message}
        </p>
      )}
    </ServiceIntroductionHero>
  )
}
