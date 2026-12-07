import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

export default function Layout({ children }) {
  const { user, perfil, cerrarSesion } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()

  const path = location.pathname
  const esRutaAdmin = path.startsWith('/admin')
  const esLoginAdmin = path === '/admin/login'
  const esLoginEstudiante = path === '/login'
  const esPrivacidad = path === '/privacidad'
  const esModoRegistro = esLoginEstudiante && searchParams.get('modo') === 'registro'

  async function manejarSalida() {
    await cerrarSesion()
    navigate(esRutaAdmin ? '/admin/login' : '/login', { replace: true })
  }

  function dispararActualizacionAdmin() {
    window.dispatchEvent(new CustomEvent('admin-refresh'))
  }

  function alternarMenuAdmin() {
    window.dispatchEvent(new CustomEvent('admin-toggle-menu'))
  }

  const esFullBleed = path === '/admin' || (esLoginEstudiante && !esModoRegistro)

  return (
    <>
      <header className="topbar">
        <div className="topbar-left">
          {user && esRutaAdmin && !esLoginAdmin && (
            <button
              type="button"
              className="hamburger-btn"
              onClick={alternarMenuAdmin}
              aria-label="Abrir menú del administrador"
              title="Menú de administración"
            >
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <line x1="3" y1="6" x2="21" y2="6" />
                <line x1="3" y1="12" x2="21" y2="12" />
                <line x1="3" y1="18" x2="21" y2="18" />
              </svg>
            </button>
          )}

          <div className="topbar-brand">
            <span className="brand-icon" aria-hidden="true">
              <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
                <path
                  d="M2 8H4L5.5 4L8 12L10.5 5.5L12 8H14"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
            <span>Ruido y Atención</span>
            {esRutaAdmin && <span className="admin-pill">ADMIN</span>}
          </div>
        </div>

        <div className="topbar-right">
          {/* En /login (modo iniciar sesión y sin sesión activa): enlace exclusivo a Panel Admin en nueva pestaña */}
          {!user && esLoginEstudiante && !esModoRegistro && (
            <a
              href="/admin/login"
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-ghost"
            >
              Panel Admin ↗
            </a>
          )}

          {/* En /login?modo=registro: botón volver a Iniciar sesión */}
          {!user && esModoRegistro && (
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setSearchParams({})}
            >
              ← Volver
            </button>
          )}

          {/* En /admin/login o /privacidad (sin sesión): botón para regresar al inicio */}
          {(esLoginAdmin || (esPrivacidad && !user)) && (
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => navigate('/login')}
            >
              ← Volver al inicio de sesión
            </button>
          )}

          {/* En /admin (autenticado): Actualizar + Cerrar sesión (sin botón de volver a la prueba) */}
          {user && esRutaAdmin && !esLoginAdmin && (
            <>
              <button type="button" className="btn btn-ghost" onClick={dispararActualizacionAdmin}>
                Actualizar
              </button>
              <button type="button" className="btn btn-ghost" onClick={manejarSalida}>
                Cerrar sesión
              </button>
            </>
          )}

          {/* En pantallas de estudiante autenticado: nombre + Cerrar sesión */}
          {user && !esRutaAdmin && (
            <>
              <span className="topbar-username">{perfil?.nombre || user.email}</span>
              <button type="button" className="btn btn-ghost" onClick={manejarSalida}>
                Cerrar sesión
              </button>
            </>
          )}
        </div>
      </header>

      <main className={esFullBleed ? 'container-wide' : 'container'}>{children}</main>
    </>
  )
}
