import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './context/AuthContext'
import Layout from './components/Layout'
import LoginPage from './pages/LoginPage'
import PerfilPage from './pages/PerfilPage'
import PreparacionPage from './pages/PreparacionPage'
import EscenarioPage from './pages/EscenarioPage'
import PausaPage from './pages/PausaPage'
import CierrePage from './pages/CierrePage'

function RutaProtegida({ children, requierePerfil = true }) {
  const { user, perfilCompleto, cargando } = useAuth()

  if (cargando) {
    return (
      <div className="card">
        <p>Cargando sesión...</p>
      </div>
    )
  }
  if (!user) {
    return <Navigate to="/login" replace />
  }
  if (requierePerfil && !perfilCompleto) {
    return <Navigate to="/perfil" replace />
  }
  return children
}

function RutaPublica({ children }) {
  const { user, perfilCompleto, cargando } = useAuth()
  if (cargando) {
    return (
      <div className="card">
        <p>Cargando sesión...</p>
      </div>
    )
  }
  if (user) {
    return <Navigate to={perfilCompleto ? '/preparacion' : '/perfil'} replace />
  }
  return children
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Layout>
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
            <Route path="*" element={<Navigate to="/login" replace />} />
          </Routes>
        </Layout>
      </AuthProvider>
    </BrowserRouter>
  )
}
