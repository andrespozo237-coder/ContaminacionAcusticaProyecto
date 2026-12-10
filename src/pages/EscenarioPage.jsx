import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { AudioEngine } from '../lib/audioEngine'
import { VisionEngine } from '../lib/visionEngine'
import { parsearEnteroSeguro } from '../lib/validacionPerfil'

export default function EscenarioPage() {
  const { pos } = useParams()
  const posValida = pos === '1' || pos === '2'
  const posicion = posValida ? Number(pos) : null
  const etapaEsperada = posicion === 1 ? 'escenario1' : posicion === 2 ? 'escenario2' : null

  const { user } = useAuth()
  const navigate = useNavigate()

  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [sesion, setSesion] = useState(null)
  const [escenario, setEscenario] = useState(null)
  const [texto, setTexto] = useState(null)
  const [preguntas, setPreguntas] = useState([])

  const [fase, setFase] = useState('espera') // espera | iniciando | lectura | preguntas | guardando
  const [indicePregunta, setIndicePregunta] = useState(0)
  const [opcionSeleccionada, setOpcionSeleccionada] = useState(null)
  const [enviandoRespuesta, setEnviandoRespuesta] = useState(false)
  const [cambiosPestana, setCambiosPestana] = useState(0)

  const [fftInfo, setFftInfo] = useState({ energiaPct: 0, picosRuido: 0, esPico: false })
  const [visionInfo, setVisionInfo] = useState({
    estado: 'En espera',
    etiqueta: '—',
    porcentajeAtencion: null,
    totalDistracciones: 0,
    camaraActiva: false
  })

  const videoRef = useRef(null)
  const audioRef = useRef(null)
  const visionRef = useRef(null)
  const inicioLecturaRef = useRef(null)
  const tiempoLecturaMsRef = useRef(null)
  const inicioPreguntaRef = useRef(null)
  const cambiosPestanaRef = useRef(0)
  const ultimoCambioTsRef = useRef(0)

  useEffect(() => {
    if (!posValida) {
      navigate('/preparacion', { replace: true })
      return
    }
    let activo = true
    setCargando(true)
    setError('')
    setFase('espera')
    setIndicePregunta(0)
    setOpcionSeleccionada(null)
    tiempoLecturaMsRef.current = null
    cambiosPestanaRef.current = 0
    setCambiosPestana(0)

    async function cargarDatos() {
      try {
        const { data: ses, error: errSes } = await supabase
          .from('sesiones')
          .select('id, etapa, completada, tipo_audifono')
          .eq('usuario_id', user.id)
          .eq('completada', false)
          .maybeSingle()

        if (errSes) throw errSes
        if (!ses) {
          navigate('/preparacion', { replace: true })
          return
        }

        if (ses.etapa !== etapaEsperada) {
          if (ses.etapa === 'verificacion') navigate('/preparacion', { replace: true })
          else if (ses.etapa === 'escenario1') navigate('/escenario/1', { replace: true })
          else if (ses.etapa === 'pausa') navigate('/pausa', { replace: true })
          else if (ses.etapa === 'escenario2') navigate('/escenario/2', { replace: true })
          else navigate('/cierre', { replace: true })
          return
        }

        const { data: esc, error: errEsc } = await supabase
          .from('escenarios')
          .select('id, tipo, texto_id, posicion, tiempo_lectura_ms, cambios_pestana')
          .eq('sesion_id', ses.id)
          .eq('posicion', posicion)
          .single()
        if (errEsc) throw errEsc

        const [{ data: txt, error: errTxt }, { data: pregs, error: errPregs }, { data: resps, error: errResps }] =
          await Promise.all([
            supabase.from('textos').select('id, titulo, contenido, num_palabras').eq('id', esc.texto_id).single(),
            supabase
              .from('preguntas')
              .select('id, orden, enunciado, opciones')
              .eq('texto_id', esc.texto_id)
              .order('orden', { ascending: true }),
            supabase
              .from('respuestas')
              .select('orden')
              .eq('escenario_id', esc.id)
              .order('orden', { ascending: true })
          ])

        if (errTxt) throw errTxt
        if (errPregs) throw errPregs
        if (errResps) throw errResps
        if (!activo) return

        setSesion(ses)
        setEscenario(esc)
        setTexto(txt)
        setPreguntas(pregs || [])

        const guardadoCambios = parsearEnteroSeguro(
          sessionStorage.getItem(`cambios_${esc.id}`),
          0,
          10000,
          0
        )
        const baseCambios = parsearEnteroSeguro(esc.cambios_pestana, 0, 10000, 0)
        const inicialCambios = Math.max(baseCambios, guardadoCambios)
        cambiosPestanaRef.current = inicialCambios
        setCambiosPestana(inicialCambios)

        if (esc.tiempo_lectura_ms !== null) {
          tiempoLecturaMsRef.current = esc.tiempo_lectura_ms
        }
        const contestadas = new Set((resps || []).map((r) => r.orden))
        const primeraPendiente = (pregs || []).findIndex((p) => !contestadas.has(p.orden))
        setIndicePregunta(primeraPendiente === -1 ? (pregs || []).length : primeraPendiente)
      } catch (err) {
        if (activo) setError(err.message || 'No se pudo cargar el escenario.')
      } finally {
        if (activo) setCargando(false)
      }
    }

    cargarDatos()

    return () => {
      activo = false
      detenerMotores()
    }
  }, [posValida, posicion, etapaEsperada, user.id, navigate])

  // Conteo de cambios de pestaña / pérdida de foco durante lectura y preguntas (ACT-17)
  useEffect(() => {
    if ((fase !== 'lectura' && fase !== 'preguntas') || !escenario?.id) return

    function registrarSalidaFoco() {
      const ahora = Date.now()
      if (ahora - ultimoCambioTsRef.current < 800) return
      ultimoCambioTsRef.current = ahora
      const nuevo = Math.min(10000, cambiosPestanaRef.current + 1)
      cambiosPestanaRef.current = nuevo
      setCambiosPestana(nuevo)
      sessionStorage.setItem(`cambios_${escenario.id}`, String(nuevo))
    }

    function alCambiarVisibilidad() {
      if (document.hidden) registrarSalidaFoco()
    }

    document.addEventListener('visibilitychange', alCambiarVisibilidad)
    window.addEventListener('blur', registrarSalidaFoco)

    return () => {
      document.removeEventListener('visibilitychange', alCambiarVisibilidad)
      window.removeEventListener('blur', registrarSalidaFoco)
    }
  }, [fase, escenario?.id])

  function detenerMotores() {
    if (audioRef.current) {
      audioRef.current.detener()
      audioRef.current = null
    }
    if (visionRef.current) {
      visionRef.current.detener()
      visionRef.current = null
    }
  }

  async function comenzarEscenario() {
    setError('')
    if (indicePregunta >= preguntas.length && preguntas.length > 0) {
      await finalizarEscenario()
      return
    }

    setFase('iniciando')
    try {
      // 1. Cámara local + MediaPipe + Modelo ML con respaldo seguro si no hay cámara disponible
      const modoSinCamara = sessionStorage.getItem('modo_sin_camara') === '1'
      if (!modoSinCamara && videoRef.current) {
        try {
          setVisionInfo((prev) => ({ ...prev, estado: 'Iniciando cámara local...' }))
          const vision = new VisionEngine()
          visionRef.current = vision
          await vision.iniciar(videoRef.current, (sample) => {
            setVisionInfo({
              estado: sample.rostroDetectado ? 'Cámara activa' : 'Sin rostro visible',
              etiqueta: sample.etiqueta,
              porcentajeAtencion: sample.porcentajeAtencion,
              totalDistracciones: sample.totalDistracciones,
              camaraActiva: true
            })
          })
        } catch {
          if (visionRef.current) {
            visionRef.current.detener()
            visionRef.current = null
          }
          setVisionInfo({
            estado: 'Modo respaldo sin cámara',
            etiqueta: 'Sin cámara',
            porcentajeAtencion: null,
            totalDistracciones: 0,
            camaraActiva: false
          })
        }
      } else {
        setVisionInfo({
          estado: 'Modo respaldo sin cámara',
          etiqueta: 'Sin cámara',
          porcentajeAtencion: null,
          totalDistracciones: 0,
          camaraActiva: false
        })
      }

      // 2. Audio local en bucle con Web Audio API + análisis FFT
      const audio = new AudioEngine()
      audioRef.current = audio
      await audio.iniciar(escenario.tipo, (info) => {
        setFftInfo(info)
      })

      if (tiempoLecturaMsRef.current !== null) {
        inicioPreguntaRef.current = performance.now()
        setFase('preguntas')
      } else {
        inicioLecturaRef.current = performance.now()
        setFase('lectura')
      }
    } catch (err) {
      detenerMotores()
      setFase('espera')
      setError(err.message || 'No se pudo iniciar el motor de audio del escenario.')
    }
  }

  async function terminarLectura() {
    const transcurrido = Math.round(performance.now() - (inicioLecturaRef.current || performance.now()))
    const lecturaMs = Math.max(0, Math.min(1800000, transcurrido))
    tiempoLecturaMsRef.current = lecturaMs

    await supabase
      .from('escenarios')
      .update({
        tiempo_lectura_ms: lecturaMs,
        cambios_pestana: cambiosPestanaRef.current
      })
      .eq('id', escenario.id)

    inicioPreguntaRef.current = performance.now()
    setFase('preguntas')
  }

  async function guardarRespuesta() {
    if (opcionSeleccionada === null || enviandoRespuesta) return
    const preguntaActual = preguntas[indicePregunta]
    const opcionValida =
      Number.isInteger(opcionSeleccionada) && opcionSeleccionada >= 0 && opcionSeleccionada <= 3
    const ordenValido =
      preguntaActual &&
      Number.isInteger(preguntaActual.orden) &&
      preguntaActual.orden >= 1 &&
      preguntaActual.orden <= 10

    if (!opcionValida || !ordenValido) {
      setError('Opción o número de pregunta no válido. Selecciona una alternativa entre A y D.')
      return
    }

    setError('')
    setEnviandoRespuesta(true)

    const transcurrido = Math.round(performance.now() - (inicioPreguntaRef.current || performance.now()))
    const tiempoMs = Math.max(1, Math.min(1800000, transcurrido))

    try {
      const { error: errIns } = await supabase.from('respuestas').insert({
        escenario_id: escenario.id,
        orden: preguntaActual.orden,
        opcion_elegida: opcionSeleccionada,
        tiempo_ms: tiempoMs
      })

      if (errIns && errIns.code !== '23505') {
        throw errIns
      }

      if (indicePregunta + 1 < preguntas.length) {
        setIndicePregunta((idx) => idx + 1)
        setOpcionSeleccionada(null)
        inicioPreguntaRef.current = performance.now()
      } else {
        await finalizarEscenario()
      }
    } catch (err) {
      setError(err.message || 'No se pudo guardar la respuesta.')
    } finally {
      setEnviandoRespuesta(false)
    }
  }

  async function finalizarEscenario() {
    setFase('guardando')

    const audioSummary = audioRef.current
      ? audioRef.current.obtenerResumen()
      : { picosRuido: 0, peakTimestamps: [] }
    const visionSummary = visionRef.current
      ? visionRef.current.obtenerResumen(audioSummary.peakTimestamps)
      : {
          camaraActiva: false,
          porcentajeAtencion: null,
          totalDistracciones: 0,
          distraccionesEnPico: 0
        }

    detenerMotores()

    const { error: errEscUpd } = await supabase
      .from('escenarios')
      .update({
        tiempo_lectura_ms: tiempoLecturaMsRef.current ?? 0,
        cambios_pestana: cambiosPestanaRef.current,
        porcentaje_atencion: visionSummary.porcentajeAtencion,
        total_distracciones: visionSummary.totalDistracciones,
        picos_ruido: audioSummary.picosRuido,
        distracciones_en_pico: visionSummary.distraccionesEnPico,
        camara_activa: visionSummary.camaraActiva
      })
      .eq('id', escenario.id)

    if (errEscUpd) throw errEscUpd

    sessionStorage.removeItem(`cambios_${escenario.id}`)

    const siguienteEtapa = posicion === 1 ? 'pausa' : 'completada'
    const { error: errSesUpd } = await supabase
      .from('sesiones')
      .update({ etapa: siguienteEtapa })
      .eq('id', sesion.id)

    if (errSesUpd) throw errSesUpd

    navigate(posicion === 1 ? '/pausa' : '/cierre', { replace: true })
  }

  function bloquearCopia(e) {
    e.preventDefault()
  }

  if (cargando) {
    return (
      <div className="card" style={{ maxWidth: 640, margin: '32px auto', textAlign: 'center' }}>
        <p style={{ margin: 0, color: 'var(--muted)' }}>Cargando Escenario {posicion}...</p>
      </div>
    )
  }

  const preguntaActual = preguntas[indicePregunta]
  const opciones = Array.isArray(preguntaActual?.opciones) ? preguntaActual.opciones : []
  const progresoPct =
    fase === 'preguntas' && preguntas.length > 0
      ? Math.round(((indicePregunta + 1) / preguntas.length) * 100)
      : 0

  return (
    <div>
      <div className="scenario-bar">
        <div className="scenario-bar-inner">
          <span className="kicker" style={{ marginBottom: 0 }}>
            Escenario {posicion} de 2 ·{' '}
            {fase === 'preguntas' ? 'Cuestionario' : 'Lectura'}
          </span>

          <div className="sensor-cluster">
            {(fase === 'lectura' || fase === 'preguntas') && (
              <>
                <span>
                  FFT{' '}
                  <span className="fft-bar-track">
                    <span className="fft-bar-fill" style={{ width: `${fftInfo.energiaPct}%` }} />
                  </span>{' '}
                  ({fftInfo.picosRuido})
                </span>
                {visionInfo.camaraActiva ? (
                  <span className={`badge ${visionInfo.etiqueta === 'Atento' ? 'badge-ok' : 'badge-warn'}`}>
                    {visionInfo.etiqueta}
                    {visionInfo.porcentajeAtencion !== null ? ` · ${visionInfo.porcentajeAtencion}%` : ''}
                  </span>
                ) : (
                  <span className="badge">Sin cámara</span>
                )}
                {cambiosPestana > 0 && (
                  <span className="badge badge-warn" title="Cambios de pestaña registrados">
                    Pestañas: {cambiosPestana}
                  </span>
                )}
              </>
            )}
            <video
              ref={videoRef}
              className="camera-mini-pip"
              muted
              playsInline
              style={{
                display:
                  (fase === 'lectura' || fase === 'preguntas') && visionInfo.camaraActiva
                    ? 'block'
                    : 'none'
              }}
            />
          </div>
        </div>

        {fase === 'preguntas' && (
          <div className="scenario-progress-track">
            <div className="scenario-progress-fill" style={{ width: `${progresoPct}%` }} />
          </div>
        )}
      </div>

      {error && (
        <div className="alert alert-err" style={{ maxWidth: 720, margin: '0 auto 16px' }}>
          {error}
        </div>
      )}

      {(fase === 'espera' || fase === 'iniciando') && (
        <div className="reading-sheet" style={{ textAlign: 'center' }}>
          <span className="kicker">
            {tiempoLecturaMsRef.current !== null ? 'Reanudación de escenario' : `Escenario ${posicion} de 2`}
          </span>
          <h1>
            {tiempoLecturaMsRef.current !== null
              ? `Continuar cuestionario (${indicePregunta + 1} de ${preguntas.length})`
              : `Listo para comenzar el Escenario ${posicion}`}
          </h1>
          <p className="subtitle" style={{ maxWidth: 500, margin: '0 auto 22px' }}>
            Mantén tus audífonos puestos al 50 % de volumen y mira hacia la pantalla mientras lees y respondes las preguntas.
          </p>
          <button
            type="button"
            className="btn btn-primary"
            disabled={fase === 'iniciando'}
            onClick={comenzarEscenario}
          >
            {fase === 'iniciando'
              ? 'Iniciando audio y sensores...'
              : tiempoLecturaMsRef.current !== null
                ? 'Reanudar cuestionario →'
                : `Comenzar Escenario ${posicion} →`}
          </button>
        </div>
      )}

      {fase === 'lectura' && texto && (
        <div className="reading-sheet">
          <span className="kicker">{texto.num_palabras} palabras</span>
          <h1>{texto.titulo}</h1>

          <div
            className="reading-body"
            onCopy={bloquearCopia}
            onCut={bloquearCopia}
            onPaste={bloquearCopia}
            onContextMenu={bloquearCopia}
          >
            {texto.contenido}
          </div>

          <div className="reading-footer">
            <span>El texto se ocultará al continuar.</span>
            <button type="button" className="btn btn-primary" onClick={terminarLectura}>
              Empezar cuestionario
            </button>
          </div>
        </div>
      )}

      {fase === 'preguntas' && preguntaActual && (
        <div className="quiz-sheet" onCopy={bloquearCopia} onContextMenu={bloquearCopia}>
          <span className="kicker">
            Pregunta {String(preguntaActual.orden).padStart(2, '0')} de {String(preguntas.length).padStart(2, '0')}
          </span>
          <h2>{preguntaActual.enunciado}</h2>

          <div className="option-list">
            {opciones.map((op, idx) => {
              const seleccionada = opcionSeleccionada === idx
              return (
                <button
                  key={idx}
                  type="button"
                  className={`option-card ${seleccionada ? 'selected' : ''}`}
                  onClick={() => setOpcionSeleccionada(idx)}
                >
                  <span className="option-letter">{String.fromCharCode(65 + idx)}</span>
                  <span>{op}</span>
                </button>
              )
            })}
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={opcionSeleccionada === null || enviandoRespuesta}
              onClick={guardarRespuesta}
            >
              {enviandoRespuesta
                ? 'Guardando...'
                : indicePregunta + 1 < preguntas.length
                  ? 'Siguiente pregunta →'
                  : posicion === 2
                    ? 'Finalizar prueba'
                    : 'Finalizar escenario →'}
            </button>
          </div>
        </div>
      )}

      {fase === 'guardando' && (
        <div className="reading-sheet" style={{ textAlign: 'center' }}>
          <h2>Guardando resultados del Escenario {posicion}...</h2>
          <p className="subtitle" style={{ marginBottom: 0 }}>
            Consolidando respuestas, tiempos y métricas de atención en Supabase.
          </p>
        </div>
      )}
    </div>
  )
}
