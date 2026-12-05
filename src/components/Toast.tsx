import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { suscribirAvisos } from '../data/avisos'

export interface OpcionesToast {
  /** Botón de acción (p. ej. «Deshacer») */
  accion?: { texto: string; onClick: () => void }
  /** Duración en ms (por defecto 2800) */
  ms?: number
}
type Mostrar = (msg: string, opciones?: OpcionesToast) => void

const Ctx = createContext<Mostrar>(() => {})
export const useToast = () => useContext(Ctx)

interface Msg {
  id: number
  texto: string
  accion?: OpcionesToast['accion']
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [msgs, setMsgs] = useState<Msg[]>([])
  const quitar = useCallback((id: number) => setMsgs((m) => m.filter((x) => x.id !== id)), [])
  const mostrar = useCallback<Mostrar>((texto, opciones) => {
    const id = Date.now() + Math.random()
    setMsgs((m) => [...m, { id, texto, accion: opciones?.accion }])
    setTimeout(() => quitar(id), opciones?.ms ?? 2800)
  }, [quitar])
  useEffect(() => suscribirAvisos((m) => mostrar(m, { ms: 5000 })), [mostrar])
  return (
    <Ctx.Provider value={mostrar}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {msgs.map((m) => (
          <div key={m.id} className="toast">
            <span>{m.texto}</span>
            {m.accion && (
              <button className="toast-accion" onClick={() => { m.accion!.onClick(); quitar(m.id) }}>{m.accion.texto}</button>
            )}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  )
}
