/**
 * Reglas predefinidas de limpieza y control de calidad de datos para el análisis estadístico.
 * Ningún criterio borra registros en PostgreSQL: filtra los cálculos y etiqueta cada caso para trazabilidad.
 */

export const UMBRAL_LECTURA_MIN_MS = 15000 // < 15 s en texto (~333 palabras) indica omisión sin leer
export const UMBRAL_RESPUESTA_MIN_MS = 1000 // < 1 s por ítem se marca como respuesta impulsiva
export const MAX_RESPUESTAS_RAPIDAS_SESION = 1 // >= 2 ítems < 1 s en la sesión se excluye (patrón aleatorio)
export const MAX_CAMBIOS_PESTANA_ESCENARIO = 2 // > 2 salidas de pestaña por escenario (Mok et al., 2024)

/**
 * Indica si un tiempo de respuesta individual es menor al umbral mínimo comprensivo (1000 ms).
 */
export function esRespuestaImpulsiva(tiempoMs) {
  if (tiempoMs === null || tiempoMs === undefined) return false
  const val = Number(tiempoMs)
  return Number.isFinite(val) && val < UMBRAL_RESPUESTA_MIN_MS
}

/**
 * Evalúa una sesión completada de la vista `resultados` contra los criterios de limpieza.
 */
export function evaluarCalidadSesion(fila) {
  const lecturaCalmaMs =
    fila?.lectura_calma_ms !== null && fila?.lectura_calma_ms !== undefined
      ? Number(fila.lectura_calma_ms)
      : null
  const lecturaRuidoMs =
    fila?.lectura_ruido_ms !== null && fila?.lectura_ruido_ms !== undefined
      ? Number(fila.lectura_ruido_ms)
      : null

  const lecturaRapidaCalma =
    lecturaCalmaMs !== null && Number.isFinite(lecturaCalmaMs) && lecturaCalmaMs < UMBRAL_LECTURA_MIN_MS
  const lecturaRapidaRuido =
    lecturaRuidoMs !== null && Number.isFinite(lecturaRuidoMs) && lecturaRuidoMs < UMBRAL_LECTURA_MIN_MS
  const lecturaRapida = lecturaRapidaCalma || lecturaRapidaRuido

  const rapidasCalma = Math.max(0, Number(fila?.respuestas_rapidas_calma ?? 0) || 0)
  const rapidasRuido = Math.max(0, Number(fila?.respuestas_rapidas_ruido ?? 0) || 0)
  const rapidasTotal = rapidasCalma + rapidasRuido
  const respuestasImpulsivas = rapidasTotal > MAX_RESPUESTAS_RAPIDAS_SESION

  const cambiosCalma = Math.max(0, Number(fila?.cambios_pestana_calma ?? 0) || 0)
  const cambiosRuido = Math.max(0, Number(fila?.cambios_pestana_ruido ?? 0) || 0)
  const maxCambiosPestana = Math.max(cambiosCalma, cambiosRuido)
  const cambiosPestanaExcesivos = maxCambiosPestana > MAX_CAMBIOS_PESTANA_ESCENARIO

  const motivos = []
  const etiquetas = []

  if (lecturaRapida) {
    motivos.push('lectura_rapida')
    const segMin = Math.min(
      lecturaRapidaCalma ? lecturaCalmaMs / 1000 : Infinity,
      lecturaRapidaRuido ? lecturaRuidoMs / 1000 : Infinity
    )
    etiquetas.push(`Lectura < 15s (${segMin.toFixed(1)}s)`)
  }

  if (respuestasImpulsivas) {
    motivos.push('respuestas_impulsivas')
    etiquetas.push(`${rapidasTotal} resp. < 1s`)
  }

  if (cambiosPestanaExcesivos) {
    motivos.push('cambios_pestana')
    etiquetas.push(`Pestañas > ${MAX_CAMBIOS_PESTANA_ESCENARIO} (${maxCambiosPestana})`)
  }

  const tieneAdvertenciaItem = !respuestasImpulsivas && rapidasTotal === 1
  const valida = motivos.length === 0

  return {
    valida,
    motivos,
    etiquetas,
    resumenMotivo:
      etiquetas.length > 0
        ? etiquetas.join(' · ')
        : tieneAdvertenciaItem
          ? '1 ítem < 1s (aislado)'
          : 'Cumple criterios',
    lecturaRapida,
    lecturaRapidaCalma,
    lecturaRapidaRuido,
    respuestasImpulsivas,
    rapidasCalma,
    rapidasRuido,
    rapidasTotal,
    tieneAdvertenciaItem,
    cambiosPestanaExcesivos,
    maxCambiosPestana
  }
}

/**
 * Evalúa un escenario individual y sus respuestas para auditoría detallada en Excel.
 */
export function evaluarCalidadEscenario(escenario, respuestasEscenario = [], etapaSesion = '') {
  const incompleto = Boolean(etapaSesion && etapaSesion !== 'completada')
  const lecturaMs =
    escenario?.tiempo_lectura_ms !== null && escenario?.tiempo_lectura_ms !== undefined
      ? Number(escenario.tiempo_lectura_ms)
      : null
  const lecturaAtipica = lecturaMs !== null && Number.isFinite(lecturaMs) && lecturaMs < UMBRAL_LECTURA_MIN_MS
  const rapidas = (respuestasEscenario || []).filter((r) => esRespuestaImpulsiva(r?.tiempo_ms)).length
  const cambios = Math.max(0, Number(escenario?.cambios_pestana ?? 0) || 0)
  const excesoPestanas = cambios > MAX_CAMBIOS_PESTANA_ESCENARIO

  return {
    incompleto,
    lecturaAtipica,
    respuestasRapidas: rapidas,
    excesoPestanas
  }
}

/**
 * Audita las sesiones completadas (`resultados`) y contabiliza incompletas desde `sesionesRaw`.
 */
export function auditarResultados(resultados = [], sesionesRaw = []) {
  const filas = resultados || []
  const sesiones = sesionesRaw || []

  const evaluados = filas.map((fila) => ({
    ...fila,
    limpieza: evaluarCalidadSesion(fila)
  }))

  const validos = []
  const excluidos = []
  let lecturaRapida = 0
  let respuestasImpulsivas = 0
  let cambiosPestana = 0

  for (const item of evaluados) {
    if (item.limpieza.valida) {
      validos.push(item)
    } else {
      excluidos.push(item)
      if (item.limpieza.lecturaRapida) lecturaRapida += 1
      if (item.limpieza.respuestasImpulsivas) respuestasImpulsivas += 1
      if (item.limpieza.cambiosPestanaExcesivos) cambiosPestana += 1
    }
  }

  const incompletas = sesiones.filter((s) => !s.completada).length

  return {
    evaluados,
    validos,
    excluidos,
    conteo: {
      completadas: evaluados.length,
      validas: validos.length,
      excluidas: excluidos.length,
      incompletas,
      lecturaRapida,
      respuestasImpulsivas,
      cambiosPestana
    }
  }
}
