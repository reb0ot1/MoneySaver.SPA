import { useEffect, useState, useSyncExternalStore } from 'react'
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { api, getSessionNotice, getToken, setToken, tokenIsCurrent } from './api'
import { Budgets, Categories, Dashboard, Transactions } from './pages'
import { BudgetDetails } from './BudgetDetails'
import { Reports } from './Reports'

function subscribe(callback: () => void) {
  window.addEventListener('session-change', callback)
  return () => window.removeEventListener('session-change', callback)
}

function AuthPage({ register = false, sessionNotice = null }: { register?: boolean; sessionNotice?: string | null }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)
  const [busy, setBusy] = useState(false)

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setError('')
    if (register && password !== confirmPassword) { setError('Passwords do not match.'); return }
    setBusy(true)
    try {
      if (register) { await api.register(email, password, confirmPassword); setSuccess(true) }
      else {
        const result = await api.login(email, password)
        if (!result?.token || !tokenIsCurrent(result.token)) throw new Error('The identity service returned an invalid session.')
        queryClient.clear()
        setToken(result.token)
        navigate('/')
      }
    } catch (e) { setError(e instanceof Error ? e.message : 'Request failed.') }
    finally { setBusy(false) }
  }

  return <main className="auth-page"><section className="auth-card">
    <Link to="/" className="brand">◈ MoneySaver</Link>
    <h1>{register ? 'Create your account' : 'Welcome back'}</h1>
    <p className="muted">A clearer view of your money.</p>
    {!register && sessionNotice && <p role="status">{sessionNotice}</p>}
    {error && <p className="error" role="alert">{error}</p>}
    {success ? <p>Account created. <Link to="/login">Sign in</Link></p> : <form onSubmit={submit} className="stack">
      <label>Email<input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
      <label>Password<input type="password" autoComplete={register ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
      {register && <label>Confirm password<input type="password" autoComplete="new-password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required /></label>}
      <button disabled={busy}>{busy ? 'Please wait…' : register ? 'Create account' : 'Sign in'}</button>
    </form>}
    {!success && <p className="muted">{register ? 'Already have an account?' : 'New here?'} <Link to={register ? '/login' : '/register'}>{register ? 'Sign in' : 'Create an account'}</Link></p>}
  </section></main>
}

export default function App() {
  const location = useLocation()
  const token = useSyncExternalStore(subscribe, getToken)
  const sessionNotice = useSyncExternalStore(subscribe, getSessionNotice)
  const queryClient = useQueryClient()
  const authenticated = tokenIsCurrent(token)
  useEffect(() => {
    if (!token) { queryClient.clear(); return }
    if (!tokenIsCurrent(token)) { setToken(null, true); return }
    const timer = window.setInterval(() => { if (!tokenIsCurrent(token)) setToken(null, true) }, 30_000)
    return () => window.clearInterval(timer)
  }, [token, queryClient])

  return <Routes>
    <Route path="/login" element={authenticated ? <Navigate to="/" replace /> : <AuthPage key="login" sessionNotice={sessionNotice} />} />
    <Route path="/register" element={authenticated ? <Navigate to="/" replace /> : <AuthPage key="register" register />} />
    <Route path="*" element={authenticated ? <div className={`shell${location.pathname === '/reports' ? ' reports-shell' : ''}`}>
      <aside><Link className="brand" to="/">◈ MoneySaver</Link><p className="sidebar-label">YOUR FINANCES</p>
        <nav aria-label="Main navigation">
          <NavLink end to="/">Overview</NavLink><NavLink to="/transactions">Transactions</NavLink><NavLink to="/budgets">Budgets</NavLink><NavLink to="/budget">Budget in use</NavLink><NavLink to="/reports">Reports</NavLink><NavLink to="/categories">Categories</NavLink>
        </nav>
        <button className="secondary logout" onClick={() => { queryClient.clear(); setToken(null) }}>Sign out</button>
      </aside>
      <main className="content" tabIndex={location.pathname === '/reports' ? 0 : undefined}><Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/transactions" element={<Transactions />} />
        <Route path="/budgets" element={<Budgets />} />
        <Route path="/budget" element={<BudgetDetails active />} />
        <Route path="/budgets/:id" element={<BudgetDetails key="selected" />} />
        <Route path="/reports" element={<Reports />} />
        <Route path="/report" element={<Navigate to="/reports" replace />} />
        <Route path="/categories" element={<Categories />} />
        <Route path="/configuration" element={<Navigate to="/categories" replace />} />
        <Route path="*" element={<section><h1>Page not found</h1><Link to="/">Go to overview</Link></section>} />
      </Routes></main>
    </div> : <Navigate to="/login" replace />} />
  </Routes>
}
