import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { AudioEngine, precargarAudio } from '../lib/audioEngine'
import { VisionEngine, precargarVision } from '../lib/visionEngine'
import { parsearEnteroSeguro } from '../lib/validacionPerfil'

function esperar(ms) {
  return new Promise((resolve) => window.setTimeout(resolve, ms))
}

function leerPendientesStorage(escenarioId) {
  try {
    const bruto = sessionStorage.getItem(`pendientes_${escenarioId}`)
    if (!bruto) return []
    const lista = JSON.parse(bruto)
    return Array.isArray(lista) ? lista : []
  } catch {
    return []
  }
}

function guardarPendientesStorage(escenarioId, mapaPendientes) {
  try {
    if (mapaPendientes.size === 0) {
      sessionStorage.removeItem(`pendientes_${escenarioId}`)
    } else {
      sessionStorage.setItem(
        `pendientes_${escenarioId}`,
        JSON.stringify(Array.from(mapaPendientes.values()))
      )
    }
  } catch {
    // sessionStorage lleno o restringido
  }
}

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

  // Solo guardamos en estado React el conteo de picos; el ancho de la barra FFT se mueve directo por DOM ref (0 re-renders/150ms)
  const [picosRuido, setPicosRuido] = useState(0)
  const [visionInfo, setVisionInfo] = useState({
    estado: 'Pendiente',
    etiqueta: 'Sin iniciar',
    porcentajeAtencion: null,
    totalDistracciones: 0,
    camaraActiva: false
  })

  const videoRef = useRef(null)
  const fftBarRef = useRef(null)
  const picosRuidoRef = useRef(0)
  const visionSnapshotRef = useRef(null)
  const audioRef = useRef(null)
  const visionRef = useRef(null)
  const inicioLecturaRef = useRef(null)
  const tiempoLecturaMsRef = useRef(null)
  const inicioPreguntaRef = useRef(null)
  const cambiosPestanaRef = useRef(0)
  const ultimoCambioTsRef = useRef(0)

  // Cola de guardado optimista con respaldo en sessionStorage para preguntas 1..10
  const colaRespuestasRef = useRef(new Map())
  const respuestasPendientesRef = useRef(new Map())

  async function insertarRespuestaConReintento(payload, intentos = 3) {
    let ultimoError = null
    for (let i = 0; i < intentos; i += 1) {
      const { error: errIns } = await supabase.from('respuestas').insert(payload)
      if (!errIns || errIns.code === '23505') {
        respuestasPendientesRef.current.delete(payload.orden)
        guardarPendientesStorage(payload.escenario_id, respuestasPendientesRef.current)
        return
      }
      ultimoError = errIns
      if (i < intentos - 1) {
        await esperar(400 * (i + 1))
      }
    }
    throw ultimoError
  }

  function encolarRespuesta(payload) {
    respuestasPendientesRef.current.set(payload.orden, payload)
    guardarPendientesStorage(payload.escenario_id, respuestasPendientesRef.current)
    const promesa = insertarRespuestaConReintento(payload)
      .catch((err) => err)
      .finally(() => {
        colaRespuestasRef.current.delete(payload.orden)
      })
    colaRespuestasRef.current.set(payload.orden, promesa)
    return promesa
  }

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
    setPicosRuido(0)
    picosRuidoRef.current = 0
    visionSnapshotRef.current = null
    tiempoLecturaMsRef.current = null
    cambiosPestanaRef.current = 0
    setCambiosPestana(0)
    colaRespuestasRef.current.clear()
    respuestasPendientesRef.current.clear()

    async function cargarDatos() {
      try {
        // 1 solo viaje a Supabase mediante RPC obtener_escenario_activo (respeta RLS)
        const { data: payload, error: errRpc } = await supabase.rpc('obtener_escenario_activo', {
          p_posicion: posicion
        })

        if (errRpc) throw errRpc
        if (!activo) return

        if (!payload || payload.estado === 'sin_sesion' || payload.estado === 'sin_escenario') {
          navigate('/preparacion', { replace: true })
          return
        }

        if (payload.estado === 'otra_etapa') {
          const et = payload.etapa
          if (et === 'verificacion') navigate('/preparacion', { replace: true })
          else if (et === 'escenario1') navigate('/escenario/1', { replace: true })
          else if (et === 'pausa') navigate('/pausa', { replace: true })
          else if (et === 'escenario2') navigate('/escenario/2', { replace: true })
          else navigate('/cierre', { replace: true })
          return
        }

        const ses = payload.sesion
        const esc = payload.escenario
        const txt = payload.texto
        const pregs = Array.isArray(payload.preguntas) ? payload.preguntas : []
        const resps = Array.isArray(payload.respuestas) ? payload.respuestas : []

        // Precarga inmediata del audio asignado a este escenario y de MediaPipe mientras se muestra la pantalla de espera
        precargarAudio(esc.pista_audio || esc.tipo).catch(() => {})
        if (sessionStorage.getItem('modo_sin_camara') !== '1') {
          precargarVision()
        }

        // Reintentar respuestas locales pendientes si el usuario recargó en medio del cuestionario
        const contestadas = new Set(resps.map((r) => r.orden))
        const pendientesPrevias = leerPendientesStorage(esc.id).filter(
          (p) => p && p.escenario_id === esc.id && !contestadas.has(p.orden)
        )
        if (pendientesPrevias.length > 0) {
          for (const p of pendientesPrevias) {
            try {
              await insertarRespuestaConReintento(p, 2)
              contestadas.add(p.orden)
            } catch {
              respuestasPendientesRef.current.set(p.orden, p)
            }
          }
          guardarPendientesStorage(esc.id, respuestasPendientesRef.current)
        }

        if (!activo) return

        setSesion(ses)
        setEscenario(esc)
        setTexto(txt)
        setPreguntas(pregs)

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
        const primeraPendiente = pregs.findIndex((p) => !contestadas.has(p.orden))
        setIndicePregunta(primeraPendiente === -1 ? pregs.length : primeraPendiente)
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
      const modoSinCamara = sessionStorage.getItem('modo_sin_camara') === '1'

      // 1. Iniciar audio primero dentro del gesto de clic (crea/desbloquea AudioContext de inmediato)
      const audio = new AudioEngine()
      audioRef.current = audio
      const promesaAudio = audio.iniciar(escenario.pista_audio || escenario.tipo, (info) => {
        if (fftBarRef.current) {
          fftBarRef.current.style.width = `${info.energiaPct}%`
        }
        if (info.picosRuido !== picosRuidoRef.current) {
          picosRuidoRef.current = info.picosRuido
          setPicosRuido(info.picosRuido)
        }
      })

      // 2. En paralelo, iniciar cámara local + MediaPipe + Modelo ML con respaldo seguro
      const promesaVision = (async () => {
        if (!modoSinCamara && videoRef.current) {
          try {
            setVisionInfo((prev) => ({ ...prev, estado: 'Iniciando cámara local...' }))
            const vision = new VisionEngine()
            visionRef.current = vision
            await vision.iniciar(videoRef.current, (sample) => {
              const siguiente = {
                estado: sample.rostroDetectado ? 'Cámara activa' : 'Sin rostro visible',
                etiqueta: sample.etiqueta,
                porcentajeAtencion: sample.porcentajeAtencion,
                totalDistracciones: sample.totalDistracciones,
                camaraActiva: true
              }
              const prev = visionSnapshotRef.current
              if (
                !prev ||
                prev.estado !== siguiente.estado ||
                prev.etiqueta !== siguiente.etiqueta ||
                prev.porcentajeAtencion !== siguiente.porcentajeAtencion ||
                prev.totalDistracciones !== siguiente.totalDistracciones ||
                prev.camaraActiva !== siguiente.camaraActiva
              ) {
                visionSnapshotRef.current = siguiente
                setVisionInfo(siguiente)
              }
            })
            return
          } catch {
            if (visionRef.current) {
              visionRef.current.detener()
              visionRef.current = null
            }
          }
        }
        const respaldo = {
          estado: 'Modo respaldo sin cámara',
          etiqueta: 'Sin cámara',
          porcentajeAtencion: null,
          totalDistracciones: 0,
          camaraActiva: false
        }
        visionSnapshotRef.current = respaldo
        setVisionInfo(respaldo)
      })()

      // Arranque simultáneo de audio y visión
      await Promise.all([promesaAudio, promesaVision])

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

  function terminarLectura() {
    const transcurrido = Math.round(performance.now() - (inicioLecturaRef.current || performance.now()))
    const lecturaMs = Math.max(0, Math.min(1800000, transcurrido))
    tiempoLecturaMsRef.current = lecturaMs

    // Avance inmediato a la pregunta 1 (0 ms); el guardado se consolida también en finalizarEscenario()
    inicioPreguntaRef.current = performance.now()
    setFase('preguntas')

    supabase
      .from('escenarios')
      .update({
        tiempo_lectura_ms: lecturaMs,
        cambios_pestana: cambiosPestanaRef.current
      })
      .eq('id', escenario.id)
      .then(() => {})
      .catch(() => {})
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
    const transcurrido = Math.round(performance.now() - (inicioPreguntaRef.current || performance.now()))
    const tiempoMs = Math.max(1, Math.min(1800000, transcurrido))

    const payload = {
      escenario_id: escenario.id,
      orden: preguntaActual.orden,
      opcion_elegida: opcionSeleccionada,
      tiempo_ms: tiempoMs
    }

    const esUltimaPregunta = indicePregunta + 1 >= preguntas.length

    if (!esUltimaPregunta) {
      // Avance optimista instantáneo (0 ms) con envío en segundo plano + reintento automático
      encolarRespuesta(payload)
      setIndicePregunta((idx) => idx + 1)
      setOpcionSeleccionada(null)
      inicioPreguntaRef.current = performance.now()
      return
    }

    // Última pregunta: confirmar toda la cola pendiente antes de finalizar y cambiar de etapa
    setEnviandoRespuesta(true)
    try {
      if (!respuestasPendientesRef.current.has(payload.orden)) {
        encolarRespuesta(payload)
      }

      if (colaRespuestasRef.current.size > 0) {
        await Promise.allSettled(Array.from(colaRespuestasRef.current.values()))
      }

      // Si alguna respuesta falló en segundo plano por microcorte de red, reintentar ahora en lote
      if (respuestasPendientesRef.current.size > 0) {
        const faltantes = Array.from(respuestasPendientesRef.current.values())
        await Promise.all(faltantes.map((item) => insertarRespuestaConReintento(item, 2)))
      }

      await finalizarEscenario()
    } catch (err) {
      setFase('preguntas')
      setError(
        err?.message ||
          'No se pudieron confirmar todas las respuestas por un problema de red. Verifica tu conexión y vuelve a pulsar Finalizar.'
      )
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
    sessionStorage.removeItem(`pendientes_${escenario.id}`)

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
                    <span ref={fftBarRef} className="fft-bar-fill" style={{ width: '0%' }} />
                  </span>{' '}
                  ({picosRuido})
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
            Mantén tus audífonos puestos sin modificar el volumen que calibraste y mira hacia la pantalla mientras lees y respondes las preguntas.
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
