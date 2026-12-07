import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import IconoGoogle from '../components/IconoGoogle'

export default function AdminLoginPage() {
  const { user, perfil, cargando, cerrarSesion } = useAuth()
  const navigate = useNavigate()

  const [error, setError] = useState('')
  const [enviandoGoogle, setEnviandoGoogle] = useState(false)

  const yaEsAdmin = Boolean(
    user && (perfil?.rol === 'admin' || user?.app_metadata?.rol === 'admin')
  )

  useEffect(() => {
    if (!cargando && yaEsAdmin) {
      navigate('/admin', { replace: true })
    }
  }, [cargando, yaEsAdmin, navigate])

  async function ingresarAdminGoogle() {
    setError('')
    setEnviandoGoogle(true)
    try {
      const { error: errOAuth } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/admin/login`,
          queryParams: { prompt: 'select_account' }
        }
      })
      if (errOAuth) throw errOAuth
    } catch (err) {
      setError(err?.message || 'No se pudo iniciar sesión con Google.')
      setEnviandoGoogle(false)
    }
  }

  return (
    <div className="auth-stage">
      <div className="auth-centered auth-admin-card">
        <span className="kicker" style={{ textAlign: 'center' }}>
          Portal de investigación · ESPE
        </span>
        <h1 style={{ textAlign: 'center', marginBottom: 8 }}>
          Acceso de administrador
        </h1>
        <p className="subtitle" style={{ textAlign: 'center', marginBottom: 26 }}>
          Panel exclusivo para análisis estadístico pareado, métricas de atención y exportación de datos.
        </p>

        {user && !yaEsAdmin && !cargando && (
          <div className="alert alert-warn">
            La cuenta activa (<strong>{user.email}</strong>) no tiene permisos de administrador.
            Selecciona tu cuenta Google autorizada para continuar.
          </div>
        )}

        {error && <div className="alert alert-err">{error}</div>}

        <button
          type="button"
          className="btn btn-google btn-google-hero"
          onClick={ingresarAdminGoogle}
          disabled={enviandoGoogle}
        >
          <IconoGoogle />
          <span>{enviandoGoogle ? 'Redirigiendo a Google...' : 'Continuar con Google'}</span>
        </button>

        {user && !yaEsAdmin && !cargando && (
          <button
            type="button"
            className="btn btn-ghost btn-block"
            style={{ marginTop: 10 }}
            onClick={cerrarSesion}
          >
            Cerrar sesión actual
          </button>
        )}

        <p className="auth-privacy-note" style={{ textAlign: 'center', marginTop: 18 }}>
          Acceso restringido únicamente a cuentas investigadoras autorizadas.
        </p>
      </div>
    </div>
  )
}
