import { useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import IconoGoogle from '../components/IconoGoogle'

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
  const [error, setError] = useState('')
  const [enviandoGoogle, setEnviandoGoogle] = useState(false)

  async function manejarLoginGoogle() {
    setError('')
    setEnviandoGoogle(true)
    try {
      const { error: errOAuth } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/preparacion`,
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
    <div className="auth-split">
      <div className="auth-left">
        <div className="auth-form-box">
          <span className="kicker">Universidad de las Fuerzas Armadas ESPE</span>
          <h1>Iniciar sesión</h1>
          <p className="subtitle">
            Evaluación de comprensión lectora y atención bajo escenarios sonoros.
          </p>

          <ol className="auth-steps">
            <li>Ingresa en un clic con tu cuenta de <strong>Google</strong>.</li>
            <li>Si es tu primera vez, selecciona tu <strong>departamento y semestre</strong>.</li>
            <li>Realiza la evaluación con audífonos (~10 minutos en total).</li>
          </ol>

          {error && <div className="alert alert-err">{error}</div>}

          <button
            type="button"
            className="btn btn-google btn-google-hero"
            onClick={manejarLoginGoogle}
            disabled={enviandoGoogle}
          >
            <IconoGoogle />
            <span>{enviandoGoogle ? 'Redirigiendo a Google...' : 'Continuar con Google'}</span>
          </button>

          <p className="auth-privacy-note">
            El análisis visual de atención y el audio ocurren localmente en tu navegador sin grabar video.{' '}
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
