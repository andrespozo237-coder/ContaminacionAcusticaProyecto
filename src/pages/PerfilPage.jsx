import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import {
  DEPARTAMENTOS_ESPE,
  SEMESTRES_ESPE,
  limpiarNombreCompleto,
  validarDatosPerfil,
  validarDepartamento,
  validarNombreCompleto,
  validarSemestre
} from '../lib/validacionPerfil'

export default function PerfilPage() {
  const { user, perfil, perfilCompleto, cargando, recargarPerfil } = useAuth()
  const navigate = useNavigate()

  const [nombre, setNombre] = useState('')
  const [carrera, setCarrera] = useState('')
  const [semestre, setSemestre] = useState('')
  const [tocado, setTocado] = useState({ nombre: false, carrera: false, semestre: false })
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)

  useEffect(() => {
    if (!cargando && perfilCompleto) {
      navigate('/preparacion', { replace: true })
      return
    }
    if (perfil) {
      // Si Google prellenó un alias inválido (números, _, o "Estudiante"), arrancamos limpio
      const resNombre = validarNombreCompleto(perfil.nombre || '')
      setNombre(resNombre.valido ? resNombre.valor : '')

      const resDepto = validarDepartamento(perfil.carrera || '')
      setCarrera(resDepto.valido ? resDepto.valor : '')

      const resSem = validarSemestre(perfil.semestre)
      setSemestre(resSem.valido ? String(resSem.valor) : '')
    }
  }, [perfil, perfilCompleto, cargando, navigate])

  const errorNombre =
    tocado.nombre || nombre.length > 0 ? validarNombreCompleto(nombre).error : null
  const errorCarrera = tocado.carrera ? validarDepartamento(carrera).error : null
  const errorSemestre = tocado.semestre ? validarSemestre(semestre).error : null

  function manejarBlurNombre() {
    setNombre((prev) => limpiarNombreCompleto(prev))
    setTocado((prev) => ({ ...prev, nombre: true }))
  }

  async function guardarPerfil(e) {
    e.preventDefault()
    setError('')
    setTocado({ nombre: true, carrera: true, semestre: true })

    const nombreLimpio = limpiarNombreCompleto(nombre)
    setNombre(nombreLimpio)

    const datos = validarDatosPerfil({ nombre: nombreLimpio, carrera, semestre })
    if (datos.error) {
      setError(datos.error)
      return
    }

    setGuardando(true)
    try {
      const { error: errUpd } = await supabase
        .from('perfiles')
        .update({ nombre: datos.nombre, carrera: datos.carrera, semestre: datos.semestre })
        .eq('id', user.id)

      if (errUpd) throw errUpd
      await recargarPerfil()
      navigate('/preparacion')
    } catch (err) {
      setError(err.message || 'No se pudo guardar tu perfil.')
    } finally {
      setGuardando(false)
    }
  }

  return (
    <div className="auth-stage">
      <div className="auth-centered">
        <span className="kicker">Universidad de las Fuerzas Armadas ESPE · Registro único</span>
        <h1>Completa tu perfil académico</h1>
        <p className="subtitle">
          Solo te pedimos estos datos la primera vez que ingresas con Google
          {user?.email ? ` (${user.email})` : ''}.
        </p>

        {error && <div className="alert alert-err" role="alert">{error}</div>}

        <form className="form-grid" onSubmit={guardarPerfil} noValidate>
          <div className="field">
            <label htmlFor="p-nombre">Nombre completo</label>
            <input
              id="p-nombre"
              type="text"
              value={nombre}
              onChange={(e) => {
                setNombre(e.target.value)
                if (error) setError('')
              }}
              onBlur={manejarBlurNombre}
              placeholder="Ej. María José De La Cruz"
              minLength={5}
              maxLength={60}
              autoComplete="name"
              aria-invalid={Boolean(errorNombre)}
              className={errorNombre ? 'input-invalid' : ''}
              required
            />
            {errorNombre && (
              <span className="field-error" role="alert">
                {errorNombre}
              </span>
            )}
          </div>

          <div className="field">
            <label htmlFor="p-departamento">Departamento</label>
            <select
              id="p-departamento"
              value={carrera}
              onChange={(e) => {
                setCarrera(e.target.value)
                setTocado((prev) => ({ ...prev, carrera: true }))
                if (error) setError('')
              }}
              aria-invalid={Boolean(errorCarrera)}
              className={errorCarrera ? 'input-invalid' : ''}
              required
            >
              <option value="">Selecciona tu departamento</option>
              {DEPARTAMENTOS_ESPE.map((dep) => (
                <option key={dep} value={dep}>
                  {dep}
                </option>
              ))}
            </select>
            {errorCarrera && (
              <span className="field-error" role="alert">
                {errorCarrera}
              </span>
            )}
          </div>

          <div className="field">
            <label htmlFor="p-semestre">Semestre</label>
            <select
              id="p-semestre"
              value={semestre}
              onChange={(e) => {
                setSemestre(e.target.value)
                setTocado((prev) => ({ ...prev, semestre: true }))
                if (error) setError('')
              }}
              aria-invalid={Boolean(errorSemestre)}
              className={errorSemestre ? 'input-invalid' : ''}
              required
            >
              <option value="">Selecciona tu semestre</option>
              {SEMESTRES_ESPE.map((num) => (
                <option key={num} value={String(num)}>
                  {num}° Semestre
                </option>
              ))}
            </select>
            {errorSemestre && (
              <span className="field-error" role="alert">
                {errorSemestre}
              </span>
            )}
          </div>

          <div className="actions">
            <button type="submit" className="btn btn-primary btn-block" disabled={guardando}>
              {guardando ? 'Guardando...' : 'Guardar y continuar →'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
