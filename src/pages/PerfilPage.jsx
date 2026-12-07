import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { DEPARTAMENTOS_ESPE, validarDatosPerfil } from '../lib/validacionPerfil'

export default function PerfilPage() {
  const { user, perfil, perfilCompleto, cargando, recargarPerfil } = useAuth()
  const navigate = useNavigate()

  const [nombre, setNombre] = useState('')
  const [carrera, setCarrera] = useState('')
  const [semestre, setSemestre] = useState('')
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)

  useEffect(() => {
    if (!cargando && perfilCompleto) {
      navigate('/preparacion', { replace: true })
      return
    }
    if (perfil) {
      setNombre(perfil.nombre || '')
      setCarrera(perfil.carrera || '')
      setSemestre(perfil.semestre ? String(perfil.semestre) : '')
    }
  }, [perfil, perfilCompleto, cargando, navigate])

  async function guardarPerfil(e) {
    e.preventDefault()
    setError('')

    const datos = validarDatosPerfil({ nombre, carrera, semestre })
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

        {error && <div className="alert alert-err">{error}</div>}

        <form className="form-grid" onSubmit={guardarPerfil}>
          <div className="field">
            <label htmlFor="p-nombre">Nombre completo</label>
            <input
              id="p-nombre"
              type="text"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              minLength={3}
              maxLength={60}
              required
            />
          </div>

          <div className="field">
            <label htmlFor="p-departamento">Departamento</label>
            <select
              id="p-departamento"
              value={carrera}
              onChange={(e) => setCarrera(e.target.value)}
              required
            >
              <option value="">Selecciona tu departamento</option>
              {DEPARTAMENTOS_ESPE.map((dep) => (
                <option key={dep} value={dep}>
                  {dep}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="p-semestre">Semestre</label>
            <select
              id="p-semestre"
              value={semestre}
              onChange={(e) => setSemestre(e.target.value)}
              required
            >
              <option value="">Selecciona tu semestre</option>
              {Array.from({ length: 10 }, (_, idx) => idx + 1).map((num) => (
                <option key={num} value={String(num)}>
                  {num}° Semestre
                </option>
              ))}
            </select>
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
