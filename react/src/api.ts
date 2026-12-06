import type { Budget, BudgetItem, Category, ChartData, Page, ReportItem, Transaction } from './types'

const TOKEN_KEY = 'moneysaver.react.token'
const SESSION_NOTICE_KEY = 'moneysaver.react.session-notice'

export class ApiError extends Error {
  readonly uncertain: boolean
  constructor(message: string, uncertain = false) {
    super(message)
    this.uncertain = uncertain
  }
}

export function getToken() {
  return sessionStorage.getItem(TOKEN_KEY)
}

export function getSessionNotice() {
  return sessionStorage.getItem(SESSION_NOTICE_KEY)
}

export function setToken(token: string | null, expired = false) {
  if (token) sessionStorage.setItem(TOKEN_KEY, token)
  else sessionStorage.removeItem(TOKEN_KEY)
  if (expired) sessionStorage.setItem(SESSION_NOTICE_KEY, 'Your session has expired or was rejected. Please sign in again.')
  else sessionStorage.removeItem(SESSION_NOTICE_KEY)
  window.dispatchEvent(new Event('session-change'))
}

export function tokenIsCurrent(token: string | null): boolean {
  if (!token) return false
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) as { exp?: number }
    return typeof payload.exp === 'number' && payload.exp * 1000 > Date.now()
  } catch {
    return false
  }
}

async function request<T>(path: string, options: RequestInit = {}, authenticated = true): Promise<T> {
  const method = options.method ?? 'GET'
  const write = method !== 'GET'
  const headers = new Headers(options.headers)
  if (options.body) headers.set('Content-Type', 'application/json')
  if (authenticated) {
    const token = getToken()
    if (!tokenIsCurrent(token)) {
      setToken(null, true)
      throw new ApiError('Your session has expired. Please sign in again.')
    }
    headers.set('Authorization', `Bearer ${token}`)
  }

  let response: Response
  try {
    response = await fetch(path, { ...options, headers })
  } catch {
    throw new ApiError(write ? 'The request could not be confirmed. Check the data before trying again.' : 'The service could not be reached.', write)
  }
  if (response.status === 401 && authenticated) {
    setToken(null, true)
    throw new ApiError('Your session has expired. Please sign in again.')
  }
  let text: string
  try { text = await response.text() } catch {
    throw new ApiError(write ? 'The response could not be read. Check the data before trying again.' : 'The response could not be read.', write)
  }
  let data: unknown = null
  if (text) {
    try { data = JSON.parse(text) as unknown } catch { data = text }
  }
  if (!response.ok) {
    const message = Array.isArray(data) ? data.join(' ') : typeof data === 'string' ? data : `Request failed (${response.status}).`
    throw new ApiError(message, write && (response.status === 408 || response.status >= 500))
  }
  return data as T
}

const json = (body: unknown): string => JSON.stringify(body)
const post = <T>(path: string, body: unknown) => request<T>(path, { method: 'POST', body: json(body) })
const put = <T>(path: string, body: unknown) => request<T>(path, { method: 'PUT', body: json(body) })
async function confirmed<T>(operation: Promise<T | null>, valid: (value: T) => boolean): Promise<T> {
  const value = await operation
  if (!value || !valid(value)) throw new ApiError('The server did not confirm the change. Check the data before trying again.', true)
  return value
}

export const api = {
  login: (email: string, password: string) => request<{ token: string }>('/identity/login', { method: 'POST', body: json({ email, password }) }, false),
  register: (email: string, password: string, confirmPassword: string) => request<void>('/identity/register', { method: 'POST', body: json({ email, password, confirmPassword }) }, false),
  categories: () => request<Category[]>('/api/category'),
  saveCategory: (category: Partial<Category>, edit: boolean) => confirmed(edit ? put<Category>('/api/category', category) : post<Category>('/api/category', category), (result) => result.transactionCategoryId > 0),
  transactions: async (skip: number, take: number, search = '') => {
    const page = await post<Page<Transaction> | null>('/api/transaction/page', { itemsToSkip: skip, itemsPerPage: take, filter: { searchText: search || null } })
    if (!page || !Array.isArray(page.result) || typeof page.totalCount !== 'number') throw new ApiError('The transaction service returned an invalid response.')
    return page
  },
  createTransaction: (transaction: Transaction) => post<Transaction | null>('/api/transaction', transaction),
  updateTransaction: (transaction: Transaction) => put<Transaction | null>('/api/transaction', transaction),
  deleteTransaction: (id: string) => request<void>(`/api/transaction/remove/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  budgets: (page: number, pageSize: number) => request<Page<Budget>>(`/api/budget/all?page=${page}&pageSize=${pageSize}`),
  activeBudget: () => request<Budget>('/api/budget/inuse'),
  budget: (id: number) => request<Budget | null>(`/api/budget/${id}`),
  budgetItems: (id: number) => request<BudgetItem[]>(`/api/budget/${id}/items`),
  saveBudget: (budget: Budget) => confirmed(budget.id ? put<Budget>(`/api/budget/${budget.id}`, budget) : post<Budget>('/api/budget/add', budget), (result) => result.id > 0),
  addBudgetItem: (id: number, item: Partial<BudgetItem>) => confirmed(post<BudgetItem>(`/api/budget/${id}/additem`, item), (result) => result.id > 0),
  updateBudgetItem: (id: number, item: BudgetItem) => confirmed(put<BudgetItem>(`/api/budget/${id}/updateitem/${item.id}`, item), (result) => result.id > 0),
  removeBudgetItem: (id: number, itemId: number) => request<void>(`/api/budget/${id}/removeitem/${itemId}`, { method: 'DELETE' }),
  expenses: (filter: object) => post<ReportItem[]>('/api/reports/expenses', filter),
  expensePeriod: (filter: object) => post<ChartData>('/api/reports/expensesperiod', filter),
  expenseCategories: (filter: object) => post<ChartData>('/api/reports/expensesbycategories', filter),
}
