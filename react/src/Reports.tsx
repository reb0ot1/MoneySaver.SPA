import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api } from './api'
import { categoryName } from './types'
import type { ChartData, ReportItem } from './types'

const money = (value: number) => new Intl.NumberFormat(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)
const today = () => { const date = new Date(); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}` }
type Dates = { from: string; to: string }
type View = 'chart' | 'table'

function ViewButton({ view, setView }: { view: View; setView: (view: View) => void }) {
  return <button type="button" className="secondary" onClick={() => setView(view === 'chart' ? 'table' : 'chart')}>{view === 'chart' ? 'Show table' : 'Show chart'}</button>
}

function QueryState({ loading, error }: { loading: boolean; error: unknown }) {
  if (loading) return <p>Loading…</p>
  if (error) return <p className="error" role="alert">{error instanceof Error ? error.message : 'Unable to load report.'}</p>
  return null
}

function Chart({ data, view, title }: { data: ChartData; view: View; title: string }) {
  const rows = data.categories.map((name, index) => Object.fromEntries([['period', name], ...data.series.map((series) => [series.name, series.data[index]])]))
  const colors = ['#356b65', '#cb8155', '#7886aa', '#b26d83', '#aa984d']
  if (!rows.length || !data.series.length || data.series.every((series) => series.data.every((value) => value == null))) return <p className="muted">No data for this period.</p>
  return <>{view === 'chart' && <div className="chart" aria-hidden="true"><ResponsiveContainer width="100%" height={280}><BarChart data={rows} accessibilityLayer={false}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="period" /><YAxis /><Tooltip /><Legend />{data.series.map((series, index) => <Bar key={`${series.name}-${index}`} dataKey={series.name} fill={colors[index % colors.length]} />)}</BarChart></ResponsiveContainer></div>}<div className={view === 'chart' ? 'sr-only' : 'table-wrap'}><table><caption>{title}</caption><thead><tr><th>Period</th>{data.series.map((series, index) => <th key={`${series.name}-${index}`}>{series.name}</th>)}</tr></thead><tbody>{data.categories.map((category, i) => <tr key={`${category}-${i}`}><td>{category}</td>{data.series.map((series, index) => <td key={`${series.name}-${index}`}>{series.data[i] == null ? '—' : money(series.data[i]!)}</td>)}</tr>)}</tbody></table></div></>
}

function CategoryChart({ items, view }: { items: ReportItem[]; view: View }) {
  const sorted = [...items].sort((a, b) => b.amount - a.amount)
  if (!sorted.length) return <p className="muted">No data for this period.</p>
  return <>{view === 'chart' && <div className="chart report-category-chart" aria-hidden="true"><ResponsiveContainer width="100%" height={Math.max(180, sorted.length * 38)}><BarChart data={sorted} accessibilityLayer={false} layout="vertical" margin={{ left: 0, right: 20 }}><CartesianGrid strokeDasharray="3 3" /><XAxis type="number" /><YAxis dataKey="name" type="category" width={125} tickFormatter={(value: string) => value.length > 18 ? `${value.slice(0, 17)}…` : value} /><Tooltip /><Bar dataKey="amount" fill="#356b65" /></BarChart></ResponsiveContainer></div>}<div className={view === 'chart' ? 'sr-only' : 'table-wrap'}><table className="report-category-table"><caption>Spending by category, highest to lowest</caption><thead><tr><th>Category</th><th>Amount</th></tr></thead><tbody>{sorted.map((item, index) => <tr key={`${item.name}-${index}`}><td>{item.name}</td><td>{money(item.amount)}</td></tr>)}</tbody></table></div></>
}

export function Reports() {
  const categories = useQuery({ queryKey: ['categories'], queryFn: api.categories })
  const [initialDates] = useState<Dates>(() => { const end = today(); return { from: `${end.slice(0, 4)}-01-01`, to: end } })
  const [draft, setDraft] = useState<Dates>(initialDates)
  const [applied, setApplied] = useState<Dates>(initialDates)
  const [filterOpen, setFilterOpen] = useState(false)
  const [filterError, setFilterError] = useState('')
  const [selected, setSelected] = useState<number[] | null>(null)
  const [categoryView, setCategoryView] = useState<View>('chart')
  const [periodView, setPeriodView] = useState<View>('chart')
  const [trendView, setTrendView] = useState<View>('chart')
  const trigger = useRef<HTMLButtonElement>(null)
  const allIds = categories.data?.map((category) => category.transactionCategoryId) ?? []
  const selectedIds = selected === null ? allIds : selected.filter((id) => allIds.includes(id))
  const dates = { from: `${applied.from}T00:00:00`, to: `${applied.to}T23:59:59.999` }
  const allFilter = { ...dates, categoryIds: allIds }
  const trendFilter = { ...dates, categoryIds: selectedIds }
  const ready = !!categories.data && allIds.length > 0
  const expense = useQuery({ queryKey: ['reports', 'expenses', allFilter], queryFn: () => api.expenses(allFilter), enabled: ready })
  const period = useQuery({ queryKey: ['reports', 'period', allFilter], queryFn: () => api.expensePeriod(allFilter), enabled: ready })
  const trends = useQuery({ queryKey: ['reports', 'categories', trendFilter], queryFn: () => api.expenseCategories(trendFilter), enabled: ready && selectedIds.length > 0 })
  function closeFilter() {
    setDraft(applied)
    setFilterError(''); setFilterOpen(false); trigger.current?.focus()
  }
  return <>
    <header className="page-header"><p className="eyebrow">MONEYSAVER</p><h1>Reports</h1><p className="muted">See the patterns behind your spending.</p></header>
    <div className="report-filter-bar" onKeyDown={(event) => { if (filterOpen && event.key === 'Escape') { event.preventDefault(); closeFilter() } }}>
      <button ref={trigger} type="button" aria-expanded={filterOpen} aria-controls="report-filters" onClick={() => filterOpen ? closeFilter() : setFilterOpen(true)}>Filters</button>
      <span>{applied.from} – {applied.to}</span>
      {filterOpen && <div id="report-filters" className="report-filter-panel">
        <form className="stack" noValidate onSubmit={(event) => {
          event.preventDefault()
          if (!draft.from || !draft.to || draft.from > draft.to) { setFilterError('Choose a valid date range with the start on or before the end.'); return }
          setApplied(draft); setFilterError(''); setFilterOpen(false); trigger.current?.focus()
        }}>
          <div className="row"><label>From<input type="date" required value={draft.from} onChange={(event) => setDraft({ ...draft, from: event.target.value })} /></label><label>To<input type="date" required value={draft.to} onChange={(event) => setDraft({ ...draft, to: event.target.value })} /></label></div>
          {filterError && <p className="error" role="alert">{filterError}</p>}
          <div className="actions"><button type="submit">Apply filters</button><button type="button" className="secondary" onClick={closeFilter}>Cancel</button></div>
        </form>
      </div>}
    </div>
    <p className="muted">The current reports service may include the full calendar months containing the selected dates, rather than only the selected days.</p>
      <QueryState loading={categories.isLoading} error={categories.error} />
      {categories.data?.length === 0 && <p className="muted">No categories available for reports.</p>}
      {categories.data && categories.data.length > 0 && <>
        <section className="card"><div className="card-heading"><h2>Spending by category</h2><ViewButton view={categoryView} setView={setCategoryView} /></div><QueryState loading={expense.isLoading} error={expense.error} />{expense.data && <CategoryChart items={expense.data} view={categoryView} />}</section>
        <section className="card"><div className="card-heading"><h2>Spending over time</h2><ViewButton view={periodView} setView={setPeriodView} /></div><QueryState loading={period.isLoading} error={period.error} />{period.data && <Chart data={period.data} view={periodView} title="Spending over time" />}</section>
        <section className="card"><div className="card-heading"><h2>Category trends</h2><ViewButton view={trendView} setView={setTrendView} /></div><label>Trend categories<select multiple value={selectedIds.map(String)} onChange={(event) => setSelected(Array.from(event.target.selectedOptions, (option) => Number(option.value)))}>{categories.data.map((category) => <option key={category.transactionCategoryId} value={category.transactionCategoryId}>{categoryName(categories.data!, category.transactionCategoryId)}</option>)}</select></label><p className="muted">Use Ctrl or Command to select multiple categories.</p>
          {selectedIds.length === 0 ? <p>Select at least one category to view trends.</p> : <><QueryState loading={trends.isLoading} error={trends.error} />{trends.data && <Chart data={trends.data} view={trendView} title="Category trends" />}</>}
        </section>
      </>}
  </>
}
