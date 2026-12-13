import {
  MAX_CAMBIOS_PESTANA_ESCENARIO,
  MAX_RESPUESTAS_RAPIDAS_SESION,
  UMBRAL_LECTURA_MIN_MS,
  UMBRAL_RESPUESTA_MIN_MS,
  auditarResultados,
  esRespuestaImpulsiva,
  evaluarCalidadEscenario,
  evaluarCalidadSesion
} from './limpiezaDatos.js'
import { obtenerEtiquetaPista } from './audioEngine.js'

const REGEX_FORMULA_EXCEL = /^[=+\-@\t\r]/

/**
 * Neutraliza Spreadsheet / CSV Formula Injection prefijando comilla simple si el texto inicia con =, +, -, @.
 */
export function sanitizarTextoExcel(valor) {
  if (valor === null || valor === undefined) return ''
  if (typeof valor === 'number') return Number.isFinite(valor) ? valor : ''
  const texto = String(valor).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
  const recortado = texto.trimStart()
  if (REGEX_FORMULA_EXCEL.test(texto) || REGEX_FORMULA_EXCEL.test(recortado)) {
    return `'${texto}`
  }
  return texto
}

function sanitizarFilasExcel(filas) {
  return filas.map((fila) => {
    const limpia = {}
    for (const [k, v] of Object.entries(fila)) {
      limpia[k] = typeof v === 'number' ? v : sanitizarTextoExcel(v)
    }
    return limpia
  })
}

function fmtNum(val, dec = 2) {
  if (val === null || val === undefined || !Number.isFinite(Number(val))) return ''
  return Number(Number(val).toFixed(dec))
}

function fmtP(p) {
  if (p === null || p === undefined || !Number.isFinite(p)) return 'N/D'
  if (p < 0.0001) return '< 0.0001'
  return Number(p.toFixed(4))
}

function ajustarAnchos(hoja, filasJson) {
  if (!filasJson || filasJson.length === 0) return
  const claves = Object.keys(filasJson[0])
  hoja['!cols'] = claves.map((k) => {
    let maxLen = k.length
    for (const f of filasJson) {
      const str = f[k] === null || f[k] === undefined ? '' : String(f[k])
      if (str.length > maxLen) maxLen = str.length
    }
    return { wch: Math.min(44, Math.max(12, maxLen + 3)) }
  })
}

function construirCodigosFallback(resultados = [], escenarios = [], respuestas = []) {
  const mapaPorSesion = {}
  let contador = 1
  const asignar = (sesionId) => {
    if (!sesionId) return 'P000'
    if (!mapaPorSesion[sesionId]) {
      mapaPorSesion[sesionId] = `P${String(contador).padStart(3, '0')}`
      contador += 1
    }
    return mapaPorSesion[sesionId]
  }
  for (const s of resultados) asignar(s.sesion_id)
  for (const e of escenarios) asignar(e.sesion_id)
  for (const r of respuestas) asignar(r.sesion_id)
  return mapaPorSesion
}

/**
 * Construye el libro Excel (.xlsx) de 4 hojas con los datos experimentales y estadísticos pseudonimizados.
 * Devuelve el objeto Workbook de SheetJS (útil también para verificación automatizada).
 */
export async function construirLibroExcel({
  resumen,
  resultados = [],
  escenarios = [],
  respuestas = [],
  codigosMap = {},
  textosMap = {},
  auditoria = null,
  aplicarLimpieza = true
}) {
  const XLSX = await import('xlsx')
  const wb = XLSX.utils.book_new()
  const codigosFallback = construirCodigosFallback(resultados, escenarios, respuestas)
  const auditoriaFinal = auditoria || auditarResultados(resultados, [])
  const calidadPorSesion = Object.fromEntries(
    auditoriaFinal.evaluados.map((item) => [item.sesion_id, item.limpieza])
  )
  const respuestasPorEscenario = {}
  for (const resp of respuestas) {
    if (!respuestasPorEscenario[resp.escenario_id]) {
      respuestasPorEscenario[resp.escenario_id] = []
    }
    respuestasPorEscenario[resp.escenario_id].push(resp)
  }

  const obtenerCodigo = (item) =>
    item?.codigo_participante ||
    (item?.usuario_id ? codigosMap[item.usuario_id] : '') ||
    (item?.sesion_id ? codigosFallback[item.sesion_id] : '') ||
    'P000'

  // ==================== HOJA 1: RESUMEN ESTADÍSTICO ====================
  const r = resumen
  const hoja1Datos = [
    {
      Indicador_o_Prueba: 'Sesiones completadas válidas (N)',
      Calma: r.n,
      Ruido_Urbano: r.n,
      Diferencia_o_Estadistico: `${r.camarasActivas}/${r.n} con cámara activa`,
      Valor_p: '',
      Conclusion_Alfa_0_05: r.n >= 5 ? 'Muestra apta para contraste pareado' : 'Muestra preliminar (se recomienda N >= 5)'
    },
    {
      Indicador_o_Prueba: 'Nota media (/10)',
      Calma: fmtNum(r.nota.mediaCalma, 2),
      Ruido_Urbano: fmtNum(r.nota.mediaRuido, 2),
      Diferencia_o_Estadistico:
        r.nota.mediaCalma !== null && r.nota.mediaRuido !== null
          ? fmtNum(r.nota.mediaRuido - r.nota.mediaCalma, 2)
          : '',
      Valor_p: '',
      Conclusion_Alfa_0_05: 'Descriptivo (aciertos sobre 10)'
    },
    {
      Indicador_o_Prueba: 'Desviación estándar Nota (/10)',
      Calma: fmtNum(r.nota.sdCalma, 2),
      Ruido_Urbano: fmtNum(r.nota.sdRuido, 2),
      Diferencia_o_Estadistico: '',
      Valor_p: '',
      Conclusion_Alfa_0_05: 'Dispersión muestral'
    },
    {
      Indicador_o_Prueba: 'Atención visual media ML (%)',
      Calma: fmtNum(r.atencion.mediaCalma, 2),
      Ruido_Urbano: fmtNum(r.atencion.mediaRuido, 2),
      Diferencia_o_Estadistico:
        r.atencion.mediaCalma !== null && r.atencion.mediaRuido !== null
          ? fmtNum(r.atencion.mediaRuido - r.atencion.mediaCalma, 2)
          : '',
      Valor_p: '',
      Conclusion_Alfa_0_05: 'MediaPipe + RandomForest local'
    },
    {
      Indicador_o_Prueba: 'Tiempo medio de lectura (s)',
      Calma: fmtNum(r.lecturaSeg.mediaCalma, 2),
      Ruido_Urbano: fmtNum(r.lecturaSeg.mediaRuido, 2),
      Diferencia_o_Estadistico:
        r.lecturaSeg.mediaCalma !== null && r.lecturaSeg.mediaRuido !== null
          ? fmtNum(r.lecturaSeg.mediaRuido - r.lecturaSeg.mediaCalma, 2)
          : '',
      Valor_p: '',
      Conclusion_Alfa_0_05: 'Tiempo total de lectura del texto'
    },
    {
      Indicador_o_Prueba: 'Tiempo medio de respuesta por ítem (s)',
      Calma: fmtNum(r.respuestaSeg.mediaCalma, 2),
      Ruido_Urbano: fmtNum(r.respuestaSeg.mediaRuido, 2),
      Diferencia_o_Estadistico:
        r.respuestaSeg.mediaCalma !== null && r.respuestaSeg.mediaRuido !== null
          ? fmtNum(r.respuestaSeg.mediaRuido - r.respuestaSeg.mediaCalma, 2)
          : '',
      Valor_p: '',
      Conclusion_Alfa_0_05: 'Promedio de las 10 preguntas'
    },
    {
      Indicador_o_Prueba: 'Wilcoxon pareado — Nota (Calma vs. Ruido)',
      Calma: fmtNum(r.nota.medianaCalma, 2),
      Ruido_Urbano: fmtNum(r.nota.medianaRuido, 2),
      Diferencia_o_Estadistico:
        r.pruebas.wilcoxonNota.w !== null
          ? `W = ${r.pruebas.wilcoxonNota.w}${r.pruebas.wilcoxonNota.rBiserial !== null ? ` · r_rb = ${fmtNum(r.pruebas.wilcoxonNota.rBiserial, 3)} (${r.pruebas.wilcoxonNota.magnitudEfecto})` : ''}`
          : 'N/D',
      Valor_p: fmtP(r.pruebas.wilcoxonNota.p),
      Conclusion_Alfa_0_05:
        r.pruebas.wilcoxonNota.p === null
          ? 'Datos insuficientes'
          : r.pruebas.wilcoxonNota.significativo
            ? 'Diferencia significativa (p < 0.05)'
            : 'Sin diferencia significativa (p >= 0.05)'
    },
    {
      Indicador_o_Prueba: 't-test pareado — Nota (Calma vs. Ruido)',
      Calma: fmtNum(r.nota.mediaCalma, 2),
      Ruido_Urbano: fmtNum(r.nota.mediaRuido, 2),
      Diferencia_o_Estadistico:
        r.pruebas.tTestNota.t !== null && Number.isFinite(r.pruebas.tTestNota.t)
          ? `t(${r.pruebas.tTestNota.gl}) = ${fmtNum(r.pruebas.tTestNota.t, 3)}${r.pruebas.tTestNota.dCohen !== null ? ` · d = ${fmtNum(r.pruebas.tTestNota.dCohen, 3)} (${r.pruebas.tTestNota.magnitudEfecto})` : ''}`
          : 'N/D',
      Valor_p: fmtP(r.pruebas.tTestNota.p),
      Conclusion_Alfa_0_05:
        r.pruebas.tTestNota.p === null
          ? 'Datos insuficientes'
          : r.pruebas.tTestNota.significativo
            ? 'Diferencia significativa (p < 0.05)'
            : 'Sin diferencia significativa (p >= 0.05)'
    },
    {
      Indicador_o_Prueba: 'Wilcoxon pareado — Atención visual ML (%)',
      Calma: fmtNum(r.atencion.mediaCalma, 2),
      Ruido_Urbano: fmtNum(r.atencion.mediaRuido, 2),
      Diferencia_o_Estadistico:
        r.pruebas.wilcoxonAtencion.w !== null
          ? `W = ${r.pruebas.wilcoxonAtencion.w}${r.pruebas.wilcoxonAtencion.rBiserial !== null ? ` · r_rb = ${fmtNum(r.pruebas.wilcoxonAtencion.rBiserial, 3)} (${r.pruebas.wilcoxonAtencion.magnitudEfecto})` : ''}`
          : 'N/D',
      Valor_p: fmtP(r.pruebas.wilcoxonAtencion.p),
      Conclusion_Alfa_0_05:
        r.pruebas.wilcoxonAtencion.p === null
          ? 'Datos insuficientes'
          : r.pruebas.wilcoxonAtencion.significativo
            ? 'Diferencia significativa (p < 0.05)'
            : 'Sin diferencia significativa (p >= 0.05)'
    },
    {
      Indicador_o_Prueba: 'Wilcoxon pareado — Tiempo respuesta (ms)',
      Calma: fmtNum(r.respuestaSeg.mediaCalma !== null ? r.respuestaSeg.mediaCalma * 1000 : null, 0),
      Ruido_Urbano: fmtNum(r.respuestaSeg.mediaRuido !== null ? r.respuestaSeg.mediaRuido * 1000 : null, 0),
      Diferencia_o_Estadistico:
        r.pruebas.wilcoxonTiempoResp.w !== null
          ? `W = ${r.pruebas.wilcoxonTiempoResp.w}${r.pruebas.wilcoxonTiempoResp.rBiserial !== null ? ` · r_rb = ${fmtNum(r.pruebas.wilcoxonTiempoResp.rBiserial, 3)} (${r.pruebas.wilcoxonTiempoResp.magnitudEfecto})` : ''}`
          : 'N/D',
      Valor_p: fmtP(r.pruebas.wilcoxonTiempoResp.p),
      Conclusion_Alfa_0_05:
        r.pruebas.wilcoxonTiempoResp.p === null
          ? 'Datos insuficientes'
          : r.pruebas.wilcoxonTiempoResp.significativo
            ? 'Diferencia significativa (p < 0.05)'
            : 'Sin diferencia significativa (p >= 0.05)'
    },
    {
      Indicador_o_Prueba: 'Cruce Picos FFT <-> Distracciones (ventana 3 s)',
      Calma: 0,
      Ruido_Urbano: `${r.picos.totalDistraccionesEnPico} / ${r.picos.totalDistraccionesRuido}`,
      Diferencia_o_Estadistico: r.picos.pctEnPico !== null ? `${fmtNum(r.picos.pctEnPico, 1)} %` : 'N/D',
      Valor_p: '',
      Conclusion_Alfa_0_05: `${r.picos.totalPicosRuido} picos acústicos registrados en ruido`
    },
    {
      Indicador_o_Prueba: 'Limpieza de datos — Modo aplicado en este resumen',
      Calma: aplicarLimpieza ? 'Muestra limpia (protocolo)' : 'Datos brutos (sin filtrar)',
      Ruido_Urbano: `${auditoriaFinal.conteo.validas} válidas / ${auditoriaFinal.conteo.completadas} completadas`,
      Diferencia_o_Estadistico: `${auditoriaFinal.conteo.excluidas} excluidas por calidad`,
      Valor_p: '',
      Conclusion_Alfa_0_05: `${auditoriaFinal.conteo.incompletas} sesiones incompletas omitidas en vista SQL`
    },
    {
      Indicador_o_Prueba: `Criterio: lectura irreal (< ${UMBRAL_LECTURA_MIN_MS / 1000} s)`,
      Calma: '',
      Ruido_Urbano: '',
      Diferencia_o_Estadistico: `${auditoriaFinal.conteo.lecturaRapida} sesiones`,
      Valor_p: '',
      Conclusion_Alfa_0_05: 'Excluye sesiones con tiempo_lectura_ms < 15 000 ms'
    },
    {
      Indicador_o_Prueba: `Criterio: respuestas al azar (>= ${MAX_RESPUESTAS_RAPIDAS_SESION + 1} ítems < ${UMBRAL_RESPUESTA_MIN_MS / 1000} s)`,
      Calma: '',
      Ruido_Urbano: '',
      Diferencia_o_Estadistico: `${auditoriaFinal.conteo.respuestasImpulsivas} sesiones`,
      Valor_p: '',
      Conclusion_Alfa_0_05: 'Marca ítems < 1000 ms; excluye si supera el máximo permitido'
    },
    {
      Indicador_o_Prueba: `Criterio: exceso de cambios de pestaña (> ${MAX_CAMBIOS_PESTANA_ESCENARIO})`,
      Calma: '',
      Ruido_Urbano: '',
      Diferencia_o_Estadistico: `${auditoriaFinal.conteo.cambiosPestana} sesiones`,
      Valor_p: '',
      Conclusion_Alfa_0_05: 'Basado en Mok et al. (2024): > 2 eventos blur por escenario'
    }
  ]
  const hoja1Limpia = sanitizarFilasExcel(hoja1Datos)
  const ws1 = XLSX.utils.json_to_sheet(hoja1Limpia)
  ajustarAnchos(ws1, hoja1Limpia)
  XLSX.utils.book_append_sheet(wb, ws1, 'Resumen_Estadistico')

  // ==================== HOJA 2: SESIONES PARTICIPANTES ====================
  const hoja2Datos =
    resultados.length > 0
      ? resultados.map((s) => {
          const cal = s.limpieza || calidadPorSesion[s.sesion_id] || evaluarCalidadSesion(s)
          return {
            Sesion_ID: s.sesion_id,
            Codigo_Participante: obtenerCodigo(s),
            Estado_Calidad: cal.valida ? 'Válida' : 'Excluida',
            Motivo_Exclusion: cal.resumenMotivo,
            Fecha: s.creada_en ? new Date(s.creada_en).toLocaleString('es-EC') : '',
            Carrera: s.carrera || '',
            Semestre: s.semestre ?? '',
            Audifono: s.tipo_audifono === 'diadema' ? 'Diadema' : 'Botón',
            Orden_Asignado: s.orden || '',
            Pista_Calma: obtenerEtiquetaPista(s.pista_calma, 'calma'),
            Pista_Ruido: obtenerEtiquetaPista(s.pista_ruido, 'ruido'),
            Texto_Calma: textosMap[s.texto_calma] || `Texto ${s.texto_calma}`,
            Texto_Ruido: textosMap[s.texto_ruido] || `Texto ${s.texto_ruido}`,
            Aciertos_Calma: s.aciertos_calma ?? '',
            Aciertos_Ruido: s.aciertos_ruido ?? '',
            Diferencia_Nota:
              s.aciertos_calma !== null && s.aciertos_ruido !== null ? s.aciertos_ruido - s.aciertos_calma : '',
            Atencion_Calma_Pct: fmtNum(s.porcentaje_atencion_calma, 2),
            Atencion_Ruido_Pct: fmtNum(s.porcentaje_atencion_ruido, 2),
            Lectura_Calma_s: s.lectura_calma_ms !== null ? fmtNum(s.lectura_calma_ms / 1000, 1) : '',
            Lectura_Ruido_s: s.lectura_ruido_ms !== null ? fmtNum(s.lectura_ruido_ms / 1000, 1) : '',
            Resp_Media_Calma_s:
              s.respuesta_media_calma_ms !== null ? fmtNum(s.respuesta_media_calma_ms / 1000, 2) : '',
            Resp_Media_Ruido_s:
              s.respuesta_media_ruido_ms !== null ? fmtNum(s.respuesta_media_ruido_ms / 1000, 2) : '',
            Respuestas_lt1s_Calma: cal.rapidasCalma,
            Respuestas_lt1s_Ruido: cal.rapidasRuido,
            Picos_FFT_Ruido: s.picos_ruido ?? 0,
            Distracciones_Calma: s.distracciones_calma ?? 0,
            Distracciones_Ruido: s.distracciones_ruido ?? 0,
            Distracciones_En_Pico_Ruido: s.distracciones_en_pico_ruido ?? 0,
            Cambios_Pestana_Calma: s.cambios_pestana_calma ?? 0,
            Cambios_Pestana_Ruido: s.cambios_pestana_ruido ?? 0
          }
        })
      : [{ Info: 'No hay sesiones completadas registradas todavía.' }]
  const hoja2Limpia = sanitizarFilasExcel(hoja2Datos)
  const ws2 = XLSX.utils.json_to_sheet(hoja2Limpia)
  ajustarAnchos(ws2, hoja2Limpia)
  XLSX.utils.book_append_sheet(wb, ws2, 'Sesiones_Participantes')

  // ==================== HOJA 3: ESCENARIOS DETALLE ====================
  const hoja3Datos =
    escenarios.length > 0
      ? escenarios.map((e) => {
          const evalEsc = evaluarCalidadEscenario(
            e,
            respuestasPorEscenario[e.id] || [],
            e.etapa_sesion
          )
          const calSes = calidadPorSesion[e.sesion_id]
          const estadoEscenario = evalEsc.incompleto
            ? 'Incompleto'
            : calSes && !calSes.valida
              ? 'Excluido (sesión)'
              : 'Válido'

          return {
            Escenario_ID: e.id,
            Sesion_ID: e.sesion_id,
            Codigo_Participante: obtenerCodigo(e),
            Etapa_Sesion: e.etapa_sesion || '',
            Estado_Escenario: estadoEscenario,
            Posicion: e.posicion,
            Condicion_Sonora: e.tipo === 'ruido' ? 'Ruido Urbano' : 'Calma',
            Pista_Audio: obtenerEtiquetaPista(e.pista_audio, e.tipo),
            Texto: textosMap[e.texto_id] || `Texto ${e.texto_id}`,
            Tiempo_Lectura_ms: e.tiempo_lectura_ms ?? '',
            Tiempo_Lectura_s: e.tiempo_lectura_ms !== null ? fmtNum(e.tiempo_lectura_ms / 1000, 1) : '',
            Lectura_Atipica_lt15s: evalEsc.lecturaAtipica ? 'Sí' : 'No',
            Respuestas_lt1s: evalEsc.respuestasRapidas,
            Exceso_Pestanas_gt2: evalEsc.excesoPestanas ? 'Sí' : 'No',
            Camara_Activa: e.camara_activa ? 'Sí' : 'No',
            Atencion_Visual_Pct: fmtNum(e.porcentaje_atencion, 2),
            Total_Distracciones: e.total_distracciones ?? 0,
            Picos_FFT: e.picos_ruido ?? 0,
            Distracciones_En_Pico: e.distracciones_en_pico ?? 0,
            Cambios_Pestana: e.cambios_pestana ?? 0
          }
        })
      : [{ Info: 'No hay escenarios registrados todavía.' }]
  const hoja3Limpia = sanitizarFilasExcel(hoja3Datos)
  const ws3 = XLSX.utils.json_to_sheet(hoja3Limpia)
  ajustarAnchos(ws3, hoja3Limpia)
  XLSX.utils.book_append_sheet(wb, ws3, 'Escenarios_Detalle')

  // ==================== HOJA 4: RESPUESTAS 20 ÍTEMS ====================
  const letras = ['A', 'B', 'C', 'D']
  const hoja4Datos =
    respuestas.length > 0
      ? respuestas.map((resp) => ({
          Respuesta_ID: resp.id,
          Sesion_ID: resp.sesion_id || '',
          Codigo_Participante: obtenerCodigo(resp),
          Condicion_Sonora: resp.tipo_escenario === 'ruido' ? 'Ruido Urbano' : 'Calma',
          Texto: resp.titulo_texto || '',
          Pregunta_Orden: resp.orden,
          Opcion_Elegida: letras[resp.opcion_elegida] ?? String(resp.opcion_elegida),
          Es_Correcta: resp.es_correcta ? 'Correcta' : 'Incorrecta',
          Puntaje: resp.es_correcta ? 1 : 0,
          Tiempo_Respuesta_ms: resp.tiempo_ms,
          Tiempo_Respuesta_s: fmtNum((resp.tiempo_ms || 0) / 1000, 2),
          Respuesta_Atipica_lt1s: esRespuestaImpulsiva(resp.tiempo_ms) ? 'Sí (< 1 s)' : 'No'
        }))
      : [{ Info: 'No hay respuestas individuales registradas todavía.' }]
  const hoja4Limpia = sanitizarFilasExcel(hoja4Datos)
  const ws4 = XLSX.utils.json_to_sheet(hoja4Limpia)
  ajustarAnchos(ws4, hoja4Limpia)
  XLSX.utils.book_append_sheet(wb, ws4, 'Respuestas_Items')

  return wb
}

/**
 * Genera y descarga en el navegador el archivo .xlsx de 4 hojas.
 */
export async function descargarExcelResultados(params) {
  const XLSX = await import('xlsx')
  const wb = await construirLibroExcel(params)
  const fecha = new Date().toISOString().slice(0, 10)
  XLSX.writeFile(wb, `resultados_ruido_atencion_${fecha}.xlsx`)
}
