import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { money } from '../../api'
import { Empty, Field, useToast } from '../../ui'
import { shopRequest, useShop } from '../../shop/ShopContext'

const DELIVERY_FEE = 60

export default function ShopCart() {
  const { client, refreshClient, setShowAuth, cart, updateQty, clearCart, cartTotal } = useShop()
  const toast = useToast()
  const navigate = useNavigate()

  const [savedAddresses, setSavedAddresses] = useState<{ id: number; delivery_address: string }[]>([])
  const [selectedMode, setSelectedMode] = useState<'saved' | 'new'>('new')
  const [address, setAddress] = useState('')
  const [paymentMethod, setPaymentMethod] = useState<'card' | 'cash'>('card')
  const [useBonus, setUseBonus] = useState(false)
  const [certCode, setCertCode] = useState('')
  const [certDiscount, setCertDiscount] = useState(0)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!client) return
    shopRequest<{ id: number; delivery_address: string }[]>('/addresses')
      .then((list) => {
        setSavedAddresses(list)
        if (list.length > 0) {
          setSelectedMode('saved')
          setAddress(list[0].delivery_address)
        }
      })
      .catch(() => {})
  }, [client])

  const applyCertificate = async () => {
    if (!certCode.trim()) return
    try {
      const res = await shopRequest<{ code: string; balance: number }>(`/certificates/${encodeURIComponent(certCode.trim())}`)
      setCertDiscount(res.balance)
      toast.ok(`Сертифікат ${res.code} застосовано (доступно ${money(res.balance)})`)
    } catch (err) {
      setCertDiscount(0)
      toast.err((err as Error).message)
    }
  }

  const bonusToUse = useBonus && client ? Math.min(client.loyalty_points, Math.floor(cartTotal)) : 0
  const appliedCert = Math.min(certDiscount, Math.max(0, cartTotal + DELIVERY_FEE - bonusToUse))
  const finalAmount = Math.max(0, cartTotal + DELIVERY_FEE - bonusToUse - appliedCert)

  const submitOrder = async (e: FormEvent) => {
    e.preventDefault()
    if (!client) {
      toast.err('Увійдіть або зареєструйтесь для оформлення замовлення')
      setShowAuth(true)
      return
    }
    setBusy(true)
    try {
      const res = await shopRequest<{ id: number }>('/orders', {
        method: 'POST',
        body: JSON.stringify({
          address,
          payment_method: paymentMethod,
          delivery_fee: DELIVERY_FEE,
          use_bonus: bonusToUse,
          certificate_code: certCode.trim() || null,
          items: cart.map((i) => ({ product_id: i.product_id, quantity: i.quantity })),
        }),
      })
      clearCart()
      refreshClient()
      toast.ok(`Замовлення №${res.id} успішно оформлено!`)
      navigate('/shop/my-orders')
    } catch (err) {
      toast.err((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  if (cart.length === 0) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: 48 }}>
        <Empty text="Ваш кошик порожній" />
        <Link to="/shop/catalog" className="btn" style={{ textDecoration: 'none' }}>Перейти до каталогу</Link>
      </div>
    )
  }

  return (
    <form onSubmit={submitOrder} className="grid cols-2" style={{ alignItems: 'start' }}>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Товар</th><th className="num">Ціна</th><th>Кількість</th><th className="num">Сума</th><th /></tr></thead>
          <tbody>
            {cart.map((item) => (
              <tr key={item.product_id}>
                <td>
                  <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                    {item.image && <img className="thumb" src={item.image} alt="" />}
                    <div><b>{item.name}</b><br /><small style={{ color: 'var(--muted)' }}>{item.sku}</small></div>
                  </div>
                </td>
                <td className="num">{money(item.price)}</td>
                <td>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <button type="button" className="btn ghost sm" onClick={() => updateQty(item.product_id, item.quantity - 1)}>−</button>
                    <b>{item.quantity}</b>
                    <button type="button" className="btn ghost sm" disabled={item.quantity >= item.stock_quantity} onClick={() => updateQty(item.product_id, item.quantity + 1)}>+</button>
                  </div>
                </td>
                <td className="num"><b>{money(item.price * item.quantity)}</b></td>
                <td><button type="button" className="icon-btn" onClick={() => updateQty(item.product_id, 0)}>🗑️</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card">
        <h3>Оформлення замовлення</h3>

        {savedAddresses.length > 0 ? (
          <Field label="Адреса доставки">
            <select
              value={selectedMode === 'new' ? '__new__' : address}
              onChange={(e) => {
                if (e.target.value === '__new__') {
                  setSelectedMode('new')
                  setAddress('')
                } else {
                  setSelectedMode('saved')
                  setAddress(e.target.value)
                }
              }}
            >
              {savedAddresses.map((a) => (
                <option key={a.id} value={a.delivery_address}>{a.delivery_address}</option>
              ))}
              <option value="__new__">+ Ввести іншу адресу доставки</option>
            </select>
          </Field>
        ) : null}

        {(savedAddresses.length === 0 || selectedMode === 'new') && (
          <Field label="Адреса доставки">
            <input
              required
              minLength={5}
              placeholder="м. Черкаси, б-р Шевченка 200, кв. 22"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />
          </Field>
        )}

        <Field label="Подарунковий сертифікат (напр. GIFT-ART-0500)">
          <div style={{ display: 'flex', gap: 8 }}>
            <input placeholder="Введіть код сертифіката" value={certCode} onChange={(e) => setCertCode(e.target.value)} />
            <button type="button" className="btn ghost sm" onClick={applyCertificate}>Застосувати</button>
          </div>
        </Field>

        {client && client.loyalty_points > 0 && (
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 14, cursor: 'pointer' }}>
            <input type="checkbox" style={{ width: 'auto' }} checked={useBonus} onChange={(e) => setUseBonus(e.target.checked)} />
            <span>Списати бонуси (доступно: <b>{client.loyalty_points} грн</b>)</span>
          </label>
        )}

        <Field label="Спосіб оплати">
          <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as 'card' | 'cash')}>
            <option value="card">Оплата карткою онлайн</option>
            <option value="cash">Оплата при отриманні</option>
          </select>
        </Field>

        <div className="list-line"><span>Товари:</span><span>{money(cartTotal)}</span></div>
        <div className="list-line"><span>Доставка:</span><span>{money(DELIVERY_FEE)}</span></div>
        {bonusToUse > 0 && <div className="list-line" style={{ color: 'var(--ok)' }}><span>Списано бонусів:</span><span>−{money(bonusToUse)}</span></div>}
        {appliedCert > 0 && <div className="list-line" style={{ color: 'var(--ok)' }}><span>Сертифікат:</span><span>−{money(appliedCert)}</span></div>}
        <div className="list-line" style={{ fontSize: 18 }}><b>До сплати:</b><b style={{ color: 'var(--accent)' }}>{money(finalAmount)}</b></div>

        <button type="submit" className="btn" style={{ width: '100%', marginTop: 14 }} disabled={busy}>
          {busy ? 'Оформлення…' : 'Підтвердити замовлення'}
        </button>
      </div>
    </form>
  )
}