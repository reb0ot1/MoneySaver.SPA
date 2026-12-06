// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import App from './App'

afterEach(() => { cleanup(); sessionStorage.clear() })

describe('application entry', () => {
  it('redirects an unauthenticated user from a private route to login', async () => {
    const client = new QueryClient()
    render(<QueryClientProvider client={client}><MemoryRouter initialEntries={['/transactions']}><App /></MemoryRouter></QueryClientProvider>)
    expect(await screen.findByRole('heading', { name: 'Welcome back' })).toBeTruthy()
    expect(screen.getByLabelText('Email')).toBeTruthy()
  })

  it('rejects mismatched registration passwords without submitting', async () => {
    const client = new QueryClient()
    render(<QueryClientProvider client={client}><MemoryRouter initialEntries={['/register']}><App /></MemoryRouter></QueryClientProvider>)
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'test@example.test' } })
    fireEvent.change(screen.getByLabelText('Password', { exact: true }), { target: { value: 'password-one' } })
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'password-two' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }))
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'Passwords do not match.')
  })

  it('explains a locally expired session on the login screen', async () => {
    sessionStorage.setItem('moneysaver.react.token', `header.${btoa(JSON.stringify({ exp: 1 }))}.signature`)
    const client = new QueryClient()
    render(<QueryClientProvider client={client}><MemoryRouter initialEntries={['/transactions']}><App /></MemoryRouter></QueryClientProvider>)
    expect(await screen.findByRole('status')).toHaveProperty('textContent', expect.stringContaining('sign in again'))
  })
})
