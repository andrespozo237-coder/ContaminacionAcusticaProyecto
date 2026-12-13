import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { reproducirTonoLateral } from '../lib/tonoAudifonos'
import { CalibradorZhao, precargarCalibracionZhao } from '../lib/calibracionZhao'
import { IconoAltavoz, IconoAudifonoBoton, IconoAudifonoDiadema } from '../components/IconosAudifonos'
import { TIPOS_AUDIFONO_VALIDOS } from '../lib/validacionPerfil'

const OPCIONES_AUDIFONO = [
  {
    id: 'diadema',
    titulo: 'Diadema',
    descripcion: 'Cubren la oreja (over-ear / on-ear)',
    Icono: IconoAudifonoDiadema
  },
  {
    id: 'boton',
    titulo: 'Botón',
    descripcion: 'Van dentro del oído (in-ear / earbuds)',
    Icono: IconoAudifonoBoton
  }
]

export default function PreparacionPage() {
  const { user, perfil } = useAuth()
  const navigate = useNavigate()

  const [consentimiento, setConsentimiento] = useState(false)
  const [volumenOk, setVolumenOk] = useState(false)
  const [calibrandoAudio, setCalibrandoAudio] = useState(false)
  const [proboCalibracion, setProboCalibracion] = useState(false)
  const [tipoAudifono, setTipoAudifono] = useState('diadema')

  // Verificación de audífonos por oído (ACT-17)
  const [oidosVerificados, setOidosVerificados] = useState({ izquierdo: false, derecho: false })
  const [ladoActualTono, setLadoActualTono] = useState(null)
  const [reproduciendoTono, setReproduciendoTono] = useState(false)
  const [mensajeAudio, setMensajeAudio] = useState('')
  const [estadoMensajeAudio, setEstadoMensajeAudio] = useState('info') // info | ok | warn

  // Verificación de cámara local y respaldo seguro ante fallo de hardware (ACT-17)
  const [estadoCamara, setEstadoCamara] = useState('pendiente') // pendiente | lista | error
  const [permitirRespaldoSinCamara, setPermitirRespaldoSinCamara] = useState(false)

  const [sesionAbierta, setSesionAbierta] = useState(null)
  const [sesionCompletada, setSesionCompletada] = useState(false)
  const [error, setError] = useState('')
  const [iniciando, setIniciando] = useState(false)

  const videoRef = useRef(null)
  const streamRef = useRef(null)
  const calibradorRef = useRef(null)

  useEffect(() => {
    if (perfil?.rol === 'admin') {
      navigate('/admin', { replace: true })
      return
    }

    let activo = true
    async function revisarSesiones() {
      const { data } = await supabase
        .from('sesiones')
        .select('id, etapa, completada, tipo_audifono')
        .eq('usuario_id', user.id)
        .order('creada_en', { ascending: false })
        .limit(5)

      if (!activo || !data) return
      const abierta = data.find((s) => !s.completada)
      if (abierta) {
        setSesionAbierta(abierta)
        if (TIPOS_AUDIFONO_VALIDOS.has(abierta.tipo_audifono)) {
          setTipoAudifono(abierta.tipo_audifono)
        }
      } else if (data.some((s) => s.completada)) {
        setSesionCompletada(true)
      }
    }
    revisarSesiones()

    // Precarga inmediata del WAV de calibración (Zhao et al.) y en segundo plano MediaPipe + MP3
    precargarCalibracionZhao().catch(() => {})
    const timerPrefetch = window.setTimeout(() => {
      import('../lib/audioEngine')
        .then(({ precargarAudio }) => {
          precargarAudio('ruido').catch(() => {})
          precargarAudio('calma').catch(() => {})
        })
        .catch(() => {})
      import('../lib/visionEngine')
        .then(({ precargarVision }) => {
          precargarVision()
        })
        .catch(() => {})
    }, 700)

    return () => {
      activo = false
      window.clearTimeout(timerPrefetch)
      detenerCalibracion()
      detenerPreview()
    }
  }, [user.id, perfil?.rol, navigate])

  function detenerCalibracion() {
    if (calibradorRef.current) {
      calibradorRef.current.detener()
      calibradorRef.current = null
    }
    setCalibrandoAudio(false)
  }

  async function alternarRuidoCalibracion() {
    setError('')
    if (calibrandoAudio) {
      detenerCalibracion()
      return
    }
    try {
      const cal = new CalibradorZhao()
      calibradorRef.current = cal
      setCalibrandoAudio(true)
      setVolumenOk(false)
      await cal.iniciar()
      setProboCalibracion(true)
    } catch (err) {
      detenerCalibracion()
      setError(err?.message || 'No se pudo reproducir el ruido de calibración en el navegador.')
    }
  }

  function confirmarCalibracion() {
    setError('')
    if (!proboCalibracion) {
      setError('Primero pulsa Reproducir ruido suave y ajusta el volumen del computador.')
      return
    }
    detenerCalibracion()
    setVolumenOk(true)
  }

  function detenerPreview() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null
    }
  }

  async function probarTonoLateral() {
    if (reproduciendoTono) return
    detenerCalibracion()
    setError('')
    setMensajeAudio('')

    let objetivo = 'izquierdo'
    if (!oidosVerificados.izquierdo && !oidosVerificados.derecho) {
      objetivo = Math.random() < 0.5 ? 'izquierdo' : 'derecho'
    } else if (!oidosVerificados.izquierdo) {
      objetivo = 'izquierdo'
    } else if (!oidosVerificados.derecho) {
      objetivo = 'derecho'
    } else {
      objetivo = Math.random() < 0.5 ? 'izquierdo' : 'derecho'
    }

    setLadoActualTono(objetivo)
    setReproduciendoTono(true)
    try {
      await reproducirTonoLateral(objetivo)
      setEstadoMensajeAudio('info')
      setMensajeAudio('Selecciona en qué oído escuchaste el sonido.')
    } catch {
      setError('No se pudo reproducir el tono de prueba en el navegador.')
    } finally {
      setReproduciendoTono(false)
    }
  }

  function responderOido(ladoElegido) {
    setError('')
    if (!ladoActualTono) {
      setEstadoMensajeAudio('warn')
      setMensajeAudio('Primero haz clic en Reproducir tono.')
      return
    }
    if (ladoElegido === ladoActualTono) {
      const nuevo = { ...oidosVerificados, [ladoElegido]: true }
      setOidosVerificados(nuevo)
      setLadoActualTono(null)
      setEstadoMensajeAudio('ok')
      if (nuevo.izquierdo && nuevo.derecho) {
        setMensajeAudio('Ambos oídos verificados correctamente.')
      } else {
        setMensajeAudio('Correcto. Pulsa Reproducir tono una vez más para comprobar el otro oído.')
      }
    } else {
      setLadoActualTono(null)
      setEstadoMensajeAudio('warn')
      setMensajeAudio('Ese tono sonó en el oído contrario. Revisa la posición L/R de tus audífonos y vuelve a probar.')
    }
  }

  async function probarCamara() {
    setError('')
    detenerPreview()
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 320, height: 240, facingMode: 'user' },
        audio: false
      })
      streamRef.current = stream
      if (videoRef.current) {
        videoRef.current.srcObject = stream
        await videoRef.current.play()
      }
      setEstadoCamara('lista')
      setPermitirRespaldoSinCamara(false)
      sessionStorage.removeItem('modo_sin_camara')
    } catch {
      setEstadoCamara('error')
      setError(
        'No se detectó cámara disponible o el permiso fue denegado. Concede permiso o activa el modo de respaldo seguro abajo si tu equipo no dispone de cámara.'
      )
    }
  }

  function rutaPorEtapa(etapa) {
    if (etapa === 'escenario1') return '/escenario/1'
    if (etapa === 'pausa') return '/pausa'
    if (etapa === 'escenario2') return '/escenario/2'
    if (etapa === 'completada') return '/cierre'
    return '/escenario/1'
  }

  const conteoOidos = (oidosVerificados.izquierdo ? 1 : 0) + (oidosVerificados.derecho ? 1 : 0)
  const audifonosListos = conteoOidos === 2
  const camaraVerificada =
    estadoCamara === 'lista' || (estadoCamara === 'error' && permitirRespaldoSinCamara)

  const pasosPendientes = []
  if (!consentimiento) pasosPendientes.push('consentimiento')
  if (!audifonosListos && !sesionAbierta) pasosPendientes.push('verificación de oídos (2/2)')
  if (!volumenOk) pasosPendientes.push('calibración de volumen')
  if (!camaraVerificada) pasosPendientes.push('prueba de cámara')

  const todoListo = TIPOS_AUDIFONO_VALIDOS.has(tipoAudifono) && pasosPendientes.length === 0

  async function iniciarPrueba() {
    setError('')
    if (!consentimiento) {
      setError('Debes aceptar el consentimiento informado antes de iniciar la evaluación.')
      return
    }
    if (!TIPOS_AUDIFONO_VALIDOS.has(tipoAudifono)) {
      setError('Selecciona un tipo de audífono válido (Diadema o Botón).')
      return
    }
    if (!audifonosListos && !sesionAbierta) {
      setError('Completa la verificación de audífonos en ambos oídos (2/2) antes de comenzar.')
      return
    }
    if (!volumenOk) {
      setError('Completa la calibración de volumen (reproduce el ruido suave y pulsa Confirmar volumen).')
      return
    }
    if (estadoCamara !== 'lista' && !permitirRespaldoSinCamara) {
      setError('Prueba tu cámara web local antes de iniciar la evaluación.')
      return
    }

    if (permitirRespaldoSinCamara && estadoCamara !== 'lista') {
      sessionStorage.setItem('modo_sin_camara', '1')
    } else {
      sessionStorage.removeItem('modo_sin_camara')
    }

    setIniciando(true)
    detenerCalibracion()
    detenerPreview()

    try {
      const { data: rpcData, error: rpcErr } = await supabase.rpc('crear_sesion', {
        p_audifono: tipoAudifono
      })
      if (rpcErr) throw rpcErr

      const sesion = rpcData?.sesion
      if (!sesion?.id) {
        throw new Error('No se pudo obtener la sesión desde el servidor.')
      }

      if (sesion.etapa === 'verificacion') {
        const { error: updErr } = await supabase
          .from('sesiones')
          .update({ etapa: 'escenario1' })
          .eq('id', sesion.id)
        if (updErr) throw updErr
        navigate('/escenario/1')
      } else {
        navigate(rutaPorEtapa(sesion.etapa))
      }
    } catch (err) {
      setError(err.message || 'No se pudo iniciar la prueba.')
    } finally {
      setIniciando(false)
    }
  }

  return (
    <div className="card">
      <div className="prep-header">
        <h1>Preparación de la prueba</h1>
        <p className="subtitle" style={{ marginBottom: 0 }}>
          Leerás dos textos breves y responderás 10 preguntas por cada uno, con una pausa controlada de 1 minuto entre ambos.
        </p>
      </div>

      {sesionCompletada && !sesionAbierta && (
        <div className="alert alert-ok">
          Ya registraste una sesión completada anteriormente.{' '}
          <button type="button" className="link-btn" onClick={() => navigate('/cierre')}>
            Ver último resumen de resultados
          </button>
        </div>
      )}

      {sesionAbierta && (
        <div className="alert alert-warn">
          Tienes una sesión en curso (etapa actual: <strong>{sesionAbierta.etapa}</strong>). Marca las casillas y verifica tu cámara para reanudarla donde la dejaste.
        </div>
      )}

      {error && <div className="alert alert-err">{error}</div>}

      <div className="prep-grid">
        {/* COLUMNA IZQUIERDA: CONSENTIMIENTO Y AUDÍFONOS */}
        <div className="form-grid">
          <label className="check-card">
            <input
              type="checkbox"
              checked={consentimiento}
              onChange={(e) => setConsentimiento(e.target.checked)}
            />
            <span>
              <strong>Consentimiento informado y privacidad</strong>
              Acepto participar en el estudio académico. La cámara web se procesa únicamente de forma local en mi navegador para medir atención visual y nunca se graba ni sube video. No se utiliza micrófono.
            </span>
          </label>

          <div>
            <span className="kicker" id="titulo-tipo-audifono">Tipo de audífonos</span>
            <div className="radio-row" role="radiogroup" aria-labelledby="titulo-tipo-audifono">
              {OPCIONES_AUDIFONO.map(({ id, titulo, descripcion, Icono }) => {
                const activo = tipoAudifono === id
                return (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={activo}
                    className={`radio-pill ${activo ? 'active' : ''}`}
                    onClick={() => setTipoAudifono(id)}
                  >
                    <span className="radio-pill-icon">
                      <Icono size={34} />
                    </span>
                    <span>
                      <span className="radio-pill-title">{titulo}</span>
                      <span className="radio-pill-desc">{descripcion}</span>
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          <div>
            <span className="kicker">Verificación de audífonos por oído</span>
            <div className="ear-box">
              <div className="ear-box-head">
                <span>Escucha el tono lateral y selecciona el oído:</span>
                <span className={`badge ${audifonosListos ? 'badge-ok' : ''}`}>
                  Verificado {conteoOidos}/2
                </span>
              </div>
              <div className="actions">
                <button
                  type="button"
                  className={`btn btn-audio btn-sm ${reproduciendoTono ? 'is-playing' : ''}`}
                  onClick={probarTonoLateral}
                  disabled={reproduciendoTono}
                >
                  <IconoAltavoz size={15} />
                  <span>{reproduciendoTono ? 'Sonando...' : 'Reproducir tono'}</span>
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${oidosVerificados.izquierdo ? 'btn-ear-ok' : 'btn-outline'}`}
                  onClick={() => responderOido('izquierdo')}
                >
                  Oído izquierdo {oidosVerificados.izquierdo ? '✓' : ''}
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${oidosVerificados.derecho ? 'btn-ear-ok' : 'btn-outline'}`}
                  onClick={() => responderOido('derecho')}
                >
                  Oído derecho {oidosVerificados.derecho ? '✓' : ''}
                </button>
              </div>
              <p className={`ear-hint ${mensajeAudio ? `is-${estadoMensajeAudio}` : ''}`}>
                {mensajeAudio || 'Selecciona en qué oído escuchaste el sonido.'}
              </p>
            </div>
          </div>

          <div>
            <span className="kicker">Calibración de volumen</span>
            <div className="ear-box">
              <div className="ear-box-head">
                <span>Ajusta el volumen de tu computador:</span>
                <span className={`badge ${volumenOk ? 'badge-ok' : ''}`}>
                  {volumenOk ? 'Calibrado ✓' : 'Pendiente'}
                </span>
              </div>
              <ul className="ear-steps">
                <li>Ubícate en un ambiente silencioso y fija el volumen al <strong>50 %</strong>.</li>
                <li>Pulsa <strong>Reproducir ruido suave</strong> y reduce el volumen hasta dejar de oírlo.</li>
                <li>Súbelo lo mínimo posible hasta volver a percibirlo y no vuelvas a moverlo.</li>
              </ul>
              <div className="actions">
                <button
                  type="button"
                  className={`btn btn-audio btn-sm ${calibrandoAudio ? 'is-playing' : ''}`}
                  onClick={alternarRuidoCalibracion}
                >
                  <IconoAltavoz size={15} />
                  <span>{calibrandoAudio ? 'Detener ruido' : 'Reproducir ruido suave'}</span>
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${volumenOk ? 'btn-ear-ok' : 'btn-outline'}`}
                  onClick={confirmarCalibracion}
                  disabled={!proboCalibracion}
                >
                  {volumenOk ? 'Volumen confirmado ✓' : 'Confirmar volumen'}
                </button>
              </div>
              <p className={`ear-hint ${volumenOk ? 'is-ok' : ''}`}>
                {volumenOk
                  ? 'Volumen fijado. No modifiques el nivel durante los escenarios.'
                  : calibrandoAudio
                    ? 'Sonando ruido de calibración. Ajusta el nivel y pulsa Confirmar volumen.'
                    : 'Reproduce el audio de calibración y confirma para desbloquear el inicio.'}
              </p>
            </div>
          </div>
        </div>

        {/* COLUMNA DERECHA: CÁMARA LOCAL + BOTÓN INICIO */}
        <div>
          <span className="kicker">Verificación de cámara local</span>
          <div className="camera-stage">
            <video
              ref={videoRef}
              muted
              playsInline
              style={{ display: estadoCamara === 'lista' ? 'block' : 'none' }}
            />
            {estadoCamara !== 'lista' && (
              <svg width="88" height="88" viewBox="0 0 88 88" fill="none" aria-hidden="true">
                <circle cx="44" cy="44" r="32" stroke="#5a534c" strokeWidth="1.3" />
                <circle cx="34" cy="38" r="3.5" stroke="#787067" strokeWidth="1.3" />
                <circle cx="54" cy="38" r="3.5" stroke="#787067" strokeWidth="1.3" />
                <path d="M44 36V48H48" stroke="#787067" strokeWidth="1.3" strokeLinecap="round" />
                <path d="M35 57C38 60 50 60 53 57" stroke="#787067" strokeWidth="1.3" strokeLinecap="round" />
              </svg>
            )}
            <span className="camera-stage-badge">
              {estadoCamara === 'lista'
                ? 'Cámara local lista'
                : estadoCamara === 'error'
                  ? 'Sin señal de cámara'
                  : 'Vista previa apagada'}
            </span>
          </div>

          <div className="camera-meta-row">
            <span>Procesamiento 100 % en memoria local. No se almacena video.</span>
            <button type="button" className="btn btn-primary btn-sm" onClick={probarCamara}>
              Probar cámara
            </button>
          </div>

          {estadoCamara === 'error' && (
            <label className="check-card" style={{ marginBottom: 14 }}>
              <input
                type="checkbox"
                checked={permitirRespaldoSinCamara}
                onChange={(e) => setPermitirRespaldoSinCamara(e.target.checked)}
              />
              <span>
                <strong>Modo de respaldo seguro sin cámara</strong>
                Continuar registrando tiempos, respuestas y picos acústicos sin seguimiento facial (`camara_activa = false`).
              </span>
            </label>
          )}

          <button
            type="button"
            className="btn btn-start btn-block"
            onClick={iniciarPrueba}
            disabled={iniciando || !todoListo}
          >
            {iniciando
              ? 'Iniciando evaluación...'
              : sesionAbierta
                ? 'Reanudar prueba →'
                : 'Comenzar Escenario 1 →'}
          </button>
          <p className={`ear-hint ${todoListo ? 'is-ok' : ''}`} style={{ textAlign: 'center' }}>
            {todoListo
              ? sesionAbierta
                ? 'Requisitos completos. Ya puedes reanudar la prueba.'
                : 'Requisitos completos. Ya puedes comenzar el Escenario 1.'
              : `Pendiente para continuar: ${pasosPendientes.join(', ')}.`}
          </p>
        </div>
      </div>
    </div>
  )
}
