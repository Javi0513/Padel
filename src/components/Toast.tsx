import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'

const Ctx = createContext<(msg: string) => void>(() => {})
export const useToast = () => useContext(Ctx)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [msgs, setMsgs] = useState<{ id: number; texto: string }[]>([])
  const mostrar = useCallback((texto: string) => {
    const id = Date.now() + Math.random()
    setMsgs((m) => [...m, { id, texto }])
    setTimeout(() => setMsgs((m) => m.filter((x) => x.id !== id)), 2800)
  }, [])
  return (
    <Ctx.Provider value={mostrar}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {msgs.map((m) => (
          <div key={m.id} className="toast">{m.texto}</div>
        ))}
      </div>
    </Ctx.Provider>
  )
}
