import { Link } from 'react-router-dom'
import { api, dt, money, ORDER_STATUS } from '../api'
import { useAuth } from '../auth'
import { Badge, Empty, PageHead, useLoad } from '../ui'

interface Dash {
  cards: Record<string, number | string>
  series: { date: string; revenue: number }[]
  low_stock: { id: number; name: string; sku: string; stock: number }[]
  recent_orders: { id: number; client: string; status: string; total: string; created_at: string }[]
}

export default function Dashboard() {
  const { me } = useAuth()
  const { data } = useLoad(() => api.get<Dash>('/dashboard'))
  if (!data) return <div className="empty">Завантаження…</div>
  const c = data.cards
  const max = Math.max(1, ...data.series.map((s) => s.revenue))
  const stats = [
    { label: 'Виручка за 30 днів', value: money(c.revenue_30), sub: `Усього: ${money(c.revenue_total)}` },
    { label: 'Нові замовлення', value: c.orders_new, sub: `Усього замовлень: ${c.orders_total}` },
    { label: 'Клієнти', value: c.clients, sub: 'зареєстровано' },
    { label: 'Активні товари', value: c.products, sub: `${c.low_stock} з малим залишком` },
  ]
  return (
    <>
      <PageHead title={`Вітаємо, ${me?.first_name}!`} sub="Огляд роботи магазину за останній місяць" />
      <div className="grid cols-4" style={{ marginBottom: 16 }}>
        {stats.map((s) => (
          <div key={s.label} className="card stat"><div className="label">{s.label}</div><div className="value">{s.value}</div><div className="sub">{s.sub}</div></div>
        ))}
      </div>
      <div className="grid cols-2">
        <div className="card">
          <h3>Продажі по днях (оплачені замовлення)</h3>
          <div className="bars">
            {data.series.map((s) => <div key={s.date} className="bar" style={{ height: `${(s.revenue / max) * 100}%` }} data-tip={`${s.date}: ${money(s.revenue)}`} />)}
          </div>
          <div className="axis"><span>{data.series[0].date}</span><span>{data.series[data.series.length - 1].date}</span></div>
        </div>
        <div className="card">
          <h3>Закінчується на складі</h3>
          {data.low_stock.length === 0 && <Empty text="Усе в наявності 👍" />}
          {data.low_stock.map((p) => (
            <div key={p.id} className="list-line"><span>{p.name}<br /><small style={{ color: 'var(--muted)' }}>{p.sku}</small></span>
              <Badge cls={p.stock === 0 ? 'bad' : 'warn'}>{p.stock} шт.</Badge></div>
          ))}
          {Number(c.purchases_pending) > 0 && <p style={{ marginBottom: 0 }}><Link to="/receipts">Очікують надходження: {c.purchases_pending} →</Link></p>}
        </div>
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <h3>Останні замовлення</h3>
        {data.recent_orders.map((o) => (
          <div key={o.id} className="list-line">
            <span><Link to="/orders">№{o.id}</Link> · {o.client}<br /><small style={{ color: 'var(--muted)' }}>{dt(o.created_at)}</small></span>
            <span><Badge cls={ORDER_STATUS[o.status].cls}>{ORDER_STATUS[o.status].label}</Badge> &nbsp; <b>{money(o.total)}</b></span>
          </div>
        ))}
      </div>
    </>
  )
}
