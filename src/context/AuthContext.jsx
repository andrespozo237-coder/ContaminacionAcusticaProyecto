import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { esPerfilCompleto } from '../lib/validacionPerfil'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [authListo, setAuthListo] = useState(false)
  const [perfil, setPerfil] = useState(null)
  const [perfilUid, setPerfilUid] = useState(null)
  const refrescoRolRef = useRef(new Set())

  const cargarPerfil = useCallback(async (uid) => {
    if (!uid) {
      setPerfil(null)
      setPerfilUid(null)
      return null
    }
    try {
      const { data, error } = await supabase
        .from('perfiles')
        .select('id, nombre, email, carrera, semestre, rol')
        .eq('id', uid)
        .maybeSingle()

      if (error) {
        console.error('Error al cargar perfil:', error.message)
        setPerfil(null)
        setPerfilUid(uid)
        return null
      }
      setPerfil(data)
      setPerfilUid(uid)
      return data
    } catch (err) {
      console.error('Error inesperado al cargar perfil:', err)
      setPerfil(null)
      setPerfilUid(uid)
      return null
    }
  }, [])

  // Escucha de Auth estrictamente síncrona (nunca llamar supabase.from dentro de onAuthStateChange)
  useEffect(() => {
    let activo = true

    supabase.auth.getSession().then(({ data }) => {
      if (!activo) return
      setSession(data.session ?? null)
      setAuthListo(true)
    })

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!activo) return
      setSession(nextSession ?? null)
      if (!nextSession?.user?.id) {
        setPerfil(null)
        setPerfilUid(null)
      }
      setAuthListo(true)
    })

    return () => {
      activo = false
      listener.subscription.unsubscribe()
    }
  }, [])

  const userId = session?.user?.id ?? null

  // Carga el perfil fuera del lock de Auth solo cuando cambia de usuario
  useEffect(() => {
    if (!authListo || !userId) return
    if (perfilUid === userId) return
    cargarPerfil(userId)
  }, [authListo, userId, perfilUid, cargarPerfil])

  // Si el perfil ya tiene rol admin pero el JWT inicial aún no refleja app_metadata.rol, refresca una vez
  useEffect(() => {
    if (!authListo || !userId || !perfil) return
    if (perfil.rol !== 'admin') return
    if (session?.user?.app_metadata?.rol === 'admin') return
    if (refrescoRolRef.current.has(userId)) return
    refrescoRolRef.current.add(userId)
    supabase.auth.refreshSession().catch(() => {})
  }, [authListo, userId, perfil, session?.user?.app_metadata?.rol])

  const perfilCompleto = esPerfilCompleto(perfil)

  async function recargarPerfil(userIdOverride) {
    const uid = userIdOverride || userId
    return cargarPerfil(uid)
  }

  async function cerrarSesion() {
    await supabase.auth.signOut()
    setSession(null)
    setPerfil(null)
    setPerfilUid(null)
  }

  const cargando = !authListo || (Boolean(userId) && perfilUid !== userId)

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        perfil,
        perfilCompleto,
        cargando,
        recargarPerfil,
        cerrarSesion
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth debe usarse dentro de AuthProvider')
  return ctx
}
