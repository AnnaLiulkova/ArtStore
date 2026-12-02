import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { api, getToken, setToken, type Me } from './api'

interface AuthCtx { me: Me | null; loading: boolean; login: (e: string, p: string) => Promise<void>; logout: () => void }
const Ctx = createContext<AuthCtx>(null as unknown as AuthCtx)
export const useAuth = () => useContext(Ctx)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null)
  const [loading, setLoading] = useState(!!getToken())

  useEffect(() => {
    if (getToken()) api.get<Me>('/auth/me').then(setMe).catch(() => setToken(null)).finally(() => setLoading(false))
    const expired = () => setMe(null)
    window.addEventListener('auth-expired', expired)
    return () => window.removeEventListener('auth-expired', expired)
  }, [])

  const login = async (email: string, password: string) => {
    await api.login(email, password)
    setMe(await api.get<Me>('/auth/me'))
  }
  const logout = () => { setToken(null); setMe(null) }

  return <Ctx.Provider value={{ me, loading, login, logout }}>{children}</Ctx.Provider>
}
