import { useState } from 'react'
import { api, dt, money } from '../api'
import { Badge, Empty, PageHead, useLoad } from '../ui'
import ShiftAndReportsTab from './ShiftAndReportsTab'

type PeriodMode = 'day' | 'week' | 'month' | 'quarter' | 'year' | 'custom'
type ReportTab = 'pnl' | 'mgmt' | 'stock' | 'suppliers' | 'payroll' | 'returns' | 'shifts'

interface PnlReport {
  period: string
  total_income: number
  total_expense: number
  net_profit: number
  income_by_category: Record<string, number>
  expense_by_category: Record<string, number>
}

interface MgmtReport {
  period: string
  sales_total: number
  orders_count: number
  new_clients: number
  purchases_total: number
  deliveries_count: number
  out_of_stock_products: number
  low_stock_products: number
}

interface FullReport {
  period: string
  sales_and_revenue: number
  stock_balances: { id: number; sku: string; name: string; stock: number; unit_price: number }[]
  supplier_settlements: { id: number; supplier: string; total_cost: number; paid_amount: number; debt: number }[]
  payroll_sheet: { id: number; employee: string; base_salary: number; bonus: number; tax_deduction: number; net_salary: number; is_paid: boolean }[]
}

interface FinTx {
  id: number
  date: string
  type: 'income' | 'expense'
  category: string
  amount: number
  payment_method: string
  description: string
}

const CAT_LABELS: Record<string, string> = {
  product_sale: 'Продаж товарів',
  procurement: 'Оплата постачальнику',
  salary: 'Зарплата персоналу',
  taxes: 'Податки (ПДФО, ВЗ)',
  rent: 'Оренда приміщення',
  utilities: 'Комунальні послуги',
  marketing: 'Маркетинг та реклама',
  refund: 'Повернення коштів клієнтам',
  other: 'Інші операції / Сертифікати',
}

export default function Reports() {
  const today = new Date().toISOString().slice(0, 10)
  const firstDay = today.slice(0, 8) + '01'

  const [periodMode, setPeriodMode] = useState<PeriodMode>('month')
  const [startDate, setStartDate] = useState(firstDay)
  const [endDate, setEndDate] = useState(today)
  const [tab, setTab] = useState<ReportTab>('pnl')
  const [onlyLowStock, setOnlyLowStock] = useState(false)

  const applyPeriod = (mode: PeriodMode) => {
    setPeriodMode(mode)
    const now = new Date()
    const iso = (val: Date) => val.toISOString().slice(0, 10)
    const end = iso(now)

    if (mode === 'day') {
      setStartDate(end)
      setEndDate(end)
    } else if (mode === 'week') {
      const day = now.getDay() || 7
      const start = new Date(now)
      start.setDate(now.getDate() - (day - 1))
      setStartDate(iso(start))
      setEndDate(end)
    } else if (mode === 'month') {
      const start = new Date(now.getFullYear(), now.getMonth(), 1)
      setStartDate(iso(start))
      setEndDate(end)
    } else if (mode === 'quarter') {
      const qMonth = Math.floor(now.getMonth() / 3) * 3
      const start = new Date(now.getFullYear(), qMonth, 1)
      setStartDate(iso(start))
      setEndDate(end)
    } else if (mode === 'year') {
      const start = new Date(now.getFullYear(), 0, 1)
      setStartDate(iso(start))
      setEndDate(end)
    }
  }

  const pnl = useLoad(() => api.get<PnlReport>(`/finance/reports/pnl?start_date=${startDate}&end_date=${endDate}`), [startDate, endDate])
  const mgmt = useLoad(() => api.get<MgmtReport>(`/finance/management-report?start_date=${startDate}&end_date=${endDate}`), [startDate, endDate])
  const full = useLoad(() => api.get<FullReport>(`/finance/reports/full?start_date=${startDate}&end_date=${endDate}`), [startDate, endDate])
  const txs = useLoad(() => api.get<FinTx[]>(`/finance/transactions?start_date=${startDate}&end_date=${endDate}`), [startDate, endDate])

  const stockList = (full.data?.stock_balances ?? []).filter((p) => (!onlyLowStock ? true : p.stock <= 5))
  const totalStockValue = stockList.reduce((s, p) => s + p.stock * p.unit_price, 0)

  const supplierList = full.data?.supplier_settlements ?? []
  const totalSupplierDebt = supplierList.reduce((s, x) => s + x.debt, 0)

  const payrollList = full.data?.payroll_sheet ?? []
  const totalPayrollNet = payrollList.reduce((s, x) => s + x.net_salary, 0)

  const returnList = (txs.data ?? []).filter(
    (t) => t.category === 'refund' || /повернен|обмін/i.test(t.description)
  )

  const marginPct =
    pnl.data && pnl.data.total_income > 0
      ? Math.round((pnl.data.net_profit / pnl.data.total_income) * 1000) / 10
      : 0

  return (
    <>
      <PageHead title="Звіти та аналітика" sub={`Період: ${startDate} — ${endDate}`}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          {([
            ['day', 'День'],
            ['week', 'Тиждень'],
            ['month', 'Місяць'],
            ['quarter', 'Квартал'],
            ['year', 'Рік'],
            ['custom', 'Діапазон'],
          ] as [PeriodMode, string][]).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={periodMode === key ? 'btn sm' : 'btn ghost sm'}
              onClick={() => applyPeriod(key)}
            >
              {label}
            </button>
          ))}
        </div>

        {periodMode === 'custom' && (
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input type="date" max={today} value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            <input type="date" max={today} value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          </div>
        )}
      </PageHead>

      <div className="tabs">
        <span className={`tab ${tab === 'pnl' ? 'active' : ''}`} onClick={() => setTab('pnl')}>
          Прибутки і збитки (P&amp;L)
        </span>
        <span className={`tab ${tab === 'mgmt' ? 'active' : ''}`} onClick={() => setTab('mgmt')}>
          Управлінський звіт
        </span>
        <span className={`tab ${tab === 'stock' ? 'active' : ''}`} onClick={() => setTab('stock')}>
          Залишки товарів ({full.data?.stock_balances.length ?? 0})
        </span>
        <span className={`tab ${tab === 'suppliers' ? 'active' : ''}`} onClick={() => setTab('suppliers')}>
          Розрахунки з постачальниками ({supplierList.length})
        </span>
        <span className={`tab ${tab === 'payroll' ? 'active' : ''}`} onClick={() => setTab('payroll')}>
          Відомість ЗП ({payrollList.length})
        </span>
        <span className={`tab ${tab === 'returns' ? 'active' : ''}`} onClick={() => setTab('returns')}>
          Повернення та обмін ({returnList.length})
        </span>
        <span className={`tab ${tab === 'shifts' ? 'active' : ''}`} onClick={() => setTab('shifts')}>
          Чеки та зміни
        </span>
      </div>

      {tab === 'pnl' && pnl.data && (
        <>
          <div className="grid cols-4" style={{ marginBottom: 16 }}>
            <div className="card stat">
              <div className="label">Доходи за період</div>
              <div className="value" style={{ color: 'var(--ok)' }}>{money(pnl.data.total_income)}</div>
              <div className="sub">Надходження коштів</div>
            </div>
            <div className="card stat">
              <div className="label">Витрати за період</div>
              <div className="value" style={{ color: 'var(--bad)' }}>{money(pnl.data.total_expense)}</div>
              <div className="sub">Операційні та закупівлі</div>
            </div>
            <div className="card stat">
              <div className="label">Чистий результат</div>
              <div className="value" style={{ color: pnl.data.net_profit >= 0 ? 'var(--accent)' : 'var(--bad)' }}>
                {money(pnl.data.net_profit)}
              </div>
              <div className="sub">{pnl.data.net_profit >= 0 ? 'Прибутковий період' : 'Збитковий період'}</div>
            </div>
            <div className="card stat">
              <div className="label">Рентабельність</div>
              <div className="value" style={{ color: marginPct >= 0 ? 'var(--ok)' : 'var(--bad)' }}>{marginPct}%</div>
              <div className="sub">Чистий прибуток / доходи</div>
            </div>
          </div>

          <div className="card">
            <h3>Звіт про прибутки та збитки (P&amp;L)</h3>

            <div style={{ fontWeight: 700, margin: '12px 0 6px', color: 'var(--ok)' }}>Доходи за статтями</div>
            {Object.keys(pnl.data.income_by_category).length === 0 ? (
              <small style={{ color: 'var(--muted)' }}>Надходжень за цей період немає</small>
            ) : (
              Object.entries(pnl.data.income_by_category).map(([cat, sum]) => {
                const pct = pnl.data!.total_income > 0 ? Math.round((sum / pnl.data!.total_income) * 1000) / 10 : 0
                return (
                  <div key={cat} className="list-line">
                    <span>{CAT_LABELS[cat] ?? cat}</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <b>{money(sum)}</b>
                      <div style={{ width: 90, background: '#eef1f5', borderRadius: 6, height: 7 }}>
                        <div style={{ width: `${pct}%`, background: 'var(--ok)', height: 7, borderRadius: 6 }} />
                      </div>
                      <small style={{ width: 42, textAlign: 'right', color: 'var(--muted)' }}>{pct}%</small>
                    </div>
                  </div>
                )
              })
            )}

            <div style={{ fontWeight: 700, margin: '18px 0 6px', color: 'var(--bad)' }}>Витрати за статтями</div>
            {Object.keys(pnl.data.expense_by_category).length === 0 ? (
              <small style={{ color: 'var(--muted)' }}>Витрат за цей період немає</small>
            ) : (
              Object.entries(pnl.data.expense_by_category).map(([cat, sum]) => {
                const pct = pnl.data!.total_expense > 0 ? Math.round((sum / pnl.data!.total_expense) * 1000) / 10 : 0
                return (
                  <div key={cat} className="list-line">
                    <span>{CAT_LABELS[cat] ?? cat}</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <b>{money(sum)}</b>
                      <div style={{ width: 90, background: '#eef1f5', borderRadius: 6, height: 7 }}>
                        <div style={{ width: `${pct}%`, background: 'var(--warn)', height: 7, borderRadius: 6 }} />
                      </div>
                      <small style={{ width: 42, textAlign: 'right', color: 'var(--muted)' }}>{pct}%</small>
                    </div>
                  </div>
                )
              })
            )}

            <div className="list-line" style={{ marginTop: 14, paddingTop: 12, borderTop: '2px solid var(--line)', fontSize: 16 }}>
              <b>Чистий фінансовий результат</b>
              <b style={{ color: pnl.data.net_profit >= 0 ? 'var(--ok)' : 'var(--bad)' }}>{money(pnl.data.net_profit)}</b>
            </div>
          </div>
        </>
      )}

      {tab === 'mgmt' && mgmt.data && (
        <div className="card" style={{ maxWidth: 600 }}>
          <h3>Управлінський звіт за період ({mgmt.data.period})</h3>
          <div className="list-line"><span>Продажі:</span><b>{money(mgmt.data.sales_total)}</b></div>
          <div className="list-line"><span>Замовлення:</span><b>{mgmt.data.orders_count}</b></div>
          <div className="list-line"><span>Нові клієнти:</span><b>{mgmt.data.new_clients}</b></div>
          <div className="list-line"><span>Закупівлі:</span><b>{money(mgmt.data.purchases_total)}</b></div>
          <div className="list-line"><span>Поставки:</span><b>{mgmt.data.deliveries_count}</b></div>
          <div className="list-line"><span>Товарів без залишку:</span><Badge cls="bad">{mgmt.data.out_of_stock_products}</Badge></div>
          <div className="list-line"><span>Товарів з низьким залишком (≤5):</span><Badge cls="warn">{mgmt.data.low_stock_products}</Badge></div>
        </div>
      )}

      {tab === 'stock' && (
        <div className="table-wrap">
          <div style={{ padding: '12px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--line)' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13 }}>
              <input type="checkbox" style={{ width: 'auto' }} checked={onlyLowStock} onChange={(e) => setOnlyLowStock(e.target.checked)} />
              Показати лише низький або нульовий залишок (≤ 5 шт.)
            </label>
            <div>Загальна вартість складу: <b>{money(totalStockValue)}</b></div>
          </div>
          <table>
            <thead>
              <tr>
                <th>Артикул</th>
                <th>Товар</th>
                <th className="num">Роздрібна ціна</th>
                <th className="num">Залишок</th>
                <th className="num">Вартість залишку</th>
                <th>Статус</th>
              </tr>
            </thead>
            <tbody>
              {stockList.map((p) => (
                <tr key={p.id}>
                  <td><code>{p.sku}</code></td>
                  <td><b>{p.name}</b></td>
                  <td className="num">{money(p.unit_price)}</td>
                  <td className="num"><b>{p.stock} шт.</b></td>
                  <td className="num">{money(p.stock * p.unit_price)}</td>
                  <td>
                    {p.stock === 0 ? <Badge cls="bad">Немає</Badge> : p.stock <= 5 ? <Badge cls="warn">Закінчується</Badge> : <Badge cls="ok">В наявності</Badge>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {stockList.length === 0 && <Empty text="Товарів за цим фільтром немає" />}
        </div>
      )}

      {tab === 'suppliers' && (
        <div className="table-wrap">
          <div style={{ padding: '12px 16px', display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--line)' }}>
            <b>Звірка розрахунків за отриманими закупівлями</b>
            <span>Загальний борг: <b style={{ color: totalSupplierDebt > 0 ? 'var(--bad)' : 'var(--ok)' }}>{money(totalSupplierDebt)}</b></span>
          </div>
          <table>
            <thead>
              <tr>
                <th>Закупівля</th>
                <th>Постачальник</th>
                <th className="num">Сума накладної</th>
                <th className="num">Оплачено</th>
                <th className="num">Залишок боргу</th>
                <th>Стан</th>
              </tr>
            </thead>
            <tbody>
              {supplierList.map((s) => (
                <tr key={s.id}>
                  <td><b>#{s.id}</b></td>
                  <td><b>{s.supplier}</b></td>
                  <td className="num">{money(s.total_cost)}</td>
                  <td className="num">{money(s.paid_amount)}</td>
                  <td className="num" style={{ fontWeight: 700, color: s.debt > 0 ? 'var(--bad)' : 'var(--ok)' }}>{money(s.debt)}</td>
                  <td>{s.debt > 0 ? <Badge cls="warn">Є борг</Badge> : <Badge cls="ok">Закрито</Badge>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {supplierList.length === 0 && <Empty text="Отриманих закупівель немає" />}
        </div>
      )}

      {tab === 'payroll' && (
        <div className="table-wrap">
          <div style={{ padding: '12px 16px', display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--line)' }}>
            <b>Відомість нарахування заробітної плати</b>
            <span>Усього до виплати: <b>{money(totalPayrollNet)}</b></span>
          </div>
          <table>
            <thead>
              <tr>
                <th>Працівник</th>
                <th className="num">База + %</th>
                <th className="num">Премія</th>
                <th className="num">Податки (23%)</th>
                <th className="num">На руки</th>
                <th>Статус</th>
              </tr>
            </thead>
            <tbody>
              {payrollList.map((p) => (
                <tr key={p.id}>
                  <td><b>{p.employee}</b></td>
                  <td className="num">{money(p.base_salary)}</td>
                  <td className="num">{money(p.bonus)}</td>
                  <td className="num" style={{ color: 'var(--bad)' }}>−{money(p.tax_deduction)}</td>
                  <td className="num"><b>{money(p.net_salary)}</b></td>
                  <td>{p.is_paid ? <Badge cls="ok">Виплачено</Badge> : <Badge cls="warn">Нараховано</Badge>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {payrollList.length === 0 && <Empty text="Відомостей за обраний період ще немає" />}
        </div>
      )}

      {tab === 'returns' && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Дата</th>
                <th>Тип</th>
                <th>Спосіб</th>
                <th>Опис / Причина</th>
                <th className="num">Сума</th>
              </tr>
            </thead>
            <tbody>
              {returnList.map((r) => (
                <tr key={r.id}>
                  <td style={{ whiteSpace: 'nowrap' }}>{dt(r.date)}</td>
                  <td><Badge cls={r.type === 'income' ? 'info' : 'bad'}>{r.type === 'income' ? 'Від постачальника' : 'Повернення клієнту'}</Badge></td>
                  <td>{r.payment_method}</td>
                  <td>{r.description}</td>
                  <td className="num" style={{ fontWeight: 700, color: r.type === 'income' ? 'var(--ok)' : 'var(--bad)' }}>
                    {r.type === 'income' ? '+' : '−'}{money(r.amount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {returnList.length === 0 && <Empty text="Повернень та обмінів за цей період немає" />}
        </div>
      )}

      {tab === 'shifts' && <ShiftAndReportsTab startDate={startDate} endDate={endDate} />}
    </>
  )
}