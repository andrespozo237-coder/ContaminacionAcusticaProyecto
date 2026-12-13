import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { parsearEnteroSeguro } from '../lib/validacionPerfil'

const SEGUNDOS_PAUSA = 60

/** Calcula los segundos restantes acotados estrictamente entre 0 y SEGUNDOS_PAUSA. */
function calcularRestantesSeguros(claveFin, ahora) {
  const maxFin = ahora + SEGUNDOS_PAUSA * 1000
  const finGuardado = parsearEnteroSeguro(sessionStorage.getItem(claveFin), 0, Number.MAX_SAFE_INTEGER, 0)
  if (!finGuardado || finGuardado > maxFin) {
    const nuevoFin = maxFin
    sessionStorage.setItem(claveFin, String(nuevoFin))
    return SEGUNDOS_PAUSA
  }
  return Math.max(0, Math.min(SEGUNDOS_PAUSA, Math.ceil((finGuardado - ahora) / 1000)))
}

export default function PausaPage() {
  const { user } = useAuth()
  const navigate = useNavigate()

  const [segundos, setSegundos] = useState(SEGUNDOS_PAUSA)
  const [sesionId, setSesionId] = useState(null)
  const [avanzando, setAvanzando] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let activo = true
    async function validarSesion() {
      const { data } = await supabase
        .from('sesiones')
        .select('id, etapa')
        .eq('usuario_id', user.id)
        .eq('completada', false)
        .maybeSingle()

      if (!activo) return
      if (!data) {
        navigate('/preparacion', { replace: true })
        return
      }
      if (data.etapa !== 'pausa') {
        if (data.etapa === 'escenario1') navigate('/escenario/1', { replace: true })
        else if (data.etapa === 'escenario2') navigate('/escenario/2', { replace: true })
        else navigate('/preparacion', { replace: true })
        return
      }

      setSesionId(data.id)
      const claveFin = `pausa_fin_${data.id}`
      setSegundos(calcularRestantesSeguros(claveFin, Date.now()))

      // Aprovecha los 60 s de pausa para precargar únicamente la pista asignada al Escenario 2
      supabase
        .from('escenarios')
        .select('tipo, pista_audio')
        .eq('sesion_id', data.id)
        .eq('posicion', 2)
        .maybeSingle()
        .then(({ data: esc2 }) => {
          if (!esc2) return
          import('../lib/audioEngine')
            .then(({ precargarAudio }) => {
              precargarAudio(esc2.pista_audio || esc2.tipo).catch(() => {})
            })
            .catch(() => {})
        })
        .catch(() => {})
      import('../lib/visionEngine')
        .then(({ precargarVision }) => {
          precargarVision()
        })
        .catch(() => {})
    }
    validarSesion()
    return () => {
      activo = false
    }
  }, [user.id, navigate])

  useEffect(() => {
    if (!sesionId || segundos <= 0) return
    const claveFin = `pausa_fin_${sesionId}`
    const t = window.setInterval(() => {
      setSegundos(calcularRestantesSeguros(claveFin, Date.now()))
    }, 500)
    return () => clearInterval(t)
  }, [sesionId, segundos])

  async function continuarEscenario2() {
    if (!sesionId || avanzando || segundos > 0) return
    setAvanzando(true)
    setError('')
    try {
      const { error: errUpd } = await supabase
        .from('sesiones')
        .update({ etapa: 'escenario2' })
        .eq('id', sesionId)
      if (errUpd) throw errUpd
      sessionStorage.removeItem(`pausa_fin_${sesionId}`)
      navigate('/escenario/2', { replace: true })
    } catch (err) {
      setError(err.message || 'No se pudo iniciar el segundo escenario.')
      setAvanzando(false)
    }
  }

  const mm = String(Math.floor(segundos / 60)).padStart(2, '0')
  const ss = String(segundos % 60).padStart(2, '0')

  return (
    <div className="pause-wrap">
      <div className="pause-icon" aria-hidden="true">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <circle cx="12" cy="12" r="9" />
          <polyline points="12 7 12 12 15 14" />
        </svg>
      </div>

      <div className="card" style={{ marginBottom: 0 }}>
        <h1>Pausa de descanso</h1>
        <p className="subtitle" style={{ marginBottom: 18 }}>
          Descansa la vista 1 minuto antes de comenzar el Escenario 2.
        </p>

        {error && <div className="alert alert-err">{error}</div>}

        <div className="timer-big">
          {mm}:{ss}
        </div>

        <button
          type="button"
          className="btn btn-primary"
          style={{ minWidth: 260 }}
          disabled={segundos > 0 || avanzando || !sesionId}
          onClick={continuarEscenario2}
        >
          {avanzando
            ? 'Cargando Escenario 2...'
            : segundos > 0
              ? `Espera ${segundos} s para continuar`
              : 'Continuar al Escenario 2 →'}
        </button>
      </div>
    </div>
  )
}
