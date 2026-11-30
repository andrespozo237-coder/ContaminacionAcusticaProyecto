import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'

const SEGUNDOS_PAUSA = 60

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
    }
    validarSesion()
    return () => {
      activo = false
    }
  }, [user.id, navigate])

  useEffect(() => {
    if (segundos <= 0) return
    const t = window.setTimeout(() => setSegundos((s) => s - 1), 1000)
    return () => clearTimeout(t)
  }, [segundos])

  async function continuarEscenario2() {
    if (!sesionId || avanzando) return
    setAvanzando(true)
    setError('')
    try {
      const { error: errUpd } = await supabase
        .from('sesiones')
        .update({ etapa: 'escenario2' })
        .eq('id', sesionId)
      if (errUpd) throw errUpd
      navigate('/escenario/2', { replace: true })
    } catch (err) {
      setError(err.message || 'No se pudo iniciar el segundo escenario.')
      setAvanzando(false)
    }
  }

  const mm = String(Math.floor(segundos / 60)).padStart(2, '0')
  const ss = String(segundos % 60).padStart(2, '0')

  return (
    <div className="card" style={{ textAlign: 'center', maxWidth: 560, margin: '24px auto' }}>
      <h1>Pausa de descanso</h1>
      <p className="subtitle">
        Escenario 1 completado. Descansa la vista 1 minuto antes de comenzar el Escenario 2.
      </p>

      {error && <div className="alert alert-err">{error}</div>}

      <div className="timer-big">
        {mm}:{ss}
      </div>

      <p style={{ color: '#555', fontSize: '0.93rem' }}>
        Mantén tus audífonos puestos al 50 % de volumen.
      </p>

      <div className="actions" style={{ justifyContent: 'center' }}>
        <button
          type="button"
          className="btn btn-primary"
          disabled={segundos > 0 || avanzando || !sesionId}
          onClick={continuarEscenario2}
        >
          {avanzando
            ? 'Cargando Escenario 2...'
            : segundos > 0
              ? `Espera ${segundos} s para continuar`
              : 'Continuar al Escenario 2'}
        </button>
      </div>
    </div>
  )
}
