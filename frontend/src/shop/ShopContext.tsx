import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Product } from '../api'
import { useToast } from '../ui'

const TOKEN_KEY = 'artstore_client_token'
const CART_PREFIX = 'artstore_cart_'

export interface ClientProfile {
  id: number
  first_name: string
  last_name: string
  email: string
  phone: string
  loyalty_points: number
}

export interface CartItem {
  product_id: number
  name: string
  sku: string
  price: number
  image: string | null
  stock_quantity: number
  quantity: number
}

function getCartStorageKey(clientId: number | null): string {
  return `${CART_PREFIX}${clientId ?? 'guest'}`
}

function readCartFromStorage(clientId: number | null): CartItem[] {
  try {
    return JSON.parse(localStorage.getItem(getCartStorageKey(clientId)) || '[]')
  } catch {
    return []
  }
}

export async function shopRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  const token = localStorage.getItem(TOKEN_KEY)
  if (token) headers.set('Authorization', `Bearer ${token}`)
  if (init.body && typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  const res = await fetch(`/api/shop${path}`, { ...init, headers })
  const data = await res.json().catch(() => null)
  if (!res.ok) {
    let msg = 'Помилка запиту'
    if (data?.detail) {
      msg =
        typeof data.detail === 'string'
          ? data.detail
          : data.detail.map((d: { loc: string[]; msg: string }) => `${d.loc.slice(1).join('.')}: ${d.msg}`).join('; ')
    }
    throw new Error(msg)
  }
  return data as T
}

interface ShopCtx {
  client: ClientProfile | null
  refreshClient: () => void
  showAuth: boolean
  setShowAuth: (v: boolean) => void
  loginClient: (email: string, password: string) => Promise<void>
  registerClient: (body: { first_name: string; last_name: string; phone: string; email: string; password: string }) => Promise<void>
  logoutClient: () => void
  cart: CartItem[]
  addToCart: (p: Product, qty?: number) => void
  updateQty: (productId: number, qty: number) => void
  clearCart: () => void
  cartCount: number
  cartTotal: number
}

const Ctx = createContext<ShopCtx>(null as unknown as ShopCtx)
export const useShop = () => useContext(Ctx)

export function ShopProvider({ children }: { children: ReactNode }) {
  const toast = useToast()
  const [client, setClient] = useState<ClientProfile | null>(null)
  const [showAuth, setShowAuth] = useState(false)
  const [cart, setCart] = useState<CartItem[]>(() => readCartFromStorage(null))

  const activeClientId = client?.id ?? null

  // Записуємо кошик у ключ поточного покупця (або гостя)
  useEffect(() => {
    localStorage.setItem(getCartStorageKey(activeClientId), JSON.stringify(cart))
  }, [cart, activeClientId])

  const refreshClient = () => {
    if (localStorage.getItem(TOKEN_KEY)) {
      shopRequest<ClientProfile>('/me')
        .then((u) => {
          setClient(u)
          setCart(readCartFromStorage(u.id))
        })
        .catch(() => {
          localStorage.removeItem(TOKEN_KEY)
          setClient(null)
          setCart(readCartFromStorage(null))
        })
    } else {
      setClient(null)
      setCart(readCartFromStorage(null))
    }
  }

  useEffect(() => {
    refreshClient()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const loginClient = async (email: string, password: string) => {
    const res = await shopRequest<{ access_token: string; client: ClientProfile }>('/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    })
    localStorage.setItem(TOKEN_KEY, res.access_token)
    setClient(res.client)
    setCart(readCartFromStorage(res.client.id))
    setShowAuth(false)
    toast.ok(`Вітаємо, ${res.client.first_name}!`)
  }

  const registerClient = async (body: { first_name: string; last_name: string; phone: string; email: string; password: string }) => {
    const res = await shopRequest<{ access_token: string; client: ClientProfile }>('/register', {
      method: 'POST',
      body: JSON.stringify(body),
    })
    localStorage.setItem(TOKEN_KEY, res.access_token)
    setClient(res.client)
    setCart(readCartFromStorage(res.client.id))
    setShowAuth(false)
    toast.ok('Акаунт створено!')
  }

  const logoutClient = () => {
    localStorage.removeItem(TOKEN_KEY)
    setClient(null)
    setCart(readCartFromStorage(null))
    toast.ok('Ви вийшли з акаунту')
  }

  const addToCart = (p: Product, qty = 1) => {
    if (p.stock_quantity <= 0) {
      toast.err('Недостатньо товару для обраної кількості')
      return
    }
    const existing = cart.find((i) => i.product_id === p.id)
    const nextQty = (existing?.quantity ?? 0) + qty
    if (nextQty > p.stock_quantity) {
      toast.err(`На складі залишилось лише ${p.stock_quantity} шт.`)
      return
    }

    const price = Number(p.discount_price ?? p.base_price)
    setCart((prev) =>
      existing
        ? prev.map((i) => (i.product_id === p.id ? { ...i, quantity: nextQty, stock_quantity: p.stock_quantity } : i))
        : [...prev, { product_id: p.id, name: p.name, sku: p.sku, price, image: p.images[0] ?? null, stock_quantity: p.stock_quantity, quantity: qty }]
    )
    toast.ok(`Додано в кошик: ${p.name}`)
  }

  const updateQty = (productId: number, qty: number) => {
    if (qty <= 0) {
      setCart((prev) => prev.filter((i) => i.product_id !== productId))
      return
    }
    const item = cart.find((i) => i.product_id === productId)
    if (item && qty > item.stock_quantity) {
      toast.err(`Максимум на складі: ${item.stock_quantity} шт.`)
      return
    }
    setCart((prev) => prev.map((i) => (i.product_id === productId ? { ...i, quantity: qty } : i)))
  }

  const clearCart = () => setCart([])
  const cartCount = cart.reduce((s, i) => s + i.quantity, 0)
  const cartTotal = cart.reduce((s, i) => s + i.price * i.quantity, 0)

  return (
    <Ctx.Provider value={{ client, refreshClient, showAuth, setShowAuth, loginClient, registerClient, logoutClient, cart, addToCart, updateQty, clearCart, cartCount, cartTotal }}>
      {children}
    </Ctx.Provider>
  )
}