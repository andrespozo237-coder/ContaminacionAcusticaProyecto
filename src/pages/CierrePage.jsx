import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'

function fmtSeg(ms) {
  if (ms === null || ms === undefined) return '—'
  return `${(ms / 1000).toFixed(1)} s`
}

function fmtPct(val) {
  if (val === null || val === undefined) return '—'
  return `${Number(val).toFixed(1)} %`
}

export default function CierrePage() {
  const navigate = useNavigate()
  const [resultado, setResultado] = useState(null)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let activo = true
    async function cargarResumen() {
      try {
        const { data, error: errRes } = await supabase
          .from('resultados')
          .select('*')
          .order('creada_en', { ascending: false })
          .limit(1)
          .maybeSingle()

        if (errRes) throw errRes
        if (activo) setResultado(data)
      } catch (err) {
        if (activo) setError(err.message || 'No se pudo consultar la vista de resultados.')
      } finally {
        if (activo) setCargando(false)
      }
    }
    cargarResumen()
    return () => {
      activo = false
    }
  }, [])

  return (
    <div className="card">
      <h1>¡Prueba completada!</h1>
      <p className="subtitle">
        Tus respuestas, tiempos y métricas de atención se guardaron correctamente en Supabase.
      </p>

      {error && <div className="alert alert-err">{error}</div>}
      {cargando && <p>Consultando resumen guardado...</p>}

      {!cargando && resultado && (
        <>
          <div className="alert alert-ok">
            Sesión registrada ({resultado.orden === 'ruido_primero' ? 'Ruido primero' : 'Calma primero'} · Audífonos:{' '}
            <strong>{resultado.tipo_audifono}</strong>).
          </div>

          <h3>Escenario en Calma</h3>
          <div className="metrics-grid">
            <div className="metric-box">
              <div className="metric-label">Aciertos</div>
              <div className="metric-val">{resultado.aciertos_calma} / 10</div>
            </div>
            <div className="metric-box">
              <div className="metric-label">Atención visual (ML)</div>
              <div className="metric-val">{fmtPct(resultado.porcentaje_atencion_calma)}</div>
            </div>
            <div className="metric-box">
              <div className="metric-label">Tiempo lectura</div>
              <div className="metric-val">{fmtSeg(resultado.lectura_calma_ms)}</div>
            </div>
            <div className="metric-box">
              <div className="metric-label">Resp. media</div>
              <div className="metric-val">{fmtSeg(resultado.respuesta_media_calma_ms)}</div>
            </div>
          </div>

          <h3 style={{ marginTop: 22 }}>Escenario con Ruido Urbano</h3>
          <div className="metrics-grid">
            <div className="metric-box">
              <div className="metric-label">Aciertos</div>
              <div className="metric-val">{resultado.aciertos_ruido} / 10</div>
            </div>
            <div className="metric-box">
              <div className="metric-label">Atención visual (ML)</div>
              <div className="metric-val">{fmtPct(resultado.porcentaje_atencion_ruido)}</div>
            </div>
            <div className="metric-box">
              <div className="metric-label">Distracciones / en pico FFT</div>
              <div className="metric-val">
                {resultado.distracciones_ruido} ({resultado.distracciones_en_pico_ruido} en pico)
              </div>
            </div>
            <div className="metric-box">
              <div className="metric-label">Picos FFT / Lectura</div>
              <div className="metric-val">
                {resultado.picos_ruido} · {fmtSeg(resultado.lectura_ruido_ms)}
              </div>
            </div>
          </div>
        </>
      )}

      {!cargando && !resultado && !error && (
        <div className="alert alert-warn">Aún no tienes ninguna sesión completada registrada.</div>
      )}

      <div className="actions" style={{ marginTop: 22 }}>
        <button type="button" className="btn btn-secondary" onClick={() => navigate('/preparacion')}>
          Volver al inicio
        </button>
      </div>
    </div>
  )
}
