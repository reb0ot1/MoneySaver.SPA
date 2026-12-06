// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { setToken } from './api'
import { Transactions } from './pages'

afterEach(() => { cleanup(); sessionStorage.clear(); vi.unstubAllGlobals() })
beforeEach(() => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value: function (this: HTMLDialogElement) { this.setAttribute('open', '') } })
  Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value: function (this: HTMLDialogElement) { this.removeAttribute('open') } })
})
afterEach(() => vi.restoreAllMocks())

describe('multi-entry transactions', () => {
  it('retries only the failed entry after a partial result', async () => {
    setToken(`header.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 }))}.signature`)
    let writes = 0
    const fetchMock = vi.fn(async (url: string, options?: RequestInit) => {
      if (url === '/api/category') return new Response(JSON.stringify([{ transactionCategoryId: 1, name: 'Food', parentId: null }]))
      if (url === '/api/transaction/page') return new Response(JSON.stringify({ result: [], totalCount: 0 }))
      if (url === '/api/transaction') {
        writes++
        if (writes === 2) return new Response(JSON.stringify(['Rejected']), { status: 400 })
        return new Response(String(options?.body))
      }
      throw new Error(`Unexpected request: ${url}`)
    })
    vi.stubGlobal('fetch', fetchMock)
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const router = createMemoryRouter([{ path: '/', element: <Transactions /> }])
    render(<QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider>)
    fireEvent.click(screen.getByRole('button', { name: 'Add transactions' }))
    await screen.findByText('Food', { selector: 'option' })
    fireEvent.click(screen.getByRole('button', { name: 'Add another' }))
    const entries = screen.getAllByRole('group')
    for (const [index, entry] of entries.entries()) {
      fireEvent.change(within(entry).getByLabelText('Category'), { target: { value: '1' } })
      fireEvent.change(within(entry).getByLabelText('Amount'), { target: { value: String(index + 1) } })
    }
    fireEvent.click(screen.getByRole('button', { name: 'Save entries' }))
    await screen.findByText('failed: Rejected')
    expect(screen.getByText('success: Saved')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }))
    expect(screen.getByText(/Some results are failed or unconfirmed/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save entries' }))
    await waitFor(() => expect(writes).toBe(3))
    await waitFor(() => expect(screen.getAllByText('success: Saved')).toHaveLength(2))
    const bodies = fetchMock.mock.calls.filter(([url]) => url === '/api/transaction').map(([, options]) => JSON.parse(String(options?.body)) as { amount: number })
    expect(bodies.map((item) => item.amount)).toEqual([1, 2, 2])
    client.clear()
  })

  it('does not retry an uncertain create and warns before discarding its result', async () => {
    setToken(`header.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 }))}.signature`)
    const fetchMock = vi.fn(async (url: string) => {
      if (url === '/api/category') return new Response(JSON.stringify([{ transactionCategoryId: 1, name: 'Food', parentId: null }]))
      if (url === '/api/transaction/page') return new Response(JSON.stringify({ result: [], totalCount: 0 }))
      if (url === '/api/transaction') throw new TypeError('connection lost')
      throw new Error(`Unexpected request: ${url}`)
    })
    vi.stubGlobal('fetch', fetchMock)
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const router = createMemoryRouter([{ path: '/', element: <Transactions /> }])
    render(<QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider>)
    fireEvent.click(screen.getByRole('button', { name: 'Add transactions' }))
    await screen.findByText('Food', { selector: 'option' })
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: '1' } })
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '10' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save entries' }))
    await screen.findByText(/uncertain: The request could not be confirmed/)
    expect(screen.getByRole('button', { name: 'Save entries' })).toHaveProperty('disabled', true)
    fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }))
    expect(screen.getByText(/Some results are failed or unconfirmed/)).toBeTruthy()
    expect(fetchMock.mock.calls.filter(([url]) => url === '/api/transaction')).toHaveLength(1)
    client.clear()
  })
})
