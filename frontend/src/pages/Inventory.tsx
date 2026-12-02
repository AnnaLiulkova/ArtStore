import { useState } from 'react'
import { api, dt, TX_TYPE, type Product } from '../api'
import { Badge, Empty, Field, Modal, PageHead, useLoad, useToast } from '../ui'

interface Tx { id: number; created_at: string; product_name: string; sku: string; type: string; quantity: number; reason: string | null; employee: string }

export default function Inventory() {
  const toast = useToast()
  const [tab, setTab] = useState<'stock' | 'journal'>('stock')
  const [only, setOnly] = useState(false)
  const [action, setAction] = useState<{ product: Product; type: 'write_off' | 'adjustment'; qty: string; reason: string } | null>(null)
  const prods = useLoad(() => api.get<Product[]>(`/products${only ? '?only_low=true' : ''}`), [only])
  const txs = useLoad(() => api.get<Tx[]>('/inventory/transactions?limit=150'), [tab])

  const submit = async () => {
    if (!action) return
    try {
      await api.post('/inventory/adjust', { product_id: action.product.id, type: action.type, quantity: Number(action.qty), reason: action.reason })
      toast.ok('Збережено'); setAction(null); prods.reload(); txs.reload()
    } catch (e) { toast.err((e as Error).message) }
  }

  return (
    <>
      <PageHead title="Склад" sub="Облік залишків, списання та журнал руху товарів">
        {tab === 'stock' && <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" style={{ width: 'auto' }} checked={only} onChange={(e) => setOnly(e.target.checked)} />Лише мало / немає</label>}
      </PageHead>
      <div className="tabs">
        <span className={`tab ${tab === 'stock' ? 'active' : ''}`} onClick={() => setTab('stock')}>Залишки</span>
        <span className={`tab ${tab === 'journal' ? 'active' : ''}`} onClick={() => setTab('journal')}>Журнал руху</span>
      </div>
      {tab === 'stock' ? (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Товар</th><th>SKU</th><th>Категорія</th><th className="num">Залишок</th><th>Стан</th><th>Дії</th></tr></thead>
            <tbody>{prods.data?.map((p) => (
              <tr key={p.id}>
                <td><b>{p.name}</b></td><td>{p.sku}</td><td>{p.category_name}</td>
                <td className={`num ${p.stock_quantity === 0 ? 'stock-zero' : p.stock_quantity <= 5 ? 'stock-low' : 'stock-ok'}`}>{p.stock_quantity} шт.</td>
                <td>{p.stock_quantity === 0 ? <Badge cls="bad">Відсутній</Badge> : p.stock_quantity <= 5 ? <Badge cls="warn">Закінчується</Badge> : <Badge cls="ok">В наявності</Badge>}</td>
                <td>
  <button
    className="btn ghost sm"
    disabled={p.stock_quantity === 0}
    onClick={() => setAction({ product: p, type: 'write_off', qty: '1', reason: '' })}
  >
    Списати
  </button>
</td>
              </tr>
            ))}</tbody>
          </table>
          {!prods.loading && prods.data?.length === 0 && <Empty />}
        </div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Дата</th><th>Товар</th><th>Тип</th><th className="num">К-сть</th><th>Причина</th><th>Відповідальний</th></tr></thead>
            <tbody>{txs.data?.map((t) => (
              <tr key={t.id}>
                <td>{dt(t.created_at)}</td><td>{t.product_name}<br /><small style={{ color: 'var(--muted)' }}>{t.sku}</small></td><td>{TX_TYPE[t.type]}</td>
                <td className="num" style={{ color: t.quantity > 0 ? 'var(--ok)' : 'var(--bad)', fontWeight: 600 }}>{t.quantity > 0 ? '+' : ''}{t.quantity}</td><td>{t.reason}</td><td>{t.employee}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {action && (
        <Modal title={action.type === 'write_off' ? `Списання: ${action.product.name}` : `Коригування: ${action.product.name}`} onClose={() => setAction(null)}>
          <p style={{ marginTop: -8 }}>Зараз на складі: <b>{action.product.stock_quantity} шт.</b></p>
<Field label={`Скільки списати (від 1 до ${action.product.stock_quantity} шт.)`}>
  <input
    type="number"
    min={1}
    max={action.product.stock_quantity}
    value={action.qty}
    onChange={(e) => setAction({ ...action, qty: e.target.value })}
  />
</Field>
          <Field label="Причина (обов'язково)"><input value={action.reason} placeholder="Брак, пошкодження, інвентаризація…" onChange={(e) => setAction({ ...action, reason: e.target.value })} /></Field>
          <div className="modal-actions"><button className="btn ghost" onClick={() => setAction(null)}>Скасувати</button><button className="btn" disabled={!action.reason.trim() || Number(action.qty) === 0} onClick={submit}>Підтвердити</button></div>
        </Modal>
      )}
    </>
  )
}
