import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

import SesionProvider from '../../contextos/SesionProvider'
import CarritoProvider from '../../contextos/CarritoProvider'
import CatalogoProvider from '../../contextos/CatalogoProvider'
import App from '../../App'
import RutaActual from './RutaActual'

// Productos de ejemplo para las pruebas (no dependen del catálogo real)
export const manzanas = {
  id: 'FR001', // tiene 20% de descuento: paga $960
  nombre: 'Manzanas Fuji',
  precio: 1200,
  unidad: 'kilo',
  imagen: '/imagenes/manzanas.jpg'
}

export const naranjas = {
  id: 'FR002', // sin oferta
  nombre: 'Naranjas Valencia',
  precio: 1000,
  unidad: 'kilo',
  imagen: '/imagenes/naranjas.jpg',
  stock: 3
}

// Devuelve la ruta en la que quedó la aplicación (por ejemplo "/admin/productos")
export function rutaActual() {
  return screen.getByTestId('ruta-actual').textContent
}

// Muestra un componente con router y los contextos de carrito y sesión,
// igual que en la aplicación real (ver main.jsx).
// Con conCatalogo: true también descarga el catálogo desde la API (CatalogoProvider).
export function renderizarConProveedores(ui, { ruta = '/', conCatalogo = false } = {}) {
  const contenido = conCatalogo ? <CatalogoProvider>{ui}</CatalogoProvider> : ui

  return render(
    <MemoryRouter initialEntries={[ruta]}>
      <SesionProvider>
        <CarritoProvider>
          {contenido}
          <RutaActual />
        </CarritoProvider>
      </SesionProvider>
    </MemoryRouter>
  )
}

// Muestra la aplicación completa (encabezado + rutas + pie) en una ruta dada,
// con los mismos proveedores que main.jsx (sesión, carrito y catálogo).
export function renderizarApp(ruta = '/') {
  return renderizarConProveedores(<App />, { ruta, conCatalogo: true })
}
