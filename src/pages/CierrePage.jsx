import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { obtenerEtiquetaPista } from '../lib/audioEngine'

function fmtSeg(ms) {
  if (ms === null || ms === undefined) return '—'
  return `${(ms / 1000).toFixed(1)} s`
}

function fmtPct(val) {
  if (val === null || val === undefined) return 'Sin cámara'
  return `${Number(val).toFixed(1)} %`
}

export default function CierrePage() {
  const { user } = useAuth()
  const navigate = useNavigate()

  const [resultado, setResultado] = useState(null)
  const [textosMap, setTextosMap] = useState({})
  const [matrizRespuestas, setMatrizRespuestas] = useState({ calma: {}, ruido: {} })
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let activo = true
    async function cargarResumen() {
      try {
        // Busca la última sesión completada del propio estudiante
        const { data: ultSesion, error: errSes } = await supabase
          .from('sesiones')
          .select('id')
          .eq('usuario_id', user.id)
          .eq('completada', true)
          .order('creada_en', { ascending: false })
          .limit(1)
          .maybeSingle()

        if (errSes) throw errSes
        if (!ultSesion?.id) {
          if (activo) setResultado(null)
          return
        }

        const [{ data: filaRes, error: errRes }, { data: escs, error: errEscs }, { data: txts }] =
          await Promise.all([
            supabase.from('resultados').select('*').eq('sesion_id', ultSesion.id).maybeSingle(),
            supabase.from('escenarios').select('id, tipo').eq('sesion_id', ultSesion.id),
            supabase.from('textos').select('id, titulo')
          ])

        if (errRes) throw errRes
        if (errEscs) throw errEscs

        const mapaTxt = {}
        for (const t of txts || []) {
          mapaTxt[t.id] = t.titulo
        }

        const idsEsc = (escs || []).map((e) => e.id)
        const mapaCalma = {}
        const mapaRuido = {}

        if (idsEsc.length > 0) {
          const { data: resps, error: errR } = await supabase
            .from('respuestas')
            .select('escenario_id, orden, es_correcta')
            .in('escenario_id', idsEsc)
            .order('orden', { ascending: true })

          if (errR) throw errR
          const escPorId = Object.fromEntries((escs || []).map((e) => [e.id, e.tipo]))
          for (const r of resps || []) {
            if (escPorId[r.escenario_id] === 'calma') {
              mapaCalma[r.orden] = Boolean(r.es_correcta)
            } else if (escPorId[r.escenario_id] === 'ruido') {
              mapaRuido[r.orden] = Boolean(r.es_correcta)
            }
          }
        }

        if (!activo) return
        setTextosMap(mapaTxt)
        setMatrizRespuestas({ calma: mapaCalma, ruido: mapaRuido })
        setResultado(filaRes)
      } catch (err) {
        if (activo) setError(err.message || 'No se pudo consultar el resumen de resultados.')
      } finally {
        if (activo) setCargando(false)
      }
    }
    cargarResumen()
    return () => {
      activo = false
    }
  }, [user.id])

  const difAtencion =
    resultado?.porcentaje_atencion_calma !== null &&
    resultado?.porcentaje_atencion_calma !== undefined &&
    resultado?.porcentaje_atencion_ruido !== null &&
    resultado?.porcentaje_atencion_ruido !== undefined
      ? (Number(resultado.porcentaje_atencion_ruido) - Number(resultado.porcentaje_atencion_calma)).toFixed(1)
      : null

  const etiquetaCalma = resultado ? obtenerEtiquetaPista(resultado.pista_calma, 'calma') : 'Calma ambiental'
  const etiquetaRuido = resultado ? obtenerEtiquetaPista(resultado.pista_ruido, 'ruido') : 'Ruido urbano con tráfico'

  return (
    <div className="card">
      <div className="results-header">
        <div>
          <h1>Resumen de rendimiento y atención</h1>
          {resultado ? (
            <p className="subtitle" style={{ marginBottom: 0 }}>
              Sesión registrada · Audífonos:{' '}
              {resultado.tipo_audifono === 'diadema' ? 'Diadema' : 'Botón'} · Orden:{' '}
              {resultado.orden === 'ruido_primero' ? 'Ruido primero' : 'Calma primero'} · Estímulos:{' '}
              <strong>{etiquetaCalma}</strong> y <strong>{etiquetaRuido}</strong>
            </p>
          ) : (
            <p className="subtitle" style={{ marginBottom: 0 }}>
              Resultados consolidados de comprensión lectora y atención visual.
            </p>
          )}
        </div>

        <button type="button" className="btn btn-outline btn-sm" onClick={() => navigate('/preparacion')}>
          Volver al inicio
        </button>
      </div>

      {error && <div className="alert alert-err">{error}</div>}
      {cargando && <p style={{ color: 'var(--muted)' }}>Consultando resumen guardado...</p>}

      {!cargando && resultado && (
        <>
          <div className="results-compare">
            {/* ESCENARIO EN CALMA */}
            <div className="scenario-summary-card">
              <div className="scenario-summary-head">
                <span>Escenario en Calma</span>
                <span className="badge badge-ok">{etiquetaCalma}</span>
              </div>

              <div className="metrics-2x2">
                <div className="metric-tile">
                  <span className="kicker" style={{ marginBottom: 2 }}>Aciertos</span>
                  <div className="metric-tile-val">{resultado.aciertos_calma} / 10</div>
                  <div className="metric-tile-sub">{resultado.aciertos_calma * 10} % de comprensión lectora</div>
                </div>

                <div className="metric-tile">
                  <span className="kicker" style={{ marginBottom: 2 }}>Atención visual</span>
                  <div className="metric-tile-val">{fmtPct(resultado.porcentaje_atencion_calma)}</div>
                  <div className="metric-tile-sub">Porcentaje de atención</div>
                </div>

                <div className="metric-tile">
                  <span className="kicker" style={{ marginBottom: 2 }}>Tiempo de lectura</span>
                  <div className="metric-tile-val">{fmtSeg(resultado.lectura_calma_ms)}</div>
                  <div className="metric-tile-sub">
                    Texto: {textosMap[resultado.texto_calma] || `Texto ${resultado.texto_calma}`}
                  </div>
                </div>

                <div className="metric-tile">
                  <span className="kicker" style={{ marginBottom: 2 }}>Respuesta media</span>
                  <div className="metric-tile-val">{fmtSeg(resultado.respuesta_media_calma_ms)}</div>
                  <div className="metric-tile-sub">Promedio por pregunta</div>
                </div>

                <div className="metric-tile">
                  <span className="kicker" style={{ marginBottom: 2 }}>Distracciones</span>
                  <div className="metric-tile-val">{resultado.distracciones_calma ?? 0}</div>
                  <div className="metric-tile-sub">
                    {resultado.distracciones_en_pico_calma ?? 0} en pico ({resultado.picos_calma ?? 0} picos FFT)
                  </div>
                </div>

                <div className="metric-tile">
                  <span className="kicker" style={{ marginBottom: 2 }}>Cambios de pestaña</span>
                  <div className="metric-tile-val">{resultado.cambios_pestana_calma ?? 0}</div>
                  <div className="metric-tile-sub">Salidas de foco registradas</div>
                </div>
              </div>
            </div>

            {/* ESCENARIO CON RUIDO URBANO */}
            <div className="scenario-summary-card">
              <div className="scenario-summary-head">
                <span>Escenario con Ruido Urbano</span>
                <span className="badge badge-warn">{etiquetaRuido}</span>
              </div>

              <div className="metrics-2x2">
                <div className="metric-tile">
                  <span className="kicker" style={{ marginBottom: 2 }}>Aciertos</span>
                  <div className="metric-tile-val">{resultado.aciertos_ruido} / 10</div>
                  <div className="metric-tile-sub">{resultado.aciertos_ruido * 10} % de comprensión lectora</div>
                </div>

                <div className="metric-tile">
                  <span className="kicker" style={{ marginBottom: 2 }}>Atención visual</span>
                  <div className="metric-tile-val">{fmtPct(resultado.porcentaje_atencion_ruido)}</div>
                  <div className="metric-tile-sub">
                    {difAtencion !== null ? `Variación: ${difAtencion} % frente a calma` : 'Sin seguimiento de cámara'}
                  </div>
                </div>

                <div className="metric-tile">
                  <span className="kicker" style={{ marginBottom: 2 }}>Tiempo de lectura</span>
                  <div className="metric-tile-val">{fmtSeg(resultado.lectura_ruido_ms)}</div>
                  <div className="metric-tile-sub">
                    Texto: {textosMap[resultado.texto_ruido] || `Texto ${resultado.texto_ruido}`}
                  </div>
                </div>

                <div className="metric-tile">
                  <span className="kicker" style={{ marginBottom: 2 }}>Respuesta media</span>
                  <div className="metric-tile-val">{fmtSeg(resultado.respuesta_media_ruido_ms)}</div>
                  <div className="metric-tile-sub">Promedio por pregunta</div>
                </div>

                <div className="metric-tile">
                  <span className="kicker" style={{ marginBottom: 2 }}>Distracciones</span>
                  <div className="metric-tile-val">{resultado.distracciones_ruido ?? 0}</div>
                  <div className="metric-tile-sub">
                    {resultado.distracciones_en_pico_ruido ?? 0} en pico ({resultado.picos_ruido ?? 0} picos FFT)
                  </div>
                </div>

                <div className="metric-tile">
                  <span className="kicker" style={{ marginBottom: 2 }}>Cambios de pestaña</span>
                  <div className="metric-tile-val">{resultado.cambios_pestana_ruido ?? 0}</div>
                  <div className="metric-tile-sub">Salidas de foco registradas</div>
                </div>
              </div>
            </div>
          </div>

          {/* DESGLOSE P1 - P10 */}
          <div>
            <span className="kicker">Respuestas por escenario</span>
            <div style={{ overflowX: 'auto' }}>
              <table className="q-matrix-table">
                <thead>
                  <tr>
                    <th style={{ textAlign: 'left', paddingLeft: 12 }}>Escenario</th>
                    {Array.from({ length: 10 }, (_, idx) => idx + 1).map((n) => (
                      <th key={n} className="mono-cell">
                        P{n}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="row-label">{etiquetaCalma} ({resultado.aciertos_calma} / 10)</td>
                    {Array.from({ length: 10 }, (_, idx) => idx + 1).map((n) => {
                      const ok = matrizRespuestas.calma[n]
                      return (
                        <td key={n} className={ok === true ? 'q-cell-ok' : ok === false ? 'q-cell-err' : ''}>
                          {ok === true ? '✓' : ok === false ? '✕' : '—'}
                        </td>
                      )
                    })}
                  </tr>
                  <tr>
                    <td className="row-label">{etiquetaRuido} ({resultado.aciertos_ruido} / 10)</td>
                    {Array.from({ length: 10 }, (_, idx) => idx + 1).map((n) => {
                      const ok = matrizRespuestas.ruido[n]
                      return (
                        <td key={n} className={ok === true ? 'q-cell-ok' : ok === false ? 'q-cell-err' : ''}>
                          {ok === true ? '✓' : ok === false ? '✕' : '—'}
                        </td>
                      )
                    })}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {!cargando && !resultado && !error && (
        <div className="alert alert-warn">Aún no tienes ninguna sesión completada registrada.</div>
      )}
    </div>
  )
}
