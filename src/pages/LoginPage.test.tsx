import { act, fireEvent, render, screen } from '@testing-library/react'
import { vi } from 'vitest'
import { AuthContext } from '../auth/authContext'
import { LoginPage } from './LoginPage'

describe('Google 로그인', () => {
  it('소개에서 Google OAuth를 한 번만 시작하고 브라우저 뒤로 돌아오면 다시 시작할 수 있다', async () => {
    let finish!: (result: { ok: boolean }) => void
    const signInWithGoogle = vi.fn()
      .mockImplementationOnce(() => new Promise((resolve) => { finish = resolve }))
      .mockResolvedValue({ ok: true })

    render(
      <AuthContext value={{
        status: 'unauthenticated',
        user: null,
        signInWithGoogle,
        signOut: vi.fn(),
      }}>
        <LoginPage />
      </AuthContext>,
    )

    expect(screen.getByRole('heading', { name: '공군 휴가, 받는 날부터 쓰는 날까지' })).toBeInTheDocument()
    expect(screen.getAllByRole('button')).toHaveLength(1)
    expect(screen.queryByText('1/3 · 시작')).not.toBeInTheDocument()
    const button = screen.getByRole('button', { name: 'Google 계정으로 시작하기' })
    fireEvent.click(button)
    fireEvent.click(button)

    expect(signInWithGoogle).toHaveBeenCalledOnce()
    expect(screen.getByRole('button', { name: 'Google로 이동 중…' })).toBeDisabled()
    await act(async () => finish({ ok: true }))
    expect(button).toBeDisabled()

    fireEvent(window, new PageTransitionEvent('pageshow', { persisted: true }))
    expect(screen.getByRole('button', { name: 'Google 계정으로 시작하기' })).toBeEnabled()
    await act(async () => { fireEvent.click(button) })
    expect(signInWithGoogle).toHaveBeenCalledTimes(2)
  })

  it('로그인 시작 오류를 안내하고 다시 시도할 수 있게 한다', async () => {
    const signInWithGoogle = vi.fn()
      .mockResolvedValueOnce({
        ok: false,
        message: 'Google 로그인을 시작하지 못했습니다. 잠시 후 다시 시도해주세요.',
      })
      .mockResolvedValue({ ok: true })

    render(
      <AuthContext value={{
        status: 'unauthenticated',
        user: null,
        signInWithGoogle,
        signOut: vi.fn(),
      }}>
        <LoginPage />
      </AuthContext>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Google 계정으로 시작하기' }))

    expect(await screen.findByRole('status')).toHaveTextContent('Google 로그인을 시작하지 못했습니다')
    const retry = screen.getByRole('button', { name: 'Google 계정으로 시작하기' })
    expect(retry).toBeEnabled()
    await act(async () => { fireEvent.click(retry) })
    expect(signInWithGoogle).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it.each([
    ['/?error=access_denied', 'Google 로그인이 취소되었습니다'],
    ['/#error_code=access_denied', 'Google 로그인이 취소되었습니다'],
    ['/?error=server_error', 'Google 로그인 중 문제가 발생했습니다'],
  ])('Google 콜백 %s의 상태를 안내하고 재시도를 허용한다', (url, message) => {
    window.history.replaceState({}, '', url)

    render(
      <AuthContext value={{
        status: 'unauthenticated',
        user: null,
        signInWithGoogle: vi.fn(),
        signOut: vi.fn(),
      }}>
        <LoginPage />
      </AuthContext>,
    )

    expect(screen.getByRole('status')).toHaveTextContent(message)
    expect(screen.getByRole('button', { name: 'Google 계정으로 시작하기' })).toBeEnabled()
    window.history.replaceState({}, '', '/')
  })
})
