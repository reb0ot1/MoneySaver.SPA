// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api, ApiError, setToken, tokenIsCurrent } from './api'
import { categoryName } from './types'

const validToken = `header.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 }))}.signature`
const response = (body: string | null, status = 200) => new Response(body, { status })

beforeEach(() => {
  sessionStorage.clear()
  vi.stubGlobal('fetch', vi.fn())
})
afterEach(() => vi.unstubAllGlobals())

describe('session and API behavior', () => {
  it('rejects missing, invalid, and expired tokens', () => {
    expect(tokenIsCurrent(null)).toBe(false)
    expect(tokenIsCurrent('invalid')).toBe(false)
    expect(tokenIsCurrent(`header.${btoa(JSON.stringify({ exp: 1 }))}.signature`)).toBe(false)
    expect(tokenIsCurrent(validToken)).toBe(true)
  })

  it('sends the bearer token and paging contract for transactions', async () => {
    setToken(validToken)
    vi.mocked(fetch).mockResolvedValue(response(JSON.stringify({ result: [], totalCount: 0 })))
    await expect(api.transactions(20, 10, 'food')).resolves.toEqual({ result: [], totalCount: 0 })
    const [url, options] = vi.mocked(fetch).mock.calls[0]
    expect(url).toBe('/api/transaction/page')
    expect(new Headers(options?.headers).get('Authorization')).toBe(`Bearer ${validToken}`)
    expect(JSON.parse(String(options?.body))).toEqual({ itemsToSkip: 20, itemsPerPage: 10, filter: { searchText: 'food' } })
  })

  it('does not present malformed transaction results as an empty list', async () => {
    setToken(validToken)
    vi.mocked(fetch).mockResolvedValue(response(JSON.stringify({ result: null, totalCount: 0 })))
    await expect(api.transactions(0, 10)).rejects.toThrow('invalid response')
  })

  it('marks a lost write response as uncertain and does not retry', async () => {
    setToken(validToken)
    vi.mocked(fetch).mockRejectedValue(new TypeError('network failure'))
    const result = await api.createTransaction({ id: 'id', transactionDate: '2026-01-01', transactionCategoryId: 1, amount: 10, additionalNote: '' }).catch((error: unknown) => error)
    expect(result).toBeInstanceOf(ApiError)
    expect((result as ApiError).uncertain).toBe(true)
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('does not treat an empty budget creation response as confirmed', async () => {
    setToken(validToken)
    vi.mocked(fetch).mockResolvedValue(response(null, 204))
    const result = await api.saveBudget({ id: 0, name: 'Test', startDate: '2026-01-01', endDate: '2026-01-31', budgetType: 1, isInUse: false }).catch((error: unknown) => error)
    expect(result).toBeInstanceOf(ApiError)
    expect((result as ApiError).uncertain).toBe(true)
  })

  it('clears the session on unauthorized responses', async () => {
    setToken(validToken)
    vi.mocked(fetch).mockResolvedValue(response(null, 401))
    await expect(api.categories()).rejects.toThrow('sign in again')
    expect(sessionStorage.getItem('moneysaver.react.token')).toBeNull()
    expect(sessionStorage.getItem('moneysaver.react.session-notice')).toContain('sign in again')
  })

  it('displays parent context and handles missing categories', () => {
    const categories = [{ transactionCategoryId: 1, name: 'Food', parentId: null }, { transactionCategoryId: 2, name: 'Cafe', parentId: 1 }]
    expect(categoryName(categories, 2)).toBe('Food, Cafe')
    expect(categoryName(categories, 3)).toBe('Unknown category (3)')
  })
})
