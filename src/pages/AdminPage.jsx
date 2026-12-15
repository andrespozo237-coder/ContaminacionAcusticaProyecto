import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { calcularResumenEstadistico } from '../lib/estadistica'
import { auditarResultados } from '../lib/limpiezaDatos'
import { descargarExcelResultados } from '../lib/exportarExcel'
import { obtenerEtiquetaCortaPista } from '../lib/audioEngine'
import {
  normalizarTextoBusqueda,
  validarBusquedaSesion,
  validarBusquedaUsuario
} from '../lib/validacionPerfil'

const TAM_PAGINA = 8
const FILTROS_ORDEN_VALIDOS = new Set(['todos', 'ruido_primero', 'calma_primero'])
const FILTROS_PISTA_RUIDO_VALIDOS = new Set(['todos', 'ruido', 'ruido2'])
const FILTROS_AUDIFONO_VALIDOS = new Set(['todos', 'diadema', 'boton'])
const FILTROS_CAMARA_VALIDOS = new Set(['todas', 'activa', 'sin_camara'])
const FILTROS_CALIDAD_VALIDOS = new Set(['todas', 'validas', 'excluidas'])
const FILTROS_ROL_VALIDOS = new Set(['todos', 'estudiante', 'admin'])
const FILTROS_ESTADO_VALIDOS = new Set(['todos', 'Completada', 'En curso', 'Pendiente'])

function fmtN(val, dec = 1, suf = '') {
  if (val === null || val === undefined || !Number.isFinite(Number(val))) return '—'
  return `${Number(val).toFixed(dec)}${suf}`
}

function fmtP(p) {
  if (p === null || p === undefined || !Number.isFinite(p)) return 'N/D'
  if (p < 0.0001) return '< 0.0001'
  return p.toFixed(4)
}

function GraficaComparativaSVG({ resumen }) {
  const notaC = resumen.nota.mediaCalma ?? 0
  const notaR = resumen.nota.mediaRuido ?? 0
  const atC = resumen.atencion.mediaCalma ?? 0
  const atR = resumen.atencion.mediaRuido ?? 0
  const respC = resumen.respuestaSeg.mediaCalma ?? 0
  const respR = resumen.respuestaSeg.mediaRuido ?? 0
  const lectC = resumen.lecturaSeg.mediaCalma ?? 0
  const lectR = resumen.lecturaSeg.mediaRuido ?? 0

  const maxResp = Math.max(respC, respR, 1) * 1.15
  const maxLect = Math.max(lectC, lectR, 1) * 1.15

  const grupos = [
    {
      etiqueta: 'NOTA (/10)',
      valC: notaC,
      valR: notaR,
      max: 10,
      txtC: fmtN(notaC, 1),
      txtR: fmtN(notaR, 1)
    },
    {
      etiqueta: 'ATENCIÓN (%)',
      valC: atC,
      valR: atR,
      max: 100,
      txtC: `${Math.round(atC)}%`,
      txtR: `${Math.round(atR)}%`
    },
    {
      etiqueta: 'RESP. (s)',
      valC: respC,
      valR: respR,
      max: maxResp,
      txtC: `${fmtN(respC, 1)}s`,
      txtR: `${fmtN(respR, 1)}s`
    },
    {
      etiqueta: 'LECTURA (s)',
      valC: lectC,
      valR: lectR,
      max: maxLect,
      txtC: `${Math.round(lectC)}s`,
      txtR: `${Math.round(lectR)}s`
    }
  ]

  const baseY = 225
  const maxAlto = 175

  return (
    <svg viewBox="0 0 640 278" width="100%" style={{ maxHeight: 280 }} role="img" aria-label="Gráfica comparativa Calma vs Ruido Urbano">
      {[0.25, 0.5, 0.75, 1].map((frac, idx) => {
        const y = baseY - maxAlto * frac
        return <line key={idx} x1="20" y1={y} x2="620" y2={y} stroke="#ebe8e2" strokeWidth="1.2" />
      })}

      <line x1="20" y1={baseY} x2="620" y2={baseY} stroke="#8c857c" strokeWidth="1.4" />

      {grupos.map((g, idx) => {
        const cx = 96 + idx * 148
        const hC = Math.max(4, Math.min(maxAlto, (g.valC / (g.max || 1)) * maxAlto))
        const hR = Math.max(4, Math.min(maxAlto, (g.valR / (g.max || 1)) * maxAlto))
        const xC = cx - 38
        const xR = cx + 6
        const yC = baseY - hC
        const yR = baseY - hR

        return (
          <g key={g.etiqueta}>
            <rect x={xC} y={yC} width="34" height={hC} fill="#1d1916" rx="2" />
            <text
              x={xC + 17}
              y={yC - 8}
              textAnchor="middle"
              fontSize="12"
              fontWeight="600"
              fontFamily="ui-monospace, Consolas, monospace"
              fill="#3d3833"
            >
              {g.txtC}
            </text>

            <rect x={xR} y={yR} width="34" height={hR} fill="#9b856e" rx="2" />
            <text
              x={xR + 17}
              y={yR - 8}
              textAnchor="middle"
              fontSize="12"
              fontWeight="600"
              fontFamily="ui-monospace, Consolas, monospace"
              fill="#6e5e4e"
            >
              {g.txtR}
            </text>

            <text
              x={cx + 1}
              y={baseY + 23}
              textAnchor="middle"
              fontSize="11.5"
              fontWeight="600"
              fontFamily="ui-monospace, Consolas, monospace"
              fill="#55504a"
            >
              {g.etiqueta}
            </text>
          </g>
        )
      })}

      <text x="170" y="268" textAnchor="middle" fontSize="10.5" fontFamily="ui-monospace, Consolas, monospace" fill="#827b72">
        Mayor barra = mejor desempeño
      </text>
      <text x="466" y="268" textAnchor="middle" fontSize="10.5" fontFamily="ui-monospace, Consolas, monospace" fill="#827b72">
        Mayor barra = mayor demora cognitiva
      </text>
    </svg>
  )
}

function ControlesPaginacion({ pagina, totalItems, tamPagina, onChange }) {
  const totalPaginas = Math.max(1, Math.ceil(totalItems / tamPagina))
  const desde = totalItems === 0 ? 0 : (pagina - 1) * tamPagina + 1
  const hasta = Math.min(totalItems, pagina * tamPagina)

  return (
    <div className="pagination-bar">
      <span>
        Mostrando {desde}–{hasta} de {totalItems} registros · Página {pagina} de {totalPaginas}
      </span>
      <div className="actions" style={{ gap: 6 }}>
        <button
          type="button"
          className="page-num-btn"
          disabled={pagina <= 1}
          onClick={() => onChange(pagina - 1)}
        >
          ← Anterior
        </button>
        {Array.from({ length: totalPaginas }, (_, idx) => idx + 1)
          .slice(0, 6)
          .map((num) => (
            <button
              key={num}
              type="button"
              className={`page-num-btn ${num === pagina ? 'active' : ''}`}
              onClick={() => onChange(num)}
            >
              {num}
            </button>
          ))}
        <button
          type="button"
          className="page-num-btn"
          disabled={pagina >= totalPaginas}
          onClick={() => onChange(pagina + 1)}
        >
          Siguiente →
        </button>
      </div>
    </div>
  )
}

function BloqueWilcoxonExplicativo({ resumen }) {
  const wNota = resumen.pruebas.wilcoxonNota
  const wAt = resumen.pruebas.wilcoxonAtencion
  const wResp = resumen.pruebas.wilcoxonTiempoResp
  const d = resumen.desgloseNota

  const sumaRangos = (wNota.wMas ?? 0) + (wNota.wMenos ?? 0)
  const pctWMas = sumaRangos > 0 ? Math.round(((wNota.wMas ?? 0) / sumaRangos) * 100) : 50
  const pctWMenos = sumaRangos > 0 ? 100 - pctWMas : 50
  const pPosPct = wNota.p !== null ? Math.min(99, Math.max(1, wNota.p * 100)) : null

  const estadoBadge =
    wNota.p === null
      ? { cls: '', texto: 'Muestra insuficiente' }
      : wNota.significativo
        ? { cls: 'badge-ok', texto: `Significativa · p = ${fmtP(wNota.p)}` }
        : { cls: 'badge-warn', texto: `No significativa · p = ${fmtP(wNota.p)}` }

  const metodoTxt =
    wNota.metodo === 'exacto'
      ? 'Método exacto'
      : wNota.metodo === 'normal'
        ? 'Aprox. normal'
        : 'Sin pares'

  // Gráfica de variación por participante (Calma - Ruido)
  const diffs = (d?.diferencias || []).slice(0, 14)
  const maxAbsDif = Math.max(1, ...diffs.map((x) => Math.abs(x.dif)))
  const baseY = 92
  const maxH = 66

  return (
    <div className="wilcoxon-section">
      <div className="wilcoxon-head">
        <div>
          <span className="kicker" style={{ marginBottom: 3 }}>
            Prueba no paramétrica pareada · α = 0.05 · {metodoTxt} · n = {resumen.n}
          </span>
          <h2 style={{ marginBottom: 0 }}>Prueba de Wilcoxon pareada</h2>
        </div>
        <span className={`badge ${estadoBadge.cls}`} style={{ fontSize: '0.8rem', padding: '6px 12px' }}>
          {estadoBadge.texto}
        </span>
      </div>

      <div className="wilcoxon-body">
        {/* COLUMNA IZQUIERDA: CONTEO PAREADO + 3 EJES CLAVE */}
        <div className="wilcoxon-col">
          <div className="wilcoxon-trio">
            <div className="wilcoxon-trio-card">
              <span className="kicker" style={{ marginBottom: 0 }}>Mejor en Calma</span>
              <div className="wilcoxon-trio-num">{d.mejorCalma}</div>
            </div>
            <div className="wilcoxon-trio-card">
              <span className="kicker" style={{ marginBottom: 0 }}>Empates (=)</span>
              <div className="wilcoxon-trio-num">{d.empates}</div>
            </div>
            <div className="wilcoxon-trio-card">
              <span className="kicker" style={{ marginBottom: 0 }}>Mejor en Ruido</span>
              <div className="wilcoxon-trio-num">{d.mejorRuido}</div>
            </div>
          </div>

          <div className="wilcoxon-axes">
            {[
              { nombre: 'Nota (/10)', res: wNota },
              { nombre: 'Atención visual ML (%)', res: wAt },
              { nombre: 'Tiempo de respuesta (ms)', res: wResp }
            ].map((eje) => (
              <div key={eje.nombre} className="wilcoxon-axis-row">
                <div>
                  <strong>{eje.nombre}</strong>
                  <div style={{ fontSize: '0.82rem', color: 'var(--muted)', fontFamily: 'var(--mono)' }}>
                    {eje.res.p === null
                      ? 'Sin pares suficientes'
                      : `W = ${eje.res.w.toFixed(1)} · p = ${fmtP(eje.res.p)}${eje.res.rBiserial !== null ? ` · r_rb = ${eje.res.rBiserial.toFixed(2)} (${eje.res.magnitudEfecto})` : ''} · n = ${eje.res.nEfectivo}`}
                  </div>
                </div>
                <span className={`badge ${eje.res.p === null ? '' : eje.res.significativo ? 'badge-ok' : 'badge-warn'}`}>
                  {eje.res.p === null ? 'N/D' : eje.res.significativo ? 'p < 0.05' : 'p ≥ 0.05'}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* COLUMNA DERECHA: BALANZA W+/W-, UMBRAL p=0.05 Y DIFERENCIAS POR ESTUDIANTE */}
        <div className="wilcoxon-col">
          <span className="kicker">Balanza de rangos en la nota (W+ vs. W−)</span>
          <div className="rank-balance-track">
            <div className="rank-balance-calma" style={{ width: `${pctWMas}%` }} />
            <div className="rank-balance-ruido" style={{ width: `${pctWMenos}%` }} />
          </div>
          <div className="rank-balance-labels">
            <span>W+ (Calma &gt; Ruido): {wNota.wMas !== null ? wNota.wMas.toFixed(1) : '—'}</span>
            <span>W = mín: {wNota.w !== null ? wNota.w.toFixed(1) : '—'}</span>
            <span>W− (Ruido &gt; Calma): {wNota.wMenos !== null ? wNota.wMenos.toFixed(1) : '—'}</span>
          </div>

          <div className="pvalue-bar-wrap">
            <div className="panel-head-row" style={{ marginBottom: 4 }}>
              <span className="kicker" style={{ marginBottom: 0 }}>Posición del p-valor frente al umbral α = 0.05</span>
              <span className="mono-cell">{wNota.p !== null ? `p = ${fmtP(wNota.p)}` : 'N/D'}</span>
            </div>
            <div className="pvalue-track">
              <div className="pvalue-cutoff" title="Umbral α = 0.05" />
              {pPosPct !== null && (
                <div className="pvalue-marker" style={{ left: `${pPosPct}%` }} title={`p = ${fmtP(wNota.p)}`} />
              )}
            </div>
            <div className="rank-balance-labels" style={{ marginBottom: 0 }}>
              <span>0.00 · Zona significativa (&lt; 0.05)</span>
              <span>1.00 · Sin diferencia</span>
            </div>
          </div>

          <span className="kicker">Diferencia pareada por participante (Nota Calma − Nota Ruido)</span>
          {diffs.length > 0 ? (
            <svg viewBox="0 0 560 198" width="100%" style={{ maxHeight: 205 }} role="img" aria-label="Diferencia de nota por participante">
              <line x1="20" y1={baseY} x2="540" y2={baseY} stroke="#8c857c" strokeWidth="1.2" />
              {diffs.map((item, idx) => {
                const paso = 500 / Math.max(diffs.length, 1)
                const cx = 30 + paso * idx + paso / 2
                const ancho = Math.min(34, paso * 0.58)
                const h = Math.max(item.dif === 0 ? 2 : 6, (Math.abs(item.dif) / maxAbsDif) * maxH)
                const y = item.dif >= 0 ? baseY - h : baseY
                const color = item.dif > 0 ? '#1d1916' : item.dif < 0 ? '#9b856e' : '#c8c2b8'
                const txtY = item.dif >= 0 ? y - 6 : y + h + 13
                const labelDif = item.dif > 0 ? `+${item.dif}` : `${item.dif}`

                return (
                  <g key={`${item.etiqueta}-${idx}`}>
                    <rect x={cx - ancho / 2} y={y} width={ancho} height={h} fill={color} rx="1.5" />
                    <text
                      x={cx}
                      y={txtY}
                      textAnchor="middle"
                      fontSize="10.5"
                      fontWeight="600"
                      fontFamily="ui-monospace, Consolas, monospace"
                      fill="#4a443e"
                    >
                      {labelDif}
                    </text>
                    <text
                      x={cx}
                      y="190"
                      textAnchor="middle"
                      fontSize="10"
                      fontFamily="ui-monospace, Consolas, monospace"
                      fill="#6c665f"
                    >
                      {item.etiqueta.slice(0, 7)}
                    </text>
                  </g>
                )
              })}
            </svg>
          ) : (
            <p style={{ margin: 0, color: 'var(--muted)', fontSize: '0.88rem' }}>
              Sin sesiones completadas para mostrar diferencias individuales.
            </p>
          )}
        </div>
      </div>
    </div>
  )
}

export default function AdminPage() {
  const { user, perfil } = useAuth()

  const [seccion, setSeccion] = useState('estadistica') // estadistica | sesiones | usuarios
  const [menuAbierto, setMenuAbierto] = useState(false)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')

  const [resultados, setResultados] = useState([])
  const [perfiles, setPerfiles] = useState([])
  const [sesionesRaw, setSesionesRaw] = useState([])
  const [textosMap, setTextosMap] = useState({})
  const [exportandoExcel, setExportandoExcel] = useState(false)
  const [aplicarLimpieza, setAplicarLimpieza] = useState(true)

  // Filtros de Registro de sesiones
  const [busquedaSesion, setBusquedaSesion] = useState('')
  const [filtroCarrera, setFiltroCarrera] = useState('todas')
  const [filtroOrden, setFiltroOrden] = useState('todos')
  const [filtroPistaRuido, setFiltroPistaRuido] = useState('todos')
  const [filtroAudifono, setFiltroAudifono] = useState('todos')
  const [filtroCamara, setFiltroCamara] = useState('todas')
  const [filtroCalidad, setFiltroCalidad] = useState('todas')
  const [paginaSesiones, setPaginaSesiones] = useState(1)

  // Filtros de Gestión de usuarios
  const [busquedaUsuario, setBusquedaUsuario] = useState('')
  const [filtroRol, setFiltroRol] = useState('todos')
  const [filtroEstadoPrueba, setFiltroEstadoPrueba] = useState('todos')
  const [paginaUsuarios, setPaginaUsuarios] = useState(1)

  const cargarDatosAdmin = useCallback(async () => {
    setCargando(true)
    setError('')
    try {
      const [resQ, perfQ, sesQ, txtQ] = await Promise.all([
        supabase.from('resultados').select('*').order('creada_en', { ascending: false }),
        supabase
          .from('perfiles')
          .select('id, nombre, email, carrera, semestre, rol, creado_en')
          .order('creado_en', { ascending: false }),
        supabase
          .from('sesiones')
          .select('id, usuario_id, tipo_audifono, etapa, completada, creada_en')
          .order('creada_en', { ascending: false }),
        supabase.from('textos').select('id, titulo')
      ])

      if (resQ.error) throw resQ.error
      if (perfQ.error) throw perfQ.error
      if (sesQ.error) throw sesQ.error

      const mapaTxt = {}
      for (const t of txtQ.data || []) {
        mapaTxt[t.id] = t.titulo
      }

      setResultados(resQ.data || [])
      setPerfiles(perfQ.data || [])
      setSesionesRaw(sesQ.data || [])
      setTextosMap(mapaTxt)
    } catch (err) {
      setError(err.message || 'No se pudieron consultar los datos administrativos.')
    } finally {
      setCargando(false)
    }
  }, [])

  useEffect(() => {
    cargarDatosAdmin()
    const onRefresh = () => cargarDatosAdmin()
    const onToggleMenu = () => setMenuAbierto((v) => !v)
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setMenuAbierto(false)
    }
    window.addEventListener('admin-refresh', onRefresh)
    window.addEventListener('admin-toggle-menu', onToggleMenu)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('admin-refresh', onRefresh)
      window.removeEventListener('admin-toggle-menu', onToggleMenu)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [cargarDatosAdmin])

  const auditoria = useMemo(
    () => auditarResultados(resultados, sesionesRaw),
    [resultados, sesionesRaw]
  )

  const resultadosAnalisis = useMemo(
    () => (aplicarLimpieza ? auditoria.validos : auditoria.evaluados),
    [aplicarLimpieza, auditoria]
  )

  const resumen = useMemo(() => calcularResumenEstadistico(resultadosAnalisis), [resultadosAnalisis])

  const codigosParticipanteMap = useMemo(() => {
    const participantes = perfiles
      .filter((p) => p.rol !== 'admin')
      .slice()
      .sort((a, b) => {
        const ta = new Date(a.creado_en || 0).getTime()
        const tb = new Date(b.creado_en || 0).getTime()
        if (ta !== tb) return ta - tb
        return String(a.id).localeCompare(String(b.id))
      })

    const mapa = {}
    let idx = 1
    for (const p of participantes) {
      mapa[p.id] = `P${String(idx).padStart(3, '0')}`
      idx += 1
    }
    for (const s of sesionesRaw) {
      if (s.usuario_id && !mapa[s.usuario_id]) {
        mapa[s.usuario_id] = `P${String(idx).padStart(3, '0')}`
        idx += 1
      }
    }
    return mapa
  }, [perfiles, sesionesRaw])

  const sesionUsuarioMap = useMemo(
    () => Object.fromEntries(sesionesRaw.map((s) => [s.id, s.usuario_id])),
    [sesionesRaw]
  )

  const carrerasUnicas = useMemo(() => {
    const setC = new Set()
    for (const r of resultados) {
      if (r.carrera) setC.add(r.carrera)
    }
    return Array.from(setC).sort()
  }, [resultados])

  const validacionBusquedaSesion = useMemo(
    () => validarBusquedaSesion(busquedaSesion),
    [busquedaSesion]
  )

  const carrerasValidasSet = useMemo(() => new Set(['todas', ...carrerasUnicas]), [carrerasUnicas])

  const sesionesFiltradas = useMemo(() => {
    if (!validacionBusquedaSesion.valido) return []
    const q = validacionBusquedaSesion.normalizado
    return auditoria.evaluados.filter((s) => {
      if (
        q &&
        !normalizarTextoBusqueda(s.nombre).includes(q) &&
        !normalizarTextoBusqueda(s.carrera).includes(q)
      ) {
        return false
      }
      if (filtroCarrera !== 'todas' && s.carrera !== filtroCarrera) return false
      if (filtroOrden !== 'todos' && s.orden !== filtroOrden) return false
      if (filtroPistaRuido !== 'todos' && (s.pista_ruido || 'ruido') !== filtroPistaRuido) return false
      if (filtroAudifono !== 'todos' && s.tipo_audifono !== filtroAudifono) return false
      if (filtroCamara === 'activa' && !(s.camara_activa_calma || s.camara_activa_ruido)) return false
      if (filtroCamara === 'sin_camara' && (s.camara_activa_calma || s.camara_activa_ruido)) return false
      if (filtroCalidad === 'validas' && !s.limpieza?.valida) return false
      if (filtroCalidad === 'excluidas' && s.limpieza?.valida) return false
      return true
    })
  }, [
    auditoria.evaluados,
    validacionBusquedaSesion,
    filtroCarrera,
    filtroOrden,
    filtroPistaRuido,
    filtroAudifono,
    filtroCamara,
    filtroCalidad
  ])

  useEffect(() => {
    setPaginaSesiones(1)
  }, [busquedaSesion, filtroCarrera, filtroOrden, filtroPistaRuido, filtroAudifono, filtroCamara, filtroCalidad])

  const usuariosEnriquecidos = useMemo(() => {
    const sesionesPorUsuario = {}
    for (const s of sesionesRaw) {
      if (!sesionesPorUsuario[s.usuario_id]) sesionesPorUsuario[s.usuario_id] = []
      sesionesPorUsuario[s.usuario_id].push(s)
    }

    return perfiles.map((p) => {
      const lista = sesionesPorUsuario[p.id] || []
      let estadoPrueba = 'Pendiente'
      if (p.rol === 'admin') {
        estadoPrueba = 'N/A'
      } else if (lista.some((s) => s.completada)) {
        estadoPrueba = 'Completada'
      } else if (lista.length > 0) {
        estadoPrueba = 'En curso'
      }
      return {
        ...p,
        codigoParticipante: codigosParticipanteMap[p.id] || '—',
        estadoPrueba,
        totalSesiones: lista.length,
        completadas: lista.filter((s) => s.completada).length
      }
    })
  }, [perfiles, sesionesRaw, codigosParticipanteMap])

  const validacionBusquedaUsuario = useMemo(
    () => validarBusquedaUsuario(busquedaUsuario),
    [busquedaUsuario]
  )

  const usuariosFiltrados = useMemo(() => {
    if (!validacionBusquedaUsuario.valido) return []
    const q = validacionBusquedaUsuario.normalizado
    return usuariosEnriquecidos.filter((u) => {
      if (
        q &&
        !normalizarTextoBusqueda(u.nombre).includes(q) &&
        !normalizarTextoBusqueda(u.email).includes(q)
      ) {
        return false
      }
      if (filtroRol !== 'todos' && u.rol !== filtroRol) return false
      if (filtroEstadoPrueba !== 'todos' && u.estadoPrueba !== filtroEstadoPrueba) return false
      return true
    })
  }, [usuariosEnriquecidos, validacionBusquedaUsuario, filtroRol, filtroEstadoPrueba])

  useEffect(() => {
    setPaginaUsuarios(1)
  }, [busquedaUsuario, filtroRol, filtroEstadoPrueba])

  function seleccionarSeccion(nueva) {
    setSeccion(nueva)
    setMenuAbierto(false)
  }

  async function manejarExportacionExcel() {
    if (exportandoExcel) return
    setExportandoExcel(true)
    setError('')
    try {
      const [escQ, respQ] = await Promise.all([
        supabase.from('escenarios').select('*').order('posicion', { ascending: true }),
        supabase
          .from('respuestas')
          .select('id, escenario_id, orden, opcion_elegida, es_correcta, tiempo_ms')
          .order('orden', { ascending: true })
      ])
      if (escQ.error) throw escQ.error
      if (respQ.error) throw respQ.error

      const escenariosData = escQ.data || []
      const respuestasData = respQ.data || []

      const sesionesMap = Object.fromEntries(sesionesRaw.map((s) => [s.id, s]))
      const resultadosAnon = auditoria.evaluados.map((r) => {
        const uid = sesionUsuarioMap[r.sesion_id]
        return {
          ...r,
          usuario_id: uid,
          codigo_participante: codigosParticipanteMap[uid] || 'P000'
        }
      })
      const escenariosEnriq = escenariosData.map((e) => {
        const ses = sesionesMap[e.sesion_id] || {}
        return {
          ...e,
          usuario_id: ses.usuario_id,
          codigo_participante: codigosParticipanteMap[ses.usuario_id] || 'P000',
          etapa_sesion: ses.etapa
        }
      })
      const escMap = Object.fromEntries(escenariosEnriq.map((e) => [e.id, e]))
      const respuestasEnriq = respuestasData.map((r) => {
        const esc = escMap[r.escenario_id] || {}
        return {
          ...r,
          sesion_id: esc.sesion_id || '',
          usuario_id: esc.usuario_id,
          codigo_participante: esc.codigo_participante || 'P000',
          tipo_escenario: esc.tipo || '',
          titulo_texto: textosMap[esc.texto_id] || ''
        }
      })

      await descargarExcelResultados({
        resumen,
        resultados: resultadosAnon,
        escenarios: escenariosEnriq,
        respuestas: respuestasEnriq,
        codigosMap: codigosParticipanteMap,
        textosMap,
        auditoria,
        aplicarLimpieza
      })
    } catch (err) {
      setError(err.message || 'No se pudo generar el archivo Excel.')
    } finally {
      setExportandoExcel(false)
    }
  }

  const difNota =
    resumen.nota.mediaCalma !== null && resumen.nota.mediaRuido !== null
      ? (resumen.nota.mediaRuido - resumen.nota.mediaCalma).toFixed(1)
      : null
  const difAtencion =
    resumen.atencion.mediaCalma !== null && resumen.atencion.mediaRuido !== null
      ? (resumen.atencion.mediaRuido - resumen.atencion.mediaCalma).toFixed(1)
      : null
  const pctDifLectura =
    resumen.lecturaSeg.mediaCalma && resumen.lecturaSeg.mediaRuido
      ? Math.round(
          ((resumen.lecturaSeg.mediaRuido - resumen.lecturaSeg.mediaCalma) /
            resumen.lecturaSeg.mediaCalma) *
            100
        )
      : null
  const pctDifResp =
    resumen.respuestaSeg.mediaCalma && resumen.respuestaSeg.mediaRuido
      ? Math.round(
          ((resumen.respuestaSeg.mediaRuido - resumen.respuestaSeg.mediaCalma) /
            resumen.respuestaSeg.mediaCalma) *
            100
        )
      : null

  const sesionesPaginadas = sesionesFiltradas.slice(
    (paginaSesiones - 1) * TAM_PAGINA,
    paginaSesiones * TAM_PAGINA
  )
  const usuariosPaginados = usuariosFiltrados.slice(
    (paginaUsuarios - 1) * TAM_PAGINA,
    paginaUsuarios * TAM_PAGINA
  )

  return (
    <div className="admin-layout">
      {/* MENÚ HAMBURGUESA DESPLEGABLE */}
      {menuAbierto && (
        <>
          <div className="admin-drawer-backdrop" onClick={() => setMenuAbierto(false)} />
          <aside className="admin-drawer" role="dialog" aria-label="Menú del panel administrador">
            <div>
              <div className="admin-drawer-head">
                <div>
                  <span className="kicker" style={{ marginBottom: 2 }}>Administración</span>
                  <strong style={{ fontSize: '1.02rem' }}>Panel de control</strong>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setMenuAbierto(false)}
                  aria-label="Cerrar menú"
                >
                  ✕
                </button>
              </div>

              <div className="admin-nav-list">
                <button
                  type="button"
                  className={`admin-nav-btn ${seccion === 'estadistica' ? 'active' : ''}`}
                  onClick={() => seleccionarSeccion('estadistica')}
                >
                  <span>▣</span>
                  <span>Análisis estadístico</span>
                </button>

                <button
                  type="button"
                  className={`admin-nav-btn ${seccion === 'sesiones' ? 'active' : ''}`}
                  onClick={() => seleccionarSeccion('sesiones')}
                >
                  <span>▤</span>
                  <span>Registro de sesiones</span>
                </button>

                <button
                  type="button"
                  className={`admin-nav-btn ${seccion === 'usuarios' ? 'active' : ''}`}
                  onClick={() => seleccionarSeccion('usuarios')}
                >
                  <span>▥</span>
                  <span>Gestión de usuarios</span>
                </button>
              </div>
            </div>

            <div className="admin-account-foot">
              <span className="kicker" style={{ marginBottom: 2 }}>Cuenta activa</span>
              <strong>{perfil?.email || user?.email}</strong>
            </div>
          </aside>
        </>
      )}

      {/* CONTENIDO PRINCIPAL A ANCHO COMPLETO DE PC */}
      <section className="admin-main">
        {error && <div className="alert alert-err">{error}</div>}

        {cargando ? (
          <div className="card">
            <p style={{ margin: 0, color: 'var(--muted)' }}>
              Consultando datos globales y ejecutando pruebas estadísticas...
            </p>
          </div>
        ) : seccion === 'estadistica' ? (
          <>
            <div className="admin-top-row">
              <div>
                <span className="kicker">Panel de administrador · Estadística inferencial y exportación</span>
                <h1 style={{ marginBottom: 0 }}>Análisis comparativo: Calma vs. Ruido Urbano</h1>
              </div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={manejarExportacionExcel}
                disabled={exportandoExcel}
              >
                {exportandoExcel ? 'Generando Excel...' : 'Exportar Excel (.xlsx · 4 hojas)'}
              </button>
            </div>

            {/* PANEL DE PROTOCOLO DE LIMPIEZA DE DATOS */}
            <div className="cleaning-banner" role="region" aria-label="Protocolo de limpieza de datos">
              <div className="cleaning-banner-main">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <span className="kicker" style={{ marginBottom: 0 }}>
                    Limpieza de datos atípicos (sin borrar BD)
                  </span>
                  <span className={`badge ${aplicarLimpieza ? 'badge-ok' : 'badge-warn'}`}>
                    {auditoria.conteo.validas} válidas / {auditoria.conteo.completadas} completadas
                  </span>
                </div>
                <div className="cleaning-pills">
                  <span className="cleaning-pill">
                    Incompletas: <strong>{auditoria.conteo.incompletas}</strong>
                  </span>
                  <span className="cleaning-pill">
                    Lectura &lt; 15 s: <strong>{auditoria.conteo.lecturaRapida}</strong>
                  </span>
                  <span className="cleaning-pill">
                    &ge; 2 resp. &lt; 1 s: <strong>{auditoria.conteo.respuestasImpulsivas}</strong>
                  </span>
                  <span className="cleaning-pill">
                    Pesta&ntilde;as &gt; 2: <strong>{auditoria.conteo.cambiosPestana}</strong>
                  </span>
                </div>
              </div>
              <div className="cleaning-toggle" role="group" aria-label="Modo de muestra estadística">
                <button
                  type="button"
                  className={`page-num-btn ${aplicarLimpieza ? 'active' : ''}`}
                  onClick={() => setAplicarLimpieza(true)}
                >
                  Con limpieza ({auditoria.conteo.validas})
                </button>
                <button
                  type="button"
                  className={`page-num-btn ${!aplicarLimpieza ? 'active' : ''}`}
                  onClick={() => setAplicarLimpieza(false)}
                >
                  Datos brutos ({auditoria.conteo.completadas})
                </button>
              </div>
            </div>

            {/* 5 INDICADORES KPI */}
            <div className="kpi-strip-5">
              <div className="kpi-cell">
                <span className="kicker" style={{ marginBottom: 2 }}>Participantes</span>
                <div className="kpi-val">{resumen.n}</div>
                <div className="kpi-sub">
                  {aplicarLimpieza
                    ? `${auditoria.conteo.excluidas} excl. calidad · ${resumen.camarasActivas}/${resumen.n} cám.`
                    : `datos brutos · ${resumen.camarasActivas}/${resumen.n} cámara activa`}
                </div>
              </div>

              <div className="kpi-cell">
                <span className="kicker" style={{ marginBottom: 2 }}>Aciertos (Nota /10)</span>
                <div className="kpi-val">
                  {fmtN(resumen.nota.mediaCalma, 1)} vs {fmtN(resumen.nota.mediaRuido, 1)}
                </div>
                <div className="kpi-sub">
                  {difNota !== null ? `Diferencia: ${difNota} pts en ruido` : 'Sin datos suficientes'}
                </div>
              </div>

              <div className="kpi-cell">
                <span className="kicker" style={{ marginBottom: 2 }}>Atención visual</span>
                <div className="kpi-val">
                  {fmtN(resumen.atencion.mediaCalma, 1, ' %')} vs {fmtN(resumen.atencion.mediaRuido, 1, ' %')}
                </div>
                <div className="kpi-sub">
                  {difAtencion !== null ? `Diferencia: ${difAtencion} % en ruido` : 'Sin sesiones con cámara'}
                </div>
              </div>

              <div className="kpi-cell">
                <span className="kicker" style={{ marginBottom: 2 }}>Tiempos (Lect. / Resp.)</span>
                <div className="kpi-val" style={{ fontSize: '1.26rem' }}>
                  {fmtN(resumen.lecturaSeg.mediaCalma, 0)}s/{fmtN(resumen.respuestaSeg.mediaCalma, 1)}s vs{' '}
                  {fmtN(resumen.lecturaSeg.mediaRuido, 0)}s/{fmtN(resumen.respuestaSeg.mediaRuido, 1)}s
                </div>
                <div className="kpi-sub">
                  {pctDifLectura !== null && pctDifResp !== null
                    ? `${pctDifLectura >= 0 ? '+' : ''}${pctDifLectura}% lectura · ${pctDifResp >= 0 ? '+' : ''}${pctDifResp}% por preg.`
                    : 'Tiempos medios por condición'}
                </div>
              </div>

              <div className="kpi-cell">
                <span className="kicker" style={{ marginBottom: 2 }}>Picos ↔ Distracciones</span>
                <div className="kpi-val">
                  {resumen.picos.pctEnPico !== null ? `${resumen.picos.pctEnPico.toFixed(1)} %` : '0 %'}
                </div>
                <div className="kpi-sub">
                  {resumen.picos.totalDistraccionesEnPico} / {resumen.picos.totalDistraccionesRuido} en ventana de 3 s
                </div>
              </div>
            </div>

            {/* GRÁFICA SVG + INDICADORES COMPLEMENTARIOS */}
            <div className="admin-analytics-grid">
              <div className="analytics-panel">
                <div className="panel-head-row">
                  <span className="kicker" style={{ marginBottom: 0 }}>Comparativa general</span>
                  <div className="legend-inline">
                    <span>
                      <span className="legend-dot" style={{ background: '#1d1916' }} />
                      Calma
                    </span>
                    <span>
                      <span className="legend-dot" style={{ background: '#9b856e' }} />
                      Ruido Urbano
                    </span>
                  </div>
                </div>

                {resumen.n > 0 ? (
                  <div className="analytics-chart-wrap">
                    <GraficaComparativaSVG resumen={resumen} />
                  </div>
                ) : (
                  <p style={{ color: 'var(--muted)', fontSize: '0.95rem' }}>
                    Aún no hay sesiones completadas para graficar.
                  </p>
                )}
              </div>

              <div className="analytics-panel">
                <div className="panel-head-row">
                  <span className="kicker" style={{ marginBottom: 0 }}>Resumen complementario</span>
                </div>

                <table className="stats-table">
                  <tbody>
                    <tr>
                      <td>t-test pareado (Nota Calma vs. Ruido)</td>
                      <td>
                        {resumen.pruebas.tTestNota.t !== null && Number.isFinite(resumen.pruebas.tTestNota.t)
                          ? `t(${resumen.pruebas.tTestNota.gl}) = ${resumen.pruebas.tTestNota.t.toFixed(2)} · p = ${fmtP(resumen.pruebas.tTestNota.p)}${resumen.pruebas.tTestNota.dCohen !== null ? ` · d = ${resumen.pruebas.tTestNota.dCohen.toFixed(2)} (${resumen.pruebas.tTestNota.magnitudEfecto})` : ''}`
                          : 'Datos insuficientes'}
                      </td>
                    </tr>
                    <tr>
                      <td>Mediana de nota (Calma vs. Ruido)</td>
                      <td>
                        {fmtN(resumen.nota.medianaCalma, 1)} vs {fmtN(resumen.nota.medianaRuido, 1)} / 10
                      </td>
                    </tr>
                    <tr>
                      <td>Desviación estándar de nota</td>
                      <td>
                        ±{fmtN(resumen.nota.sdCalma, 2)} vs ±{fmtN(resumen.nota.sdRuido, 2)}
                      </td>
                    </tr>
                    <tr>
                      <td>Cruce picos ↔ distracciones (3 s)</td>
                      <td>
                        {resumen.picos.pctEnPico !== null
                          ? `${resumen.picos.totalDistraccionesEnPico} / ${resumen.picos.totalDistraccionesRuido} (${resumen.picos.pctEnPico.toFixed(1)} %)`
                          : '0 distracciones'}
                      </td>
                    </tr>
                    <tr>
                      <td>Total picos FFT detectados en ruido</td>
                      <td>{resumen.picos.totalPicosRuido} picos</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            <BloqueWilcoxonExplicativo resumen={resumen} />
          </>
        ) : seccion === 'sesiones' ? (
          <>
            <div className="admin-top-row">
              <div>
                <span className="kicker">Panel de administrador · Registro de participantes</span>
                <h1 style={{ marginBottom: 0 }}>Registro de sesiones</h1>
              </div>
              <span className="badge">
                {auditoria.conteo.validas} válidas · {resultados.length} completadas
              </span>
            </div>

            <div className="filter-bar">
              <div className="filter-search-box">
                <div className="filter-search-row">
                  <input
                    type="text"
                    value={busquedaSesion}
                    onChange={(e) => setBusquedaSesion(e.target.value)}
                    placeholder="Buscar alumno o departamento..."
                    maxLength={60}
                    aria-label="Buscar alumno o departamento"
                    aria-invalid={!validacionBusquedaSesion.valido}
                    className={!validacionBusquedaSesion.valido ? 'input-invalid' : ''}
                  />
                  {busquedaSesion && (
                    <button
                      type="button"
                      className="btn btn-outline btn-sm btn-clear-filter"
                      onClick={() => setBusquedaSesion('')}
                    >
                      Limpiar
                    </button>
                  )}
                </div>
                {!validacionBusquedaSesion.valido && (
                  <span className="field-error" role="alert">
                    {validacionBusquedaSesion.error}
                  </span>
                )}
              </div>
              <select
                value={filtroCarrera}
                onChange={(e) => {
                  const val = e.target.value
                  if (carrerasValidasSet.has(val)) setFiltroCarrera(val)
                }}
              >
                <option value="todas">Departamento: Todos</option>
                {carrerasUnicas.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <select
                value={filtroOrden}
                onChange={(e) => {
                  const val = e.target.value
                  if (FILTROS_ORDEN_VALIDOS.has(val)) setFiltroOrden(val)
                }}
              >
                <option value="todos">Orden: Todos</option>
                <option value="ruido_primero">Ruido primero</option>
                <option value="calma_primero">Calma primero</option>
              </select>
              <select
                value={filtroPistaRuido}
                onChange={(e) => {
                  const val = e.target.value
                  if (FILTROS_PISTA_RUIDO_VALIDOS.has(val)) setFiltroPistaRuido(val)
                }}
              >
                <option value="todos">Ruido: Todos</option>
                <option value="ruido">Tráfico</option>
                <option value="ruido2">Gente hablando</option>
              </select>
              <select
                value={filtroAudifono}
                onChange={(e) => {
                  const val = e.target.value
                  if (FILTROS_AUDIFONO_VALIDOS.has(val)) setFiltroAudifono(val)
                }}
              >
                <option value="todos">Audífono: Todos</option>
                <option value="diadema">Diadema (Over-ear)</option>
                <option value="boton">Botón (In-ear)</option>
              </select>
              <select
                value={filtroCamara}
                onChange={(e) => {
                  const val = e.target.value
                  if (FILTROS_CAMARA_VALIDOS.has(val)) setFiltroCamara(val)
                }}
              >
                <option value="todas">Cámara: Todas</option>
                <option value="activa">Cámara: Activa</option>
                <option value="sin_camara">Cámara: Sin cámara</option>
              </select>
              <select
                value={filtroCalidad}
                onChange={(e) => {
                  const val = e.target.value
                  if (FILTROS_CALIDAD_VALIDOS.has(val)) setFiltroCalidad(val)
                }}
              >
                <option value="todas">Calidad: Todas</option>
                <option value="validas">Calidad: Válidas</option>
                <option value="excluidas">Calidad: Excluidas</option>
              </select>
            </div>

            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Participante</th>
                    <th>Orden y estímulos</th>
                    <th>Audífono</th>
                    <th>Nota (C / R)</th>
                    <th>Tiempos (C → R)</th>
                    <th>Atención (C / R)</th>
                    <th>Picos · Distr. (Pico)</th>
                    <th>Calidad</th>
                  </tr>
                </thead>
                <tbody>
                  {sesionesPaginadas.length === 0 ? (
                    <tr>
                      <td colSpan={8} style={{ textAlign: 'center', color: 'var(--muted)', padding: 28 }}>
                        No se encontraron sesiones con los filtros seleccionados.
                      </td>
                    </tr>
                  ) : (
                    sesionesPaginadas.map((s) => {
                      const cod = codigosParticipanteMap[sesionUsuarioMap[s.sesion_id]]
                      const cal = s.limpieza
                      return (
                      <tr key={s.sesion_id}>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            {cod && <span className="badge">{cod}</span>}
                            <strong>{s.nombre}</strong>
                          </div>
                          {(s.carrera || s.semestre) && (
                            <div style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>
                              {s.carrera || 'Sin departamento'}
                              {s.semestre ? ` · ${s.semestre}° sem.` : ''}
                            </div>
                          )}
                        </td>
                        <td className="mono-cell">
                          <div>{s.orden === 'ruido_primero' ? 'Ruido primero' : 'Calma primero'}</div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--muted)', marginTop: 3, lineHeight: 1.35 }}>
                            <div>
                              C: {obtenerEtiquetaCortaPista(s.pista_calma, 'calma')} ·{' '}
                              {textosMap[s.texto_calma] ? `T${s.texto_calma} (${textosMap[s.texto_calma]})` : `Texto ${s.texto_calma}`}
                            </div>
                            <div>
                              R: {obtenerEtiquetaCortaPista(s.pista_ruido, 'ruido')} ·{' '}
                              {textosMap[s.texto_ruido] ? `T${s.texto_ruido} (${textosMap[s.texto_ruido]})` : `Texto ${s.texto_ruido}`}
                            </div>
                          </div>
                        </td>
                        <td className="mono-cell">{s.tipo_audifono === 'diadema' ? 'Over-ear' : 'In-ear'}</td>
                        <td className="mono-cell" style={{ fontWeight: 700 }}>
                          {s.aciertos_calma}/10 · {s.aciertos_ruido}/10
                        </td>
                        <td className="mono-cell">
                          {s.lectura_calma_ms !== null ? `${Math.round(s.lectura_calma_ms / 1000)}s` : '—'}→
                          {s.lectura_ruido_ms !== null ? `${Math.round(s.lectura_ruido_ms / 1000)}s` : '—'} ·{' '}
                          {s.respuesta_media_calma_ms !== null ? `${(s.respuesta_media_calma_ms / 1000).toFixed(1)}s` : '—'}→
                          {s.respuesta_media_ruido_ms !== null ? `${(s.respuesta_media_ruido_ms / 1000).toFixed(1)}s` : '—'}
                        </td>
                        <td className="mono-cell">
                          {s.porcentaje_atencion_calma !== null ? `${Number(s.porcentaje_atencion_calma).toFixed(1)} %` : '—'} →{' '}
                          {s.porcentaje_atencion_ruido !== null ? `${Number(s.porcentaje_atencion_ruido).toFixed(1)} %` : '—'}
                        </td>
                        <td className="mono-cell">
                          {s.picos_ruido ?? 0} picos · {s.distracciones_ruido ?? 0} distr. ({s.distracciones_en_pico_ruido ?? 0} pico)
                        </td>
                        <td>
                          <span className={`badge ${cal?.valida ? 'badge-ok' : 'badge-warn'}`}>
                            {cal?.valida ? 'Válida' : 'Excluida'}
                          </span>
                          {(!cal?.valida || cal?.tieneAdvertenciaItem) && (
                            <div style={{ fontSize: '0.76rem', color: 'var(--muted)', marginTop: 4, lineHeight: 1.3 }}>
                              {cal.resumenMotivo}
                            </div>
                          )}
                        </td>
                      </tr>
                      )
                    })
                  )}
                </tbody>
              </table>
            </div>

            <ControlesPaginacion
              pagina={paginaSesiones}
              totalItems={sesionesFiltradas.length}
              tamPagina={TAM_PAGINA}
              onChange={setPaginaSesiones}
            />
          </>
        ) : (
          <>
            <div className="admin-top-row">
              <div>
                <span className="kicker">Panel de administrador · Cuentas y roles</span>
                <h1 style={{ marginBottom: 0 }}>Gestión de usuarios</h1>
              </div>
              <span className="badge">{perfiles.length} usuarios registrados</span>
            </div>

            <div className="filter-bar">
              <div className="filter-search-box">
                <div className="filter-search-row">
                  <input
                    type="text"
                    value={busquedaUsuario}
                    onChange={(e) => setBusquedaUsuario(e.target.value)}
                    placeholder="Buscar por nombre o correo..."
                    maxLength={80}
                    aria-label="Buscar usuario por nombre o correo"
                    aria-invalid={!validacionBusquedaUsuario.valido}
                    className={!validacionBusquedaUsuario.valido ? 'input-invalid' : ''}
                  />
                  {busquedaUsuario && (
                    <button
                      type="button"
                      className="btn btn-outline btn-sm btn-clear-filter"
                      onClick={() => setBusquedaUsuario('')}
                    >
                      Limpiar
                    </button>
                  )}
                </div>
                {!validacionBusquedaUsuario.valido && (
                  <span className="field-error" role="alert">
                    {validacionBusquedaUsuario.error}
                  </span>
                )}
              </div>
              <select
                value={filtroRol}
                onChange={(e) => {
                  const val = e.target.value
                  if (FILTROS_ROL_VALIDOS.has(val)) setFiltroRol(val)
                }}
              >
                <option value="todos">Rol: Todos</option>
                <option value="estudiante">Estudiante</option>
                <option value="admin">Admin</option>
              </select>
              <select
                value={filtroEstadoPrueba}
                onChange={(e) => {
                  const val = e.target.value
                  if (FILTROS_ESTADO_VALIDOS.has(val)) setFiltroEstadoPrueba(val)
                }}
              >
                <option value="todos">Estado: Todos</option>
                <option value="Completada">Completada</option>
                <option value="En curso">En curso</option>
                <option value="Pendiente">Pendiente</option>
              </select>
            </div>

            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Nombre</th>
                    <th>Correo</th>
                    <th>Departamento / Semestre</th>
                    <th>Rol</th>
                    <th>Estado prueba</th>
                    <th>Sesiones</th>
                  </tr>
                </thead>
                <tbody>
                  {usuariosPaginados.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', color: 'var(--muted)', padding: 28 }}>
                        No se encontraron cuentas con los filtros seleccionados.
                      </td>
                    </tr>
                  ) : (
                    usuariosPaginados.map((u) => (
                      <tr key={u.id}>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            {u.rol !== 'admin' && <span className="badge">{u.codigoParticipante}</span>}
                            <strong>{u.nombre}</strong>
                          </div>
                        </td>
                        <td className="mono-cell">{u.email || '—'}</td>
                        <td>
                          {u.rol === 'admin'
                            ? 'Administración · —'
                            : `${u.carrera || 'Sin completar'}${u.semestre ? ` · ${u.semestre}° sem.` : ''}`}
                        </td>
                        <td>
                          <span className={`badge ${u.rol === 'admin' ? 'badge-dark' : ''}`}>
                            {u.rol}
                          </span>
                        </td>
                        <td>
                          <span
                            className={`badge ${
                              u.estadoPrueba === 'Completada'
                                ? 'badge-ok'
                                : u.estadoPrueba === 'En curso'
                                  ? 'badge-warn'
                                  : ''
                            }`}
                          >
                            {u.estadoPrueba}
                          </span>
                        </td>
                        <td className="mono-cell">
                          {u.rol === 'admin' ? '—' : `${u.completadas}/${u.totalSesiones} completadas`}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <ControlesPaginacion
              pagina={paginaUsuarios}
              totalItems={usuariosFiltrados.length}
              tamPagina={TAM_PAGINA}
              onChange={setPaginaUsuarios}
            />
          </>
        )}
      </section>
    </div>
  )
}
