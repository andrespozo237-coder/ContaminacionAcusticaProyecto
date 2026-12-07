import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import IconoGoogle from '../components/IconoGoogle'

export default function AdminLoginPage() {
  const { user, perfil, cargando, recargarPerfil, cerrarSesion } = useAuth()
  const navigate = useNavigate()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [mostrarClave, setMostrarClave] = useState(false)
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)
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

  async function ingresarAdmin(e) {
    e.preventDefault()
    setError('')

    if (!email.trim() || !password) {
      setError('Ingresa el correo y la contraseña de administrador.')
      return
    }

    setEnviando(true)
    try {
      const { data, error: errLogin } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password
      })
      if (errLogin) throw errLogin

      const perfilCargado = await recargarPerfil(data.user?.id)
      const esAdmin =
        perfilCargado?.rol === 'admin' || data.user?.app_metadata?.rol === 'admin'

      if (!esAdmin) {
        await cerrarSesion()
        setError('Esta cuenta no tiene permisos de administrador.')
        return
      }

      navigate('/admin', { replace: true })
    } catch (err) {
      const msg = err?.message || 'No se pudo iniciar sesión.'
      if (msg === 'Invalid login credentials') {
        setError('Credenciales de administrador incorrectas.')
      } else {
        setError(msg)
      }
    } finally {
      setEnviando(false)
    }
  }

  return (
    <div className="auth-stage">
      <div className="auth-centered auth-admin-card">
        <span className="kicker" style={{ textAlign: 'center' }}>
          Portal de investigación · ESPE
        </span>
        <h1 style={{ textAlign: 'center', marginBottom: 8 }}>
          Iniciar sesión como administrador
        </h1>
        <p className="subtitle" style={{ textAlign: 'center', marginBottom: 28 }}>
          Acceso exclusivo para análisis estadístico pareado y exportación de datos.
        </p>

        {user && !yaEsAdmin && !cargando && (
          <div className="alert alert-warn">
            Hay una sesión de estudiante abierta ({user.email}). Al ingresar aquí se cambiará a la cuenta de administrador.
          </div>
        )}

        {error && <div className="alert alert-err">{error}</div>}

        <button
          type="button"
          className="btn btn-google"
          onClick={ingresarAdminGoogle}
          disabled={enviando || enviandoGoogle}
        >
          <IconoGoogle />
          <span>{enviandoGoogle ? 'Redirigiendo a Google...' : 'Continuar con Google'}</span>
        </button>

        <div className="auth-divider">o con correo y contraseña</div>

        <form className="form-grid" onSubmit={ingresarAdmin}>
          <div className="field">
            <label htmlFor="admin-email">Correo</label>
            <input
              id="admin-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@espe.edu.ec"
              required
            />
          </div>

          <div className="field">
            <label htmlFor="admin-password">Contraseña</label>
            <div className="password-wrap">
              <input
                id="admin-password"
                type={mostrarClave ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                required
              />
              <button
                type="button"
                className="eye-btn"
                onClick={() => setMostrarClave((v) => !v)}
                aria-label="Mostrar u ocultar contraseña"
              >
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
              </button>
            </div>
          </div>

          <button type="submit" className="btn btn-primary btn-block" disabled={enviando || enviandoGoogle}>
            {enviando ? 'Verificando acceso...' : 'Ingresar al Panel Admin →'}
          </button>
        </form>
      </div>
    </div>
  )
}
