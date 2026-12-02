import { useState } from 'react'
import { api, d, dt, money, ORDER_STATUS } from '../api'
import { useAuth } from '../auth'
import { Badge, confirmDialog, Empty, Field, Modal, PageHead, useLoad, useToast } from '../ui'

interface ClientRow { id: number; first_name: string; last_name: string; email: string; phone: string; loyalty_points: number; created_at: string; orders_count: number; total_spent: string }
interface ClientFull { id: number; first_name: string; last_name: string; email: string; phone: string; loyalty_points: number; addresses: { id: number; address: string; is_default: boolean }[]; orders: { id: number; status: string; total_amount: string; created_at: string }[] }

export default function Clients() {
  const { me } = useAuth()
  const toast = useToast()
  const [q, setQ] = useState('')
  const [openId, setOpenId] = useState<number | null>(null)
  const { data, loading, reload } = useLoad(() => api.get<ClientRow[]>(`/clients${q ? `?q=${encodeURIComponent(q)}` : ''}`), [q])

  return (
    <>
      <PageHead title="Клієнти" sub="Профілі, історія замовлень, бонуси лояльності">
        <input placeholder="Пошук за ім'ям або email…" value={q} onChange={(e) => setQ(e.target.value)} />
      </PageHead>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Клієнт</th><th>Email</th><th>Телефон</th><th className="num">Замовлень</th><th className="num">Витрачено</th><th className="num">Бонуси</th><th>Реєстрація</th></tr></thead>
          <tbody>{data?.map((c) => (
            <tr key={c.id} className="clickable" onClick={() => setOpenId(c.id)}>
              <td><b>{c.first_name} {c.last_name}</b></td><td>{c.email}</td><td>{c.phone}</td><td className="num">{c.orders_count}</td>
              <td className="num">{money(c.total_spent)}</td><td className="num"><Badge cls="accent">{c.loyalty_points}</Badge></td><td>{d(c.created_at)}</td>
            </tr>
          ))}</tbody>
        </table>
        {!loading && data?.length === 0 && <Empty />}
      </div>
      {openId && <ClientModal id={openId} isAdmin={me?.role === 'admin'} onClose={() => setOpenId(null)} onChanged={reload} toast={toast} />}
    </>
  )
}

function ClientModal({ id, isAdmin, onClose, onChanged, toast }: { id: number; isAdmin: boolean; onClose: () => void; onChanged: () => void; toast: ReturnType<typeof useToast> }) {
  const { data } = useLoad(() => api.get<ClientFull>(`/clients/${id}`), [id])
  const [form, setForm] = useState<{ first_name: string; last_name: string; phone: string; loyalty_points: string } | null>(null)
  if (data && !form) setForm({ first_name: data.first_name, last_name: data.last_name, phone: data.phone, loyalty_points: String(data.loyalty_points) })
  if (!data || !form) return null
  const save = async () => {
    try { await api.put(`/clients/${id}`, { ...form, loyalty_points: Number(form.loyalty_points) }); toast.ok('Збережено'); onChanged(); onClose() } catch (e) { toast.err((e as Error).message) }
  }
  const remove = async () => {
    if (!confirmDialog('Видалити клієнта?')) return
    try { await api.del(`/clients/${id}`); toast.ok('Видалено'); onChanged(); onClose() } catch (e) { toast.err((e as Error).message) }
  }
  return (
    <Modal title={`${data.first_name} ${data.last_name}`} onClose={onClose} wide>
      <p style={{ marginTop: -8, color: 'var(--muted)' }}>{data.email}</p>
      <div className="row">
        <Field label="Ім'я"><input value={form.first_name} onChange={(e) => setForm({ ...form, first_name: e.target.value })} /></Field>
        <Field label="Прізвище"><input value={form.last_name} onChange={(e) => setForm({ ...form, last_name: e.target.value })} /></Field>
        <Field label="Телефон"><input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
        <Field label="Бонусні бали"><input type="number" min="0" value={form.loyalty_points} onChange={(e) => setForm({ ...form, loyalty_points: e.target.value })} /></Field>
      </div>
      <h3>Адреси доставки</h3>
      {data.addresses.map((a) => <div key={a.id} className="list-line"><span>{a.address}</span>{a.is_default && <Badge cls="ok">основна</Badge>}</div>)}
      {data.addresses.length === 0 && <small style={{ color: 'var(--muted)' }}>Немає адрес</small>}
      <h3 style={{ marginTop: 16 }}>Історія замовлень</h3>
      {data.orders.map((o) => <div key={o.id} className="list-line"><span>№{o.id} · {dt(o.created_at)}</span><span><Badge cls={ORDER_STATUS[o.status].cls}>{ORDER_STATUS[o.status].label}</Badge> &nbsp;<b>{money(o.total_amount)}</b></span></div>)}
      {data.orders.length === 0 && <small style={{ color: 'var(--muted)' }}>Замовлень ще немає</small>}
      <div className="modal-actions" style={{ justifyContent: 'space-between' }}>
        {isAdmin ? <button className="btn danger" onClick={remove}>Видалити</button> : <span />}
        <div style={{ display: 'flex', gap: 8 }}><button className="btn ghost" onClick={onClose}>Закрити</button><button className="btn" onClick={save}>Зберегти</button></div>
      </div>
    </Modal>
  )
}
