import { useEffect, useState } from 'react'
import { Link, useBlocker } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, ApiError } from './api'
import { categoryName } from './types'
import { Dialog } from './Dialog'
import type { ReactNode } from 'react'
import type { Budget, Category, Transaction } from './types'

const money = (value: number) => new Intl.NumberFormat(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)
const today = () => { const date = new Date(); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}` }
const dateOnly = (value: string) => value?.slice(0, 10) ?? ''
const message = (error: unknown) => error instanceof Error ? error.message : typeof error === 'string' ? error : 'Something went wrong.'
const uncertain = (error: unknown) => error instanceof ApiError && error.uncertain

function Notice({ error }: { error: unknown }) {
  return error ? <p className="error" role="alert">{message(error)}</p> : null
}

function Header({ title, description }: { title: string; description: string }) {
  return <header className="page-header"><p className="eyebrow">MONEYSAVER</p><h1>{title}</h1><p className="muted">{description}</p></header>
}

function QueryState({ loading, error }: { loading: boolean; error: unknown }) {
  if (loading) return <p>Loading…</p>
  return <Notice error={error} />
}

export function Dashboard() {
  const transactions = useQuery({ queryKey: ['transactions', 'recent'], queryFn: () => api.transactions(0, 10) })
  const categories = useQuery({ queryKey: ['categories'], queryFn: api.categories })
  const budget = useQuery({ queryKey: ['budget', 'active'], queryFn: api.activeBudget })
  const items = useQuery({ queryKey: ['budget-items', budget.data?.id], queryFn: () => api.budgetItems(budget.data!.id), enabled: !!budget.data?.id })
  return <><Header title="Your overview" description="A little clarity for your everyday finances." />
    <div className="cards">
      <section className="card"><div className="card-heading"><h2>Recent transactions</h2><Link to="/transactions">View all →</Link></div>
        <QueryState loading={transactions.isLoading || categories.isLoading} error={transactions.error || categories.error} />
        {transactions.data && categories.data && (transactions.data.result?.length ? <ul className="clean-list">{transactions.data.result.map((transaction) => <li key={transaction.id}><span>{categoryName(categories.data, transaction.transactionCategoryId)}<small>{dateOnly(transaction.transactionDate)}</small></span><strong>{money(transaction.amount)}</strong></li>)}</ul> : <p className="muted">No transactions yet.</p>)}
      </section>
      <section className="card"><div className="card-heading"><h2>Active budget</h2><Link to="/budgets">Manage →</Link></div><QueryState loading={budget.isLoading} error={budget.error} />
        {budget.data && (budget.data.id ? <><h3>{budget.data.name}</h3><p className="muted">{dateOnly(budget.data.startDate)} – {dateOnly(budget.data.endDate)}</p><QueryState loading={items.isLoading} error={items.error} />
          {items.data && (items.data.length ? <ul className="clean-list">{[...items.data].sort((a, b) => b.spentAmount - a.spentAmount).slice(0, 10).map((item) => <li key={item.id}><span>{categories.data ? categoryName(categories.data, item.transactionCategoryId) : item.transactionCategoryName}</span><strong>{money(item.spentAmount)}</strong></li>)}</ul> : <p className="muted">No spending reported for budget categories.</p>)}</> : <p className="muted">No active budget. <Link to="/budgets">Create or activate one.</Link></p>)}
      </section>
    </div>
  </>
}

export function Categories() {
  const client = useQueryClient()
  const categories = useQuery({ queryKey: ['categories'], queryFn: api.categories })
  const [name, setName] = useState('')
  const [parent, setParent] = useState('')
  const [editing, setEditing] = useState<Category | null>(null)
  const mutation = useMutation({ mutationFn: () => api.saveCategory({ ...(editing ? { transactionCategoryId: editing.transactionCategoryId } : {}), name: name.trim(), parentId: parent ? Number(parent) : null }, !!editing), onSuccess: async () => { await client.invalidateQueries({ queryKey: ['categories'] }); setName(''); setParent(''); setEditing(null) } })
  function edit(category: Category) { setEditing(category); setName(category.name); setParent(category.parentId?.toString() ?? ''); mutation.reset() }
  const parents = categories.data?.filter((item) => item.parentId == null) ?? []
  const children = new Map<number, Category[]>()
  for (const category of categories.data ?? []) {
    if (category.parentId != null) children.set(category.parentId, [...(children.get(category.parentId) ?? []), category])
  }
  const visited = new Set<number>()
  function categoryRow(category: Category, unresolved = false): ReactNode {
    if (visited.has(category.transactionCategoryId)) return null
    visited.add(category.transactionCategoryId)
    const descendants = (children.get(category.transactionCategoryId) ?? []).map((child) => categoryRow(child)).filter((child) => child !== null)
    return <li key={category.transactionCategoryId}><div className={`category-row${category.parentId == null ? ' category-root' : ''}`}><span><strong>{category.name}</strong>{unresolved && <small>Parent unavailable or cyclic (ID {category.parentId})</small>}</span><button type="button" className="secondary small" onClick={() => edit(category)} disabled={mutation.isPending}>Edit</button></div>{descendants.length > 0 && <ul className="category-children">{descendants}</ul>}</li>
  }
  const roots = parents.map((category) => categoryRow(category))
  const unresolved = (categories.data ?? []).filter((category) => !visited.has(category.transactionCategoryId)).map((category) => categoryRow(category, true))
  const parentAvailable = !parent || parents.some((item) => String(item.transactionCategoryId) === parent && item.transactionCategoryId !== editing?.transactionCategoryId)
  return <><Header title="Categories" description="Organize the things you spend on." /><div className="cards">
    <section className="card"><h2>{editing ? 'Edit category' : 'New category'}</h2><form className="stack" onSubmit={(event) => { event.preventDefault(); mutation.mutate() }}>
      <label>Name<input value={name} onChange={(e) => setName(e.target.value)} required disabled={mutation.isPending} /></label>
      <label>Parent category<select value={parent} onChange={(e) => setParent(e.target.value)} disabled={mutation.isPending}><option value="">None — top level</option>{!parentAvailable && <option value={parent}>Unavailable parent (ID {parent})</option>}{parents.filter((item) => item.transactionCategoryId !== editing?.transactionCategoryId).map((item) => <option key={item.transactionCategoryId} value={item.transactionCategoryId}>{item.name}</option>)}</select></label>
      <Notice error={mutation.error} /><div className="actions"><button disabled={mutation.isPending}>{editing ? 'Save changes' : 'Add category'}</button>{editing && <button type="button" className="secondary" disabled={mutation.isPending} onClick={() => { setEditing(null); setName(''); setParent(''); mutation.reset() }}>Cancel</button>}</div>
    </form></section>
    <section className="card"><h2>Your categories</h2><QueryState loading={categories.isLoading} error={categories.error} />
      {categories.data && (categories.data.length ? <div className="category-list" role="region" aria-label="Category hierarchy" tabIndex={0}><ul className="category-tree">{roots}{unresolved}</ul></div> : <p className="muted">Add a category to start recording transactions.</p>)}
    </section></div></>
}

type Entry = { key: string; date: string; category: string; amount: string; note: string; state: 'ready' | 'success' | 'failed' | 'uncertain'; detail: string }
function newEntry(): Entry { return { key: crypto.randomUUID(), date: today(), category: '', amount: '', note: '', state: 'ready', detail: '' } }

export function Transactions() {
  const client = useQueryClient()
  const categories = useQuery({ queryKey: ['categories'], queryFn: api.categories })
  const [page, setPage] = useState(0)
  const [search, setSearch] = useState('')
  const [appliedSearch, setAppliedSearch] = useState('')
  const transactions = useQuery({ queryKey: ['transactions', page, appliedSearch], queryFn: () => api.transactions(page * 20, 20, appliedSearch) })
  const [entries, setEntries] = useState<Entry[]>([newEntry()])
  const [editing, setEditing] = useState<Transaction | null>(null)
  const [dialog, setDialog] = useState<'add' | 'edit' | 'delete' | null>(null)
  const [dialogOpener, setDialogOpener] = useState<HTMLElement | null>(null)
  const [deleting, setDeleting] = useState<Transaction | null>(null)
  const [dirty, setDirty] = useState(false)
  const [discardPrompt, setDiscardPrompt] = useState(false)
  const [uncertainWrite, setUncertainWrite] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [writeMessage, setWriteMessage] = useState('')
  const pendingWork = !!dialog && (busy || dirty || uncertainWrite || (dialog === 'add' && entries.some((entry) => entry.state === 'failed' || entry.state === 'uncertain')))
  const blocker = useBlocker(pendingWork)
  const showingDiscard = discardPrompt || (blocker.state === 'blocked' && !busy)
  useEffect(() => {
    if (blocker.state === 'blocked' && !dialog) blocker.reset()
  }, [blocker, dialog])
  useEffect(() => {
    if (!pendingWork) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [pendingWork])
  function updateEntry(key: string, change: Partial<Entry>) { setEntries((previous) => previous.map((entry) => entry.key === key ? { ...entry, ...change } : entry)) }
  function closeDialog() {
    if (busy) return
    if (showingDiscard) { keepEditing(); return }
    if ((dialog === 'add' && (dirty || entries.some((entry) => entry.state === 'failed' || entry.state === 'uncertain'))) || (dialog === 'edit' && (dirty || uncertainWrite)) || (dialog === 'delete' && uncertainWrite)) {
      setDiscardPrompt(true)
      return
    }
    setDialog(null)
  }
  function discard() {
    setDiscardPrompt(false); setDialog(null); setDirty(false); setUncertainWrite(false)
    if (blocker.state === 'blocked') blocker.proceed()
  }
  function keepEditing() { setDiscardPrompt(false); if (blocker.state === 'blocked') blocker.reset() }
  function openAdd(opener: HTMLElement) { setDialogOpener(opener); setEntries([newEntry()]); setEditing(null); setError(''); setWriteMessage(''); setDirty(false); setUncertainWrite(false); setDialog('add') }
  function openEdit(transaction: Transaction, opener: HTMLElement) { setDialogOpener(opener); setEditing(transaction); setError(''); setWriteMessage(''); setDirty(false); setUncertainWrite(false); setDialog('edit') }
  function openDelete(transaction: Transaction, opener: HTMLElement) { setDialogOpener(opener); setDeleting(transaction); setError(''); setWriteMessage(''); setUncertainWrite(false); setDialog('delete') }
  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true); setError(''); setWriteMessage('')
    if (editing) {
      try {
        const result = await api.updateTransaction(editing)
        if (!result?.id) throw new ApiError('The server did not confirm the update. Check the transaction before trying again.', true)
        setEditing(null); setDirty(false); setDialog(null); setWriteMessage('Transaction updated.')
      } catch (e) { setError(message(e)); setUncertainWrite(uncertain(e)) }
    } else {
      for (const entry of entries.filter((item) => item.state === 'ready' || item.state === 'failed')) {
        try {
          const transaction = { id: entry.key, transactionDate: `${entry.date}T00:00:00`, transactionCategoryId: Number(entry.category), amount: Number(entry.amount), additionalNote: entry.note }
          const result = await api.createTransaction(transaction)
          if (!result?.id) throw new ApiError('Server did not confirm creation. Check the list before trying again.', true)
          updateEntry(entry.key, { state: 'success', detail: 'Saved' })
        } catch (e) { updateEntry(entry.key, { state: uncertain(e) ? 'uncertain' : 'failed', detail: message(e) }) }
      }
      setDirty(false)
    }
    await client.invalidateQueries({ queryKey: ['transactions'] })
    setBusy(false)
  }
  async function remove() {
    if (!deleting) return
    setBusy(true)
    setError(''); setWriteMessage('')
    try {
      await api.deleteTransaction(deleting.id)
      setWriteMessage('Delete requested. The current API cannot confirm deletion; refresh and verify before retrying.')
      setDialog(null)
    } catch (e) { setError(message(e)); setUncertainWrite(uncertain(e)) }
    await client.invalidateQueries({ queryKey: ['transactions'] })
    setBusy(false)
  }
  const hasUnresolved = entries.some((entry) => entry.state === 'failed' || entry.state === 'uncertain')
  return <><div className="transactions-heading"><Header title="Transactions" description="Keep track of where your money goes." /><button type="button" onClick={(event) => openAdd(event.currentTarget)}>Add transactions</button></div>
    {dialog && <Dialog title={showingDiscard ? 'Discard this work?' : dialog === 'add' ? 'Add transactions' : dialog === 'edit' ? 'Edit transaction' : 'Delete transaction'} onClose={closeDialog} returnFocus={dialogOpener}>
      {showingDiscard ? <><p>{(dialog === 'add' && hasUnresolved) || uncertainWrite ? 'Some results are failed or unconfirmed. Check your transactions before retrying. Close and discard this information?' : 'Your unsaved changes will be lost.'}</p><div className="actions"><button type="button" className="secondary" onClick={keepEditing}>Keep editing</button><button type="button" className="danger" onClick={discard}>Discard and close</button></div></>
      : dialog === 'delete' && deleting ? <><p>Delete this transaction?</p><p><strong>{dateOnly(deleting.transactionDate)} · {categories.data ? categoryName(categories.data, deleting.transactionCategoryId) : deleting.transactionCategoryId} · {money(deleting.amount)}</strong></p><Notice error={error} /><div className="actions"><button type="button" className="secondary" onClick={closeDialog} disabled={busy}>Cancel</button><button type="button" className="danger" onClick={() => void remove()} disabled={busy || uncertainWrite}>{busy ? 'Deleting…' : 'Delete transaction'}</button></div></>
      : <><QueryState loading={categories.isLoading} error={categories.error} />
      {categories.data?.length === 0 ? <p>Add a <Link to="/categories" onClick={() => setDialog(null)}>category</Link> before recording a transaction.</p> : categories.data && <form onSubmit={submit} className="stack" onChange={() => setDirty(true)}>
        {editing ? <div className="entry-grid">
          <label>Date<input type="date" value={dateOnly(editing.transactionDate)} required onChange={(e) => setEditing({ ...editing, transactionDate: `${e.target.value}T00:00:00` })} /></label>
          <label>Category<select required value={editing.transactionCategoryId} onChange={(e) => setEditing({ ...editing, transactionCategoryId: Number(e.target.value) })}>{categories.data.map((c) => <option key={c.transactionCategoryId} value={c.transactionCategoryId}>{categoryName(categories.data, c.transactionCategoryId)}</option>)}</select></label>
          <label>Amount<input type="number" step="any" required value={editing.amount} onChange={(e) => setEditing({ ...editing, amount: Number(e.target.value) })} /></label>
          <label>Note<input value={editing.additionalNote ?? ''} onChange={(e) => setEditing({ ...editing, additionalNote: e.target.value })} /></label>
        </div> : entries.map((entry, index) => <fieldset className="entry" key={entry.key} disabled={busy || entry.state === 'success' || entry.state === 'uncertain'}><legend>Entry {index + 1}</legend><div className="entry-grid">
          <label>Date<input type="date" value={entry.date} required onChange={(e) => updateEntry(entry.key, { date: e.target.value })} /></label>
          <label>Category<select required value={entry.category} onChange={(e) => updateEntry(entry.key, { category: e.target.value })}><option value="">Select category</option>{categories.data.map((c) => <option key={c.transactionCategoryId} value={c.transactionCategoryId}>{categoryName(categories.data, c.transactionCategoryId)}</option>)}</select></label>
          <label>Amount<input type="number" step="any" required value={entry.amount} onChange={(e) => updateEntry(entry.key, { amount: e.target.value })} /></label>
          <label>Note<input value={entry.note} onChange={(e) => updateEntry(entry.key, { note: e.target.value })} /></label>
          </div>{entry.detail && <p role="status">{entry.state}: {entry.detail}</p>}<button type="button" className="secondary small" onClick={() => { setDirty(true); setEntries((old) => old.filter((item) => item.key !== entry.key)) }} disabled={entries.length === 1}>Remove entry</button></fieldset>)}
        <Notice error={error} />{writeMessage && <p role="status">{writeMessage}</p>}
        <div className="actions"><button disabled={busy || (editing ? uncertainWrite : entries.every((item) => item.state === 'success' || item.state === 'uncertain'))}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Save entries'}</button>
          {editing ? null : <button className="secondary" type="button" disabled={entries.length >= 10 || busy} onClick={() => { setDirty(true); setEntries((old) => [...old, newEntry()]) }}>Add another</button>}
          <button className="secondary" type="button" disabled={busy} onClick={closeDialog}>Close</button>
        </div>
      </form>}
      </>}
    </Dialog>}
    <section className="card"><div className="card-heading"><h2>Activity</h2><form className="search" onSubmit={(e) => { e.preventDefault(); setPage(0); setAppliedSearch(search) }}><label className="sr-only" htmlFor="search">Search transactions</label><input id="search" placeholder="Search notes or category" value={search} onChange={(e) => setSearch(e.target.value)} /><button className="secondary">Search</button></form></div>
      {writeMessage && <p role="status">{writeMessage}</p>}
      <QueryState loading={transactions.isLoading} error={transactions.error} />
      {transactions.data && (transactions.data.result?.length ? <div className="table-wrap transaction-table" tabIndex={0} role="region" aria-label="Transaction activity"><table><thead><tr><th>Date</th><th>Category</th><th>Amount</th><th>Note</th><th>Actions</th></tr></thead><tbody>{transactions.data.result.map((t) => <tr key={t.id}><td>{dateOnly(t.transactionDate)}</td><td>{categories.data ? categoryName(categories.data, t.transactionCategoryId) : t.transactionCategoryId}</td><td>{money(t.amount)}</td><td>{t.additionalNote}</td><td><button className="secondary small" onClick={(event) => openEdit(t, event.currentTarget)}>Edit</button> <button className="secondary small" onClick={(event) => openDelete(t, event.currentTarget)}>Delete</button></td></tr>)}</tbody></table></div> : <p className="muted">No transactions to display.</p>)}
      {transactions.data && <div className="actions"><button className="secondary" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page + 1}</span><button className="secondary" disabled={(page + 1) * 20 >= transactions.data.totalCount} onClick={() => setPage(page + 1)}>Next</button></div>}
    </section></>
}

const budgetTypes = ['Weekly', 'Monthly', 'Yearly', 'Custom']
function emptyBudget(): Budget { return { id: 0, name: '', startDate: today(), endDate: today(), budgetType: 1, isInUse: false } }

export function Budgets() {
  const client = useQueryClient()
  const [page, setPage] = useState(1)
  const budgets = useQuery({ queryKey: ['budgets', page], queryFn: () => api.budgets(page, 20) })
  const [form, setForm] = useState<Budget>(emptyBudget())
  const [saveNotice, setSaveNotice] = useState('')
  useEffect(() => {
    if (!saveNotice) return
    const timer = window.setTimeout(() => setSaveNotice(''), 6000)
    return () => window.clearTimeout(timer)
  }, [saveNotice])
  async function refresh() { await Promise.all([client.invalidateQueries({ queryKey: ['budgets'] }), client.invalidateQueries({ queryKey: ['budget'] }), client.invalidateQueries({ queryKey: ['budget-items'] })]) }
  const save = useMutation({
    mutationFn: (budget: Budget) => api.saveBudget({ ...budget, startDate: `${dateOnly(budget.startDate)}T00:00:00`, endDate: `${dateOnly(budget.endDate)}T23:59:59.999` }),
    onSuccess: async (_result, submitted) => {
      await refresh()
      setForm(emptyBudget())
      setSaveNotice(submitted.id ? 'Budget updated.' : 'Budget created.')
    },
  })
  function editBudget(budget: Budget) { save.reset(); setSaveNotice(''); setForm(budget) }
  function cancelEdit() { save.reset(); setForm(emptyBudget()) }
  return <><Header title="Budgets" description="Make a plan, then follow your progress." />
    <div role="status" aria-live="polite" aria-atomic="true">{saveNotice && <p className="success-notice">{saveNotice}</p>}</div>
    <div className="cards budget-cards">
    <section className="card"><h2>{form.id ? 'Edit budget' : 'Create budget'}</h2><form className="stack budget-form" onSubmit={(e) => { e.preventDefault(); if (dateOnly(form.startDate) > dateOnly(form.endDate)) return; setSaveNotice(''); save.mutate(form) }}>
      <fieldset disabled={save.isPending} className="budget-fields">
      <label>Name<input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
      <div className="row"><label>Start date<input type="date" required value={dateOnly(form.startDate)} onChange={(e) => setForm({ ...form, startDate: e.target.value })} /></label><label>End date<input type="date" required min={dateOnly(form.startDate)} value={dateOnly(form.endDate)} onChange={(e) => setForm({ ...form, endDate: e.target.value })} /></label></div>
      <label>Type<select value={form.budgetType} onChange={(e) => setForm({ ...form, budgetType: Number(e.target.value) })}>{budgetTypes.map((name, i) => <option key={name} value={i}>{name}</option>)}</select></label>
      {form.id ? <label className="checkbox"><input type="checkbox" checked={form.isInUse} onChange={(e) => setForm({ ...form, isInUse: e.target.checked })} /> Set as in use</label> : <p className="muted">Create the budget first, then edit it to set it in use.</p>}<Notice error={save.error} />
      {uncertain(save.error) && <p className="error">The save may have succeeded. Check the budget list before trying again.</p>}
      <div className="actions"><button>{save.isPending ? 'Saving…' : 'Save budget'}</button>{form.id !== 0 && <button type="button" className="secondary" onClick={cancelEdit}>Cancel</button>}</div>
      </fieldset>
    </form></section>
    <section className="card"><h2>Your budgets</h2><QueryState loading={budgets.isLoading} error={budgets.error} />{budgets.data && (budgets.data.result?.length ? <div className="budget-list" role="region" aria-label="Budget list" tabIndex={0}><ul className="clean-list">{budgets.data.result.map((b) => <li key={b.id}><span><strong>{b.name}</strong>{b.isInUse && <span className="badge">In use</span>}<small>{dateOnly(b.startDate)} – {dateOnly(b.endDate)}</small></span><span className="actions"><Link to={`/budgets/${b.id}`}>Details</Link><button className="secondary small" onClick={() => editBudget(b)} disabled={save.isPending}>Edit</button></span></li>)}</ul></div> : <p className="muted">No budgets yet.</p>)}
      {budgets.data && <div className="actions"><button className="secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page}</span><button className="secondary" disabled={page * 20 >= budgets.data.totalCount} onClick={() => setPage(page + 1)}>Next</button></div>}
    </section></div>
  </>
}
