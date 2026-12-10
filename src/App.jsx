import { Suspense, lazy } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './context/AuthContext'
import Layout from './components/Layout'
import LoginPage from './pages/LoginPage'

const PerfilPage = lazy(() => import('./pages/PerfilPage'))
const PreparacionPage = lazy(() => import('./pages/PreparacionPage'))
const EscenarioPage = lazy(() => import('./pages/EscenarioPage'))
const PausaPage = lazy(() => import('./pages/PausaPage'))
const CierrePage = lazy(() => import('./pages/CierrePage'))
const PrivacidadPage = lazy(() => import('./pages/PrivacidadPage'))
const AdminPage = lazy(() => import('./pages/AdminPage'))

function PantallaCarga() {
  return (
    <div className="card" style={{ maxWidth: 480, margin: '40px auto', textAlign: 'center' }}>
      <p style={{ margin: 0, color: 'var(--muted)' }}>Cargando sesión...</p>
    </div>
  )
}

function RutaProtegida({ children, requierePerfil = true }) {
  const { user, perfil, perfilCompleto, cargando } = useAuth()

  if (cargando) return <PantallaCarga />
  if (!user) return <Navigate to="/login" replace />
  if (perfil?.rol === 'admin' || user?.app_metadata?.rol === 'admin') {
    return <Navigate to="/admin" replace />
  }
  if (requierePerfil && !perfilCompleto) {
    return <Navigate to="/perfil" replace />
  }
  return children
}

function RutaPublica({ children }) {
  const { user, perfil, perfilCompleto, cargando } = useAuth()
  if (cargando) return <PantallaCarga />
  if (user) {
    if (perfil?.rol === 'admin' || user?.app_metadata?.rol === 'admin') {
      return <Navigate to="/admin" replace />
    }
    return <Navigate to={perfilCompleto ? '/preparacion' : '/perfil'} replace />
  }
  return children
}

function RutaAdmin({ children }) {
  const { user, perfil, cargando } = useAuth()
  if (cargando) return <PantallaCarga />
  if (!user) return <Navigate to="/login" replace />
  const esAdmin = perfil?.rol === 'admin' || user?.app_metadata?.rol === 'admin'
  if (!esAdmin) return <Navigate to="/preparacion" replace />
  return children
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Layout>
          <Suspense fallback={<PantallaCarga />}>
            <Routes>
              <Route
                path="/login"
                element={
                  <RutaPublica>
                    <LoginPage />
                  </RutaPublica>
                }
              />
              <Route
                path="/perfil"
                element={
                  <RutaProtegida requierePerfil={false}>
                    <PerfilPage />
                  </RutaProtegida>
                }
              />
              <Route
                path="/preparacion"
                element={
                  <RutaProtegida>
                    <PreparacionPage />
                  </RutaProtegida>
                }
              />
              <Route
                path="/escenario/:pos"
                element={
                  <RutaProtegida>
                    <EscenarioPage />
                  </RutaProtegida>
                }
              />
              <Route
                path="/pausa"
                element={
                  <RutaProtegida>
                    <PausaPage />
                  </RutaProtegida>
                }
              />
              <Route
                path="/cierre"
                element={
                  <RutaProtegida>
                    <CierrePage />
                  </RutaProtegida>
                }
              />
              <Route path="/privacidad" element={<PrivacidadPage />} />
              <Route
                path="/admin"
                element={
                  <RutaAdmin>
                    <AdminPage />
                  </RutaAdmin>
                }
              />
              <Route path="*" element={<Navigate to="/login" replace />} />
            </Routes>
          </Suspense>
        </Layout>
      </AuthProvider>
    </BrowserRouter>
  )
}
