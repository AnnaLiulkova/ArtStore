import { useState } from 'react'
import { api, d, dt, money, PURCHASE_STATUS, type Product, type Supplier } from '../api'
import { Badge, confirmDialog, Empty, Field, Modal, PageHead, useLoad, useToast } from '../ui'

interface PurchaseRow { id: number; supplier_name: string; status: string; total_cost: string; order_date: string; expected_delivery: string | null; employee: string; items_count: number }
interface PurchaseFull extends PurchaseRow { items: { id: number; product_name: string; sku: string; quantity: number; purchase_price: string; received_quantity: number; stock: number }[] }

/** mode="all" — сторінка «Закупівлі»; mode="receipts" — сторінка «Надходження товарів» */
export default function Purchases({ mode }: { mode: 'all' | 'receipts' }) {
  const toast = useToast()
  const [openId, setOpenId] = useState<number | null>(null)
  const [creating, setCreating] = useState(false)
  const [filter, setFilter] = useState(mode === 'receipts' ? 'pending' : '')
  const { data, loading, reload } = useLoad(() => api.get<PurchaseRow[]>(`/purchases${filter ? `?status=${filter}` : ''}`), [filter])
  const isReceipts = mode === 'receipts'

  return (
    <>
      <PageHead title={isReceipts ? 'Надходження товарів' : 'Закупівлі'}
        sub={isReceipts ? 'Реєстрація фактичного надходження — залишки на складі збільшуються автоматично' : 'Замовлення постачальникам: закупівля → поставка → надходження → збільшення залишку'}>
        {!isReceipts && <button className="btn" onClick={() => setCreating(true)}>+ Нова закупівля</button>}
      </PageHead>
      <div className="tabs">
        {['', 'pending', 'received', 'cancelled'].map((s) => (
          <span key={s} className={`tab ${filter === s ? 'active' : ''}`} onClick={() => setFilter(s)}>{s ? PURCHASE_STATUS[s].label : 'Усі'}</span>
        ))}
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>№</th><th>Постачальник</th><th>Дата</th><th>Очікується</th><th className="num">Позицій</th><th className="num">Сума</th><th>Статус</th><th /></tr></thead>
          <tbody>{data?.map((p) => (
            <tr key={p.id} className="clickable" onClick={() => setOpenId(p.id)}>
              <td><b>#{p.id}</b></td><td>{p.supplier_name}</td><td>{dt(p.order_date)}</td><td>{d(p.expected_delivery)}</td>
              <td className="num">{p.items_count}</td><td className="num"><b>{money(p.total_cost)}</b></td>
              <td><Badge cls={PURCHASE_STATUS[p.status].cls}>{PURCHASE_STATUS[p.status].label}</Badge></td>
              <td>{p.status === 'pending' && <button className="btn sm ok" onClick={(e) => { e.stopPropagation(); setOpenId(p.id) }}>Зареєструвати надходження</button>}</td>
            </tr>
          ))}</tbody>
        </table>
        {!loading && data?.length === 0 && <Empty />}
      </div>
      {openId && <PurchaseModal id={openId} onClose={() => setOpenId(null)} onChanged={reload} />}
      {creating && <CreatePurchase onClose={() => setCreating(false)} onDone={() => { setCreating(false); reload(); toast.ok('Закупівлю створено') }} />}
    </>
  )
}

function PurchaseModal({ id, onClose, onChanged }: { id: number; onClose: () => void; onChanged: () => void }) {
  const toast = useToast()
  const { data, reload } = useLoad(() => api.get<PurchaseFull>(`/purchases/${id}`), [id])
  const [got, setGot] = useState<Record<number, string>>({})
  if (!data) return null
  const pending = data.status === 'pending'
  const val = (i: PurchaseFull['items'][number]) => got[i.id] ?? String(i.quantity)

  const receive = async () => {
    try {
      await api.post(`/purchases/${id}/receive`, { items: data.items.map((i) => ({ item_id: i.id, received_quantity: Number(val(i)) })) })
      toast.ok('Надходження підтверджено, залишки оновлено'); await reload(); onChanged()
    } catch (e) { toast.err((e as Error).message) }
  }
  const cancel = async () => {
    if (!confirmDialog('Скасувати закупівлю?')) return
    try { await api.post(`/purchases/${id}/cancel`); await reload(); onChanged() } catch (e) { toast.err((e as Error).message) }
  }

  return (
    <Modal title={`Закупівля №${data.id} — ${data.supplier_name}`} onClose={onClose} wide>
      <p style={{ marginTop: -8, color: 'var(--muted)' }}>Створив: {data.employee} · {dt(data.order_date)} · <Badge cls={PURCHASE_STATUS[data.status].cls}>{PURCHASE_STATUS[data.status].label}</Badge></p>
      <div className="table-wrap" style={{ boxShadow: 'none', border: '1px solid var(--line)' }}>
        <table>
          <thead><tr><th>Товар</th><th className="num">Зараз на складі</th><th className="num">Замовлено</th><th className="num">Ціна закупівлі</th><th className="num">Отримано</th></tr></thead>
          <tbody>{data.items.map((i) => (
            <tr key={i.id}>
              <td>{i.product_name}<br /><small style={{ color: 'var(--muted)' }}>{i.sku}</small></td><td className="num">{i.stock}</td><td className="num">{i.quantity}</td><td className="num">{money(i.purchase_price)}</td>
              <td className="num">{pending ? <input type="number" min="0" style={{ width: 80 }} value={val(i)} onChange={(e) => setGot({ ...got, [i.id]: e.target.value })} /> : <b>{i.received_quantity}</b>}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <div style={{ textAlign: 'right', marginTop: 10 }}><b>Сума закупівлі: {money(data.total_cost)}</b></div>
      {pending && <p style={{ color: 'var(--muted)', fontSize: 12 }}>Вкажіть фактично отриману кількість (наприклад, замовили 20, прийшло 18). Після підтвердження система сама додасть її до залишку.</p>}
      <div className="modal-actions" style={{ justifyContent: 'space-between' }}>
        {pending ? <button className="btn danger" onClick={cancel}>Скасувати закупівлю</button> : <span />}
        <div style={{ display: 'flex', gap: 8 }}><button className="btn ghost" onClick={onClose}>Закрити</button>{pending && <button className="btn ok" onClick={receive}>Підтвердити надходження</button>}</div>
      </div>
    </Modal>
  )
}

function CreatePurchase({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const toast = useToast()
  const sups = useLoad(() => api.get<Supplier[]>('/suppliers'))
  const prods = useLoad(() => api.get<Product[]>('/products'))
  const [supplier, setSupplier] = useState('')
  const [date, setDate] = useState('')
  const [lines, setLines] = useState([{ product_id: '', quantity: '10', price: '' }])

  const submit = async () => {
    try {
      await api.post('/purchases', {
        supplier_id: Number(supplier), expected_delivery: date || null,
        items: lines.filter((l) => l.product_id).map((l) => ({ product_id: Number(l.product_id), quantity: Number(l.quantity), purchase_price: Number(l.price || 0) })),
      })
      onDone()
    } catch (e) { toast.err((e as Error).message) }
  }
  return (
    <Modal title="Нова закупівля" onClose={onClose} wide>
      <div className="row">
        <Field label="Постачальник"><select value={supplier} onChange={(e) => setSupplier(e.target.value)}><option value="">— оберіть —</option>{sups.data?.filter((s) => s.is_active).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
        <Field label="Очікувана дата поставки"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      </div>
      <Field label="Позиції (товар · кількість · закупівельна ціна)">
        {lines.map((l, i) => (
          <div key={i} className="mini-form-row">
            <select value={l.product_id} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, product_id: e.target.value } : x)))}><option value="">— товар —</option>{prods.data?.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>)}</select>
            <input type="number" min="1" placeholder="К-сть" value={l.quantity} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, quantity: e.target.value } : x)))} />
            <input type="number" min="0" step="0.01" placeholder="Ціна, грн" value={l.price} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))} />
            <button className="icon-btn" onClick={() => setLines(lines.filter((_, j) => j !== i))}>✖</button>
          </div>
        ))}
        <button className="btn ghost sm" onClick={() => setLines([...lines, { product_id: '', quantity: '10', price: '' }])}>+ позиція</button>
      </Field>
      <div className="modal-actions"><button className="btn ghost" onClick={onClose}>Скасувати</button><button className="btn" disabled={!supplier} onClick={submit}>Створити</button></div>
    </Modal>
  )
}
