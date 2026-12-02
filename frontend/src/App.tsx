import type { ReactElement } from 'react'
import { Link, Navigate, NavLink, Outlet, Route, Routes } from 'react-router-dom'
import { useAuth } from './auth'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Products from './pages/Products'
import Categories from './pages/Categories'
import Orders from './pages/Orders'
import Clients from './pages/Clients'
import Suppliers from './pages/Suppliers'
import Purchases from './pages/Purchases'
import Inventory from './pages/Inventory'
import Employees from './pages/Employees'
import Logs from './pages/Logs'
import Reports from './pages/Reports'
import Storefront from './pages/Storefront'
import FinancePage from './pages/FinancePage'
import { ShopProvider } from './shop/ShopContext'
import ShopLayout from './shop/ShopLayout'
import ShopCatalog from './pages/shop/ShopCatalog'
import ShopProduct from './pages/shop/ShopProduct'
import ShopCart from './pages/shop/ShopCart'
import ShopOrders from './pages/shop/ShopOrders'
import ShopHome from './pages/shop/ShopHome'
import ShopCertificates from './pages/shop/ShopCertificates'

interface NavItem {
  to: string
  label: string
  ico: string
  roles?: string[]
}

const ROLE_LABELS: Record<string, string> = {
  admin: 'Адміністратор',
  manager: 'Менеджер',
  accountant: 'Бухгалтер',
}

const SECTIONS: { title: string; items: NavItem[] }[] = [
  {
    title: 'Фінансовий облік',
    items: [
      { to: '/finance', label: 'Фінансова панель', ico: '', roles: ['admin', 'accountant'] },
      { to: '/reports', label: 'Звіти та аналітика', ico: '', roles: ['admin', 'accountant'] },
    ],
  },
  {
    title: 'Огляд',
    items: [
      { to: '/', label: 'Дашборд', ico: '', roles: ['admin', 'manager'] },
      { to: '/storefront', label: 'Вітрина магазину', ico: '', roles: ['admin', 'manager'] },
    ],
  },
  {
    title: 'Продажі',
    items: [
      { to: '/orders', label: 'Замовлення', ico: '' },
      { to: '/clients', label: 'Клієнти', ico: '' },
    ],
  },
  {
    title: 'Каталог',
    items: [
      { to: '/products', label: 'Товари', ico: '' },
      { to: '/categories', label: 'Категорії', ico: '', roles: ['admin'] },
    ],
  },
  {
    title: 'Склад і закупівлі',
    items: [
      { to: '/purchases', label: 'Закупівлі', ico: '' },
      { to: '/receipts', label: 'Надходження', ico: '', roles: ['admin', 'manager'] },
      { to: '/inventory', label: 'Склад', ico: '', roles: ['admin', 'manager'] },
      { to: '/suppliers', label: 'Постачальники', ico: '' },
    ],
  },
  {
    title: 'Адміністрування',
    items: [
      { to: '/employees', label: 'Працівники', ico: '', roles: ['admin', 'accountant'] },
      { to: '/logs', label: 'Журнал дій', ico: '', roles: ['admin'] },
    ],
  },
]

function Shell() {
  const { me, logout } = useAuth()
  if (!me) return <Navigate to="/login" replace />

  return (
    <div className="shell staff-zoom">
      <aside className="sidebar">
        <div className="brand">ART<span>STORE</span></div>
        <nav className="nav">
          {SECTIONS.map((s) => {
            const items = s.items.filter((i) => !i.roles || i.roles.includes(me.role))
            if (!items.length) return null
            return (
              <div key={s.title}>
                <div className="nav-title">{s.title}</div>
                {items.map((i) => (
                  <NavLink key={i.to} to={i.to} end={i.to === '/'} className={({ isActive }) => (isActive ? 'active' : '')}>
                    <span className="ico">{i.ico}</span>{i.label}
                  </NavLink>
                ))}
              </div>
            )
          })}
        </nav>
        <div className="who">
          <b>{me.first_name} {me.last_name}</b>
          <small>{ROLE_LABELS[me.role] ?? me.role}</small>
          <div style={{ marginTop: 10 }}><button className="btn ghost sm" onClick={logout}>Вийти</button></div>
        </div>
      </aside>
      <main className="main"><Outlet /></main>
    </div>
  )
}

function RequireRole({ roles, children }: { roles: string[]; children: ReactElement }) {
  const { me } = useAuth()
  if (!me) return <Navigate to="/login" replace />
  return roles.includes(me.role) ? children : <Navigate to="/" replace />
}

function ActiveSessionBox() {
  const { me, logout } = useAuth()
  if (!me) return null
  const homeTarget = me.role === 'accountant' ? '/finance' : '/'

  return (
    <div className="login-wrap">
      <div className="login-card" style={{ textAlign: 'center' }}>
        <h2>Активна сесія</h2>
        <p>
          Ви вже увійшли як <b>{me.first_name} {me.last_name}</b> ({ROLE_LABELS[me.role] ?? me.role})
        </p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <Link to={homeTarget} className="btn" style={{ textDecoration: 'none' }}>
            Продовжити в панелі
          </Link>
          <button type="button" className="btn ghost" onClick={logout}>
            Вийти та увійти під іншим акаунтом
          </button>
        </div>
      </div>
    </div>
  )
}

export default function App() {
  const { me, loading } = useAuth()
  if (loading) return <div className="empty">Завантаження…</div>

  return (
    <Routes>
      <Route path="/login" element={me ? <ActiveSessionBox /> : <Login />} />
      <Route element={<Shell />}>
        <Route
          index
          element={me?.role === 'accountant' ? <Navigate to="/finance" replace /> : <Dashboard />}
        />
        <Route path="finance" element={<RequireRole roles={['admin', 'accountant']}><FinancePage /></RequireRole>} />
        <Route path="reports" element={<RequireRole roles={['admin', 'accountant']}><Reports /></RequireRole>} />
        <Route path="storefront" element={<RequireRole roles={['admin', 'manager']}><Storefront /></RequireRole>} />
        <Route path="orders" element={<Orders />} />
        <Route path="clients" element={<Clients />} />
        <Route path="products" element={<Products />} />
        <Route path="categories" element={<RequireRole roles={['admin']}><Categories /></RequireRole>} />
        <Route path="purchases" element={<Purchases mode="all" />} />
        <Route path="receipts" element={<RequireRole roles={['admin', 'manager']}><Purchases mode="receipts" /></RequireRole>} />
        <Route path="inventory" element={<RequireRole roles={['admin', 'manager']}><Inventory /></RequireRole>} />
        <Route path="suppliers" element={<Suppliers />} />
        <Route path="employees" element={<RequireRole roles={['admin', 'accountant']}><Employees /></RequireRole>} />
        <Route path="logs" element={<RequireRole roles={['admin']}><Logs /></RequireRole>} />
      </Route>
      <Route path="/shop" element={<ShopProvider><ShopLayout /></ShopProvider>}>
        <Route index element={<ShopHome />} />
        <Route path="catalog" element={<ShopCatalog />} />
        <Route path="certificates" element={<ShopCertificates />} />
        <Route path="product/:id" element={<ShopProduct />} />
        <Route path="cart" element={<ShopCart />} />
        <Route path="my-orders" element={<ShopOrders />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}