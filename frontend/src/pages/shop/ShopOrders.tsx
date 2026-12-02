import { useEffect, useState } from 'react'
import { dt, money, ORDER_STATUS } from '../../api'
import { Badge, Empty, PageHead } from '../../ui'
import { shopRequest, useShop } from '../../shop/ShopContext'

interface MyOrder {
  id: number
  status: string
  created_at: string
  address: string
  payment_method_label: string
  subtotal: number
  delivery_fee: number
  bonus_used: number
  certificate_used: number
  certificate_codes: string[]
  total_amount: number
  items: { id: number; name: string; quantity: number; price: number }[]
}

export default function ShopOrders() {
  const { client, setShowAuth } = useShop()
  const [orders, setOrders] = useState<MyOrder[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!client) { setLoading(false); return }
    shopRequest<MyOrder[]>('/my-orders').then(setOrders).finally(() => setLoading(false))
  }, [client])

  if (!client) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: 40 }}>
        <p>Увійдіть у свій акаунт, щоб переглянути історію замовлень.</p>
        <button className="btn" onClick={() => setShowAuth(true)}>Увійти</button>
      </div>
    )
  }

  return (
    <>
      <PageHead title="Мої замовлення" sub="Статус замовлення, адреса доставки, оплата, бонуси та сертифікати" />
      {loading ? <div className="empty">Завантаження…</div> : orders.length === 0 ? <Empty text="У вас ще немає замовлень" /> : (
        <div className="grid" style={{ gap: 14 }}>
          {orders.map((o) => (
            <div key={o.id} className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
                <div><b>Замовлення №{o.id}</b> · <small style={{ color: 'var(--muted)' }}>{dt(o.created_at)}</small></div>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                  <Badge cls={ORDER_STATUS[o.status]?.cls}>{ORDER_STATUS[o.status]?.label ?? o.status}</Badge>
                  <b>{money(o.total_amount)}</b>
                </div>
              </div>

              <div style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 10, display: 'flex', flexWrap: 'wrap', gap: 16 }}>
                <span><b>Адреса:</b> {o.address}</span>
                <span><b>Оплата:</b> {o.payment_method_label}</span>
                <span><b>Доставка:</b> {money(o.delivery_fee)}</span>
                {o.bonus_used > 0 && <span style={{ color: 'var(--ok)' }}><b>Бонусів списано:</b> {money(o.bonus_used)}</span>}
                {o.certificate_used > 0 && (
                  <span style={{ color: 'var(--ok)' }}>
                    <b>Сертифікат ({o.certificate_codes.join(', ')}):</b> −{money(o.certificate_used)}
                  </span>
                )}
              </div>

              {o.items.map((it) => (
                <div key={it.id} className="list-line">
                  <span>{it.name} × {it.quantity}</span>
                  <span>{money(it.price * it.quantity)}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </>
  )
}