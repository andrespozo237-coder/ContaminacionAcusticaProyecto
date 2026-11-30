import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'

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

    const n = nombre.trim()
    const c = carrera.trim()
    const s = Number(semestre)

    if (n.length < 3 || n.length > 60) {
      setError('El nombre debe tener entre 3 y 60 caracteres.')
      return
    }
    if (c.length < 3 || c.length > 100) {
      setError('Indica tu carrera (entre 3 y 100 caracteres).')
      return
    }
    if (!Number.isInteger(s) || s < 1 || s > 12) {
      setError('El semestre debe ser un número entero entre 1 y 12.')
      return
    }

    setGuardando(true)
    try {
      const { error: errUpd } = await supabase
        .from('perfiles')
        .update({ nombre: n, carrera: c, semestre: s })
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
    <div className="card" style={{ maxWidth: 560, margin: '16px auto' }}>
      <h1>Perfil del participante</h1>
      <p className="subtitle">
        Completa tus datos académicos antes de iniciar la evaluación.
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
          <label htmlFor="p-carrera">Carrera</label>
          <input
            id="p-carrera"
            type="text"
            value={carrera}
            onChange={(e) => setCarrera(e.target.value)}
            placeholder="Ej. Ingeniería en Tecnologías de la Información"
            minLength={3}
            maxLength={100}
            required
          />
        </div>

        <div className="field">
          <label htmlFor="p-semestre">Semestre (1–12)</label>
          <input
            id="p-semestre"
            type="number"
            min={1}
            max={12}
            value={semestre}
            onChange={(e) => setSemestre(e.target.value)}
            placeholder="Ej. 5"
            required
          />
        </div>

        <div className="actions">
          <button type="submit" className="btn btn-primary" disabled={guardando}>
            {guardando ? 'Guardando...' : 'Guardar y continuar'}
          </button>
        </div>
      </form>
    </div>
  )
}
