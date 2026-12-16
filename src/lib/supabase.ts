import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { DEMO_PUBLICA } from './entorno'

export interface EntornoSupabase {
  VITE_SUPABASE_URL?: string
  VITE_SUPABASE_ANON_KEY?: string
}

/** Modo dual: solo hay configuración de servidor si existen las dos variables (en tiempo de compilación). */
export function configSupabase(env: EntornoSupabase): { url: string; key: string } | null {
  const url = env.VITE_SUPABASE_URL?.trim()
  const key = env.VITE_SUPABASE_ANON_KEY?.trim()
  return url && key ? { url, key } : null
}

// La demo pública no tiene servidor: aunque el entorno de compilación traiga variables, nunca se usan.
const cfg = DEMO_PUBLICA ? null : configSupabase(import.meta.env)

/** Cliente de Supabase, o null si la app se compiló sin variables (modo local con datos demo). */
export const supabase: SupabaseClient | null = cfg
  ? createClient(cfg.url, cfg.key, {
      // PKCE: los enlaces de correo llegan como ?code=… y no chocan con el HashRouter.
      auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })
  : null

export const modoRemoto = supabase !== null

/** URL base de la app (sin hash), usada en los enlaces de confirmación y recuperación. */
export const urlBase = () => `${window.location.origin}${window.location.pathname}`
