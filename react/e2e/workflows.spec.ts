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
  const items: BudgetItem[] = []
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
    } else if (/^\/api\/budget\/\d+\/items$/.test(url.pathname)) result = items
    else if (/^\/api\/budget\/\d+\/additem$/.test(url.pathname)) {
      result = { ...body, id: items.length + 1, transactionCategoryName: 'Food', spentAmount: 12, progress: 12 }
      items.push(result as BudgetItem)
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
  await expect(page.getByText('Food, Dining')).toBeVisible()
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
  await page.getByRole('button', { name: 'Details' }).click()
  await expect(page.getByText(/current API omits budget categories/)).toBeVisible()
  await page.getByRole('combobox', { name: 'Category' }).selectOption('1')
  await page.getByLabel('Limit').fill('100')
  await page.getByRole('button', { name: 'Save limit' }).click()
  await expect(page.getByText('Shown items only:')).toBeVisible()
  await page.getByRole('link', { name: 'Reports', exact: true }).click()
  await page.getByRole('button', { name: 'Apply filters' }).click()
  await expect(page.getByRole('heading', { name: 'Spending over time' })).toBeVisible()
  await page.getByText('View chart data as a table').first().click()
  await expect(page.getByRole('cell', { name: 'January' }).first()).toBeVisible()
  await page.getByRole('link', { name: 'Transactions', exact: true }).click()
  await page.getByRole('row').filter({ hasText: 'Dinner' }).getByRole('button', { name: 'Delete' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete transaction' }).click()
  await expect(page.getByText(/Delete requested/)).toBeVisible()
  await expect(page.getByRole('row').filter({ hasText: 'Dinner' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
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
  await page.getByRole('listitem').filter({ hasText: /^Plan 1In use/ }).getByRole('button', { name: 'Details' }).click()
  await expect(page.getByRole('heading', { name: 'Plan 1: category limits' })).toBeVisible()
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await expect(page.getByText('Page 2', { exact: true })).toBeVisible()
  const last = page.getByRole('listitem').filter({ hasText: 'Plan 21' })
  await last.getByRole('button', { name: 'Details' }).click()
  await expect(page.getByRole('heading', { name: 'Plan 21: category limits' })).toBeVisible()
  await last.getByRole('button', { name: 'Edit' }).click()
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Plan 21')
  await page.getByRole('button', { name: 'Previous', exact: true }).click()
  await expect(page.getByText('Page 1', { exact: true })).toBeVisible()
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
