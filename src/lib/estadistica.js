/**
 * Motor estadístico descriptivo e inferencial pareado (Wilcoxon de rangos con signo y t-test pareado)
 * ejecutado 100 % en el navegador sin dependencias externas.
 */

export function filtrarNumeros(arr) {
  return (arr || []).map(Number).filter((v) => Number.isFinite(v))
}

export function media(arr) {
  const nums = filtrarNumeros(arr)
  if (nums.length === 0) return null
  return nums.reduce((acc, v) => acc + v, 0) / nums.length
}

export function desviacionMuestral(arr) {
  const nums = filtrarNumeros(arr)
  if (nums.length < 2) return null
  const mu = media(nums)
  const suma = nums.reduce((acc, v) => acc + (v - mu) ** 2, 0)
  return Math.sqrt(suma / (nums.length - 1))
}

export function mediana(arr) {
  const nums = filtrarNumeros(arr).sort((a, b) => a - b)
  if (nums.length === 0) return null
  const mid = Math.floor(nums.length / 2)
  return nums.length % 2 !== 0 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2
}

// Log-gamma (aproximación de Lanczos) para distribución t exacta
function logGamma(z) {
  const g = 7
  const p = [
    0.99999999999980993,
    676.5203681218851,
    -1259.1392167224028,
    771.32342877765313,
    -176.61502916214059,
    12.507343278686905,
    -0.13857109526572012,
    9.9843695780195716e-6,
    1.5056327351493116e-7
  ]
  if (z < 0.5) {
    return Math.log(Math.PI) - Math.log(Math.sin(Math.PI * z)) - logGamma(1 - z)
  }
  let x = p[0]
  const zm = z - 1
  for (let i = 1; i < g + 2; i++) {
    x += p[i] / (zm + i)
  }
  const t = zm + g + 0.5
  return 0.5 * Math.log(2 * Math.PI) + (zm + 0.5) * Math.log(t) - t + Math.log(x)
}

function betaFraccionContinua(a, b, x) {
  const maxIter = 200
  const eps = 3e-12
  const fpMin = 1e-30

  const qab = a + b
  const qap = a + 1
  const qam = a - 1
  let c = 1
  let d = 1 - (qab * x) / qap
  if (Math.abs(d) < fpMin) d = fpMin
  d = 1 / d
  let h = d

  for (let m = 1; m <= maxIter; m++) {
    const m2 = 2 * m
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2))
    d = 1 + aa * d
    if (Math.abs(d) < fpMin) d = fpMin
    c = 1 + aa / c
    if (Math.abs(c) < fpMin) c = fpMin
    d = 1 / d
    h *= d * c

    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2))
    d = 1 + aa * d
    if (Math.abs(d) < fpMin) d = fpMin
    c = 1 + aa / c
    if (Math.abs(c) < fpMin) c = fpMin
    d = 1 / d
    const del = d * c
    h *= del
    if (Math.abs(del - 1) < eps) break
  }
  return h
}

function betaIncompletaRegularizada(a, b, x) {
  if (x <= 0) return 0
  if (x >= 1) return 1
  const bt = Math.exp(
    logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x)
  )
  if (x < (a + 1) / (a + b + 2)) {
    return (bt * betaFraccionContinua(a, b, x)) / a
  }
  return 1 - (bt * betaFraccionContinua(b, a, 1 - x)) / b
}

// Función de error complementaria para aproximación normal estándar
function erfcAprox(x) {
  const z = Math.abs(x)
  const t = 1 / (1 + 0.5 * z)
  const r =
    t *
    Math.exp(
      -z * z -
        1.26551223 +
        t *
          (1.00002368 +
            t *
              (0.37409196 +
                t *
                  (0.09678418 +
                    t *
                      (-0.18628806 +
                        t *
                          (0.27886807 +
                            t *
                              (-1.13520398 +
                                t * (1.48851587 + t * (-0.82215223 + t * 0.17087277))))))))
    )
  return x >= 0 ? r : 2 - r
}

function pValorNormalDosColas(z) {
  return Math.min(1, Math.max(0, erfcAprox(Math.abs(z) / Math.SQRT2)))
}

function clasificarEfectoD(d) {
  if (d === null || d === undefined || !Number.isFinite(d)) return null
  const a = Math.abs(d)
  if (a < 0.2) return 'despreciable'
  if (a < 0.5) return 'pequeño'
  if (a < 0.8) return 'mediano'
  return 'grande'
}

function clasificarEfectoR(r) {
  if (r === null || r === undefined || !Number.isFinite(r)) return null
  const a = Math.abs(r)
  if (a < 0.1) return 'despreciable'
  if (a < 0.3) return 'pequeño'
  if (a < 0.5) return 'mediano'
  return 'grande'
}

/**
 * Prueba t de Student para muestras pareadas (dos colas).
 * Recibe pares [[calma_1, ruido_1], ...].
 */
export function tTestPareado(pares) {
  const validos = (pares || []).filter(
    (par) => Array.isArray(par) && Number.isFinite(Number(par[0])) && Number.isFinite(Number(par[1]))
  )
  const n = validos.length
  if (n < 2) {
    return {
      n,
      gl: Math.max(0, n - 1),
      t: null,
      p: null,
      mediaDif: null,
      sdDif: null,
      dCohen: null,
      magnitudEfecto: null,
      significativo: false
    }
  }

  const difs = validos.map(([a, b]) => Number(a) - Number(b))
  const mediaDif = media(difs)
  const sdDif = desviacionMuestral(difs)
  const gl = n - 1

  if (!sdDif || sdDif === 0) {
    const pCero = mediaDif === 0 ? 1 : 0
    const dCero = mediaDif === 0 ? 0 : null
    return {
      n,
      gl,
      t: mediaDif === 0 ? 0 : mediaDif > 0 ? Infinity : -Infinity,
      p: pCero,
      mediaDif,
      sdDif: 0,
      dCohen: dCero,
      magnitudEfecto: dCero === 0 ? 'despreciable' : null,
      significativo: pCero < 0.05
    }
  }

  const t = mediaDif / (sdDif / Math.sqrt(n))
  const dCohen = Number((mediaDif / sdDif).toFixed(3))
  const x = gl / (gl + t * t)
  const p = Math.min(1, Math.max(0, betaIncompletaRegularizada(gl / 2, 0.5, x)))

  return {
    n,
    gl,
    t,
    p,
    mediaDif,
    sdDif,
    dCohen,
    magnitudEfecto: clasificarEfectoD(dCohen),
    significativo: p < 0.05
  }
}

/**
 * Prueba no paramétrica de rangos con signo de Wilcoxon para muestras pareadas (dos colas).
 * - Para 1 <= n_efectivo <= 20 calcula el p-valor exacto enumerando las 2^n asignaciones de signos.
 * - Para n_efectivo > 20 aplica aproximación normal con corrección por continuidad y empates.
 */
export function wilcoxonPareado(pares) {
  const validos = (pares || []).filter(
    (par) => Array.isArray(par) && Number.isFinite(Number(par[0])) && Number.isFinite(Number(par[1]))
  )
  const nTotal = validos.length
  if (nTotal < 2) {
    return {
      nTotal,
      nEfectivo: 0,
      w: null,
      wMas: null,
      wMenos: null,
      p: null,
      rBiserial: null,
      rRosenthal: null,
      magnitudEfecto: null,
      significativo: false,
      metodo: 'insuficiente'
    }
  }

  const noCero = validos
    .map(([a, b]) => Number(a) - Number(b))
    .filter((d) => Math.abs(d) > 1e-12)
    .map((d) => ({ dif: d, abs: Math.abs(d) }))
    .sort((x, y) => x.abs - y.abs)

  const m = noCero.length
  if (m === 0) {
    return {
      nTotal,
      nEfectivo: 0,
      w: 0,
      wMas: 0,
      wMenos: 0,
      p: 1,
      rBiserial: 0,
      rRosenthal: 0,
      magnitudEfecto: 'despreciable',
      significativo: false,
      metodo: 'sin_diferencias'
    }
  }

  // Asignación de rangos promedio en caso de empates
  const rangos = new Array(m)
  const gruposEmpate = []
  let i = 0
  while (i < m) {
    let j = i + 1
    while (j < m && Math.abs(noCero[j].abs - noCero[i].abs) <= 1e-9) {
      j++
    }
    const rangoProm = (i + 1 + j) / 2
    for (let k = i; k < j; k++) {
      rangos[k] = rangoProm
    }
    const tamEmpate = j - i
    if (tamEmpate > 1) gruposEmpate.push(tamEmpate)
    i = j
  }

  let wMas = 0
  let wMenos = 0
  for (let k = 0; k < m; k++) {
    if (noCero[k].dif > 0) wMas += rangos[k]
    else wMenos += rangos[k]
  }
  const w = Math.min(wMas, wMenos)
  const sumaTotal = (m * (m + 1)) / 2

  const mu = sumaTotal / 2
  const correccionEmpates = gruposEmpate.reduce((acc, t) => acc + (t ** 3 - t), 0) / 48
  const varianza = (m * (m + 1) * (2 * m + 1)) / 24 - correccionEmpates
  const sigma = Math.sqrt(Math.max(1e-9, varianza))

  // Tamaño del efecto: correlación biserial de rangos emparejados (Kerby, 2014) y r de Rosenthal
  const rBiserial = sumaTotal > 0 ? Number(((wMas - wMenos) / sumaTotal).toFixed(3)) : 0
  const rRosenthal = Number(Math.min(1, Math.abs(w - mu) / sigma / Math.sqrt(m)).toFixed(3))

  let p = null
  let metodo = 'exacto'

  if (m <= 20) {
    const totalComb = 1 << m
    let extremos = 0
    const limite = w + 1e-9
    for (let mask = 0; mask < totalComb; mask++) {
      let sPos = 0
      for (let bit = 0; bit < m; bit++) {
        if ((mask & (1 << bit)) !== 0) {
          sPos += rangos[bit]
        }
      }
      const estadisticoSim = Math.min(sPos, sumaTotal - sPos)
      if (estadisticoSim <= limite) {
        extremos++
      }
    }
    p = Math.min(1, extremos / totalComb)
  } else {
    metodo = 'normal'
    const z = (Math.abs(w - mu) - 0.5) / sigma
    p = pValorNormalDosColas(z)
  }

  return {
    nTotal,
    nEfectivo: m,
    w: Number(w.toFixed(2)),
    wMas: Number(wMas.toFixed(2)),
    wMenos: Number(wMenos.toFixed(2)),
    p,
    rBiserial,
    rRosenthal,
    magnitudEfecto: clasificarEfectoR(rBiserial),
    significativo: p !== null && p < 0.05,
    metodo
  }
}

/**
 * Calcula todos los indicadores descriptivos e inferenciales a partir de la vista `resultados`.
 */
export function calcularResumenEstadistico(filasResultados) {
  const filas = filasResultados || []
  const n = filas.length

  const notasCalma = filas.map((r) => r.aciertos_calma)
  const notasRuido = filas.map((r) => r.aciertos_ruido)

  const atencionCalma = filas.map((r) => r.porcentaje_atencion_calma).filter((v) => v !== null && v !== undefined)
  const atencionRuido = filas.map((r) => r.porcentaje_atencion_ruido).filter((v) => v !== null && v !== undefined)

  const lecturaCalmaSeg = filas
    .map((r) => (r.lectura_calma_ms !== null && r.lectura_calma_ms !== undefined ? r.lectura_calma_ms / 1000 : null))
    .filter((v) => v !== null)
  const lecturaRuidoSeg = filas
    .map((r) => (r.lectura_ruido_ms !== null && r.lectura_ruido_ms !== undefined ? r.lectura_ruido_ms / 1000 : null))
    .filter((v) => v !== null)

  const respCalmaSeg = filas
    .map((r) => (r.respuesta_media_calma_ms !== null && r.respuesta_media_calma_ms !== undefined ? r.respuesta_media_calma_ms / 1000 : null))
    .filter((v) => v !== null)
  const respRuidoSeg = filas
    .map((r) => (r.respuesta_media_ruido_ms !== null && r.respuesta_media_ruido_ms !== undefined ? r.respuesta_media_ruido_ms / 1000 : null))
    .filter((v) => v !== null)

  const paresNota = filas.map((r) => [r.aciertos_calma, r.aciertos_ruido])
  const paresAtencion = filas
    .filter((r) => r.porcentaje_atencion_calma !== null && r.porcentaje_atencion_ruido !== null)
    .map((r) => [Number(r.porcentaje_atencion_calma), Number(r.porcentaje_atencion_ruido)])
  const paresTiempoResp = filas
    .filter((r) => r.respuesta_media_calma_ms !== null && r.respuesta_media_ruido_ms !== null)
    .map((r) => [Number(r.respuesta_media_calma_ms), Number(r.respuesta_media_ruido_ms)])
  const paresLectura = filas
    .filter((r) => r.lectura_calma_ms !== null && r.lectura_ruido_ms !== null)
    .map((r) => [Number(r.lectura_calma_ms), Number(r.lectura_ruido_ms)])

  const wilcoxonNota = wilcoxonPareado(paresNota)
  const tTestNota = tTestPareado(paresNota)
  const wilcoxonAtencion = wilcoxonPareado(paresAtencion)
  const wilcoxonTiempoResp = wilcoxonPareado(paresTiempoResp)
  const wilcoxonLectura = wilcoxonPareado(paresLectura)

  const camarasActivas = filas.filter((r) => r.camara_activa_calma || r.camara_activa_ruido).length
  const totalDistraccionesRuido = filas.reduce((acc, r) => acc + Number(r.distracciones_ruido || 0), 0)
  const totalDistraccionesEnPico = filas.reduce((acc, r) => acc + Number(r.distracciones_en_pico_ruido || 0), 0)
  const totalPicosRuido = filas.reduce((acc, r) => acc + Number(r.picos_ruido || 0), 0)
  const pctEnPico =
    totalDistraccionesRuido > 0 ? (totalDistraccionesEnPico / totalDistraccionesRuido) * 100 : null

  const diferenciasNota = filas.map((r, idx) => {
    const calma = Number(r.aciertos_calma ?? 0)
    const ruido = Number(r.aciertos_ruido ?? 0)
    return {
      etiqueta: (r.nombre || `Est ${idx + 1}`).split(' ')[0],
      nombre: r.nombre || `Estudiante ${idx + 1}`,
      calma,
      ruido,
      dif: calma - ruido
    }
  })

  const desgloseNota = {
    mejorCalma: diferenciasNota.filter((d) => d.dif > 0).length,
    empates: diferenciasNota.filter((d) => d.dif === 0).length,
    mejorRuido: diferenciasNota.filter((d) => d.dif < 0).length,
    diferencias: diferenciasNota
  }

  return {
    n,
    camarasActivas,
    desgloseNota,
    nota: {
      mediaCalma: media(notasCalma),
      mediaRuido: media(notasRuido),
      sdCalma: desviacionMuestral(notasCalma),
      sdRuido: desviacionMuestral(notasRuido),
      medianaCalma: mediana(notasCalma),
      medianaRuido: mediana(notasRuido)
    },
    atencion: {
      mediaCalma: media(atencionCalma),
      mediaRuido: media(atencionRuido),
      sdCalma: desviacionMuestral(atencionCalma),
      sdRuido: desviacionMuestral(atencionRuido)
    },
    lecturaSeg: {
      mediaCalma: media(lecturaCalmaSeg),
      mediaRuido: media(lecturaRuidoSeg)
    },
    respuestaSeg: {
      mediaCalma: media(respCalmaSeg),
      mediaRuido: media(respRuidoSeg)
    },
    pruebas: {
      wilcoxonNota,
      tTestNota,
      wilcoxonAtencion,
      wilcoxonTiempoResp,
      wilcoxonLectura
    },
    picos: {
      totalPicosRuido,
      totalDistraccionesRuido,
      totalDistraccionesEnPico,
      pctEnPico
    }
  }
}
