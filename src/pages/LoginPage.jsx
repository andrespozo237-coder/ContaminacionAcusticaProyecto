import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { DEPARTAMENTOS_ESPE, esPerfilCompleto, validarDatosPerfil } from '../lib/validacionPerfil'

function IconoGoogle() {
  return (
    <svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.54 5.54 0 0 1-2.4 3.63v3h3.88c2.27-2.09 3.54-5.17 3.54-8.87z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3c-1.07.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.09A12 12 0 0 0 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.29A7.22 7.22 0 0 1 4.9 12c0-.79.14-1.56.38-2.29V6.62H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.38l3.99-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.62l3.99 3.09c.95-2.85 3.6-4.96 6.72-4.96z"
      />
    </svg>
  )
}

function IconoOjo({ visible }) {
  if (visible) {
    return (
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
        <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
        <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
        <line x1="1" y1="1" x2="23" y2="23" />
      </svg>
    )
  }
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  )
}

function IlustracionOndaAcustica() {
  // 56 barras: tramo izquierdo suave (Calma) + tramo derecho dinámico con picos (Ruido Urbano)
  const barras = [
    16, 22, 18, 28, 24, 32, 26, 20, 30, 34, 24, 28, 22, 18, 26, 30, 22, 16,
    24, 42, 68, 52, 94, 128, 86, 154, 112, 74, 138, 96, 62, 118, 164, 108,
    78, 126, 92, 66, 144, 110, 82, 132, 98, 72, 114, 88, 64, 96, 74, 54,
    68, 52, 40, 32, 24, 18
  ]
  const indicesPico = new Set([25, 32, 38])

  return (
    <div className="wave-showcase" aria-hidden="true">
      <div className="wave-showcase-head">
        <span className="wave-caption">
          <span className="wave-live-dot" />
          <span>Análisis espectral en vivo · FFT + RMS</span>
        </span>
        <span className="wave-freq-tag">600 – 4 500 Hz</span>
      </div>

      <svg
        width="100%"
        viewBox="0 0 640 340"
        className="wave-svg"
        fill="none"
      >
        <defs>
          <linearGradient id="waveSweepGrad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#9b856e" stopOpacity="0" />
            <stop offset="50%" stopColor="#9b856e" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#9b856e" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Retícula de referencia acústica */}
        {[58, 114, 170, 226, 282].map((y, idx) => (
          <line
            key={y}
            x1="44"
            y1={y}
            x2="616"
            y2={y}
            stroke={idx === 2 ? '#cbc5bc' : '#e8e4dc'}
            strokeWidth={idx === 2 ? '1.2' : '1'}
            strokeDasharray={idx === 2 ? undefined : '4 4'}
          />
        ))}

        {/* Etiquetas dBFS izquierda */}
        <text x="8" y="62" fontSize="9.5" fontFamily="ui-monospace, Consolas, monospace" fill="#8e877e">-14</text>
        <text x="8" y="118" fontSize="9.5" fontFamily="ui-monospace, Consolas, monospace" fill="#8e877e">-32</text>
        <text x="12" y="174" fontSize="9.5" fontFamily="ui-monospace, Consolas, monospace" fill="#8e877e">0</text>
        <text x="8" y="230" fontSize="9.5" fontFamily="ui-monospace, Consolas, monospace" fill="#8e877e">-32</text>
        <text x="8" y="286" fontSize="9.5" fontFamily="ui-monospace, Consolas, monospace" fill="#8e877e">-49</text>

        {/* Barrido suave de lectura temporal */}
        <rect
          className="wave-sweep"
          x="44"
          y="40"
          width="110"
          height="260"
          fill="url(#waveSweepGrad)"
        />

        {/* Onda envolvente secundaria */}
        <path
          className="wave-curve"
          d="M 48 170 Q 95 148, 140 170 T 230 170 Q 285 96, 330 170 T 430 170 Q 485 112, 535 170 T 612 170"
          stroke="#9b856e"
          strokeOpacity="0.45"
          strokeWidth="1.5"
          fill="none"
        />

        {/* 56 barras animadas del espectro */}
        {barras.map((h, idx) => {
          const x = 52 + idx * 10
          const y1 = 170 - h / 2
          const esCalma = idx < 18
          const esPico = indicesPico.has(idx)
          const delay = ((idx % 14) * 0.09).toFixed(2)
          const dur = (esCalma ? 2.4 + (idx % 4) * 0.25 : 1.35 + (idx % 5) * 0.18).toFixed(2)
          const color = esPico ? '#9b856e' : '#1d1916'
          const opacidad = esCalma ? 0.34 : esPico ? 0.95 : 0.78

          return (
            <g key={idx}>
              <rect
                className={esCalma ? 'wave-bar-calm' : 'wave-bar'}
                x={x}
                y={y1}
                width="4.2"
                height={h}
                rx="2.1"
                fill={color}
                fillOpacity={opacidad}
                style={{
                  animationDelay: `${delay}s`,
                  animationDuration: `${dur}s`
                }}
              />
              {esPico && (
                <>
                  <circle
                    className="wave-peak-ring"
                    cx={x + 2.1}
                    cy={y1 - 12}
                    r="6"
                    stroke="#9b856e"
                    strokeWidth="1.3"
                    style={{ animationDelay: `${delay}s` }}
                  />
                  <circle
                    cx={x + 2.1}
                    cy={y1 - 12}
                    r="2.4"
                    fill="#9b856e"
                  />
                </>
              )}
            </g>
          )
        })}

        {/* Divisor de zonas Calma / Ruido */}
        <line x1="230" y1="36" x2="230" y2="302" stroke="#c8c1b6" strokeWidth="1" strokeDasharray="3 3" />
        <text x="136" y="32" textAnchor="middle" fontSize="10" fontFamily="ui-monospace, Consolas, monospace" fill="#7c756c">
          CALMA (−49 LUFS)
        </text>
        <text x="424" y="32" textAnchor="middle" fontSize="10" fontFamily="ui-monospace, Consolas, monospace" fill="#5e5144">
          RUIDO URBANO (−14 LUFS · PICOS FFT)
        </text>

        {/* Eje de tiempo inferior */}
        {['00:00', '00:15', '00:30', '00:45', '01:00'].map((t, idx) => (
          <text
            key={t}
            x={52 + idx * 140}
            y="324"
            textAnchor="middle"
            fontSize="9.5"
            fontFamily="ui-monospace, Consolas, monospace"
            fill="#8e877e"
          >
            {t}
          </text>
        ))}
      </svg>

      <div className="wave-metrics-strip">
        <div className="wave-metric-pill">
          <span className="legend-dot" style={{ background: '#787169' }} />
          <span>Calma ambiental · −49 LUFS</span>
        </div>
        <div className="wave-metric-pill">
          <span className="legend-dot" style={{ background: '#9b856e' }} />
          <span>Ruido urbano · −14 LUFS · Δ 35 dB</span>
        </div>
      </div>
    </div>
  )
}

export default function LoginPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const modo = searchParams.get('modo') === 'registro' ? 'registro' : 'login'

  const [nombres, setNombres] = useState('')
  const [apellidos, setApellidos] = useState('')
  const [carrera, setCarrera] = useState('')
  const [semestre, setSemestre] = useState('5')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [mostrarClave, setMostrarClave] = useState(false)
  const [error, setError] = useState('')
  const [mensaje, setMensaje] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [enviandoGoogle, setEnviandoGoogle] = useState(false)

  const { recargarPerfil } = useAuth()
  const navigate = useNavigate()

  async function manejarLoginGoogle() {
    setError('')
    setMensaje('')
    setEnviandoGoogle(true)
    try {
      const { error: errOAuth } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/preparacion`
        }
      })
      if (errOAuth) throw errOAuth
    } catch (err) {
      setError(err?.message || 'No se pudo iniciar sesión con Google. Verifica que Google OAuth esté habilitado en Supabase.')
      setEnviandoGoogle(false)
    }
  }

  function cambiarModo(nuevoModo) {
    setError('')
    setMensaje('')
    if (nuevoModo === 'registro') {
      setSearchParams({ modo: 'registro' })
    } else {
      setSearchParams({})
    }
  }

  async function manejarEnvio(e) {
    e.preventDefault()
    setError('')
    setMensaje('')

    if (!email.trim() || !password) {
      setError('Completa tu correo electrónico y contraseña.')
      return
    }

    let datosPerfil = null
    if (modo === 'registro') {
      const nombreUnido = `${nombres.trim()} ${apellidos.trim()}`.replace(/\s+/g, ' ').trim()
      datosPerfil = validarDatosPerfil({ nombre: nombreUnido, carrera, semestre })
      if (datosPerfil.error) {
        setError(datosPerfil.error)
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
        if (perfilCargado?.rol === 'admin' || data.user?.app_metadata?.rol === 'admin') {
          navigate('/admin', { replace: true })
          return
        }
        navigate(esPerfilCompleto(perfilCargado) ? '/preparacion' : '/perfil', { replace: true })
      } else {
        const { data, error: errReg } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: {
              nombre: datosPerfil.nombre,
              carrera: datosPerfil.carrera,
              semestre: datosPerfil.semestre
            }
          }
        })
        if (errReg) throw errReg
        if (!data.session) {
          setMensaje('Se envió una confirmación por correo.')
          setSearchParams({})
        } else {
          let perfilCargado = await recargarPerfil(data.user?.id)
          if (!esPerfilCompleto(perfilCargado) && data.user?.id) {
            await supabase
              .from('perfiles')
              .update({
                nombre: datosPerfil.nombre,
                carrera: datosPerfil.carrera,
                semestre: datosPerfil.semestre
              })
              .eq('id', data.user.id)
            perfilCargado = await recargarPerfil(data.user.id)
          }
          navigate(esPerfilCompleto(perfilCargado) ? '/preparacion' : '/perfil', { replace: true })
        }
      }
    } catch (err) {
      const msg = err?.message || 'No se pudo completar la autenticación.'
      if (msg === 'Invalid login credentials') {
        setError('Correo o contraseña incorrectos.')
      } else if (msg === 'Email not confirmed') {
        setError('Correo aún no confirmado. Revisa tu bandeja de entrada.')
      } else {
        setError(msg)
      }
    } finally {
      setEnviando(false)
    }
  }

  const selectorPestanas = (
    <div className="tab-switcher">
      <button
        type="button"
        className={`tab-btn ${modo === 'login' ? 'active' : ''}`}
        onClick={() => cambiarModo('login')}
      >
        Iniciar sesión
      </button>
      <button
        type="button"
        className={`tab-btn ${modo === 'registro' ? 'active' : ''}`}
        onClick={() => cambiarModo('registro')}
      >
        Crear cuenta nueva
      </button>
    </div>
  )

  const botonGoogle = (
    <>
      <button
        type="button"
        className="btn btn-google"
        onClick={manejarLoginGoogle}
        disabled={enviando || enviandoGoogle}
      >
        <IconoGoogle />
        <span>{enviandoGoogle ? 'Redirigiendo a Google...' : 'Continuar con Google'}</span>
      </button>
      <div className="auth-divider">o con correo y contraseña</div>
    </>
  )

  if (modo === 'registro') {
    return (
      <div className="auth-stage">
        <div className="auth-centered">
          <span className="kicker">Universidad de las Fuerzas Armadas ESPE</span>
          <h1>Crear cuenta</h1>
          {selectorPestanas}

          {error && <div className="alert alert-err">{error}</div>}
          {mensaje && <div className="alert alert-ok">{mensaje}</div>}

          {botonGoogle}

        <form className="form-grid" onSubmit={manejarEnvio}>
          <div className="form-row-2">
            <div className="field">
              <label htmlFor="nombres">Nombres</label>
              <input
                id="nombres"
                type="text"
                value={nombres}
                onChange={(e) => setNombres(e.target.value)}
                placeholder="Ej. María Fernanda"
                maxLength={40}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="apellidos">Apellidos</label>
              <input
                id="apellidos"
                type="text"
                value={apellidos}
                onChange={(e) => setApellidos(e.target.value)}
                placeholder="Ej. López Paredes"
                maxLength={40}
                required
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="reg-email">Correo electrónico</label>
            <input
              id="reg-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="mlopez@espe.edu.ec"
              required
            />
          </div>

          <div className="field">
            <label htmlFor="reg-password">Contraseña</label>
            <div className="password-wrap">
              <input
                id="reg-password"
                type={mostrarClave ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Mínimo 8 caracteres, letras y números"
                required
              />
              <button
                type="button"
                className="eye-btn"
                onClick={() => setMostrarClave((v) => !v)}
                aria-label="Mostrar u ocultar contraseña"
              >
                <IconoOjo visible={mostrarClave} />
              </button>
            </div>
          </div>

          <div className="field">
            <label htmlFor="departamento">Departamento</label>
            <select
              id="departamento"
              value={carrera}
              onChange={(e) => setCarrera(e.target.value)}
              required
            >
              <option value="">Selecciona tu departamento</option>
              {DEPARTAMENTOS_ESPE.map((dep) => (
                <option key={dep} value={dep}>
                  {dep}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="semestre">Semestre</label>
            <select
              id="semestre"
              value={semestre}
              onChange={(e) => setSemestre(e.target.value)}
              required
            >
              {Array.from({ length: 10 }, (_, idx) => idx + 1).map((num) => (
                <option key={num} value={String(num)}>
                  {num}° Semestre
                </option>
              ))}
            </select>
          </div>

          <button type="submit" className="btn btn-primary btn-block" disabled={enviando}>
            {enviando ? 'Creando cuenta...' : 'Crear cuenta'}
          </button>
        </form>
      </div>
      </div>
    )
  }

  return (
    <div className="auth-split">
      <div className="auth-left">
        <div className="auth-form-box">
          <span className="kicker">Universidad de las Fuerzas Armadas ESPE</span>
          <h1>Iniciar sesión</h1>
          <p className="subtitle">
            Evaluación de comprensión lectora y atención bajo escenarios sonoros.
          </p>
          {selectorPestanas}

          {error && <div className="alert alert-err">{error}</div>}
          {mensaje && <div className="alert alert-ok">{mensaje}</div>}

          {botonGoogle}

          <form className="form-grid" onSubmit={manejarEnvio}>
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
              <div className="password-wrap">
                <input
                  id="password"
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
                  <IconoOjo visible={mostrarClave} />
                </button>
              </div>
            </div>

            <button type="submit" className="btn btn-primary btn-block" disabled={enviando}>
              {enviando ? 'Ingresando...' : 'Ingresar'}
            </button>
          </form>

          <p style={{ margin: '18px 0 0', fontSize: '0.84rem', color: 'var(--subtle)' }}>
            Al ingresar aceptas el uso académico de tus métricas conforme a nuestra{' '}
            <Link to="/privacidad" style={{ color: 'var(--muted)', fontWeight: 600 }}>
              Política de privacidad
            </Link>
            .
          </p>
        </div>
      </div>

      <div className="auth-right">
        <IlustracionOndaAcustica />
      </div>
    </div>
  )
}
