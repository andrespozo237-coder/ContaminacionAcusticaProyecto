import { Link } from 'react-router-dom'

export default function PrivacidadPage() {
  return (
    <div style={{ maxWidth: 820, margin: '0 auto' }}>
      <div className="card">
        <span className="kicker">Universidad de las Fuerzas Armadas ESPE · Estudio Académico</span>
        <h1>Política de privacidad y uso de datos</h1>
        <p className="subtitle">
          Información sobre el tratamiento de datos en la plataforma{' '}
          <strong>Evaluación de la contaminación acústica y su efecto sobre la atención y el rendimiento académico</strong>.
        </p>

        <div className="form-grid" style={{ gap: 20 }}>
          <section>
            <h2 style={{ fontSize: '1.12rem', marginBottom: 6 }}>1. Responsables y finalidad</h2>
            <p style={{ margin: 0, color: 'var(--muted)' }}>
              Esta plataforma web forma parte de un proyecto de investigación universitaria de la
              Universidad de las Fuerzas Armadas ESPE. Su propósito es exclusivamente académico y
              estadístico, sin fines comerciales ni publicitarios.
            </p>
          </section>

          <section>
            <h2 style={{ fontSize: '1.12rem', marginBottom: 6 }}>2. Datos de cuenta y autenticación (Google y Supabase)</h2>
            <p style={{ margin: 0, color: 'var(--muted)' }}>
              Al iniciar sesión con Google o mediante correo y contraseña en Supabase Auth, solo
              accedemos a tu <strong>nombre</strong>, <strong>correo electrónico</strong> e
              identificador de cuenta, junto con el <strong>departamento/carrera</strong> y{' '}
              <strong>semestre</strong> que selecciones en tu perfil. Esta información se utiliza
              únicamente para identificar tu sesión, evitar duplicados y agrupar los resultados
              estadísticos del estudio. No vendemos, alquilamos ni transferimos tus datos a terceros.
            </p>
          </section>

          <section>
            <h2 style={{ fontSize: '1.12rem', marginBottom: 6 }}>3. Procesamiento local de cámara y audio</h2>
            <p style={{ margin: 0, color: 'var(--muted)' }}>
              La detección de atención visual (MediaPipe Face Landmarker y clasificador Random
              Forest) y el análisis espectral de audio (Web Audio API) se ejecutan{' '}
              <strong>100 % de forma local en tu navegador</strong>. En ningún momento se graban,
              almacenan ni envían imágenes, videos ni grabaciones de micrófono o cámara a servidores
              externos.
            </p>
          </section>

          <section>
            <h2 style={{ fontSize: '1.12rem', marginBottom: 6 }}>4. Métricas registradas en la base de datos</h2>
            <p style={{ margin: 0, color: 'var(--muted)' }}>
              En Supabase (PostgreSQL con seguridad por fila RLS) únicamente se guardan métricas
              numéricas agregadas por participante y escenario: respuestas de comprensión lectora,
              tiempos de lectura y respuesta, porcentaje estimado de atención visual, conteo de
              distracciones, picos sonoros simulados y cambios de pestaña.
            </p>
          </section>

          <section>
            <h2 style={{ fontSize: '1.12rem', marginBottom: 6 }}>5. Retiro voluntario y contacto</h2>
            <p style={{ margin: 0, color: 'var(--muted)' }}>
              La participación en la prueba es voluntaria y puedes cerrar tu sesión en cualquier
              momento. Para solicitar aclaraciones o la eliminación de tus registros asociados al
              estudio, escribe a{' '}
              <a href="mailto:andrespozo237@gmail.com" style={{ color: 'var(--text)' }}>
                andrespozo237@gmail.com
              </a>
              .
            </p>
          </section>
        </div>

        <div className="actions" style={{ marginTop: 28 }}>
          <Link to="/login" className="btn btn-primary" style={{ textDecoration: 'none' }}>
            Volver al inicio de sesión
          </Link>
        </div>
      </div>
    </div>
  )
}
