import { useState, type FormEvent } from 'react'
import { Link, NavLink, Outlet } from 'react-router-dom'
import { Badge, Field, Modal } from '../ui'
import { useShop } from './ShopContext'

export default function ShopLayout() {
  const { client, showAuth, setShowAuth, logoutClient, cartCount } = useShop()

  return (
    <div className="shop-zoom" style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column'}}>
      <header style={{ position: 'sticky', top: 0, zIndex: 40, background: '#fff', borderBottom: '1px solid var(--line)', padding: '14px 24px' }}>
        <div style={{ maxWidth: 1280, margin: '0 auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
          <Link to="/shop" className="brand" style={{ padding: 0, textDecoration: 'none', color: 'var(--ink)' }}>
            ART<span>STORE</span>
          </Link>

          <nav style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
            <NavLink to="/shop" end style={({ isActive }) => ({ fontWeight: 600, textDecoration: 'none', color: isActive ? 'var(--accent)' : 'var(--ink)' })}>
              Головна
            </NavLink>
            <NavLink to="/shop/catalog" style={({ isActive }) => ({ fontWeight: 600, textDecoration: 'none', color: isActive ? 'var(--accent)' : 'var(--ink)' })}>
              Каталог
            </NavLink>
            <NavLink to="/shop/certificates" style={({ isActive }) => ({ fontWeight: 600, textDecoration: 'none', color: isActive ? 'var(--accent)' : 'var(--ink)' })}>
              Сертифікати
            </NavLink>
            <NavLink to="/shop/cart" style={({ isActive }) => ({ fontWeight: 600, textDecoration: 'none', color: isActive ? 'var(--accent)' : 'var(--ink)' })}>
              Кошик {cartCount > 0 && <Badge cls="accent">{cartCount}</Badge>}
            </NavLink>
            {client && (
              <NavLink to="/shop/my-orders" style={({ isActive }) => ({ fontWeight: 600, textDecoration: 'none', color: isActive ? 'var(--accent)' : 'var(--ink)' })}>
                Мої замовлення
              </NavLink>
            )}
          </nav>

          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            {client ? (
              <>
                <span style={{ fontSize: 13 }}>
                  <b>{client.first_name}</b> <Badge cls="ok">{client.loyalty_points} бонусів</Badge>
                </span>
                <button className="btn ghost sm" onClick={logoutClient}>Вийти</button>
              </>
            ) : (
              <button className="btn sm" onClick={() => setShowAuth(true)}>Увійти / Реєстрація</button>
            )}
          </div>
        </div>
      </header>

      <main style={{ maxWidth: 1280, width: '100%', margin: '0 auto', padding: '24px', flex: 1 }}>
        <Outlet />
      </main>

      {showAuth && <ClientAuthModal onClose={() => setShowAuth(false)} />}
    </div>
  )
}

function ClientAuthModal({ onClose }: { onClose: () => void }) {
  const { loginClient, registerClient } = useShop()
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [form, setForm] = useState({ first_name: '', last_name: '', phone: '', email: '', password: '' })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true); setErr('')
    try {
      if (mode === 'login') await loginClient(form.email, form.password)
      else await registerClient(form)
    } catch (error) {
      setErr((error as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title={mode === 'login' ? 'Вхід для покупців' : 'Реєстрація покупця'} onClose={onClose}>
      <form onSubmit={submit}>
        {mode === 'register' && (
          <>
            <div className="row">
              <Field label="Ім'я"><input required value={form.first_name} onChange={(e) => setForm({ ...form, first_name: e.target.value })} /></Field>
              <Field label="Прізвище"><input required value={form.last_name} onChange={(e) => setForm({ ...form, last_name: e.target.value })} /></Field>
            </div>
            <Field label="Телефон"><input required placeholder="+380991234567" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
          </>
        )}
        <Field label="Email"><input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
        <Field label="Пароль"><input type="password" required minLength={6} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
        {err && <div className="error-text">{err}</div>}

        {mode === 'login' && (
          <div className="demo" style={{ marginBottom: 14 }}>
            Тестовий покупець:
            <button type="button" onClick={() => setForm({ ...form, email: 'anna@example.com', password: 'Client123!' })}>
              Анна Коваленко (anna@example.com)
            </button>
          </div>
        )}

        <div className="modal-actions" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <button type="button" className="btn ghost sm" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setErr('') }}>
            {mode === 'login' ? 'Створити акаунт' : 'Вже є акаунт'}
          </button>
          <button type="submit" className="btn" disabled={busy}>{busy ? 'Зачекайте…' : mode === 'login' ? 'Увійти' : 'Зареєструватися'}</button>
        </div>
      </form>
    </Modal>
  )
}