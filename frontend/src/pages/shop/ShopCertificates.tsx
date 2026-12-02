import { useState, type FormEvent } from 'react'
import { money } from '../../api'
import { Badge, Field, PageHead, useToast } from '../../ui'
import { shopRequest, useShop } from '../../shop/ShopContext'

const FIXED_AMOUNTS = [500, 1500, 3000]

interface CertCreated {
  id: number
  code: string
  balance: number
  recipient_name: string
}

export default function ShopCertificates() {
  const { client, setShowAuth } = useShop()
  const toast = useToast()

  const [amount, setAmount] = useState('500')
  const [recipientName, setRecipientName] = useState('')
  const [paymentMethod, setPaymentMethod] = useState<'card' | 'cash'>('card')
  const [created, setCreated] = useState<CertCreated | null>(null)
  const [busy, setBusy] = useState(false)

  const handleBuy = async (e: FormEvent) => {
    e.preventDefault()
    if (!client) { setShowAuth(true); return }
    setBusy(true)
    try {
      const res = await shopRequest<CertCreated>('/certificates/buy', {
        method: 'POST',
        body: JSON.stringify({
          amount: Number(amount),
          recipient_name: recipientName || null,
          payment_method: paymentMethod,
        }),
      })
      setCreated(res)
      toast.ok(`Сертифікат ${res.code} оформлено!`)
    } catch (err) {
      toast.err((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const copyCode = (code: string) => {
    navigator.clipboard.writeText(code)
    toast.ok(`Код ${code} скопійовано`)
  }

  return (
    <>
      <PageHead title="Подарункові сертифікати" sub="Оберіть номінал та отримайте код, який можна подарувати будь-кому" />

      <div className="grid cols-2" style={{ alignItems: 'start' }}>
        <form className="card" onSubmit={handleBuy}>
          <h3>Оформити сертифікат</h3>

          <Field label="Оберіть номінал">
            <div style={{ display: 'flex', gap: 8 }}>
              {FIXED_AMOUNTS.map((val) => (
                <button
                  key={val}
                  type="button"
                  className={Number(amount) === val ? 'btn sm' : 'btn ghost sm'}
                  onClick={() => setAmount(String(val))}
                >
                  {val} грн
                </button>
              ))}
            </div>
          </Field>

          <Field label="Для кого (необов'язково)">
            <input value={recipientName} onChange={(e) => setRecipientName(e.target.value)} />
          </Field>

          <Field label="Спосіб оплати">
            <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as 'card' | 'cash')}>
              <option value="card">Картка онлайн</option>
              <option value="cash">Готівка</option>
            </select>
          </Field>

          <button type="submit" className="btn" disabled={busy}>
            {busy ? 'Оформлення…' : `Оформити на ${money(amount)}`}
          </button>
        </form>

        <div className="card">
          <h3>Як скористатися</h3>
          <p style={{ lineHeight: 1.6, color: 'var(--muted)' }}>
            1. Оберіть фіксований номінал (500, 1500 або 3000 грн)<br />
            2. Отримайте унікальний код сертифіката одразу на екрані<br />
            3. Передайте код отримувачу<br />
            4. Код вводиться у кошику під час оформлення замовлення
          </p>

          {created && (
            <div style={{ marginTop: 16, padding: 16, background: 'var(--accent-soft)', borderRadius: 12, border: '1px solid var(--accent)' }}>
              <div style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 700, textTransform: 'uppercase' }}>Подарунковий сертифікат</div>
              <div style={{ fontSize: 22, fontWeight: 800, margin: '6px 0' }}>{created.code}</div>
              <div>Номінал: <b>{money(created.balance)}</b> · Отримувач: <b>{created.recipient_name}</b></div>
              <button type="button" className="btn sm" style={{ marginTop: 10 }} onClick={() => copyCode(created.code)}>
                Скопіювати код
              </button>
            </div>
          )}
        </div>
      </div>
    </>
  )
}