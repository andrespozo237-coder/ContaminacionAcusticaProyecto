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

/** Valida los campos académicos requeridos para completar un perfil de estudiante. */
export function validarDatosPerfil({ nombre, carrera, semestre }) {
  const n = (nombre || '').trim()
  const c = (carrera || '').trim()
  const s = Number(semestre)

  if (n.length < 3 || n.length > 60) {
    return { error: 'El nombre debe tener entre 3 y 60 caracteres.' }
  }
  if (c.length < 3 || c.length > 100) {
    return { error: 'Selecciona tu departamento.' }
  }
  if (!Number.isInteger(s) || s < 1 || s > 12) {
    return { error: 'El semestre debe ser un número entero entre 1 y 12.' }
  }

  return { nombre: n, carrera: c, semestre: s, error: null }
}

/** Comprueba si el perfil tiene nombre, departamento y semestre válidos registrados. */
export function esPerfilCompleto(perfil) {
  return Boolean(
    perfil?.nombre &&
      perfil.nombre.trim().length >= 3 &&
      perfil?.carrera &&
      perfil.carrera.trim().length >= 3 &&
      perfil?.semestre >= 1 &&
      perfil?.semestre <= 12
  )
}
