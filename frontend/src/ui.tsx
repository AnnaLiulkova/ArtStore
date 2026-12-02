import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'

// ---------- Toast ----------
interface ToastCtx { ok: (m: string) => void; err: (m: string) => void }
const ToastContext = createContext<ToastCtx>({ ok: () => {}, err: () => {} })
export const useToast = () => useContext(ToastContext)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<{ id: number; msg: string; err: boolean }[]>([])
  const push = useCallback((msg: string, err: boolean) => {
    const id = Date.now() + Math.random()
    setItems((s) => [...s, { id, msg, err }])
    setTimeout(() => setItems((s) => s.filter((i) => i.id !== id)), 4000)
  }, [])
  return (
    <ToastContext.Provider value={{ ok: (m) => push(m, false), err: (m) => push(m, true) }}>
      {children}
      <div className="toast-box">{items.map((i) => <div key={i.id} className={`toast ${i.err ? 'err' : ''}`}>{i.msg}</div>)}</div>
    </ToastContext.Provider>
  )
}

// ---------- Modal ----------
export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onClose])
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''}`}>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  )
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}</label>
}

export function Badge({ cls = '', children }: { cls?: string; children: ReactNode }) {
  return <span className={`badge ${cls}`}>{children}</span>
}

export function PageHead({ title, sub, children }: { title: string; sub?: string; children?: ReactNode }) {
  return (
    <div className="page-head">
      <div><h1>{title}</h1>{sub && <p>{sub}</p>}</div>
      <div className="tools">{children}</div>
    </div>
  )
}

export function Empty({ text = 'Нічого не знайдено' }: { text?: string }) {
  return <div className="empty">{text}</div>
}

export function confirmDialog(msg: string) {
  return window.confirm(msg)
}

// ---------- Завантаження даних ----------
export function useLoad<T>(loader: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const toast = useToast()
  const reload = useCallback(async () => {
    setLoading(true)
    try { setData(await loader()); setError('') } catch (e) { setError((e as Error).message); toast.err((e as Error).message) } finally { setLoading(false) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  useEffect(() => { reload() }, [reload])
  return { data, loading, error, reload }
}
