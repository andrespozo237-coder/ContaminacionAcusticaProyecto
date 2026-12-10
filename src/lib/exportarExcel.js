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
  textosMap = {}
}) {
  const XLSX = await import('xlsx')
  const wb = XLSX.utils.book_new()
  const codigosFallback = construirCodigosFallback(resultados, escenarios, respuestas)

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
      Diferencia_o_Estadistico: r.pruebas.wilcoxonNota.w !== null ? `W = ${r.pruebas.wilcoxonNota.w}` : 'N/D',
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
          ? `t(${r.pruebas.tTestNota.gl}) = ${fmtNum(r.pruebas.tTestNota.t, 3)}`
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
        r.pruebas.wilcoxonAtencion.w !== null ? `W = ${r.pruebas.wilcoxonAtencion.w}` : 'N/D',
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
        r.pruebas.wilcoxonTiempoResp.w !== null ? `W = ${r.pruebas.wilcoxonTiempoResp.w}` : 'N/D',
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
    }
  ]
  const hoja1Limpia = sanitizarFilasExcel(hoja1Datos)
  const ws1 = XLSX.utils.json_to_sheet(hoja1Limpia)
  ajustarAnchos(ws1, hoja1Limpia)
  XLSX.utils.book_append_sheet(wb, ws1, 'Resumen_Estadistico')

  // ==================== HOJA 2: SESIONES PARTICIPANTES ====================
  const hoja2Datos =
    resultados.length > 0
      ? resultados.map((s) => ({
          Sesion_ID: s.sesion_id,
          Codigo_Participante: obtenerCodigo(s),
          Fecha: s.creada_en ? new Date(s.creada_en).toLocaleString('es-EC') : '',
          Carrera: s.carrera || '',
          Semestre: s.semestre ?? '',
          Audifono: s.tipo_audifono === 'diadema' ? 'Diadema' : 'Botón',
          Orden_Asignado: s.orden || '',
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
          Picos_FFT_Ruido: s.picos_ruido ?? 0,
          Distracciones_Calma: s.distracciones_calma ?? 0,
          Distracciones_Ruido: s.distracciones_ruido ?? 0,
          Distracciones_En_Pico_Ruido: s.distracciones_en_pico_ruido ?? 0,
          Cambios_Pestana_Calma: s.cambios_pestana_calma ?? 0,
          Cambios_Pestana_Ruido: s.cambios_pestana_ruido ?? 0
        }))
      : [{ Info: 'No hay sesiones completadas registradas todavía.' }]
  const hoja2Limpia = sanitizarFilasExcel(hoja2Datos)
  const ws2 = XLSX.utils.json_to_sheet(hoja2Limpia)
  ajustarAnchos(ws2, hoja2Limpia)
  XLSX.utils.book_append_sheet(wb, ws2, 'Sesiones_Participantes')

  // ==================== HOJA 3: ESCENARIOS DETALLE ====================
  const hoja3Datos =
    escenarios.length > 0
      ? escenarios.map((e) => ({
          Escenario_ID: e.id,
          Sesion_ID: e.sesion_id,
          Codigo_Participante: obtenerCodigo(e),
          Etapa_Sesion: e.etapa_sesion || '',
          Posicion: e.posicion,
          Condicion_Sonora: e.tipo === 'ruido' ? 'Ruido Urbano' : 'Calma',
          Texto: textosMap[e.texto_id] || `Texto ${e.texto_id}`,
          Tiempo_Lectura_ms: e.tiempo_lectura_ms ?? '',
          Tiempo_Lectura_s: e.tiempo_lectura_ms !== null ? fmtNum(e.tiempo_lectura_ms / 1000, 1) : '',
          Camara_Activa: e.camara_activa ? 'Sí' : 'No',
          Atencion_Visual_Pct: fmtNum(e.porcentaje_atencion, 2),
          Total_Distracciones: e.total_distracciones ?? 0,
          Picos_FFT: e.picos_ruido ?? 0,
          Distracciones_En_Pico: e.distracciones_en_pico ?? 0,
          Cambios_Pestana: e.cambios_pestana ?? 0
        }))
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
          Tiempo_Respuesta_s: fmtNum((resp.tiempo_ms || 0) / 1000, 2)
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
