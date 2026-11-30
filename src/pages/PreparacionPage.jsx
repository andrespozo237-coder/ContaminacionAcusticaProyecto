import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'

export default function PreparacionPage() {
  const { user } = useAuth()
  const navigate = useNavigate()

  const [consentimiento, setConsentimiento] = useState(false)
  const [volumenOk, setVolumenOk] = useState(false)
  const [tipoAudifono, setTipoAudifono] = useState('diadema')
  const [estadoCamara, setEstadoCamara] = useState('pendiente') // pendiente | lista | error
  const [sesionAbierta, setSesionAbierta] = useState(null)
  const [sesionCompletada, setSesionCompletada] = useState(false)
  const [error, setError] = useState('')
  const [iniciando, setIniciando] = useState(false)

  const videoRef = useRef(null)
  const streamRef = useRef(null)

  useEffect(() => {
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
        setTipoAudifono(abierta.tipo_audifono)
      } else if (data.some((s) => s.completada)) {
        setSesionCompletada(true)
      }
    }
    revisarSesiones()

    return () => {
      activo = false
      detenerPreview()
    }
  }, [user.id])

  function detenerPreview() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null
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
    } catch {
      setEstadoCamara('error')
      setError('No se pudo activar la cámara web. Es obligatoria para iniciar la prueba; concede el permiso e inténtalo de nuevo.')
    }
  }

  function rutaPorEtapa(etapa) {
    if (etapa === 'escenario1') return '/escenario/1'
    if (etapa === 'pausa') return '/pausa'
    if (etapa === 'escenario2') return '/escenario/2'
    if (etapa === 'completada') return '/cierre'
    return '/escenario/1'
  }

  async function iniciarPrueba() {
    setError('')
    if (!consentimiento || !volumenOk) {
      setError('Debes aceptar el consentimiento y confirmar el volumen al 50 % con audífonos.')
      return
    }
    if (estadoCamara !== 'lista') {
      setError('Debes activar y verificar tu cámara web local antes de iniciar la prueba.')
      return
    }

    setIniciando(true)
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
      <h1>Preparación de la prueba</h1>
      <p className="subtitle">
        Leerás dos textos breves y responderás 10 preguntas por cada uno (con una pausa de 1 minuto entre ambos).
      </p>

      {sesionCompletada && !sesionAbierta && (
        <div className="alert alert-ok">
          Ya registraste una sesión completada. Puedes ver tu resumen o iniciar una nueva prueba.{' '}
          <button type="button" className="link-btn" onClick={() => navigate('/cierre')}>
            Ver último resumen
          </button>
        </div>
      )}

      {sesionAbierta && (
        <div className="alert alert-warn">
          Tienes una sesión en curso (etapa actual: <strong>{sesionAbierta.etapa}</strong>). Al continuar se reanudará automáticamente.
        </div>
      )}

      {error && <div className="alert alert-err">{error}</div>}

      <div className="form-grid">
        <label className="check-item">
          <input
            type="checkbox"
            checked={consentimiento}
            onChange={(e) => setConsentimiento(e.target.checked)}
          />
          <span>
            <strong>Consentimiento informado y privacidad:</strong> acepto participar en el estudio académico.
            Entiendo que la cámara web se procesa <strong>únicamente de forma local en mi navegador</strong> para
            medir atención visual (MediaPipe + ML) y que <strong>nunca se graba ni se sube ningún video</strong>.
          </span>
        </label>

        <label className="check-item">
          <input
            type="checkbox"
            checked={volumenOk}
            onChange={(e) => setVolumenOk(e.target.checked)}
          />
          <span>
            <strong>Audífonos al 50 %:</strong> llevo puestos mis audífonos estéreo y el volumen del computador está
            ajustado al <strong>50 %</strong> (no se usa micrófono).
          </span>
        </label>

        <div className="field">
          <label>Tipo de audífonos que estás usando</label>
          <div className="radio-row">
            <label className={`radio-card ${tipoAudifono === 'diadema' ? 'active' : ''}`}>
              <input
                type="radio"
                name="audifono"
                value="diadema"
                checked={tipoAudifono === 'diadema'}
                onChange={() => setTipoAudifono('diadema')}
              />
              <span>Diadema (over-ear / on-ear)</span>
            </label>
            <label className={`radio-card ${tipoAudifono === 'boton' ? 'active' : ''}`}>
              <input
                type="radio"
                name="audifono"
                value="boton"
                checked={tipoAudifono === 'boton'}
                onChange={() => setTipoAudifono('boton')}
              />
              <span>Botón (in-ear / earbuds)</span>
            </label>
          </div>
        </div>

        <div className="field">
          <label>Verificación de cámara local (obligatoria · sin grabación)</label>
          <div className="camera-preview-wrap">
            <video ref={videoRef} className="camera-video" muted playsInline />
            <div style={{ flex: 1, minWidth: 220 }}>
              <p style={{ margin: '0 0 8px', fontSize: '0.9rem', color: '#444' }}>
                Estado:{' '}
                <span className={`badge ${estadoCamara === 'lista' ? 'badge-ok' : 'badge-warn'}`}>
                  {estadoCamara === 'lista'
                    ? 'Cámara local lista'
                    : estadoCamara === 'error'
                      ? 'Permiso requerido'
                      : 'Pendiente de verificar'}
                </span>
              </p>
              <div className="actions" style={{ marginTop: 8 }}>
                <button type="button" className="btn btn-secondary" onClick={probarCamara}>
                  {estadoCamara === 'lista' ? 'Volver a probar cámara' : 'Activar y verificar cámara local'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="actions" style={{ marginTop: 22 }}>
        <button type="button" className="btn btn-primary" onClick={iniciarPrueba} disabled={iniciando}>
          {iniciando
            ? 'Iniciando...'
            : sesionAbierta
              ? 'Reanudar prueba'
              : 'Comenzar Escenario 1'}
        </button>
      </div>
    </div>
  )
}
