import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { AudioEngine } from '../lib/audioEngine'
import { VisionEngine } from '../lib/visionEngine'

export default function EscenarioPage() {
  const { pos } = useParams()
  const posicion = Number(pos) === 2 ? 2 : 1
  const etapaEsperada = posicion === 1 ? 'escenario1' : 'escenario2'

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

  const [fftInfo, setFftInfo] = useState({ energiaPct: 0, picosRuido: 0, esPico: false })
  const [visionInfo, setVisionInfo] = useState({
    estado: 'En espera',
    etiqueta: '—',
    porcentajeAtencion: null,
    totalDistracciones: 0,
    muestras: 0
  })

  const videoRef = useRef(null)
  const audioRef = useRef(null)
  const visionRef = useRef(null)
  const inicioLecturaRef = useRef(null)
  const tiempoLecturaMsRef = useRef(null)
  const inicioPreguntaRef = useRef(null)

  useEffect(() => {
    let activo = true
    setCargando(true)
    setError('')
    setFase('espera')
    setIndicePregunta(0)
    setOpcionSeleccionada(null)
    tiempoLecturaMsRef.current = null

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
          .select('id, tipo, texto_id, posicion, tiempo_lectura_ms')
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
  }, [posicion, etapaEsperada, user.id, navigate])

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
      // 1. Cámara local + MediaPipe + Modelo ML obligatorios
      if (!videoRef.current) {
        throw new Error('No se encontró el elemento de cámara local.')
      }
      setVisionInfo((prev) => ({ ...prev, estado: 'Cargando MediaPipe + ML...' }))
      const vision = new VisionEngine()
      visionRef.current = vision
      await vision.iniciar(videoRef.current, (sample) => {
        setVisionInfo({
          estado: sample.rostroDetectado ? 'Activo (sin grabar)' : 'Sin rostro visible',
          etiqueta: sample.etiqueta,
          porcentajeAtencion: sample.porcentajeAtencion,
          totalDistracciones: sample.totalDistracciones,
          muestras: sample.muestras
        })
      })

      // 2. Audio local con Web Audio API + FFT calibrado
      const audio = new AudioEngine()
      audioRef.current = audio
      await audio.iniciar(escenario.tipo, (info) => {
        setFftInfo(info)
      })

      if (tiempoLecturaMsRef.current !== null && indicePregunta > 0) {
        inicioPreguntaRef.current = performance.now()
        setFase('preguntas')
      } else {
        inicioLecturaRef.current = performance.now()
        setFase('lectura')
      }
    } catch (err) {
      detenerMotores()
      setFase('espera')
      setError(
        err?.name === 'NotAllowedError' || err?.name === 'NotFoundError'
          ? 'La cámara web es obligatoria para realizar la prueba. Concede el permiso en el navegador e inténtalo nuevamente.'
          : err.message || 'No se pudo iniciar la cámara o el motor de audio.'
      )
    }
  }

  async function terminarLectura() {
    const transcurrido = Math.round(performance.now() - (inicioLecturaRef.current || performance.now()))
    const lecturaMs = Math.max(0, Math.min(1800000, transcurrido))
    tiempoLecturaMsRef.current = lecturaMs

    await supabase
      .from('escenarios')
      .update({ tiempo_lectura_ms: lecturaMs })
      .eq('id', escenario.id)

    inicioPreguntaRef.current = performance.now()
    setFase('preguntas')
  }

  async function guardarRespuesta() {
    if (opcionSeleccionada === null || enviandoRespuesta) return
    setError('')
    setEnviandoRespuesta(true)

    const preguntaActual = preguntas[indicePregunta]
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
        porcentaje_atencion: visionSummary.porcentajeAtencion,
        total_distracciones: visionSummary.totalDistracciones,
        picos_ruido: audioSummary.picosRuido,
        distracciones_en_pico: visionSummary.distraccionesEnPico,
        camara_activa: visionSummary.camaraActiva
      })
      .eq('id', escenario.id)

    if (errEscUpd) throw errEscUpd

    const siguienteEtapa = posicion === 1 ? 'pausa' : 'completada'
    const { error: errSesUpd } = await supabase
      .from('sesiones')
      .update({ etapa: siguienteEtapa })
      .eq('id', sesion.id)

    if (errSesUpd) throw errSesUpd

    navigate(posicion === 1 ? '/pausa' : '/cierre', { replace: true })
  }

  if (cargando) {
    return (
      <div className="card">
        <p>Cargando Escenario {posicion}...</p>
      </div>
    )
  }

  const preguntaActual = preguntas[indicePregunta]
  const opciones = Array.isArray(preguntaActual?.opciones) ? preguntaActual.opciones : []

  return (
    <div>
      <div className="status-bar">
        <div>
          <strong>Escenario {posicion} de 2</strong>{' '}
          <span className="badge">Audio activo · audífonos</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          <span>
            FFT:{' '}
            <span className="fft-bar-track">
              <span className="fft-bar-fill" style={{ width: `${fftInfo.energiaPct}%` }} />
            </span>{' '}
            (picos: {fftInfo.picosRuido})
          </span>
          <span>
            IA visual:{' '}
            <span className={`badge ${visionInfo.etiqueta === 'Atento' ? 'badge-ok' : 'badge-warn'}`}>
              {visionInfo.etiqueta}
            </span>
            {visionInfo.porcentajeAtencion !== null && ` (${visionInfo.porcentajeAtencion}%)`}
          </span>
        </div>
      </div>

      {error && <div className="alert alert-err">{error}</div>}

      <div
        className="card"
        style={{
          display: fase === 'lectura' || fase === 'preguntas' ? 'flex' : 'none',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 14,
          padding: '10px 16px'
        }}
      >
        <div style={{ fontSize: '0.86rem', color: '#555' }}>
          <strong>Cámara local:</strong> {visionInfo.estado} · Distracciones detectadas:{' '}
          <strong>{visionInfo.totalDistracciones}</strong> · El video nunca sale del navegador.
        </div>
        <video ref={videoRef} className="camera-mini" muted playsInline />
      </div>

      {(fase === 'espera' || fase === 'iniciando') && (
        <div className="card">
          <h1>Escenario {posicion} de 2</h1>
          <p className="subtitle">
            Colócate tus audífonos (volumen al 50 %) y mira de frente a la pantalla.
          </p>
          <p>
            Al pulsar el botón comenzará la reproducción continua del audio del escenario, el cronómetro de lectura y
            la medición local de atención con tu cámara web (obligatoria, sin grabar video).
          </p>
          <div className="actions">
            <button
              type="button"
              className="btn btn-primary"
              disabled={fase === 'iniciando'}
              onClick={comenzarEscenario}
            >
              {fase === 'iniciando'
                ? 'Activando cámara, MediaPipe y audio...'
                : `Comenzar lectura del Escenario ${posicion}`}
            </button>
          </div>
        </div>
      )}

      {fase === 'lectura' && texto && (
        <div className="card">
          <h2>{texto.titulo}</h2>
          <p className="subtitle">Lee el texto completo con atención ({texto.num_palabras} palabras).</p>
          <div
            className="reading-box"
            onCopy={(e) => e.preventDefault()}
            onCut={(e) => e.preventDefault()}
            onContextMenu={(e) => e.preventDefault()}
          >
            {texto.contenido}
          </div>
          <div className="actions" style={{ marginTop: 20 }}>
            <button type="button" className="btn btn-primary" onClick={terminarLectura}>
              He terminado de leer → Ir a las 10 preguntas
            </button>
          </div>
        </div>
      )}

      {fase === 'preguntas' && preguntaActual && (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="badge">
              Pregunta {preguntaActual.orden} de {preguntas.length}
            </span>
            <span style={{ fontSize: '0.88rem', color: '#666' }}>{texto?.titulo}</span>
          </div>

          <h2 style={{ marginTop: 14 }}>{preguntaActual.enunciado}</h2>

          <div className="option-list">
            {opciones.map((op, idx) => (
              <button
                key={idx}
                type="button"
                className={`option-btn ${opcionSeleccionada === idx ? 'selected' : ''}`}
                onClick={() => setOpcionSeleccionada(idx)}
              >
                <strong>{String.fromCharCode(65 + idx)}.</strong> {op}
              </button>
            ))}
          </div>

          <div className="actions">
            <button
              type="button"
              className="btn btn-primary"
              disabled={opcionSeleccionada === null || enviandoRespuesta}
              onClick={guardarRespuesta}
            >
              {enviandoRespuesta
                ? 'Guardando...'
                : indicePregunta + 1 < preguntas.length
                  ? 'Siguiente pregunta'
                  : 'Finalizar escenario'}
            </button>
          </div>
        </div>
      )}

      {fase === 'guardando' && (
        <div className="card">
          <h2>Guardando métricas del Escenario {posicion}...</h2>
          <p className="subtitle">Registrando tiempos, respuestas y métricas de atención en Supabase.</p>
        </div>
      )}
    </div>
  )
}
