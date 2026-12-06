import { expect, test } from '@playwright/test'
import type { Page, Route } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

type Category = { transactionCategoryId: number; name: string; parentId: number | null }
type Transaction = { id: string; transactionDate: string; transactionCategoryId: number; amount: number; additionalNote: string }
type Budget = { id: number; name: string; startDate: string; endDate: string; budgetType: number; isInUse: boolean }
type BudgetItem = { id: number; transactionCategoryId: number; transactionCategoryName: string; limitAmount: number; spentAmount: number; progress: number }

async function mockBackend(page: Page) {
  const categories: Category[] = [{ transactionCategoryId: 1, name: 'Food', parentId: null }]
  const transactions: Transaction[] = []
  const budgets: Budget[] = []
  const items = new Map<number, BudgetItem[]>()
  const token = `header.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url')}.signature`
  await page.route(/\/(?:api|identity)\//i, async (route: Route) => {
    const request = route.request()
    const url = new URL(request.url())
    const method = request.method()
    const body = request.postData() ? request.postDataJSON() : {}
    let result: unknown = null
    let status = 200
    if (url.pathname === '/identity/login') result = { token }
    else if (url.pathname === '/identity/register') result = null
    else if (url.pathname === '/api/category' && method === 'GET') result = categories
    else if (url.pathname === '/api/category' && method === 'POST') {
      result = { ...body, transactionCategoryId: categories.length + 1 }
      categories.push(result as Category)
    } else if (url.pathname === '/api/category' && method === 'PUT') {
      const index = categories.findIndex((c) => c.transactionCategoryId === body.transactionCategoryId)
      categories[index] = body
      result = body
    } else if (url.pathname === '/api/transaction/page') result = { result: transactions.slice(body.itemsToSkip, body.itemsToSkip + body.itemsPerPage), totalCount: transactions.length }
    else if (url.pathname === '/api/transaction' && method === 'POST') { transactions.push(body); result = body }
    else if (url.pathname === '/api/transaction' && method === 'PUT') {
      const index = transactions.findIndex((t) => t.id === body.id)
      transactions[index] = body
      result = body
    } else if (url.pathname.startsWith('/api/transaction/remove/')) {
      const index = transactions.findIndex((t) => t.id === url.pathname.split('/').pop())
      if (index >= 0) transactions.splice(index, 1)
    } else if (url.pathname === '/api/budget/all') result = { result: budgets, totalCount: budgets.length }
    else if (url.pathname === '/api/budget/inuse') result = budgets.find((b) => b.isInUse) ?? { id: 0 }
    else if (url.pathname === '/api/budget/add') { result = { ...body, id: budgets.length + 1 }; budgets.push(result as Budget) }
    else if (/^\/api\/budget\/\d+$/.test(url.pathname) && method === 'PUT') {
      const index = budgets.findIndex((b) => b.id === body.id)
      budgets[index] = body
      result = body
    } else if (/^\/api\/budget\/\d+$/.test(url.pathname) && method === 'GET') {
      result = budgets.find((b) => b.id === Number(url.pathname.split('/')[3])) ?? null
    } else if (/^\/api\/budget\/\d+\/items$/.test(url.pathname)) result = items.get(Number(url.pathname.split('/')[3])) ?? []
    else if (/^\/api\/budget\/\d+\/additem$/.test(url.pathname)) {
      const id = Number(url.pathname.split('/')[3])
      const list = items.get(id) ?? []
      result = { ...body, id: list.length + 1, transactionCategoryName: 'Food', spentAmount: 12, progress: 12 }
      list.push(result as BudgetItem)
      items.set(id, list)
    } else if (/^\/api\/budget\/\d+\/updateitem\/\d+$/i.test(url.pathname) && method === 'PUT') {
      const list = items.get(Number(url.pathname.split('/')[3])) ?? []
      const index = list.findIndex((entry) => entry.id === body.id)
      list[index] = body
      result = body
    } else if (/^\/api\/budget\/\d+\/removeitem\/\d+$/i.test(url.pathname) && method === 'DELETE') {
      const list = items.get(Number(url.pathname.split('/')[3])) ?? []
      const index = list.findIndex((entry) => entry.id === Number(url.pathname.split('/')[5]))
      if (index >= 0) list.splice(index, 1)
    } else if (url.pathname === '/api/reports/expenses') result = [{ name: 'Food', amount: 12 }]
    else if (url.pathname === '/api/reports/expensesperiod' || url.pathname === '/api/reports/expensesbycategories') result = { categories: ['January'], series: [{ name: 'Food', data: [12] }] }
    else { status = 404; result = `Unexpected ${method} ${url.pathname}` }
    await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(result) })
  })
}

test.beforeEach(async ({ page }) => { await mockBackend(page) })

test('login, categories, transaction, budget, reports and logout', async ({ page }) => {
  await page.goto('/transactions')
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
  await page.getByLabel('Email').fill('demo@example.test')
  await page.getByLabel('Password').fill('not-a-real-password')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByText('No active budget.')).toBeVisible()
  await page.getByRole('link', { name: 'Categories', exact: true }).click()
  await page.getByLabel('Name', { exact: true }).fill('Dining')
  await page.getByLabel('Parent category').selectOption('1')
  await page.getByRole('button', { name: 'Add category' }).click()
  await expect(page.getByRole('region', { name: 'Category hierarchy' }).getByText('Dining', { exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'Transactions', exact: true }).click()
  await page.getByRole('button', { name: 'Add transactions' }).click()
  await page.getByRole('combobox', { name: 'Category' }).selectOption('2')
  await page.getByLabel('Amount').fill('12')
  await page.getByLabel('Note').fill('Lunch')
  await page.getByRole('button', { name: 'Save entries' }).click()
  await expect(page.getByText('success: Saved')).toBeVisible()
  await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click()
  await page.getByRole('row').filter({ hasText: 'Lunch' }).getByRole('button', { name: 'Edit' }).click()
  await page.getByLabel('Note').fill('Dinner')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByRole('row').filter({ hasText: 'Dinner' })).toBeVisible()
  await page.getByRole('link', { name: 'Overview', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Your overview' })).toBeVisible()
  await expect(page.getByText('Food, Dining')).toBeVisible()
  await expect(page.getByText('No active budget.')).toBeVisible()
  await page.getByRole('link', { name: 'Budgets', exact: true }).click()
  await page.getByLabel('Name', { exact: true }).fill('Monthly plan')
  await page.getByRole('button', { name: 'Save budget' }).click()
  await expect(page.getByText('Monthly plan')).toBeVisible()
  await page.getByRole('link', { name: 'Details' }).click()
  await expect(page.getByText(/current API may omit budget categories/)).toBeVisible()
  await page.getByRole('button', { name: 'Add category limit' }).click()
  await page.getByRole('combobox', { name: 'Category' }).selectOption('1')
  await page.getByLabel('Limit', { exact: true }).fill('100')
  await page.getByRole('button', { name: 'Save limit' }).click()
  await expect(page.getByRole('row').filter({ hasText: 'Food' })).toContainText('100.00')
  await page.getByRole('link', { name: 'Reports', exact: true }).click()
  await page.getByRole('button', { name: 'Filters', exact: true }).click()
  await page.getByRole('button', { name: 'Apply filters' }).click()
  await expect(page.getByRole('heading', { name: 'Spending over time' })).toBeVisible()
  const period = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Spending over time' }) })
  await period.getByRole('button', { name: 'Show table' }).click()
  await expect(period.getByRole('cell', { name: 'January' })).toBeVisible()
  await page.getByRole('link', { name: 'Transactions', exact: true }).click()
  await page.getByRole('row').filter({ hasText: 'Dinner' }).getByRole('button', { name: 'Delete' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete transaction' }).click()
  await expect(page.getByText(/Delete requested/)).toBeVisible()
  await expect(page.getByRole('row').filter({ hasText: 'Dinner' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
})

test('reports separate trend categories and preserve applied date filters', async ({ page }, testInfo) => {
  await page.clock.setFixedTime(new Date('2026-06-15T12:00:00'))
  const requests: { path: string; body: { from: string; to: string; categoryIds: number[] } }[] = []
  await page.route(/\/api\/category$/, (route) => route.fulfill({ json: [
    { transactionCategoryId: 1, name: 'Food', parentId: null },
    { transactionCategoryId: 2, name: 'Travel', parentId: null },
  ] }))
  await page.route(/\/api\/reports\//, async (route) => {
    const path = new URL(route.request().url()).pathname
    requests.push({ path, body: route.request().postDataJSON() })
    if (path.endsWith('/expenses')) return route.fulfill({ json: [{ name: 'Refund', amount: -5 }, { name: 'Very long category name with complete details', amount: 25 }, { name: 'Food', amount: 12 }] })
    await route.fulfill({ json: { categories: ['January'], series: [{ name: path.endsWith('expensesperiod') ? 'Total' : 'Trend', data: [12] }] } })
  })
  await page.goto('/login')
  await page.getByLabel('Email').fill('demo@example.test')
  await page.getByLabel('Password').fill('not-a-real-password')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.getByRole('link', { name: 'Reports', exact: true }).click()
  await expect(page.getByText('2026-01-01 – 2026-06-15')).toBeVisible()
  await expect.poll(() => requests.length).toBe(3)
  for (const request of requests) {
    expect(request.body.from).toBe('2026-01-01T00:00:00')
    expect(request.body.to).toBe('2026-06-15T23:59:59.999')
  }
  requests.length = 0
  const filters = page.getByRole('button', { name: 'Filters', exact: true })
  await filters.click()
  await page.getByLabel('From').fill('2026-01-15')
  await page.getByLabel('To', { exact: true }).fill('2026-02-10')
  const accessibility = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  expect(accessibility.violations.filter((violation) => violation.impact === 'critical' || violation.impact === 'serious')).toEqual([])
  await page.getByRole('button', { name: 'Apply filters' }).click()
  await expect(page.getByText('2026-01-15 – 2026-02-10')).toBeVisible()
  await expect.poll(() => requests.length).toBe(3)
  for (const request of requests) {
    expect(request.body.from).toBe('2026-01-15T00:00:00')
    expect(request.body.to).toBe('2026-02-10T23:59:59.999')
    expect(request.body.categoryIds).toEqual([1, 2])
  }
  const categorySection = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Spending by category' }) })
  await expect(categorySection.locator('.report-category-chart')).toBeVisible()
  await expect(categorySection.getByRole('button', { name: 'Show table' })).toBeVisible()
  await categorySection.getByRole('button', { name: 'Show table' }).click()
  await expect(categorySection.locator('.report-category-chart')).toHaveCount(0)
  const rows = categorySection.getByRole('row')
  await expect(rows.nth(1)).toContainText('Very long category name with complete details')
  await expect(rows.nth(1)).toContainText('25.00')
  await expect(rows.nth(2)).toContainText('Food')
  await expect(rows.nth(3)).toContainText('-5.00')
  await categorySection.getByRole('button', { name: 'Show chart' }).click()
  await expect(categorySection.locator('.report-category-chart')).toBeVisible()
  expect(requests.length).toBe(3)
  const periodSection = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Spending over time' }) })
  const trendsSection = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Category trends' }) })
  await periodSection.getByRole('button', { name: 'Show table' }).click()
  await expect(periodSection.locator('.chart')).toHaveCount(0)
  await expect(periodSection.getByRole('cell', { name: 'January' })).toBeVisible()
  await expect(trendsSection.locator('.chart')).toBeVisible()
  await trendsSection.getByRole('button', { name: 'Show table' }).click()
  await expect(trendsSection.locator('.chart')).toHaveCount(0)
  await expect(trendsSection.getByRole('cell', { name: '12.00' })).toBeVisible()
  await periodSection.getByRole('button', { name: 'Show chart' }).click()
  await expect(periodSection.locator('.chart')).toBeVisible()
  await expect(trendsSection.getByRole('button', { name: 'Show chart' })).toBeVisible()
  await trendsSection.getByRole('button', { name: 'Show chart' }).click()
  await expect(trendsSection.locator('.chart')).toBeVisible()
  expect(requests.length).toBe(3)
  await page.getByRole('listbox', { name: 'Trend categories' }).selectOption('2')
  await expect.poll(() => requests.length).toBe(4)
  expect(requests[3]!.path).toBe('/api/reports/expensesbycategories')
  expect(requests[3]!.body.categoryIds).toEqual([2])
  await page.getByRole('listbox', { name: 'Trend categories' }).selectOption([])
  await expect(page.getByText('Select at least one category to view trends.')).toBeVisible()
  expect(requests.length).toBe(4)
  await filters.click()
  await page.getByLabel('From').fill('2026-03-01')
  await page.getByRole('button', { name: 'Apply filters' }).click()
  await expect(page.getByRole('alert')).toContainText('valid date range')
  expect(requests.length).toBe(4)
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(filters).toBeFocused()
  await expect(page.getByText('2026-01-15 – 2026-02-10')).toBeVisible()
  await filters.click()
  await expect(page.getByLabel('From')).toHaveValue('2026-01-15')
  await page.keyboard.press('Escape')
  await expect(filters).toBeFocused()
  await expect(page.getByText(/full calendar months/)).toBeVisible()
  await page.getByRole('listbox', { name: 'Trend categories' }).selectOption('2')
  const priorRequests = requests.length
  await filters.click()
  await page.getByLabel('To', { exact: true }).fill('2026-03-01')
  await page.getByRole('button', { name: 'Apply filters' }).click()
  await expect.poll(() => requests.filter((request) => request.body.to === '2026-03-01T23:59:59.999').length).toBe(3)
  expect(requests.length).toBeGreaterThanOrEqual(priorRequests + 3)
  expect(requests.filter((request) => request.body.to === '2026-03-01T23:59:59.999').map((request) => request.body.categoryIds)).toEqual(expect.arrayContaining([[1, 2], [1, 2], [2]]))
  if (testInfo.project.name === 'desktop') {
    const content = page.locator('main.content')
    expect(await content.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true)
    await content.evaluate((element) => { element.scrollTop = element.scrollHeight })
    await expect(filters).toBeInViewport()
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeInViewport()
    expect(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight)).toBe(true)
  } else {
    await page.getByRole('button', { name: 'Sign out' }).scrollIntoViewIfNeeded()
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeInViewport()
  }
})

test('reports use the full available width on wide desktops', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'Wide desktop layout only.')
  await page.setViewportSize({ width: 1920, height: 900 })
  await page.goto('/login')
  await page.getByLabel('Email').fill('demo@example.test')
  await page.getByLabel('Password').fill('not-a-real-password')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.getByRole('link', { name: 'Reports', exact: true }).click()
  const rightEdge = await page.locator('main.content').evaluate((element) => element.getBoundingClientRect().right)
  expect(rightEdge).toBeCloseTo(1920, 0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(1920)
})

test('reports distinguish category errors, empty categories and empty chart results', async ({ page }) => {
  let state: 'error' | 'empty' | 'ok' = 'error'
  await page.route(/\/api\/category$/, async (route) => {
    if (state === 'error') return route.fulfill({ status: 400, json: 'Categories unavailable.' })
    await route.fulfill({ json: state === 'empty' ? [] : [{ transactionCategoryId: 1, name: 'Food', parentId: null }] })
  })
  let reportRequests = 0
  await page.route(/\/api\/reports\//, async (route) => {
    reportRequests++
    await route.fulfill({ json: route.request().url().endsWith('/expenses') ? [] : { categories: [], series: [] } })
  })
  await page.goto('/login')
  await page.getByLabel('Email').fill('demo@example.test')
  await page.getByLabel('Password').fill('not-a-real-password')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.getByRole('link', { name: 'Reports', exact: true }).click()
  await page.getByRole('button', { name: 'Filters', exact: true }).click()
  await page.getByRole('button', { name: 'Apply filters' }).click()
  await expect(page.getByRole('alert')).toHaveText('Categories unavailable.')
  expect(reportRequests).toBe(0)
  state = 'empty'
  await page.reload()
  await page.getByRole('button', { name: 'Filters', exact: true }).click()
  await page.getByRole('button', { name: 'Apply filters' }).click()
  await expect(page.getByText('No categories available for reports.')).toBeVisible()
  expect(reportRequests).toBe(0)
  state = 'ok'
  await page.reload()
  await page.getByRole('button', { name: 'Filters', exact: true }).click()
  await page.getByRole('button', { name: 'Apply filters' }).click()
  await expect(page.getByText('No data for this period.')).toHaveCount(3)
})

test('login and overview have no serious automated accessibility violations', async ({ page }) => {
  await page.goto('/login')
  const login = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  expect(login.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')).toEqual([])
  await page.getByLabel('Email').fill('demo@example.test')
  await page.getByLabel('Password').fill('not-a-real-password')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByText('No active budget.')).toBeVisible()
  const overview = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  expect(overview.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})

test('primary pages have no serious automated accessibility violations or page overflow', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Email').fill('demo@example.test')
  await page.getByLabel('Password').fill('not-a-real-password')
  await page.getByRole('button', { name: 'Sign in' }).click()
  for (const [name, heading] of [
    ['Transactions', 'Transactions'],
    ['Budgets', 'Budgets'],
    ['Reports', 'Reports'],
    ['Categories', 'Categories'],
  ]) {
    await page.getByRole('link', { name, exact: true }).click()
    await expect(page.getByRole('heading', { name: heading, exact: true }).first()).toBeVisible()
    const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
    expect(result.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious'), name).toEqual([])
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), name).toBe(true)
  }
})

test('category hierarchy preserves relationships, editing and long-list navigation', async ({ page }, testInfo) => {
  const categories: Category[] = [
    { transactionCategoryId: 1, name: 'Food', parentId: null },
    { transactionCategoryId: 2, name: 'Travel', parentId: null },
    { transactionCategoryId: 3, name: 'Other', parentId: 1 },
    { transactionCategoryId: 4, name: 'Other', parentId: 2 },
    { transactionCategoryId: 5, name: 'Orphan', parentId: 999 },
    { transactionCategoryId: 6, name: 'Cycle A', parentId: 7 },
    { transactionCategoryId: 7, name: 'Cycle B', parentId: 6 },
    ...Array.from({ length: 25 }, (_, i) => ({ transactionCategoryId: i + 8, name: `Long category ${i}`, parentId: 1 })),
  ]
  let reject = false
  await page.route(/\/api\/category$/, async (route) => {
    const request = route.request()
    if (request.method() === 'GET') return route.fulfill({ json: categories })
    if (reject) return route.fulfill({ status: 400, json: 'Category rejected.' })
    const body = request.postDataJSON() as Category
    if (request.method() === 'POST') categories.push({ ...body, transactionCategoryId: Math.max(...categories.map((entry) => entry.transactionCategoryId)) + 1 })
    else {
      const index = categories.findIndex((entry) => entry.transactionCategoryId === body.transactionCategoryId)
      categories[index] = body
    }
    await route.fulfill({ json: request.method() === 'POST' ? categories[categories.length - 1] : body })
  })
  await page.goto('/login')
  await page.getByLabel('Email').fill('demo@example.test')
  await page.getByLabel('Password').fill('not-a-real-password')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.getByRole('link', { name: 'Categories', exact: true }).click()
  const region = page.getByRole('region', { name: 'Category hierarchy' })
  const food = region.locator('li').filter({ has: page.locator('.category-row > span > strong', { hasText: /^Food$/ }) }).first()
  const travel = region.locator('li').filter({ has: page.locator('.category-row > span > strong', { hasText: /^Travel$/ }) }).first()
  await expect(food.locator('ul').getByText('Other', { exact: true })).toBeVisible()
  await expect(travel.locator('ul').getByText('Other', { exact: true })).toBeVisible()
  await expect(region.getByText('Parent unavailable or cyclic (ID 999)')).toBeVisible()
  await expect(region.getByText('Cycle A', { exact: true })).toHaveCount(1)
  await expect(region.getByText('Cycle B', { exact: true })).toHaveCount(1)
  const accessibility = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  expect(accessibility.violations.filter((violation) => violation.impact === 'critical' || violation.impact === 'serious')).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  if (testInfo.project.name === 'desktop') {
    expect(await region.evaluate((node) => node.scrollHeight > node.clientHeight)).toBe(true)
    await region.focus()
    await page.keyboard.press('End')
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeInViewport()
  } else {
    expect(await region.evaluate((node) => node.scrollHeight === node.clientHeight)).toBe(true)
    await page.getByRole('button', { name: 'Sign out' }).scrollIntoViewIfNeeded()
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeInViewport()
  }
  await region.locator('.category-row').filter({ hasText: 'Orphan' }).getByRole('button', { name: 'Edit' }).click()
  await expect(page.getByLabel('Parent category')).toHaveValue('999')
  await expect(page.getByRole('option', { name: 'Unavailable parent (ID 999)' })).toBeAttached()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await page.getByLabel('Name', { exact: true }).fill('Dining')
  await page.getByLabel('Parent category').selectOption('1')
  reject = true
  await page.getByRole('button', { name: 'Add category' }).click()
  await expect(page.getByRole('alert')).toHaveText('Category rejected.')
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Dining')
  await expect(page.getByLabel('Parent category')).toHaveValue('1')
  reject = false
  await page.getByRole('button', { name: 'Add category' }).click()
  await expect(food.locator('ul').getByText('Dining', { exact: true })).toBeVisible()
  await region.locator('.category-row').filter({ hasText: 'Dining' }).getByRole('button', { name: 'Edit' }).click()
  await page.getByLabel('Name', { exact: true }).fill('Restaurants')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(food.locator('ul').getByText('Restaurants', { exact: true })).toBeVisible()
  await region.locator('.category-row').filter({ hasText: /^TravelEdit$/ }).getByRole('button', { name: 'Edit' }).click()
  await page.getByLabel('Name', { exact: true }).fill('Trips')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(region.getByText('Trips', { exact: true })).toBeVisible()
  await page.getByLabel('Name', { exact: true }).fill('Home')
  await page.getByRole('button', { name: 'Add category' }).click()
  await expect(region.getByText('Home', { exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'Transactions', exact: true }).click()
  await page.getByRole('button', { name: 'Add transactions' }).click()
  await expect(page.getByRole('combobox', { name: 'Category' }).getByRole('option', { name: 'Food, Restaurants' })).toBeAttached()
  await expect(page.getByRole('combobox', { name: 'Category' }).getByRole('option', { name: 'Trips, Other' })).toBeAttached()
})

test('budget saves show confirmed feedback and retain failed or uncertain input', async ({ page }) => {
  let saveResult: 'ok' | 'failure' | 'uncertain' = 'ok'
  await page.route(/\/api\/budget\/add$/, async (route) => {
    if (saveResult === 'failure') await route.fulfill({ status: 400, json: 'Budget rejected.' })
    else if (saveResult === 'uncertain') await route.fulfill({ status: 200, json: null })
    else await route.fallback()
  })
  await page.goto('/login')
  await page.getByLabel('Email').fill('demo@example.test')
  await page.getByLabel('Password').fill('not-a-real-password')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.getByRole('link', { name: 'Budgets', exact: true }).click()
  const name = page.getByLabel('Name', { exact: true })
  await name.fill('Family plan')
  await page.getByRole('button', { name: 'Save budget' }).click()
  await expect(page.getByRole('status')).toHaveText('Budget created.')
  const row = page.getByRole('listitem').filter({ hasText: 'Family plan' })
  await row.getByRole('button', { name: 'Edit' }).click()
  await name.fill('Updated plan')
  await page.getByLabel('Set as in use').check()
  await page.getByRole('button', { name: 'Save budget' }).click()
  await expect(page.getByRole('status')).toHaveText('Budget updated.')
  await expect(page.getByRole('listitem').filter({ hasText: 'Updated plan' })).toContainText('In use')

  saveResult = 'failure'
  await name.fill('Keep this input')
  await page.getByRole('button', { name: 'Save budget' }).click()
  await expect(page.getByRole('alert')).toHaveText('Budget rejected.')
  await expect(name).toHaveValue('Keep this input')
  await expect(page.getByRole('status')).toBeEmpty()
  saveResult = 'uncertain'
  await page.getByRole('button', { name: 'Save budget' }).click()
  await expect(page.getByRole('alert')).toContainText('did not confirm')
  await expect(page.getByText('The save may have succeeded. Check the budget list before trying again.')).toBeVisible()
  await expect(name).toHaveValue('Keep this input')
  await expect(page.getByRole('status')).toBeEmpty()
})

test('budget validation prevents invalid writes and success notice expires', async ({ page }) => {
  let writes = 0
  await page.route(/\/api\/budget\/add$/, async (route) => {
    writes++
    await route.fallback()
  })
  await page.goto('/login')
  await page.getByLabel('Email').fill('demo@example.test')
  await page.getByLabel('Password').fill('not-a-real-password')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.getByRole('link', { name: 'Budgets', exact: true }).click()
  await page.getByLabel('Name', { exact: true }).fill('Date validation')
  await page.getByLabel('Start date').fill('2026-02-01')
  await page.getByLabel('End date').fill('2026-01-01')
  await page.getByRole('button', { name: 'Save budget' }).click()
  expect(writes).toBe(0)
  expect(await page.getByLabel('End date').evaluate((input: HTMLInputElement) => input.validity.rangeUnderflow)).toBe(true)
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Date validation')
  await page.getByLabel('End date').fill('2026-02-28')
  await page.getByRole('button', { name: 'Save budget' }).click()
  await expect(page.getByRole('status')).toHaveText('Budget created.')
  await expect.poll(() => writes).toBe(1)
  await expect(page.getByRole('status')).toBeEmpty({ timeout: 8000 })
})

test('budget edit protects pending input and retains it after an uncertain response', async ({ page }) => {
  let releaseWrite!: () => void
  const pendingWrite = new Promise<void>((resolve) => { releaseWrite = resolve })
  let writes = 0
  await page.route(/^.*\/api\/budget\/\d+$/, async (route) => {
    if (route.request().method() !== 'PUT') return route.fallback()
    writes++
    await pendingWrite
    await route.fulfill({ status: 503, json: 'Service unavailable.' })
  })
  await page.goto('/login')
  await page.getByLabel('Email').fill('demo@example.test')
  await page.getByLabel('Password').fill('not-a-real-password')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.getByRole('link', { name: 'Budgets', exact: true }).click()
  await page.getByLabel('Name', { exact: true }).fill('Existing plan')
  await page.getByRole('button', { name: 'Save budget' }).click()
  await page.getByRole('listitem').filter({ hasText: 'Existing plan' }).getByRole('button', { name: 'Edit' }).click()
  await page.getByLabel('Name', { exact: true }).fill('Unsaved edit')
  await page.getByLabel('Set as in use').check()
  await page.getByRole('button', { name: 'Save budget' }).click()
  try {
    await expect(page.getByRole('button', { name: 'Saving…' })).toBeDisabled()
    await expect(page.getByLabel('Name', { exact: true })).toBeDisabled()
    await expect(page.getByRole('button', { name: 'Cancel' })).toBeDisabled()
    await expect(page.getByRole('listitem').filter({ hasText: 'Existing plan' }).getByRole('button', { name: 'Edit' })).toBeDisabled()
    expect(writes).toBe(1)
  } finally {
    releaseWrite()
  }
  await expect(page.getByRole('alert')).toHaveText('Service unavailable.')
  await expect(page.getByText('The save may have succeeded. Check the budget list before trying again.')).toBeVisible()
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Unsaved edit')
  await expect(page.getByLabel('Set as in use')).toBeChecked()
  await expect(page.getByRole('status')).toBeEmpty()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByRole('heading', { name: 'Create budget' })).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('long budget lists retain paging, details, editing and navigation', async ({ page }, testInfo) => {
  const budgets = Array.from({ length: 21 }, (_, i) => ({
    id: i + 1, name: `Plan ${i + 1}`, startDate: '2026-01-01', endDate: '2026-01-31', budgetType: 1, isInUse: i === 0,
  }))
  await page.route(/\/api\/budget\/all\?/, async (route) => {
    const url = new URL(route.request().url())
    const start = (Number(url.searchParams.get('page')) - 1) * 20
    await route.fulfill({ json: { result: budgets.slice(start, start + 20), totalCount: budgets.length } })
  })
  await page.route(/\/api\/budget\/\d+$/, async (route) => {
    if (route.request().method() !== 'GET') return route.fallback()
    await route.fulfill({ json: budgets.find((b) => b.id === Number(new URL(route.request().url()).pathname.split('/')[3])) ?? null })
  })
  await page.goto('/login')
  await page.getByLabel('Email').fill('demo@example.test')
  await page.getByLabel('Password').fill('not-a-real-password')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.getByRole('link', { name: 'Budgets', exact: true }).click()
  const region = page.getByRole('region', { name: 'Budget list' })
  await expect(region).toBeVisible()
  if (testInfo.project.name === 'desktop') {
    expect(await region.evaluate((node) => node.scrollHeight > node.clientHeight)).toBe(true)
    await region.focus()
    await page.keyboard.press('End')
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeInViewport()
  } else {
    expect(await region.evaluate((node) => node.scrollHeight === node.clientHeight)).toBe(true)
    await page.getByRole('button', { name: 'Sign out' }).scrollIntoViewIfNeeded()
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeInViewport()
  }
  await page.getByRole('listitem').filter({ hasText: /^Plan 1In use/ }).getByRole('link', { name: 'Details' }).click()
  await expect(page.getByRole('heading', { name: 'Plan 1', exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'Manage budgets' }).click()
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await expect(page.getByText('Page 2', { exact: true })).toBeVisible()
  const last = page.getByRole('listitem').filter({ hasText: 'Plan 21' })
  await last.getByRole('link', { name: 'Details' }).click()
  await expect(page.getByRole('heading', { name: 'Plan 21', exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'Manage budgets' }).click()
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await page.getByRole('listitem').filter({ hasText: 'Plan 21' }).getByRole('button', { name: 'Edit' }).click()
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Plan 21')
  await page.getByRole('button', { name: 'Previous', exact: true }).click()
  await expect(page.getByText('Page 1', { exact: true })).toBeVisible()
})

test('budget details show spending thresholds and distinguish active, selected and missing budgets', async ({ page }) => {
  const active = { id: 1, name: 'Active plan', startDate: '2026-01-01', endDate: '2026-01-31', budgetType: 1, isInUse: true }
  const selected = { ...active, id: 2, name: 'Other plan', isInUse: false }
  const spending = [0, 32, 33, 66, 67, 100, 125]
  await page.route(/\/api\/budget\/(?:inuse|2|3|2\/items)$/, async (route) => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/inuse')) return route.fulfill({ json: active })
    if (path.endsWith('/2/items')) return route.fulfill({ json: [...spending.map((value, i) => ({ id: i + 1, transactionCategoryId: i + 1, transactionCategoryName: `Category ${i + 1}`, limitAmount: 100, spentAmount: value, progress: value })), { id: 8, transactionCategoryId: 8, transactionCategoryName: 'Zero', limitAmount: 0, spentAmount: 5, progress: 0 }] })
    await route.fulfill({ json: path.endsWith('/2') ? selected : null })
  })
  await page.goto('/login')
  await page.getByLabel('Email').fill('demo@example.test')
  await page.getByLabel('Password').fill('not-a-real-password')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.getByRole('link', { name: 'Budget in use' }).click()
  await expect(page.getByRole('heading', { name: 'Active plan' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Active plan' })).toBeVisible()
  await page.goto('/budgets/2')
  await expect(page.getByRole('heading', { name: 'Other plan' })).toBeVisible()
  await expect(page.getByText(/Totals include shown items only/)).toBeVisible()
  await expect(page.locator('.budget-summary')).toContainText('700.00')
  await expect(page.locator('.budget-summary')).toContainText('428.00')
  await expect(page.locator('.budget-summary')).toContainText('272.00')
  const rows = page.getByRole('row')
  for (const [index, color] of ['low', 'low', 'middle', 'middle', 'high', 'high', 'high'].entries()) {
    const progress = rows.nth(index + 1).locator('progress')
    await expect(progress).toHaveClass(new RegExp(color))
    await expect(rows.nth(index + 1)).toContainText(`${spending[index]!.toFixed(2)}% spent`)
  }
  await expect(rows.nth(6).locator('progress')).toHaveJSProperty('value', 100)
  await expect(rows.nth(6)).not.toContainText('Over budget')
  await expect(rows.nth(7)).toContainText('Over budget')
  await expect(rows.nth(7)).toContainText('-25.00')
  await expect(rows.nth(7).locator('progress')).toHaveJSProperty('value', 0)
  await expect(rows.nth(7).locator('progress')).toHaveAttribute('aria-hidden', 'true')
  await expect(rows.nth(7).getByText('125.00% spent')).toHaveClass('over-budget-percentage')
  await expect(rows.nth(8)).toContainText('Not applicable')
  await expect(rows.nth(8)).toContainText('Over budget')
  await page.getByRole('button', { name: 'Add category limit' }).click()
  await page.getByRole('combobox', { name: 'Category' }).selectOption('1')
  await page.getByLabel('Limit', { exact: true }).fill('100')
  const write = page.waitForRequest((request) => request.url().endsWith('/api/budget/2/additem') && request.method() === 'POST')
  await page.getByRole('button', { name: 'Save limit' }).click()
  await write
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.goto('/budgets/3')
  await expect(page.getByText('Budget not found.')).toBeVisible()
})

test('long budget item lists remain accessible without hiding navigation', async ({ page }, testInfo) => {
  const budget = { id: 8, name: 'Long plan', startDate: '2026-01-01', endDate: '2026-01-31', budgetType: 1, isInUse: true }
  await page.route(/\/api\/budget\/(?:inuse|8\/items)$/, async (route) => {
    if (route.request().url().endsWith('/inuse')) return route.fulfill({ json: budget })
    await route.fulfill({ json: Array.from({ length: 25 }, (_, i) => ({ id: i + 1, transactionCategoryId: i + 1, transactionCategoryName: `Category ${i + 1}`, limitAmount: 100, spentAmount: i, progress: i })) })
  })
  await page.goto('/login')
  await page.getByLabel('Email').fill('demo@example.test')
  await page.getByLabel('Password').fill('not-a-real-password')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.getByRole('link', { name: 'Budget in use' }).click()
  const region = page.getByRole('region', { name: 'Budget category limits' })
  await expect(region).toBeVisible()
  if (testInfo.project.name === 'desktop') {
    expect(await region.evaluate((node) => node.scrollHeight > node.clientHeight)).toBe(true)
    await region.focus()
    await page.keyboard.press('End')
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeInViewport()
  } else {
    expect(await region.evaluate((node) => node.scrollHeight === node.clientHeight)).toBe(true)
    await page.getByRole('button', { name: 'Sign out' }).scrollIntoViewIfNeeded()
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeInViewport()
  }
  await expect(page.getByRole('row').last().getByRole('button', { name: 'Edit' })).toBeAttached()
})

test('active budget handles empty and service-error states separately', async ({ page }) => {
  let serviceError = false
  await page.route(/\/api\/budget\/inuse$/, async (route) => {
    if (serviceError) return route.fulfill({ status: 400, json: 'Budget service failed.' })
    await route.fulfill({ json: { id: 0 } })
  })
  await page.goto('/login')
  await page.getByLabel('Email').fill('demo@example.test')
  await page.getByLabel('Password').fill('not-a-real-password')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.getByRole('link', { name: 'Budget in use' }).click()
  await expect(page.getByText('No budget is in use.')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Manage budgets' })).toBeVisible()
  serviceError = true
  await page.reload()
  await expect(page.getByRole('alert')).toHaveText('Budget service failed.')
  await expect(page.getByText('No budget is in use.')).toHaveCount(0)
})

test('budget item dialogs preserve uncertain writes and confirm removal', async ({ page }) => {
  let additions = 0
  let removals = 0
  let fail = true
  await page.route(/\/api\/budget\/1\/(?:additem|removeitem\/1)$/, async (route) => {
    if (route.request().method() === 'POST') {
      additions++
      if (fail) return route.fulfill({ status: 503, json: 'Temporarily unavailable.' })
    } else removals++
    await route.fallback()
  })
  await page.goto('/login')
  await page.getByLabel('Email').fill('demo@example.test')
  await page.getByLabel('Password').fill('not-a-real-password')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.getByRole('link', { name: 'Budgets', exact: true }).click()
  await page.getByLabel('Name', { exact: true }).fill('Plan')
  await page.getByRole('button', { name: 'Save budget' }).click()
  await page.getByRole('link', { name: 'Details' }).click()
  const add = page.getByRole('button', { name: 'Add category limit' })
  await add.click()
  const dialog = page.getByRole('dialog', { name: 'Add category limit' })
  await dialog.getByLabel('Category').selectOption('1')
  await dialog.getByLabel('Limit').fill('50')
  const accessibility = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  expect(accessibility.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')).toEqual([])
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab')
    expect(await dialog.evaluate((node) => node.contains(document.activeElement))).toBe(true)
  }
  await page.goBack()
  await expect(page.getByRole('dialog', { name: 'Discard this work?' })).toBeVisible()
  await page.getByRole('button', { name: 'Keep editing' }).click()
  await expect(dialog.getByLabel('Limit')).toHaveValue('50')
  await dialog.getByRole('button', { name: 'Save limit' }).click()
  await expect(dialog.getByRole('alert')).toHaveText('Temporarily unavailable.')
  await expect(dialog.getByLabel('Limit')).toHaveValue('50')
  await expect(dialog.getByRole('button', { name: 'Save limit' })).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: 'Discard this work?' })).toBeVisible()
  await page.getByRole('button', { name: 'Keep editing' }).click()
  await expect(dialog.getByLabel('Limit')).toHaveValue('50')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Discard and close' }).click()
  await expect(add).toBeFocused()
  expect(additions).toBe(1)
  fail = false
  await add.click()
  await page.getByRole('combobox', { name: 'Category' }).selectOption('1')
  await page.getByLabel('Limit', { exact: true }).fill('100')
  await page.getByRole('button', { name: 'Save limit' }).click()
  const row = page.getByRole('row').filter({ hasText: 'Food' })
  await expect(row).toContainText('100.00')
  await row.getByRole('button', { name: 'Edit' }).click()
  await page.getByLabel('Limit', { exact: true }).fill('120')
  await page.getByRole('button', { name: 'Save limit' }).click()
  await expect(row).toContainText('120.00')
  await row.getByRole('button', { name: 'Remove' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
  expect(removals).toBe(0)
  await row.getByRole('button', { name: 'Remove' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Remove limit' }).click()
  await expect(row).toHaveCount(0)
  expect(removals).toBe(1)
  await expect(page.getByRole('status')).toContainText('verify')
})

test('transaction dialogs protect changes and long activity keeps navigation reachable', async ({ page }, testInfo) => {
  let deletes = 0
  await page.route(/\/api\/transaction(?:\/page|\/remove\/.*)$/, async (route) => {
    if (route.request().url().includes('/remove/')) { deletes++; await route.fulfill({ status: 200 }); return }
    const rows = Array.from({ length: 20 }, (_, i) => ({
      id: `row-${i}`, transactionDate: '2026-01-15', transactionCategoryId: 1, amount: i + 1, additionalNote: `Transaction ${i}`,
    }))
    await route.fulfill({ json: { result: rows, totalCount: rows.length } })
  })
  await page.goto('/login')
  await page.getByLabel('Email').fill('demo@example.test')
  await page.getByLabel('Password').fill('not-a-real-password')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.getByRole('link', { name: 'Transactions', exact: true }).click()
  const add = page.getByRole('button', { name: 'Add transactions' })
  await add.click()
  const dialog = page.getByRole('dialog', { name: 'Add transactions' })
  await expect(dialog).toBeVisible()
  const scan = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  expect(scan.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')).toEqual([])
  for (let i = 0; i < 10; i++) {
    await page.keyboard.press('Tab')
    expect(await dialog.evaluate((node) => node.contains(document.activeElement))).toBe(true)
  }
  await dialog.getByLabel('Amount').fill('42')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: 'Discard this work?' })).toBeVisible()
  await page.getByRole('button', { name: 'Keep editing' }).click()
  await expect(dialog.getByLabel('Amount')).toHaveValue('42')
  await page.goBack()
  await expect(page.getByRole('dialog', { name: 'Discard this work?' })).toBeVisible()
  await page.getByRole('button', { name: 'Keep editing' }).click()
  await expect(dialog.getByLabel('Amount')).toHaveValue('42')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Discard and close' }).click()
  await expect(add).toBeFocused()
  await expect(page.getByRole('button', { name: 'Start new batch' })).toHaveCount(0)
  await page.getByRole('row').filter({ hasText: 'Transaction 0' }).getByRole('button', { name: 'Delete' }).click()
  const confirmation = page.getByRole('dialog', { name: 'Delete transaction' })
  await expect(confirmation).toContainText('Food')
  await expect(confirmation).toContainText('1.00')
  await confirmation.getByRole('button', { name: 'Cancel' }).click()
  expect(deletes).toBe(0)
  if (testInfo.project.name === 'desktop') {
    const region = page.getByRole('region', { name: 'Transaction activity' })
    expect(await region.evaluate((node) => node.scrollHeight > node.clientHeight)).toBe(true)
    await region.evaluate((node) => { node.scrollTop = node.scrollHeight })
    const signOut = page.getByRole('button', { name: 'Sign out' })
    await expect(signOut).toBeInViewport()
  } else {
    await page.getByRole('button', { name: 'Sign out' }).scrollIntoViewIfNeeded()
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeInViewport()
  }
})

test('registration and keyboard navigation', async ({ page }) => {
  await page.goto('/register')
  await page.getByLabel('Email').fill('new@example.test')
  await page.getByLabel('Password', { exact: true }).fill('not-a-real-password')
  await page.getByLabel('Confirm password').fill('not-a-real-password')
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByText('Account created.')).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: 'Sign in' })).toBeFocused()
  await page.getByRole('link', { name: 'Sign in' }).click()
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
  await expect(page.getByLabel('Password')).toBeVisible()
})
