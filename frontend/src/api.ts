const TOKEN_KEY = 'artstore_token'

export const getToken = () => localStorage.getItem(TOKEN_KEY)
export const setToken = (t: string | null) => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY))

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  const token = getToken()
  if (token) headers.set('Authorization', `Bearer ${token}`)
  if (init.body && typeof init.body === 'string' && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')

  const res = await fetch(`/api${path}`, { ...init, headers })
  if (res.status === 204) return undefined as T
  const data = await res.json().catch(() => null)
  if (!res.ok) {
    if (res.status === 401 && token) {
      setToken(null)
      window.dispatchEvent(new Event('auth-expired'))
    }
    let msg = 'Помилка запиту'
    if (data?.detail) msg = typeof data.detail === 'string' ? data.detail : data.detail.map((d: { loc: string[]; msg: string }) => `${d.loc.slice(1).join('.')}: ${d.msg}`).join('; ')
    throw new ApiError(res.status, msg)
  }
  return data as T
}

export const api = {
  get: <T,>(p: string) => request<T>(p),
  post: <T,>(p: string, body?: unknown) => request<T>(p, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) }),
  put: <T,>(p: string, body: unknown) => request<T>(p, { method: 'PUT', body: JSON.stringify(body) }),
  patch: <T,>(p: string, body?: unknown) => request<T>(p, { method: 'PATCH', body: body === undefined ? undefined : JSON.stringify(body) }),
  del: <T,>(p: string) => request<T>(p, { method: 'DELETE' }),
  login: async (email: string, password: string) => {
    const res = await request<{ access_token: string }>('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ username: email, password }).toString(),
    })
    setToken(res.access_token)
  },
}

// ---------- Типи ----------
export interface Me { id: number; first_name: string; last_name: string; email: string; phone: string; is_active: boolean; hired_at: string; role: 'admin' | 'manager' | 'accountant' }
export interface Category { id: number; name: string; parent_id: number | null; image_url: string | null; products_count: number }
export interface Product {
  id: number; category_id: number; category_name: string; sku: string; name: string; description: string | null
  base_price: string; discount_price: string | null; stock_quantity: number; average_rating: string; reviews_count: number
  is_active: boolean; images: string[]; characteristics: { name: string; value: string }[]
}
export interface Supplier { id: number; name: string; phone: string; is_active: boolean; purchases_count: number; purchases_total: string }

// ---------- Форматування ----------
export const money = (v: string | number) => `${Number(v).toLocaleString('uk-UA', { maximumFractionDigits: 2 })} грн`
export const dt = (v: string) => new Date(v + (v.endsWith('Z') ? '' : 'Z')).toLocaleString('uk-UA', { dateStyle: 'short', timeStyle: 'short' })
export const d = (v: string | null) => (v ? new Date(v).toLocaleDateString('uk-UA') : '—')

export const ORDER_STATUS: Record<string, { label: string; cls: string }> = {
  new: { label: 'Нове', cls: 'info' }, confirmed: { label: 'Підтверджене', cls: 'accent' }, paid: { label: 'Оплачене', cls: 'warn' },
  shipped: { label: 'Відправлене', cls: 'warn' }, completed: { label: 'Виконане', cls: 'ok' }, cancelled: { label: 'Скасоване', cls: 'bad' },
}
export const PURCHASE_STATUS: Record<string, { label: string; cls: string }> = {
  pending: { label: 'Очікується', cls: 'warn' }, received: { label: 'Отримано', cls: 'ok' }, cancelled: { label: 'Скасовано', cls: 'bad' },
}
export const TX_TYPE: Record<string, string> = {
  purchase: 'Надходження', sale: 'Продаж/резерв', write_off: 'Списання', return: 'Повернення', adjustment: 'Коригування',
}
