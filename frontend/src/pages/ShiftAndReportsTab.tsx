import { useState, type FormEvent } from 'react'
import { api, dt, money } from '../api'
import { Badge, confirmDialog, useToast } from '../ui'

interface ShiftReport {
  report_type: 'X' | 'Z'
  generated_at: string
  employee: string
  checks_count: number
  gross_sales: number
  refunds: number
  net_shift_total: number
  checks?: {
    order_id: number
    receipt_number: string
    time: string
    client: string
    total: number
  }[]
}

interface ReceiptData {
  receipt_number: string
  issued_at: string
  client_email: string
  order: {
    id: number
    client_name: string
    subtotal: string
    delivery_fee: string
    total_amount: string
    items: { id: number; product_name: string; sku: string; quantity: number; price: string }[]
    payments?: { id: number; amount: string; method: string; date: string }[]
  }
}

interface FullReport {
  period: string
  sales_and_revenue: number
  stock_balances: { id: number; sku: string; name: string; stock: number; unit_price: number }[]
  supplier_settlements: { id: number; supplier: string; total_cost: number; paid_amount: number; debt: number }[]
  payroll_sheet: { id: number; employee: string; base_salary: number; bonus: number; tax_deduction: number; net_salary: number; is_paid: boolean }[]
}

export default function ShiftAndReportsTab({
  startDate,
  endDate,
}: {
  startDate: string
  endDate: string
}) {
  const toast = useToast()

  const [shift, setShift] = useState<ShiftReport | null>(null)
  const [shiftBusy, setShiftBusy] = useState(false)

  const [orderId, setOrderId] = useState('')
  const [receipt, setReceipt] = useState<ReceiptData | null>(null)

  const [fullRep, setFullRep] = useState<FullReport | null>(null)
  const [repLoading, setRepLoading] = useState(false)

  const loadShift = async (type: 'X' | 'Z') => {
    if (type === 'Z' && !confirmDialog('Сформувати фіскальний Z-звіт і зафіксувати закриття зміни в журналі?')) return
    setShiftBusy(true)
    try {
      const res = await api.get<ShiftReport>(`/finance/shift-report?report_type=${type}`)
      setShift(res)
      toast.ok(type === 'Z' ? 'Зміну закрито, Z-звіт сформовано' : 'Проміжний X-звіт оновлено')
    } catch (e) {
      toast.err((e as Error).message)
    } finally {
      setShiftBusy(false)
    }
  }

  const loadReceipt = async (e: FormEvent) => {
    e.preventDefault()
    if (!orderId.trim()) return
    try {
      const res = await api.get<ReceiptData>(`/orders/${Number(orderId)}/receipt`)
      setReceipt(res)
    } catch (err) {
      setReceipt(null)
      toast.err((err as Error).message)
    }
  }

  const loadFullReport = async () => {
    setRepLoading(true)
    try {
      const res = await api.get<FullReport>(`/finance/reports/full?start_date=${startDate}&end_date=${endDate}`)
      setFullRep(res)
    } catch (err) {
      toast.err((err as Error).message)
    } finally {
      setRepLoading(false)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="grid cols-2">
        <div className="card">
          <h3>Касова зміна</h3>
          <p style={{ color: 'var(--muted)', marginTop: -6, fontSize: 13 }}>
            X-звіт — проміжний перегляд за сьогодні. Z-звіт — фіскальне закриття зміни з записом у журнал.
          </p>
          <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
            <button type="button" className="btn ghost" disabled={shiftBusy} onClick={() => loadShift('X')}>
              X-звіт
            </button>
            <button type="button" className="btn" disabled={shiftBusy} onClick={() => loadShift('Z')}>
              Закрити зміну — Z-звіт
            </button>
          </div>

          {shift && (
            <div style={{ background: '#f8fafc', border: '1px solid var(--line)', borderRadius: 10, padding: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                <Badge cls={shift.report_type === 'Z' ? 'accent' : 'info'}>{shift.report_type}-ЗВІТ</Badge>
                <small style={{ color: 'var(--muted)' }}>{dt(shift.generated_at)}</small>
              </div>
              <div className="list-line"><span>Касир / відповідальний:</span><b>{shift.employee}</b></div>
              <div className="list-line"><span>Кількість чеків:</span><b>{shift.checks_count}</b></div>
              <div className="list-line"><span>Виручка за зміну:</span><b style={{ color: 'var(--ok)' }}>{money(shift.gross_sales)}</b></div>
              <div className="list-line"><span>Повернення:</span><b style={{ color: 'var(--bad)' }}>−{money(shift.refunds)}</b></div>
              <div className="list-line"><span>Чистий підсумок зміни:</span><b>{money(shift.net_shift_total)}</b></div>
              {shift.checks && shift.checks.length > 0 && (
  <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--line)' }}>
    <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)', marginBottom: 6, textTransform: 'uppercase' }}>
      Чеки у зміні (натисніть для перегляду)
    </div>
    {shift.checks.map((c) => (
      <div
        key={c.order_id}
        className="list-line"
        style={{ cursor: 'pointer', padding: '6px 4px' }}
        onClick={() => {
          setOrderId(String(c.order_id))
          api.get<ReceiptData>(`/orders/${c.order_id}/receipt`).then(setReceipt).catch(() => {})
        }}
      >
        <span>
          <code><b>{c.receipt_number}</b></code> · {c.client} <small style={{ color: 'var(--muted)' }}>({dt(c.time)})</small>
        </span>
        <b>{money(c.total)}</b>
      </div>
    ))}
  </div>
)}
            </div>
          )}
        </div>

        <div className="card">
          <h3>Чек замовлення</h3>
          <form onSubmit={loadReceipt} style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
            <input
              type="number"
              min="1"
              placeholder="Введіть № замовлення"
              value={orderId}
              onChange={(e) => setOrderId(e.target.value)}
              required
            />
            <button type="submit" className="btn ghost" style={{ whiteSpace: 'nowrap' }}>Показати чек</button>
          </form>

{receipt && (
            <div style={{ background: '#f8fafc', border: '1px solid var(--line)', borderRadius: 10, padding: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                <b>Чек {receipt.receipt_number}</b>
                <small style={{ color: 'var(--muted)' }}>{dt(receipt.issued_at)}</small>
              </div>
              <div style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 8 }}>
                Покупець: <b>{receipt.order.client_name}</b> · {receipt.client_email}
              </div>
              {receipt.order.items.map((it) => (
                <div key={it.id} className="list-line">
                  <span>{it.product_name} · {it.sku} × {it.quantity}</span>
                  <span>{money(Number(it.price) * it.quantity)}</span>
                </div>
              ))}
              <div className="list-line"><span>Доставка:</span><span>{money(receipt.order.delivery_fee)}</span></div>
              <div className="list-line" style={{ fontSize: 16 }}><b>Разом:</b><b>{money(receipt.order.total_amount)}</b></div>
              {receipt.order.payments && receipt.order.payments.length > 0 && (
                <div style={{ marginTop: 8, fontSize: 13, color: 'var(--ok)' }}>
                  {receipt.order.payments.map((p) => (
                    <div key={p.id}>
                      Оплата ({p.method === 'certificate' ? 'Сертифікат' : p.method === 'card' ? 'Картка' : 'Готівка'}): <b>{money(p.amount)}</b>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 10 }}>
          <h3 style={{ margin: 0 }}>Зведений бухгалтерський пакет</h3>
          <button type="button" className="btn sm" disabled={repLoading} onClick={loadFullReport}>
            {repLoading ? 'Формування…' : 'Сформувати пакет звітів'}
          </button>
        </div>

        {fullRep && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="list-line">
              <span><b>1. Продажі та виручка за період:</b></span>
              <b style={{ color: 'var(--accent)', fontSize: 16 }}>{money(fullRep.sales_and_revenue)}</b>
            </div>

            <div>
              <b>2. Розрахунки з постачальниками</b>
              {fullRep.supplier_settlements.map((s) => (
                <div key={s.id} className="list-line">
                  <span>Закупівля #{s.id} · {s.supplier}</span>
                  <span>Сума: {money(s.total_cost)} · Борг: <b style={{ color: s.debt > 0 ? 'var(--bad)' : 'var(--ok)' }}>{money(s.debt)}</b></span>
                </div>
              ))}
            </div>

            <div>
              <b>3. Відомість нарахування ЗП</b>
              {fullRep.payroll_sheet.length === 0 ? (
                <small style={{ color: 'var(--muted)', display: 'block', marginTop: 4 }}>За цей період відомостей ще немає</small>
              ) : fullRep.payroll_sheet.map((p) => (
                <div key={p.id} className="list-line">
                  <span>{p.employee} {p.is_paid ? <Badge cls="ok">Виплачено</Badge> : <Badge cls="warn">Очікує</Badge>}</span>
                  <span>На руки: <b>{money(p.net_salary)}</b> · Податки: {money(p.tax_deduction)}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}