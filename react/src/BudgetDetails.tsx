import { useEffect, useState } from 'react'
import { Link, useBlocker, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, ApiError } from './api'
import { Dialog } from './Dialog'
import { categoryName } from './types'
import type { BudgetItem } from './types'

const money = (value: number) => new Intl.NumberFormat(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)
const message = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong.'

export function BudgetDetails({ active = false }: { active?: boolean }) {
  const { id } = useParams()
  const numericId = Number(id)
  const validId = Number.isSafeInteger(numericId) && numericId > 0
  const client = useQueryClient()
  const budget = useQuery({
    queryKey: active ? ['budget', 'active'] : ['budget', 'detail', numericId],
    queryFn: () => active ? api.activeBudget() : api.budget(numericId),
    enabled: active || validId,
  })
  const current = budget.data && budget.data.id > 0 ? budget.data : null
  const items = useQuery({ queryKey: ['budget-items', current?.id], queryFn: () => api.budgetItems(current!.id), enabled: !!current })
  const categories = useQuery({ queryKey: ['categories'], queryFn: api.categories })
  const [dialog, setDialog] = useState<'add' | 'edit' | 'remove' | null>(null)
  const [item, setItem] = useState<BudgetItem | null>(null)
  const [category, setCategory] = useState('')
  const [limit, setLimit] = useState('')
  const [opener, setOpener] = useState<HTMLElement | null>(null)
  const [dirty, setDirty] = useState(false)
  const [uncertainWrite, setUncertainWrite] = useState(false)
  const [discardPrompt, setDiscardPrompt] = useState(false)
  const [notice, setNotice] = useState('')
  const save = useMutation({
    mutationFn: () => item
      ? api.updateBudgetItem(current!.id, { ...item, transactionCategoryId: Number(category), limitAmount: Number(limit) })
      : api.addBudgetItem(current!.id, { transactionCategoryId: Number(category), limitAmount: Number(limit) }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['budget-items', current!.id] })
      setDirty(false); setDialog(null); setNotice(item ? 'Limit updated.' : 'Limit added.')
    },
    onError: async (error) => {
      if (error instanceof ApiError && error.uncertain) {
        setUncertainWrite(true)
        await client.invalidateQueries({ queryKey: ['budget-items', current!.id] })
      }
    },
  })
  const remove = useMutation({
    mutationFn: () => api.removeBudgetItem(current!.id, item!.id),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['budget-items', current!.id] })
      setDialog(null)
      setNotice('Removal requested. Check the list to verify the result before retrying.')
    },
    onError: async (error) => {
      if (error instanceof ApiError && error.uncertain) {
        setUncertainWrite(true)
        await client.invalidateQueries({ queryKey: ['budget-items', current!.id] })
      }
    },
  })
  const busy = save.isPending || remove.isPending
  const pending = !!dialog && (busy || dirty || uncertainWrite)
  const blocker = useBlocker(pending)
  const confirmingDiscard = discardPrompt || (blocker.state === 'blocked' && !busy)
  useEffect(() => {
    if (!pending) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [pending])
  useEffect(() => {
    if (blocker.state === 'blocked' && !dialog) blocker.reset()
  }, [blocker, dialog])
  function open(kind: 'add' | 'edit' | 'remove', target: BudgetItem | null, element: HTMLElement) {
    save.reset(); remove.reset(); setNotice(''); setItem(target); setCategory(target ? String(target.transactionCategoryId) : ''); setLimit(target ? String(target.limitAmount) : '')
    setDirty(false); setUncertainWrite(false); setDiscardPrompt(false); setOpener(element); setDialog(kind)
  }
  function keepEditing() { setDiscardPrompt(false); if (blocker.state === 'blocked') blocker.reset() }
  function close() {
    if (busy) return
    if (confirmingDiscard) { keepEditing(); return }
    if (dirty || uncertainWrite) { setDiscardPrompt(true); return }
    setDialog(null)
  }
  function discard() {
    setDiscardPrompt(false); setDirty(false); setUncertainWrite(false); setDialog(null)
    if (blocker.state === 'blocked') blocker.proceed()
  }
  const totalLimit = items.data?.reduce((sum, value) => sum + value.limitAmount, 0) ?? 0
  const totalSpent = items.data?.reduce((sum, value) => sum + value.spentAmount, 0) ?? 0
  return <>
    <header className="page-header"><p className="eyebrow">MONEYSAVER</p><h1>{active ? 'Budget in use' : 'Budget details'}</h1><p className="muted">Review category limits and spending.</p></header>
    {!active && !validId && <p className="error" role="alert">Invalid budget ID.</p>}
    {budget.isLoading && (active || validId) && <p>Loading budget…</p>}
    {budget.error && <p className="error" role="alert">{message(budget.error)}</p>}
    {!budget.isLoading && !budget.error && (active || validId) && !current && <p>{active ? 'No budget is in use.' : 'Budget not found.'} <Link to="/budgets">Manage budgets</Link></p>}
    {current && <>
      <section className="card">
        <div className="card-heading"><div><h2>{current.name}</h2><p className="muted">{current.startDate?.slice(0, 10)} – {current.endDate?.slice(0, 10)}</p></div><Link to="/budgets">Manage budgets</Link></div>
        {items.isLoading && <p>Loading category limits…</p>}
        {items.error && <p className="error" role="alert">{message(items.error)}</p>}
        {items.data && <>
          <p className="error">The current API may omit budget categories with no spending. Totals include shown items only and may be incomplete; copying budget items is unavailable.</p>
          <div className="budget-summary"><div><span>Limit</span><strong>{money(totalLimit)}</strong></div><div><span>Spent</span><strong>{money(totalSpent)}</strong></div><div><span>Left</span><strong>{money(totalLimit - totalSpent)}</strong></div></div>
        </>}
      </section>
      <section className="card">
        <div className="card-heading"><h2>Category limits</h2><button type="button" onClick={(event) => open('add', null, event.currentTarget)} disabled={categories.isLoading || !categories.data?.length}>Add category limit</button></div>
        {categories.error && <p className="error" role="alert">{message(categories.error)}</p>}
        {categories.data?.length === 0 && <p>Add a <Link to="/categories">category</Link> before adding a limit.</p>}
        {notice && <p role="status">{notice}</p>}
        {items.data && (items.data.length ? <div className="table-wrap budget-item-list" tabIndex={0} role="region" aria-label="Budget category limits"><table><thead><tr><th>Category</th><th>Limit</th><th>Spent</th><th>Left</th><th>Percentage spent</th><th>Actions</th></tr></thead><tbody>
          {items.data.map((entry) => {
            const percentage = entry.limitAmount > 0 ? entry.spentAmount / entry.limitAmount * 100 : null
            const level = percentage === null ? '' : percentage < 33 ? 'low' : percentage < 67 ? 'middle' : 'high'
            const overBudget = entry.spentAmount > entry.limitAmount
            return <tr key={entry.id}><td>{categories.data ? categoryName(categories.data, entry.transactionCategoryId) : entry.transactionCategoryName}</td><td>{money(entry.limitAmount)}</td><td>{money(entry.spentAmount)}</td><td>{money(entry.limitAmount - entry.spentAmount)}</td><td>
              {percentage === null ? 'Not applicable' : <><span className={overBudget ? 'over-budget-percentage' : undefined}>{money(percentage)}% spent</span><progress className={`budget-progress ${level}`} aria-label={overBudget ? undefined : `${categories.data ? categoryName(categories.data, entry.transactionCategoryId) : entry.transactionCategoryName}: ${money(percentage)}% spent`} aria-hidden={overBudget || undefined} max={100} value={overBudget ? 0 : Math.max(0, Math.min(100, percentage))} /></>}
              {overBudget && <strong className="over-budget">Over budget</strong>}
            </td><td><div className="actions"><button type="button" className="secondary small" onClick={(event) => open('edit', entry, event.currentTarget)}>Edit</button><button type="button" className="secondary small" onClick={(event) => open('remove', entry, event.currentTarget)}>Remove</button></div></td></tr>
          })}
        </tbody></table></div> : <p className="muted">No category limits reported.</p>)}
      </section>
    </>}
    {dialog && <Dialog title={confirmingDiscard ? 'Discard this work?' : dialog === 'add' ? 'Add category limit' : dialog === 'edit' ? 'Edit category limit' : 'Remove category limit'} returnFocus={opener} onClose={close}>
      {confirmingDiscard ? <><p>{uncertainWrite ? 'The result is unconfirmed. Check the budget before retrying. Discard this information?' : 'Your unsaved changes will be lost.'}</p><div className="actions"><button type="button" className="secondary" onClick={keepEditing}>Keep editing</button><button type="button" className="danger" onClick={discard}>Discard and close</button></div></>
      : dialog === 'remove' ? <><p>Remove the limit for {item && (categories.data ? categoryName(categories.data, item.transactionCategoryId) : item.transactionCategoryName)}?</p>{remove.error && <p className="error" role="alert">{message(remove.error)}</p>}{uncertainWrite && <p className="error">The result is unconfirmed. Check the budget before retrying.</p>}<div className="actions"><button type="button" className="secondary" onClick={close} disabled={busy}>Cancel</button><button type="button" className="danger" disabled={busy || uncertainWrite} onClick={() => remove.mutate()}>{busy ? 'Removing…' : 'Remove limit'}</button></div></>
      : <form className="stack" onSubmit={(event) => { event.preventDefault(); save.mutate() }} onChange={() => setDirty(true)}>
        <label>Category<select required value={category} disabled={busy} onChange={(event) => setCategory(event.target.value)}><option value="">Select category</option>{categories.data?.map((value) => <option key={value.transactionCategoryId} value={value.transactionCategoryId}>{categoryName(categories.data!, value.transactionCategoryId)}</option>)}</select></label>
        <label>Limit<input type="number" min="0" step="any" required value={limit} disabled={busy} onChange={(event) => setLimit(event.target.value)} /></label>
        {save.error && <p className="error" role="alert">{message(save.error)}</p>}
        {uncertainWrite && <p className="error">The save may have succeeded. Check the budget before retrying.</p>}
        <div className="actions"><button disabled={busy || uncertainWrite}>{busy ? 'Saving…' : 'Save limit'}</button><button type="button" className="secondary" disabled={busy} onClick={close}>Cancel</button></div>
      </form>}
    </Dialog>}
  </>
}
