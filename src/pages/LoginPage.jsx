import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'

export default function LoginPage() {
  const [modo, setModo] = useState('login')
  const [nombre, setNombre] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [mensaje, setMensaje] = useState('')
  const [enviando, setEnviando] = useState(false)

  const { recargarPerfil } = useAuth()
  const navigate = useNavigate()

  async function manejarEnvio(e) {
    e.preventDefault()
    setError('')
    setMensaje('')

    if (!email.trim() || !password) {
      setError('Completa tu correo y contraseña.')
      return
    }
    if (modo === 'registro') {
      if (nombre.trim().length < 3 || nombre.trim().length > 60) {
        setError('El nombre debe tener entre 3 y 60 caracteres.')
        return
      }
      if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
        setError('La contraseña debe tener al menos 8 caracteres con letras y números.')
        return
      }
    }

    setEnviando(true)
    try {
      if (modo === 'login') {
        const { data, error: errLogin } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password
        })
        if (errLogin) throw errLogin
        const perfilCargado = await recargarPerfil(data.user?.id)
        const completo = Boolean(
          perfilCargado?.nombre &&
          perfilCargado?.carrera &&
          perfilCargado?.semestre >= 1
        )
        navigate(completo ? '/preparacion' : '/perfil', { replace: true })
      } else {
        const { data, error: errReg } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { data: { nombre: nombre.trim() } }
        })
        if (errReg) throw errReg
        if (!data.session) {
          setMensaje('Cuenta creada. Si tu proyecto exige confirmación por correo, revísalo e inicia sesión.')
          setModo('login')
        } else {
          await recargarPerfil(data.user?.id)
          navigate('/perfil', { replace: true })
        }
      }
    } catch (err) {
      setError(err.message || 'No se pudo completar la autenticación.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <div className="card" style={{ maxWidth: 480, margin: '24px auto' }}>
      <h1>{modo === 'login' ? 'Iniciar sesión' : 'Registro de estudiante'}</h1>
      <p className="subtitle">
        Evaluación de comprensión lectora y atención bajo escenarios sonoros.
      </p>

      {error && <div className="alert alert-err">{error}</div>}
      {mensaje && <div className="alert alert-ok">{mensaje}</div>}

      <form className="form-grid" onSubmit={manejarEnvio}>
        {modo === 'registro' && (
          <div className="field">
            <label htmlFor="nombre">Nombre completo</label>
            <input
              id="nombre"
              type="text"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              placeholder="Ej. María López"
              minLength={3}
              maxLength={60}
              required
            />
          </div>
        )}

        <div className="field">
          <label htmlFor="email">Correo electrónico</label>
          <input
            id="email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="nombre@espe.edu.ec"
            required
          />
        </div>

        <div className="field">
          <label htmlFor="password">Contraseña</label>
          <input
            id="password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Mínimo 8 caracteres (letras y números)"
            required
          />
        </div>

        <div className="actions">
          <button type="submit" className="btn btn-primary" disabled={enviando}>
            {enviando
              ? 'Procesando...'
              : modo === 'login'
                ? 'Ingresar'
                : 'Crear cuenta'}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setModo(modo === 'login' ? 'registro' : 'login')
              setError('')
              setMensaje('')
            }}
          >
            {modo === 'login' ? 'Crear cuenta nueva' : 'Ya tengo cuenta'}
          </button>
        </div>
      </form>
    </div>
  )
}
