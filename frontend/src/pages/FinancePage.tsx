import { useState, type FormEvent } from 'react'
import { api, d, dt, money } from '../api'
import { Badge, Empty, Field, Modal, PageHead, useLoad, useToast } from '../ui'

interface PayrollRow {
  id: number
  employee_id: number
  employee_name: string
  role: string
  period_start: string
  period_end: string
  base_salary: number
  bonus: number
  tax_deduction: number
  net_salary: number
  is_paid: boolean
  paid_at: string | null
}

interface FinDash {
  bank_balance: number
  receivables: number
  revenue: number
  payables: number
  expenses_paid: number
  taxes_paid: number
  net_profit: number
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

interface PurchaseDebtRow {
  id: number
  supplier_name: string
  status: string
  total_cost: string
  paid_amount: string
  debt: number
  order_date: string
}

interface CertificateRow {
  id: number
  code: string
  balance: number
  recipient_email: string | null
  status: string
  expires_at: string | null
  usages: {
    order_id: number
    amount: number
    client: string
    date: string
  }[]
}

interface StaffSummaryRow {
  id: number
  name: string
  role: string
  shifts: number
  hours: number
  base_salary: number
}

type PeriodMode = 'day' | 'week' | 'month' | 'quarter' | 'year' | 'custom'

const CAT_LABELS: Record<string, string> = {
  product_sale: 'Продаж товарів',
  procurement: 'Оплата постачальнику',
  salary: 'Зарплата',
  taxes: 'Податки',
  rent: 'Оренда',
  utilities: 'Комунальні послуги',
  marketing: 'Маркетинг / реклама',
  refund: 'Повернення коштів',
  other: 'Інші витрати / Сертифікати',
}

const CERT_STATUS: Record<string, { label: string; cls: string }> = {
  active: { label: 'Активний', cls: 'ok' },
  used: { label: 'Використаний', cls: 'info' },
  expired: { label: 'Прострочений', cls: 'bad' },
}

const EXPENSE_PLANS: Record<string, number> = {
  rent: 15000,
  utilities: 4000,
  marketing: 5000,
  taxes: 10000,
  other: 3000,
}

export default function FinancePage() {
  const toast = useToast()
  const today = new Date().toISOString().slice(0, 10)
  const firstDay = today.slice(0, 8) + '01'

  const [periodMode, setPeriodMode] = useState<PeriodMode>('month')
  const [startDate, setStartDate] = useState(firstDay)
  const [endDate, setEndDate] = useState(today)
  const [tab, setTab] = useState<'cashflow' | 'debts' | 'expenses' | 'payroll' | 'certs' >('cashflow')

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

  const dash = useLoad(() => api.get<FinDash>(`/finance/dashboard?start_date=${startDate}&end_date=${endDate}`), [startDate, endDate])
  const txs = useLoad(() => api.get<FinTx[]>(`/finance/transactions?start_date=${startDate}&end_date=${endDate}`), [startDate, endDate])

  const purchases = useLoad(() => api.get<PurchaseDebtRow[]>('/purchases?status=received'), [])
  const certs = useLoad(() => api.get<CertificateRow[]>('/shop/certificates'), [])
  const staff = useLoad(() => api.get<StaffSummaryRow[]>(`/finance/staff-summary?start_date=${startDate}&end_date=${endDate}`), [startDate, endDate])
  const payrolls = useLoad(() => api.get<PayrollRow[]>(`/finance/payrolls?start_date=${startDate}&end_date=${endDate}`), [startDate, endDate])

  // Оплата постачальнику
  const [payModal, setPayModal] = useState<{ po: PurchaseDebtRow; amount: string; method: string } | null>(null)

  // Операційні витрати
  const [expCat, setExpCat] = useState('rent')
  const [expAmount, setExpAmount] = useState('')
  const [expMethod, setExpMethod] = useState('iban')
  const [expDesc, setExpDesc] = useState('')

  // Табель і зарплата
  const [schedEmp, setSchedEmp] = useState('2')
  const [schedDate, setSchedDate] = useState(today)
  const [schedDayType, setSchedDayType] = useState<'work' | 'vacation' | 'sick'>('work')
  const [schedHours, setSchedHours] = useState('8')
  const [schedRate, setSchedRate] = useState('150')

  const [payEmp, setPayEmp] = useState('2')
  const [payPercent, setPayPercent] = useState('0')
  const [payBonus, setPayBonus] = useState('0')
  const [calcRes, setCalcRes] = useState<{ id: number; base_salary: number; commission?: number; tax: number; net_salary: number } | null>(null)

  const reloadAll = () => {
    dash.reload()
    txs.reload()
    purchases.reload()
    certs.reload()
    staff.reload()
    payrolls.reload()
  }

  const submitExpense = async (e: FormEvent) => {
    e.preventDefault()
    try {
      await api.post('/finance/expenses', {
        category: expCat,
        amount: Number(expAmount),
        payment_method: expMethod,
        description: expDesc,
      })
      toast.ok('Витрату списано із загального банку')
      setExpAmount('')
      setExpDesc('')
      reloadAll()
    } catch (err) {
      toast.err((err as Error).message)
    }
  }

  const submitSupplierPay = async () => {
    if (!payModal) return
    try {
      await api.post(`/finance/purchases/${payModal.po.id}/pay`, {
        amount: Number(payModal.amount),
        payment_method: payModal.method,
      })
      toast.ok(`Сплачено ${money(payModal.amount)} постачальнику`)
      setPayModal(null)
      reloadAll()
    } catch (err) {
      toast.err((err as Error).message)
    }
  }

  const submitSchedule = async (e: FormEvent) => {
    e.preventDefault()
    try {
      await api.post('/finance/schedule', {
        employee_id: Number(schedEmp),
        work_date: schedDate,
        day_type: schedDayType,
        hours_worked: Number(schedHours),
        hourly_rate: Number(schedRate),
      })
      toast.ok('Зміну додано до табелю')
      staff.reload()
    } catch (err) {
      toast.err((err as Error).message)
    }
  }

  const submitCalcPayroll = async (e: FormEvent) => {
    e.preventDefault()
    try {
      const res = await api.post<{ id: number; base_salary: number; commission?: number; tax: number; net_salary: number }>(
        '/finance/payroll/calculate',
        {
          employee_id: Number(payEmp),
          period_start: startDate,
          period_end: endDate,
          sales_percent: Number(payPercent || 0),
          bonus: Number(payBonus || 0),
        }
      )
      setCalcRes(res)
      payrolls.reload()
      toast.ok('Зарплатну відомість сформовано')
    } catch (err) {
      toast.err((err as Error).message)
    }
  }

  const confirmPayPayroll = async (pid: number) => {
    try {
      await api.post(`/finance/payroll/${pid}/pay`)
      toast.ok('Зарплату та податки виплачено із загального банку')
      setCalcRes(null)
      reloadAll()
    } catch (err) {
      toast.err((err as Error).message)
    }
  }

  const dStats = dash.data
  const debts = purchases.data?.filter((p) => Number(p.debt) > 0) ?? []

  return (
    <>
      <PageHead title="Фінансова панель" sub="Загальний банк, контроль оплат, заборгованостей, витрат, зарплат та сертифікатів">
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

      {dStats && (
        <div className="grid cols-3" style={{ marginBottom: 18 }}>
          <div className="card stat">
            <div className="label">Загальний банк</div>
            <div className="value" style={{ color: dStats.bank_balance >= 0 ? 'var(--ok)' : 'var(--bad)' }}>{money(dStats.bank_balance)}</div>
            <div className="sub">Усі рахунки підприємства</div>
          </div>
          <div className="card stat">
            <div className="label">Очікується від клієнтів</div>
            <div className="value" style={{ color: 'var(--warn)' }}>{money(dStats.receivables)}</div>
            <div className="sub">Дебіторська заборгованість</div>
          </div>
          <div className="card stat">
            <div className="label">Виручка за період</div>
            <div className="value" style={{ color: 'var(--accent)' }}>{money(dStats.revenue)}</div>
            <div className="sub">Чистий результат: {money(dStats.net_profit)}</div>
          </div>
          <div className="card stat">
            <div className="label">Борг постачальникам</div>
            <div className="value" style={{ color: dStats.payables > 0 ? 'var(--bad)' : 'var(--ok)' }}>{money(dStats.payables)}</div>
            <div className="sub">Кредиторська заборгованість</div>
          </div>
          <div className="card stat">
            <div className="label">Сплачені витрати</div>
            <div className="value">{money(dStats.expenses_paid)}</div>
            <div className="sub">За обраний період</div>
          </div>
          <div className="card stat">
            <div className="label">Сплачені податки</div>
            <div className="value">{money(dStats.taxes_paid)}</div>
            <div className="sub">ПДФО, ВЗ та інші податки</div>
          </div>
        </div>
      )}

      <div className="tabs">
        <span className={`tab ${tab === 'cashflow' ? 'active' : ''}`} onClick={() => setTab('cashflow')}>Рух коштів</span>
        <span className={`tab ${tab === 'debts' ? 'active' : ''}`} onClick={() => setTab('debts')}>
          Заборгованості ({debts.length})
        </span>
        <span className={`tab ${tab === 'expenses' ? 'active' : ''}`} onClick={() => setTab('expenses')}>Внести витрату</span>
        <span className={`tab ${tab === 'payroll' ? 'active' : ''}`} onClick={() => setTab('payroll')}>Зарплата і табель</span>
        <span className={`tab ${tab === 'certs' ? 'active' : ''}`} onClick={() => setTab('certs')}>
          Сертифікати ({certs.data?.length ?? 0})
        </span>
      </div>


      {tab === 'cashflow' && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Дата</th><th>Категорія</th><th>Спосіб</th><th>Опис</th><th className="num">Сума</th></tr></thead>
            <tbody>
              {txs.data?.map((t) => (
                <tr key={t.id}>
                  <td style={{ whiteSpace: 'nowrap' }}>{dt(t.date)}</td>
                  <td><Badge cls={t.type === 'income' ? 'ok' : 'warn'}>{CAT_LABELS[t.category] ?? t.category}</Badge></td>
                  <td>{t.payment_method}</td>
                  <td>{t.description}</td>
                  <td className="num" style={{ fontWeight: 700, color: t.type === 'income' ? 'var(--ok)' : 'var(--bad)' }}>
                    {t.type === 'income' ? '+' : '−'}{money(t.amount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!txs.loading && txs.data?.length === 0 && <Empty text="Операцій за цей період ще немає" />}
        </div>
      )}

      {tab === 'debts' && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Закупівля</th><th>Постачальник</th><th>Дата</th><th className="num">Сума</th><th className="num">Оплачено</th><th className="num">Борг</th><th /></tr></thead>
            <tbody>
              {purchases.data?.map((p) => (
                <tr key={p.id}>
                  <td><b>#{p.id}</b></td>
                  <td>{p.supplier_name}</td>
                  <td>{dt(p.order_date)}</td>
                  <td className="num">{money(p.total_cost)}</td>
                  <td className="num">{money(p.paid_amount)}</td>
                  <td className="num" style={{ fontWeight: 700, color: Number(p.debt) > 0 ? 'var(--bad)' : 'var(--ok)' }}>
                    {money(p.debt)}
                  </td>
                  <td>
                    {Number(p.debt) > 0 ? (
                      <button className="btn sm" onClick={() => setPayModal({ po: p, amount: String(p.debt), method: 'iban' })}>
                        Оплатити
                      </button>
                    ) : <Badge cls="ok">Сплачено</Badge>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!purchases.loading && purchases.data?.length === 0 && <Empty text="Отриманих закупівель немає" />}
        </div>
      )}

      {tab === 'expenses' && (() => {
        const plan = EXPENSE_PLANS[expCat] ?? 0
        const entered = Number(expAmount || 0)
        const diff = plan - entered
        const exceedsBank = dStats ? entered > dStats.bank_balance : false

        const expRows = (txs.data ?? []).filter((t) => t.type === 'expense')
        const totalExp = expRows.reduce((s, t) => s + t.amount, 0) || 1
        const byCat: Record<string, number> = {}
        expRows.forEach((t) => { byCat[t.category] = (byCat[t.category] || 0) + t.amount })
        const sorted = Object.entries(byCat).sort((a, b) => b[1] - a[1])

        return (
          <div className="grid cols-2" style={{ alignItems: 'start' }}>
            <form className="card" onSubmit={submitExpense}>
              <h3>Реєстрація операційної витрати</h3>
              <Field label="Категорія">
                <select value={expCat} onChange={(e) => setExpCat(e.target.value)}>
                  <option value="rent">Оренда приміщення (план: 15 000 грн)</option>
                  <option value="utilities">Комунальні послуги (план: 4 000 грн)</option>
                  <option value="marketing">Реклама / маркетинг (план: 5 000 грн)</option>
                  <option value="taxes">Податки (план: 10 000 грн)</option>
                  <option value="other">Інші господарські витрати (ліміт: 3 000 грн)</option>
                </select>
              </Field>
              <div className="row">
                <Field label={`Сума, грн (план: ${money(plan)})`}>
                  <input type="number" step="0.01" min="1" max={plan * 2} value={expAmount} onChange={(e) => setExpAmount(e.target.value)} required />
                </Field>
                <Field label="Спосіб оплати">
                  <select value={expMethod} onChange={(e) => setExpMethod(e.target.value)}>
                    <option value="iban">IBAN / рахунок</option>
                    <option value="card">Картка</option>
                    <option value="cash">Готівка</option>
                  </select>
                </Field>
              </div>

              {entered > 0 && (
                <div style={{ marginBottom: 12, fontSize: 13 }}>
                  {diff > 0 && <span style={{ color: 'var(--warn)' }}>Залишиться доплатити до плану: <b>{money(diff)}</b></span>}
                  {diff === 0 && <span style={{ color: 'var(--ok)' }}>Точно відповідає плановій сумі.</span>}
                  {diff < 0 && <span style={{ color: 'var(--bad)' }}>Перевитрата понад план на <b>{money(Math.abs(diff))}</b>!</span>}
                  {exceedsBank && <div style={{ color: 'var(--bad)', marginTop: 4 }}>Недостатньо коштів у загальному банку ({money(dStats?.bank_balance ?? 0)}).</div>}
                </div>
              )}

              <Field label="Опис"><input placeholder="Напр., Оренда за листопад 2026" value={expDesc} onChange={(e) => setExpDesc(e.target.value)} required /></Field>
              <button className="btn" type="submit" disabled={exceedsBank}>Списати з банку</button>
            </form>

            <div className="card">
              <h3>Структура операційних витрат за статтями</h3>
              {sorted.length === 0 ? <Empty text="Витрат за цей період немає" /> : sorted.map(([cat, sum]) => {
                const pct = Math.round((sum / totalExp) * 1000) / 10
                return (
                  <div key={cat} style={{ marginBottom: 12 }}>
                    <div className="list-line" style={{ border: 0, padding: '2px 0' }}>
                      <span><b>{CAT_LABELS[cat] ?? cat}</b></span>
                      <span><b>{money(sum)}</b> <small style={{ color: 'var(--muted)' }}>({pct}%)</small></span>
                    </div>
                    <div style={{ background: '#eef1f5', borderRadius: 6, height: 8 }}>
                      <div style={{ width: `${pct}%`, background: 'var(--accent)', height: 8, borderRadius: 6 }} />
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )
      })()}

      {tab === 'payroll' && (
        <>
          <div className="table-wrap" style={{ marginBottom: 16 }}>
            <table>
              <thead>
                <tr><th>ID</th><th>Працівник</th><th>Роль</th><th className="num">Змін</th><th className="num">Годин за період</th><th className="num">Нараховано (база)</th></tr>
              </thead>
              <tbody>
                {staff.data?.map((s) => (
                  <tr key={s.id}>
                    <td><b>#{s.id}</b></td>
                    <td><b>{s.name}</b></td>
                    <td><Badge cls={s.role === 'admin' ? 'accent' : s.role === 'accountant' ? 'warn' : 'info'}>{s.role}</Badge></td>
                    <td className="num">{s.shifts}</td>
                    <td className="num"><b>{s.hours} год</b></td>
                    <td className="num">{money(s.base_salary)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid cols-2">
            <form className="card" onSubmit={submitSchedule}>
              <h3>Табель (відпрацьовані години)</h3>
              <div className="row">
                <Field label="Працівник">
                  <select value={schedEmp} onChange={(e) => setSchedEmp(e.target.value)} required>
                    {staff.data?.map((s) => <option key={s.id} value={s.id}>#{s.id} — {s.name}</option>)}
                  </select>
                </Field>
                <Field label="Дата зміни"><input type="date" max={today} value={schedDate} onChange={(e) => setSchedDate(e.target.value)} required /></Field>
              </div>
              <Field label="Тип дня">
                <select value={schedDayType} onChange={(e) => setSchedDayType(e.target.value as 'work' | 'vacation' | 'sick')}>
                  <option value="work">Робоча зміна (100%)</option>
                  <option value="vacation">Відпустка (100%)</option>
                  <option value="sick">Лікарняний (70%)</option>
                </select>
              </Field>
              <div className="row">
                <Field label="Годин (1–12)"><input type="number" step="0.5" min="1" max="12" value={schedHours} onChange={(e) => setSchedHours(e.target.value)} required /></Field>
                <Field label="Ставка, грн/год (100–500)"><input type="number" min="100" max="500" value={schedRate} onChange={(e) => setSchedRate(e.target.value)} required /></Field>
              </div>
              <button className="btn ghost" type="submit">Додати в табель</button>
            </form>

            <form className="card" onSubmit={submitCalcPayroll}>
              <h3>Розрахунок ЗП ({d(startDate)} — {d(endDate)})</h3>
              <Field label="Працівник">
                <select value={payEmp} onChange={(e) => setPayEmp(e.target.value)} required>
                  {staff.data?.map((s) => <option key={s.id} value={s.id}>#{s.id} — {s.name}</option>)}
                </select>
              </Field>
              <div className="row">
                <Field label="% від продажів (0–10%)"><input type="number" step="0.5" min="0" max="10" value={payPercent} onChange={(e) => setPayPercent(e.target.value)} /></Field>
                <Field label="Премія, грн (0–20 000)"><input type="number" min="0" max="20000" value={payBonus} onChange={(e) => setPayBonus(e.target.value)} /></Field>
              </div>
              <button className="btn" type="submit">Розрахувати відомість</button>
              {calcRes && (
                <div style={{ marginTop: 14, padding: 12, background: 'var(--accent-soft)', borderRadius: 10 }}>
                  <div>База: <b>{money(calcRes.base_salary)}</b>{calcRes.commission ? ` · Комісія: ${money(calcRes.commission)}` : ''} · Податки (23%): <b>{money(calcRes.tax)}</b></div>
                  <div style={{ fontSize: 16, margin: '6px 0' }}>До виплати на руки: <b>{money(calcRes.net_salary)}</b></div>
                  <button type="button" className="btn ok sm" onClick={() => confirmPayPayroll(calcRes.id)}>
                    Підтвердити виплату з банку
                  </button>
                </div>
              )}
            </form>
          </div>

          <div className="table-wrap" style={{ marginTop: 18 }}>
            <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--line)' }}>
              <h3 style={{ margin: 0 }}>Відомість нарахування заробітної плати</h3>
            </div>
            <table>
              <thead>
                <tr>
                  <th>Працівник</th>
                  <th>Період</th>
                  <th className="num">База + %</th>
                  <th className="num">Премія</th>
                  <th className="num">Податки (23%)</th>
                  <th className="num">До виплати</th>
                  <th>Статус</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {payrolls.data?.map((pr) => (
                  <tr key={pr.id}>
                    <td><b>{pr.employee_name}</b><br /><small style={{ color: 'var(--muted)' }}>{pr.role}</small></td>
                    <td>{d(pr.period_start)} — {d(pr.period_end)}</td>
                    <td className="num">{money(pr.base_salary)}</td>
                    <td className="num">{money(pr.bonus)}</td>
                    <td className="num" style={{ color: 'var(--bad)' }}>−{money(pr.tax_deduction)}</td>
                    <td className="num"><b>{money(pr.net_salary)}</b></td>
                    <td>{pr.is_paid ? <Badge cls="ok">Виплачено</Badge> : <Badge cls="warn">Нараховано</Badge>}</td>
                    <td>
                      {!pr.is_paid && (
                        <button type="button" className="btn ok sm" onClick={() => confirmPayPayroll(pr.id)}>
                          Виплатити
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!payrolls.loading && payrolls.data?.length === 0 && <Empty text="Відомостей за цей період ще немає" />}
          </div>
        </>
      )}

      {tab === 'certs' && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Код</th>
                <th>Отримувач</th>
                <th className="num">Залишок</th>
                <th>Статус</th>
                <th>Дійсний до</th>
                <th>Історія списань</th>
              </tr>
            </thead>
            <tbody>
              {certs.data?.map((c) => (
                <tr key={c.id}>
                  <td><code><b>{c.code}</b></code></td>
                  <td>{c.recipient_email ?? <span style={{ color: 'var(--muted)' }}>На пред'явника</span>}</td>
                  <td className="num"><b>{money(c.balance)}</b></td>
                  <td>
                    <Badge cls={CERT_STATUS[c.status]?.cls}>
                      {CERT_STATUS[c.status]?.label ?? c.status}
                    </Badge>
                  </td>
                  <td>{d(c.expires_at)}</td>
                  <td>
                    {c.usages.length === 0 ? (
                      <small style={{ color: 'var(--muted)' }}>Ще не використовувався</small>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        {c.usages.map((u, idx) => (
                          <small key={idx}>
                            Замовлення <b>№{u.order_id}</b> · {u.client} · <b>−{money(u.amount)}</b> ({dt(u.date)})
                          </small>
                        ))}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!certs.loading && certs.data?.length === 0 && <Empty text="Подарункових сертифікатів ще немає" />}
        </div>
      )}

      {payModal && (
        <Modal title={`Оплата постачальнику: ${payModal.po.supplier_name}`} onClose={() => setPayModal(null)}>
          <p style={{ marginTop: -8, color: 'var(--muted)' }}>
            Закупівля #{payModal.po.id} · Залишок боргу: <b>{money(payModal.po.debt)}</b>
          </p>
          <Field label="Сума оплати, грн">
            <input type="number" step="0.01" min="1" max={payModal.po.debt} value={payModal.amount}
              onChange={(e) => setPayModal({ ...payModal, amount: e.target.value })} />
          </Field>
          <Field label="Спосіб оплати">
            <select value={payModal.method} onChange={(e) => setPayModal({ ...payModal, method: e.target.value })}>
              <option value="iban">IBAN / банківський переказ</option>
              <option value="cash">Готівка</option>
            </select>
          </Field>
          <div className="modal-actions">
            <button className="btn ghost" onClick={() => setPayModal(null)}>Скасувати</button>
            <button className="btn ok" onClick={submitSupplierPay}>Підтвердити оплату</button>
          </div>
        </Modal>
      )}
    </>
  )
}