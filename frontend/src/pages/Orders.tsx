import { useState } from 'react'
import { api, dt, money, ORDER_STATUS, type Product } from '../api'
import { Badge, confirmDialog, Empty, Field, Modal, PageHead, useLoad, useToast } from '../ui'
import { useAuth } from '../auth';

interface OrderRow { id: number; status: string; created_at: string; client_name: string; total_amount: string; items_count: number; paid: string }
interface OrderFull extends OrderRow {
  client_email: string; client_phone: string; address: string | null; subtotal: string; delivery_fee: string; allowed_next: string[]
  items: { id: number; product_name: string; sku: string; quantity: number; price: string; stock: number }[]
  payments: { id: number; amount: string; method: string; date: string }[]
}
interface ClientRow { id: number; first_name: string; last_name: string; email: string }

export default function Orders() {
  const toast = useToast()
  const [status, setStatus] = useState('')
  const [q, setQ] = useState('')
  const [openId, setOpenId] = useState<number | null>(null)
  const [creating, setCreating] = useState(false)
  const { data, loading, reload } = useLoad(() => api.get<OrderRow[]>(`/orders?${new URLSearchParams({ ...(status && { status }), ...(q && { q }) })}`), [status, q])
  const { me } = useAuth()
  const canChangeStatus = me?.role === 'admin' || me?.role === 'manager'

  return (
    <>
      <PageHead title="Замовлення" sub="Обробка та зміна статусів. Скасування повертає товар на склад">
        <input placeholder="№ замовлення" value={q} onChange={(e) => setQ(e.target.value)} style={{ minWidth: 130 }} />
        {canChangeStatus && <button className="btn" onClick={() => setCreating(true)}>+ Нове замовлення</button>}
      </PageHead>
      <div className="tabs">
        <span className={`tab ${status === '' ? 'active' : ''}`} onClick={() => setStatus('')}>Усі</span>
        {Object.entries(ORDER_STATUS).map(([k, v]) => <span key={k} className={`tab ${status === k ? 'active' : ''}`} onClick={() => setStatus(k)}>{v.label}</span>)}
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>№</th><th>Дата</th><th>Клієнт</th><th className="num">Позицій</th><th className="num">Сума</th><th>Статус</th></tr></thead>
          <tbody>
            {data?.map((o) => (
              <tr key={o.id} className="clickable" onClick={() => setOpenId(o.id)}>
                <td><b>#{o.id}</b></td><td>{dt(o.created_at)}</td><td>{o.client_name}</td><td className="num">{o.items_count}</td>
                <td className="num"><b>{money(o.total_amount)}</b></td><td><Badge cls={ORDER_STATUS[o.status].cls}>{ORDER_STATUS[o.status].label}</Badge></td>
              </tr>
            ))}
          </tbody>
        </table>
        {!loading && data?.length === 0 && <Empty />}
      </div>
      {openId && <OrderModal id={openId} canChangeStatus={canChangeStatus} onClose={() => setOpenId(null)} onChanged={reload} />}
      {creating && <CreateOrder onClose={() => setCreating(false)} onDone={() => { setCreating(false); reload(); toast.ok('Замовлення створено') }} />}
    </>
  )
}

function OrderModal({
  id,
  canChangeStatus,
  onClose,
  onChanged,
}: {
  id: number
  canChangeStatus: boolean
  onClose: () => void
  onChanged: () => void
}) {
  const toast = useToast()
  const { data, reload } = useLoad(() => api.get<OrderFull>(`/orders/${id}`), [id])
  if (!data) return null
  const move = async (s: string) => {
    if (s === 'cancelled' && !confirmDialog('Скасувати замовлення? Товар повернеться на склад.')) return
    try { await api.patch(`/orders/${id}/status`, { status: s }); toast.ok(`Статус: ${ORDER_STATUS[s].label}`); await reload(); onChanged() } catch (e) { toast.err((e as Error).message) }
  }
  return (
    <Modal title={`Замовлення №${data.id}`} onClose={onClose} wide>
      <div className="row" style={{ marginBottom: 14 }}>
        <div><b>{data.client_name}</b><br />{data.client_email}<br />{data.client_phone}<br /><small style={{ color: 'var(--muted)' }}>{data.address ?? 'Адресу не вказано'}</small></div>
        <div style={{ textAlign: 'right' }}><Badge cls={ORDER_STATUS[data.status].cls}>{ORDER_STATUS[data.status].label}</Badge><br /><small style={{ color: 'var(--muted)' }}>{dt(data.created_at)}</small></div>
      </div>
      <div className="table-wrap" style={{ boxShadow: 'none', border: '1px solid var(--line)' }}>
        <table>
          <thead><tr><th>Товар</th><th className="num">К-сть</th><th className="num">Ціна</th><th className="num">Разом</th></tr></thead>
          <tbody>{data.items.map((i) => (
            <tr key={i.id}><td>{i.product_name}<br /><small style={{ color: 'var(--muted)' }}>{i.sku}</small></td><td className="num">{i.quantity}</td><td className="num">{money(i.price)}</td><td className="num">{money(Number(i.price) * i.quantity)}</td></tr>
          ))}</tbody>
        </table>
      </div>
      <div style={{ textAlign: 'right', margin: '12px 0' }}>
        Товари: {money(data.subtotal)} · Доставка: {money(data.delivery_fee)}<br /><b style={{ fontSize: 18 }}>Разом: {money(data.total_amount)}</b>
        {data.payments.map((p) => <div key={p.id} style={{ color: 'var(--ok)' }}>Оплата {money(p.amount)} ({p.method}) · {dt(p.date)}</div>)}
      </div>
      <div className="modal-actions" style={{ justifyContent: 'space-between' }}>
        <button className="btn ghost" onClick={onClose}>Закрити</button>
        <div style={{ display: 'flex', gap: 8 }}>
          {canChangeStatus && data.allowed_next.map((s) => (
  <button key={s} className={`btn ${s === 'cancelled' ? 'danger' : ''}`} onClick={() => move(s)}>
    {s === 'cancelled' ? 'Скасувати' : `→ ${ORDER_STATUS[s].label}`}
  </button>
))}
          {data.allowed_next.length === 0 && <span style={{ color: 'var(--muted)', alignSelf: 'center' }}>Кінцевий статус</span>}
        </div>
      </div>
    </Modal>
  )
}

function CreateOrder({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const toast = useToast()
  const clients = useLoad(() => api.get<ClientRow[]>('/clients'))
  const products = useLoad(() => api.get<Product[]>('/products?active=true'))
  const [clientId, setClientId] = useState('')
  const [fee, setFee] = useState('60')
  const [lines, setLines] = useState<{ product_id: string; quantity: string }[]>([{ product_id: '', quantity: '1' }])

  const submit = async () => {
    try {
      await api.post('/orders', {
        client_id: Number(clientId), delivery_fee: Number(fee || 0),
        items: lines.filter((l) => l.product_id).map((l) => ({ product_id: Number(l.product_id), quantity: Number(l.quantity) })),
      })
      onDone()
    } catch (e) { toast.err((e as Error).message) }
  }
  return (
    <Modal title="Нове замовлення (вручну)" onClose={onClose} wide>
      <div className="row">
        <Field label="Клієнт"><select value={clientId} onChange={(e) => setClientId(e.target.value)}><option value="">— оберіть —</option>{clients.data?.map((c) => <option key={c.id} value={c.id}>{c.first_name} {c.last_name} ({c.email})</option>)}</select></Field>
        <Field label="Доставка, грн"><input type="number" min="0" value={fee} onChange={(e) => setFee(e.target.value)} /></Field>
      </div>
      <Field label="Позиції">
        {lines.map((l, i) => (
          <div key={i} style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
            <select value={l.product_id} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, product_id: e.target.value } : x)))}>
              <option value="">— товар —</option>{products.data?.map((p) => <option key={p.id} value={p.id} disabled={p.stock_quantity === 0}>{p.name} · {money(p.discount_price ?? p.base_price)} · є {p.stock_quantity}</option>)}
            </select>
            <input type="number" min="1" style={{ width: 90 }} value={l.quantity} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, quantity: e.target.value } : x)))} />
            <button className="icon-btn" onClick={() => setLines(lines.filter((_, j) => j !== i))}>✖</button>
          </div>
        ))}
        <button className="btn ghost sm" onClick={() => setLines([...lines, { product_id: '', quantity: '1' }])}>+ позиція</button>
      </Field>
      <p style={{ color: 'var(--muted)', fontSize: 12 }}>Товар резервується одразу після створення.</p>
      <div className="modal-actions"><button className="btn ghost" onClick={onClose}>Скасувати</button><button className="btn" disabled={!clientId} onClick={submit}>Створити</button></div>
    </Modal>
  )
}
