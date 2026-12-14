
import { Link } from 'react-router-dom'
import { DATOS_CONTACTO } from '../../datos/contacto'
import useSesion from '../../contextos/useSesion'
import { esVendedor } from '../../funciones/roles'

export default function PiePagina() {
  const { usuario } = useSesion()

  // El Vendedor solo ve productos y órdenes: el pie no le ofrece enlaces a otras páginas
  const vendedor = esVendedor(usuario)

  return (
    <footer>
      <div className={`footer-contenido ${vendedor ? 'footer-contenido-reducido' : ''}`}>
        <div className="footer-marca">
          <h2>🌱 HuertoHogar</h2>
          <p>
            Conectamos a las familias chilenas con productos
            frescos, naturales y de productores locales.
          </p>
        </div>

        {!vendedor && (
          <nav className="footer-seccion" aria-label="Enlaces del sitio">
            <h3>Enlaces</h3>
            <Link to="/">Inicio</Link>
            <Link to="/productos">Productos</Link>
            <Link to="/nosotros">Nosotros</Link>
            <Link to="/blogs">Blogs</Link>
          </nav>
        )}

        {/* <address>: etiqueta HTML para los datos de contacto */}
        <address className="footer-seccion">
          <h3>Contacto</h3>

          <a href={`mailto:${DATOS_CONTACTO.correo}`}>
            <span aria-hidden="true">📧 </span>
            {DATOS_CONTACTO.correo}
          </a>

          <p>
            <span aria-hidden="true">📍 </span>
            {DATOS_CONTACTO.ubicacion}
          </p>

          <a href={`tel:${DATOS_CONTACTO.telefonoEnlace}`}>
            <span aria-hidden="true">📞 </span>
            {DATOS_CONTACTO.telefono}
          </a>
        </address>

        {!vendedor && (
          <nav className="footer-seccion" aria-label="Mi cuenta y ayuda">
            <h3>Mi cuenta y ayuda</h3>
            <Link to="/contacto">Contacto</Link>

            {/* Con la sesión iniciada no tiene sentido ofrecer iniciar sesión ni registrarse */}
            {!usuario && (
              <>
                <Link to="/iniciar-sesion">Iniciar sesión</Link>
                <Link to="/registro">Registrarse</Link>
              </>
            )}
          </nav>
        )}
      </div>

      <div className="footer-inferior">
        <p>© 2026 HuertoHogar - Del campo al hogar</p>
      </div>
    </footer>
  )
}
