export const DEPARTAMENTOS_ESPE = [
  'Departamento de Ciencias de la Computación',
  'Departamento de Ciencias Económicas, Administrativas y del Comercio',
  'Departamento de Ciencias de la Energía y Mecánica',
  'Departamento de Ciencias de la Tierra y la Construcción',
  'Departamento de Ciencias de la Vida y de la Agricultura',
  'Departamento de Ciencias Humanas y Sociales',
  'Departamento de Eléctrica, Electrónica y Telecomunicaciones',
  'Departamento de Ciencias Médicas',
  'Departamento de Seguridad y Defensa'
]

export const DEPARTAMENTOS_ESPE_SET = new Set(DEPARTAMENTOS_ESPE)
export const SEMESTRES_ESPE = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
export const TIPOS_AUDIFONO_VALIDOS = new Set(['diadema', 'boton'])

const REGEX_CONTROL_INVISIBLES = /[\u0000-\u001F\u007F\u200B-\u200D\uFEFF]/g
const REGEX_PREFIJO_FORMULA = /^[=+\-@]/
const REGEX_CARACTERES_NOMBRE_NO_PERMITIDOS = /[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ\s'-]/
const REGEX_PUNTUACION_BORDE_NOMBRE = /(^|[\s'-])['-]|['-]($|[\s'-])/
const REGEX_TRIPLE_LETRA = /([A-Za-zÁÉÍÓÚÜÑáéíóúüñ])\1\1/i
const CONECTORES_INTERMEDIOS = new Set(['y', 'e'])

/**
 * Normaliza un texto eliminando diacríticos y pasando a minúsculas para búsquedas insensibles a tildes.
 */
export function normalizarTextoBusqueda(valor) {
  return String(valor ?? '')
    .replace(REGEX_CONTROL_INVISIBLES, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

/**
 * Limpia caracteres de control/invisibles, normaliza Unicode (NFC) y colapsa espacios repetidos.
 */
export function limpiarNombreCompleto(valor) {
  return String(valor ?? '')
    .replace(REGEX_CONTROL_INVISIBLES, '')
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Valida estrictamente el nombre completo de un estudiante (nombre + apellido reales).
 */
export function validarNombreCompleto(valor) {
  const bruto = String(valor ?? '').replace(REGEX_CONTROL_INVISIBLES, '').normalize('NFC')
  const limpio = bruto.replace(/\s+/g, ' ').trim()

  if (!limpio) {
    return { valido: false, valor: '', error: 'Ingresa tu nombre completo (nombre y apellido).' }
  }
  if (limpio.includes('\uFFFD')) {
    return {
      valido: false,
      valor: limpio,
      error: 'El nombre contiene caracteres dañados () no reconocidos. Escríbelo manualmente (ej. con ñ o tildes).'
    }
  }
  if (REGEX_PREFIJO_FORMULA.test(limpio) || /[<>]/.test(limpio)) {
    return {
      valido: false,
      valor: limpio,
      error: 'No se permiten etiquetas HTML ni símbolos de fórmula (=, +, -, @).'
    }
  }
  if (/\d/.test(limpio)) {
    return { valido: false, valor: limpio, error: 'El nombre completo no puede contener números.' }
  }
  if (REGEX_CARACTERES_NOMBRE_NO_PERMITIDOS.test(limpio)) {
    return {
      valido: false,
      valor: limpio,
      error: 'Usa únicamente letras, espacios y guion o apóstrofe entre letras.'
    }
  }
  if (REGEX_PUNTUACION_BORDE_NOMBRE.test(limpio)) {
    return {
      valido: false,
      valor: limpio,
      error: 'El guion o apóstrofe solo puede usarse entre letras (ej. Núñez-Villacís).'
    }
  }
  if (limpio.length < 5) {
    return {
      valido: false,
      valor: limpio,
      error: 'El nombre completo debe tener al menos 5 caracteres.'
    }
  }
  if (limpio.length > 60) {
    return {
      valido: false,
      valor: limpio,
      error: 'El nombre completo no puede superar los 60 caracteres.'
    }
  }
  if (REGEX_TRIPLE_LETRA.test(limpio)) {
    return {
      valido: false,
      valor: limpio,
      error: 'Evita repetir la misma letra tres o más veces seguidas.'
    }
  }
  if (normalizarTextoBusqueda(limpio) === 'estudiante') {
    return { valido: false, valor: limpio, error: 'Ingresa tu nombre y apellido reales.' }
  }

  const palabras = limpio.split(' ')
  if (palabras.length < 2) {
    return { valido: false, valor: limpio, error: 'Ingresa al menos un nombre y un apellido.' }
  }
  if (palabras.length > 8) {
    return { valido: false, valor: limpio, error: 'El nombre completo no puede superar las 8 palabras.' }
  }

  let palabrasValidas = 0
  for (let i = 0; i < palabras.length; i += 1) {
    const letrasPalabra = palabras[i].replace(/['-]/g, '')
    if (letrasPalabra.length === 1) {
      const esIntermedia = i > 0 && i < palabras.length - 1
      if (!esIntermedia || !CONECTORES_INTERMEDIOS.has(letrasPalabra.toLowerCase())) {
        return {
          valido: false,
          valor: limpio,
          error: 'No ingreses iniciales sueltas; escribe tu nombre y apellido completos.'
        }
      }
    } else if (letrasPalabra.length >= 2) {
      palabrasValidas += 1
    }
  }

  if (palabrasValidas < 2) {
    return { valido: false, valor: limpio, error: 'Ingresa al menos un nombre y un apellido completos.' }
  }

  return { valido: true, valor: limpio, error: null }
}

/**
 * Valida que el departamento pertenezca estrictamente al catálogo oficial de los 9 departamentos ESPE.
 */
export function validarDepartamento(valor) {
  const limpio = String(valor ?? '').trim()
  if (!DEPARTAMENTOS_ESPE_SET.has(limpio)) {
    return { valido: false, valor: '', error: 'Selecciona uno de los 9 departamentos oficiales de la ESPE.' }
  }
  return { valido: true, valor: limpio, error: null }
}

/**
 * Valida que el semestre sea estrictamente un entero del 1 al 10 (rechaza booleanos, decimales o texto).
 */
export function validarSemestre(valor) {
  if (typeof valor === 'boolean' || valor === null || valor === undefined || valor === '') {
    return { valido: false, valor: null, error: 'Selecciona tu semestre (entero del 1 al 10).' }
  }
  const texto = String(valor).trim()
  if (!/^\d+$/.test(texto)) {
    return { valido: false, valor: null, error: 'El semestre debe ser un número entero entre 1 y 10.' }
  }
  const num = Number(texto)
  if (!Number.isInteger(num) || num < 1 || num > 10) {
    return { valido: false, valor: null, error: 'El semestre debe estar entre 1 y 10.' }
  }
  return { valido: true, valor: num, error: null }
}

/**
 * Valida en conjunto los campos académicos requeridos para completar un perfil de estudiante.
 */
export function validarDatosPerfil({ nombre, carrera, semestre }) {
  const resNombre = validarNombreCompleto(nombre)
  const resDepto = validarDepartamento(carrera)
  const resSemestre = validarSemestre(semestre)

  const errores = {
    nombre: resNombre.error,
    carrera: resDepto.error,
    semestre: resSemestre.error
  }
  const primerError = resNombre.error || resDepto.error || resSemestre.error || null

  if (primerError) {
    return { error: primerError, errores }
  }

  return {
    nombre: resNombre.valor,
    carrera: resDepto.valor,
    semestre: resSemestre.valor,
    error: null,
    errores
  }
}

/**
 * Comprueba si el perfil cumple todas las reglas estrictas (impide saltarse /perfil con alias de correo).
 */
export function esPerfilCompleto(perfil) {
  if (!perfil) return false
  return validarDatosPerfil({
    nombre: perfil.nombre,
    carrera: perfil.carrera,
    semestre: perfil.semestre
  }).error === null
}

/**
 * Parsea un entero acotado de forma segura desde storage o parámetros externos.
 */
export function parsearEnteroSeguro(valor, min, max, fallback = 0) {
  if (typeof valor === 'boolean' || valor === null || valor === undefined || valor === '') {
    return fallback
  }
  const texto = String(valor).trim()
  if (!/^-?\d+$/.test(texto)) return fallback
  const n = Number(texto)
  if (!Number.isSafeInteger(n)) return fallback
  return Math.min(max, Math.max(min, n))
}

/**
 * Valida la búsqueda de sesiones (nombre de alumno o departamento): solo letras/espacios, máx 60 chars.
 */
export function validarBusquedaSesion(valor) {
  const texto = String(valor ?? '').replace(REGEX_CONTROL_INVISIBLES, '')
  if (texto.length > 60) {
    return { valido: false, normalizado: '', error: 'La búsqueda no puede superar los 60 caracteres.' }
  }
  const limpio = texto.trim()
  if (!limpio) {
    return { valido: true, normalizado: '', error: null }
  }
  if (/\d/.test(limpio)) {
    return { valido: false, normalizado: '', error: 'Ingresa solo texto (no se permiten números en esta búsqueda).' }
  }
  if (/[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ\s,'-]/.test(limpio)) {
    return {
      valido: false,
      normalizado: '',
      error: 'No se permiten símbolos especiales (< > = $ ; / @, etc.) en la búsqueda.'
    }
  }
  if (!/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/.test(limpio)) {
    return { valido: false, normalizado: '', error: 'Escribe al menos una letra para filtrar sesiones.' }
  }
  return { valido: true, normalizado: normalizarTextoBusqueda(limpio), error: null }
}

/**
 * Valida la búsqueda de usuarios (nombre o correo): máx 80 chars, bloquea inyecciones y símbolos inválidos.
 */
export function validarBusquedaUsuario(valor) {
  const texto = String(valor ?? '').replace(REGEX_CONTROL_INVISIBLES, '')
  if (texto.length > 80) {
    return { valido: false, normalizado: '', error: 'La búsqueda no puede superar los 80 caracteres.' }
  }
  const limpio = texto.trim()
  if (!limpio) {
    return { valido: true, normalizado: '', error: null }
  }
  if (/[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9\s@._+-]/.test(limpio) || limpio.includes('--')) {
    return {
      valido: false,
      normalizado: '',
      error: 'Caracteres no permitidos. Usa solo letras, números o caracteres válidos de correo (@ . _ - +).'
    }
  }
  if ((limpio.match(/@/g) || []).length > 1) {
    return { valido: false, normalizado: '', error: 'La búsqueda no puede contener más de un símbolo @.' }
  }
  if (!/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9]/.test(limpio)) {
    return { valido: false, normalizado: '', error: 'Ingresa al menos una letra o número para buscar.' }
  }
  return { valido: true, normalizado: normalizarTextoBusqueda(limpio), error: null }
}
