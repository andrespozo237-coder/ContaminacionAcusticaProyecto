import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

export default function Layout({ children }) {
  const { user, perfil, cerrarSesion } = useAuth()
  const navigate = useNavigate()

  async function manejarSalida() {
    await cerrarSesion()
    navigate('/login')
  }

  return (
    <>
      <header className="topbar">
        <div className="topbar-brand">Ruido y Atención · ESPE</div>
        {user && (
          <div className="topbar-user">
            <span>{perfil?.nombre || user.email}</span>
            {perfil?.rol === 'admin' && <span className="badge">Admin</span>}
            <button type="button" className="btn btn-ghost" onClick={manejarSalida}>
              Cerrar sesión
            </button>
          </div>
        )}
      </header>
      <main className="container">{children}</main>
    </>
  )
}
