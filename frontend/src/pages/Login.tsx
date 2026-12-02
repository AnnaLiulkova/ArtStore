import { useState, type FormEvent } from 'react'
import { useAuth } from '../auth'

export default function Login() {
  const { login } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true); setError('')
    try { await login(email, password) } catch (err) { setError((err as Error).message) } finally { setBusy(false) }
  }

  return (
    <div className="login-wrap">
      <form className="login-card" onSubmit={submit}>
        <h1>ArtStore</h1>
        <p>Вхід до панелі керування для працівників</p>
        <label className="field"><span>Email</span><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus /></label>
        <label className="field"><span>Пароль</span><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
        {error && <div className="error-text">{error}</div>}
        <button className="btn" style={{ width: '100%' }} disabled={busy}>{busy ? 'Вхід…' : 'Увійти'}</button>
        <div className="demo">
          Тестові облікові записи:
          <button type="button" onClick={() => { setEmail('admin@artstore.ua'); setPassword('Admin123!') }}>Адміністратор</button>
          <button type="button" onClick={() => { setEmail('manager@artstore.ua'); setPassword('Manager123!') }}>Менеджер</button>
          <button type="button" onClick={() => { setEmail('accountant@artstore.ua'); setPassword('Accountant123!') }}>Бухгалтер</button>
        </div>
      </form>
    </div>
  )
}
