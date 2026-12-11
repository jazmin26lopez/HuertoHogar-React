import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { useState } from 'react'
import { render, screen, fireEvent, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Link } from 'react-router-dom'

import Encabezado from '../../componentes/compartidos/Encabezado'
import PiePagina from '../../componentes/compartidos/PiePagina'
import ScrollArriba from '../../componentes/compartidos/ScrollArriba'
import PaginaPendiente from '../../componentes/compartidos/PaginaPendiente'
import ImagenProducto from '../../componentes/compras/ImagenProducto'
import TarjetaOferta from '../../componentes/compras/TarjetaOferta'
import DetalleOrden from '../../componentes/compras/DetalleOrden'
import EnlaceCarrito from '../../componentes/compras/EnlaceCarrito'
import TarjetaProducto from '../../componentes/tienda/TarjetaProducto'
import CampoFormulario from '../../componentes/formularios/CampoFormulario'
import SelectorRegionComuna from '../../componentes/formularios/SelectorRegionComuna'
import RutaProtegida from '../../componentes/usuarios/RutaProtegida'
import RutaTienda from '../../componentes/usuarios/RutaTienda'
import useCarrito from '../../contextos/useCarrito'
import useSesion from '../../contextos/useSesion'
import { CLAVE_CARRITO } from '../../servicios/carritoServicio'
import { obtenerUsuarioActual } from '../../servicios/sesionServicio'
import { instalarApiFalsa, iniciarSesionComo } from '../apoyo/apiFalsa'
import { renderizarConProveedores, rutaActual, manzanas, naranjas } from '../apoyo/utilidades'

// Pruebas de componentes: renderizado, props, eventos, estado y manipulación del DOM

let api

beforeEach(() => {
  api = instalarApiFalsa()
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('Encabezado y menú de sesión', () => {
  it('DOM: el botón del menú agrega y quita la clase "show" y actualiza aria-expanded', async () => {
    const usuario = userEvent.setup()
    renderizarConProveedores(<Encabezado />, { ruta: '/productos' })

    const boton = screen.getByRole('button', { name: 'Abrir menú' })
    const menu = document.getElementById('menuHuertoHogar')

    expect(menu).not.toHaveClass('show')
    expect(boton).toHaveAttribute('aria-expanded', 'false')

    await usuario.click(boton)
    expect(menu).toHaveClass('collapse', 'navbar-collapse', 'show')
    expect(boton).toHaveAttribute('aria-expanded', 'true')

    // al elegir un enlace el menú se cierra solo
    await usuario.click(screen.getByRole('link', { name: 'Ofertas' }))
    expect(menu).not.toHaveClass('show')
    expect(rutaActual()).toBe('/ofertas')
  })

  it('DOM: el menú también se cierra al tocar la marca o el carrito', async () => {
    const usuario = userEvent.setup()
    renderizarConProveedores(<Encabezado />, { ruta: '/productos' })
    const boton = screen.getByRole('button', { name: 'Abrir menú' })
    const menu = document.getElementById('menuHuertoHogar')

    await usuario.click(boton)
    await usuario.click(screen.getByRole('link', { name: /HuertoHogar/ }))
    expect(menu).not.toHaveClass('show')
    expect(rutaActual()).toBe('/')

    await usuario.click(boton)
    await usuario.click(screen.getByRole('link', { name: /Carrito/ }))
    expect(menu).not.toHaveClass('show')
    expect(rutaActual()).toBe('/carrito')
  })

  it('DOM: marca con la clase "active" el enlace de la página actual', () => {
    renderizarConProveedores(<Encabezado />, { ruta: '/productos' })

    expect(screen.getByRole('link', { name: 'Productos' })).toHaveClass('nav-link', 'active')
    expect(screen.getByRole('link', { name: 'Inicio' })).not.toHaveClass('active')
  })

  it('sin sesión muestra Iniciar sesión y Registrarse, y el carrito con su total', () => {
    localStorage.setItem(CLAVE_CARRITO, JSON.stringify([{ id: 'FR001', precio: 960, cantidad: 2 }]))
    renderizarConProveedores(<Encabezado />)

    expect(screen.getByRole('link', { name: 'Iniciar sesión' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Registrarse' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Carrito \$1\.920/ })).toHaveAttribute('href', '/carrito')
  })

  it('el Vendedor no ve la tienda ni el carrito: solo Productos y Órdenes', () => {
    iniciarSesionComo(api, 'vendedor@duoc.cl')
    renderizarConProveedores(<Encabezado />)

    expect(screen.queryByRole('link', { name: 'Inicio' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Carrito/ })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Productos' })).toHaveAttribute('href', '/admin/productos')
    expect(screen.getByRole('link', { name: 'Órdenes' })).toHaveAttribute('href', '/admin/pedidos')
    expect(screen.getByRole('link', { name: /HuertoHogar/ })).toHaveAttribute('href', '/admin/productos')
  })

  it('el Administrador ve Administración y al cerrar sesión vuelve al inicio sin sesión', async () => {
    const usuario = userEvent.setup()
    iniciarSesionComo(api, 'admin@duoc.cl')
    renderizarConProveedores(<Encabezado />, { ruta: '/admin' })

    expect(screen.getByText('Hola, Administrador')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Administración' })).toHaveClass('active')

    await usuario.click(screen.getByRole('button', { name: 'Cerrar sesión' }))

    expect(obtenerUsuarioActual()).toBeNull()
    expect(rutaActual()).toBe('/')
    expect(screen.getByRole('link', { name: 'Iniciar sesión' })).toBeInTheDocument()
  })
})

describe('Pie de página', () => {
  it('ofrece iniciar sesión solo a quien no tiene sesión', () => {
    const { unmount } = renderizarConProveedores(<PiePagina />)
    const pie = screen.getByRole('contentinfo')

    expect(within(pie).getByRole('link', { name: 'Iniciar sesión' })).toBeInTheDocument()
    expect(within(pie).getByRole('link', { name: /contacto@huertohogar\.cl/ }))
      .toHaveAttribute('href', 'mailto:contacto@huertohogar.cl')
    unmount()

    iniciarSesionComo(api, 'cliente@gmail.com')
    renderizarConProveedores(<PiePagina />)
    expect(screen.queryByRole('link', { name: 'Iniciar sesión' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Contacto' })).toBeInTheDocument()
  })

  it('DOM: para el Vendedor usa la clase reducida y oculta los enlaces', () => {
    iniciarSesionComo(api, 'vendedor@duoc.cl')
    const { container } = renderizarConProveedores(<PiePagina />)

    expect(container.querySelector('.footer-contenido')).toHaveClass('footer-contenido-reducido')
    expect(screen.queryByRole('heading', { name: 'Enlaces' })).not.toBeInTheDocument()
    expect(screen.getByText('© 2026 HuertoHogar - Del campo al hogar')).toBeInTheDocument()
  })
})

describe('Componentes compartidos', () => {
  it('ScrollArriba sube la página cada vez que cambia la ruta', async () => {
    const usuario = userEvent.setup()
    const subir = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})

    render(
      <MemoryRouter initialEntries={['/']}>
        <ScrollArriba />
        <Link to="/productos">Ir a productos</Link>
      </MemoryRouter>
    )

    expect(subir).toHaveBeenCalledTimes(1)
    expect(subir).toHaveBeenCalledWith({ top: 0, left: 0, behavior: 'instant' })

    await usuario.click(screen.getByRole('link', { name: 'Ir a productos' }))
    expect(subir).toHaveBeenCalledTimes(2)
  })

  it('PaginaPendiente muestra el título que recibe por props', () => {
    render(
      <MemoryRouter>
        <PaginaPendiente titulo="Página no encontrada" />
      </MemoryRouter>
    )

    expect(screen.getByRole('heading', { name: 'Página no encontrada' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Volver al inicio' })).toHaveAttribute('href', '/')
  })

  it('useCarrito y useSesion avisan si se usan fuera de su proveedor', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})

    function UsaCarrito() {
      useCarrito()
      return null
    }

    function UsaSesion() {
      useSesion()
      return null
    }

    expect(() => render(<UsaCarrito />)).toThrow('useCarrito debe usarse dentro de <CarritoProvider>')
    expect(() => render(<UsaSesion />)).toThrow('useSesion debe usarse dentro de <SesionProvider>')
  })
})

describe('Componentes de compras y tienda', () => {
  it('DOM: ImagenProducto reemplaza la imagen rota por la de respaldo una sola vez', () => {
    render(<ImagenProducto producto={{ nombre: 'Kiwi', imagen: '/imagenes/no-existe.jpg' }} tamano={40} />)
    const imagen = screen.getByRole('img', { name: 'Kiwi' })

    expect(imagen).toHaveAttribute('width', '40')
    expect(imagen.src).toMatch(/no-existe\.jpg$/)

    fireEvent.error(imagen)
    expect(imagen.src).toMatch(/placeholder\.svg$/)

    // si el respaldo también falla, no vuelve a cambiarla (evita un bucle infinito)
    fireEvent.error(imagen)
    expect(imagen.src).toMatch(/placeholder\.svg$/)
  })

  it('ImagenProducto usa la imagen de respaldo si el producto no trae imagen', () => {
    render(<ImagenProducto producto={{ nombre: 'Sin foto' }} />)

    expect(screen.getByRole('img', { name: 'Sin foto' })).toHaveAttribute('src', '/imagenes/placeholder.svg')
    expect(screen.getByRole('img', { name: 'Sin foto' })).toHaveAttribute('width', '56')
  })

  it('TarjetaProducto muestra los datos recibidos y avisa al hacer clic en agregar', async () => {
    const usuario = userEvent.setup()
    const alAgregar = vi.fn()

    render(
      <MemoryRouter>
        <TarjetaProducto producto={naranjas} alAgregar={alAgregar} />
      </MemoryRouter>
    )

    expect(screen.getByRole('heading', { name: 'Naranjas Valencia' })).toBeInTheDocument()
    expect(screen.getByText(/1\.000/)).toHaveTextContent('/ kilo')
    expect(screen.getByRole('link', { name: 'Ver detalle' })).toHaveAttribute('href', '/productos/FR002')

    await usuario.click(screen.getByRole('button', { name: 'Agregar al carrito' }))
    expect(alAgregar).toHaveBeenCalledWith(naranjas)
  })

  it('TarjetaOferta muestra el precio anterior tachado, el final y el porcentaje', async () => {
    const usuario = userEvent.setup()
    const alAgregar = vi.fn()

    const { container } = render(
      <MemoryRouter>
        <TarjetaOferta producto={manzanas} alAgregar={alAgregar} />
      </MemoryRouter>
    )

    expect(screen.getByText('-20%')).toHaveClass('badge', 'bg-danger')
    expect(container.querySelector('del')).toHaveTextContent('$1.200')
    expect(screen.getByText(/\$960/)).toHaveClass('precio')

    await usuario.click(screen.getByRole('button', { name: 'Agregar al carrito' }))
    expect(alAgregar).toHaveBeenCalledTimes(1)
  })

  it('DetalleOrden muestra la boleta en campos de solo lectura y respeta etiquetaTotal', () => {
    const orden = {
      cliente: { nombre: 'Ana', apellidos: 'Pérez', correo: 'ana@gmail.com' },
      direccion: { calle: 'Los Olivos 1', departamento: '', region: 'Región Metropolitana', comuna: 'Maipú', indicaciones: '' },
      entrega: { nombre: 'Retiro en tienda' },
      items: [{ id: 'FR001', nombre: 'Manzanas Fuji', precio: 960, cantidad: 2, imagen: '/imagenes/manzanas.jpg' }],
      subtotal: 1920,
      envio: 0,
      total: 1920,
      fecha: '2026-11-20T15:30:00'
    }

    const { rerender } = render(<DetalleOrden orden={orden} />)

    expect(screen.getByLabelText('Nombre')).toHaveValue('Ana')
    expect(screen.getByLabelText('Nombre')).toHaveAttribute('readonly')
    expect(screen.getByLabelText('Tipo de entrega')).toHaveValue('Retiro en tienda')
    expect(screen.getByText(/Envío gratis/)).toBeInTheDocument()
    expect(screen.getByTestId('total-orden')).toHaveTextContent('Total pagado: $1.920')

    rerender(<DetalleOrden orden={{ ...orden, envio: 3000, total: 4920 }} etiquetaTotal="Total a pagar" />)
    expect(screen.getByText(/Envío \$3\.000/)).toBeInTheDocument()
    expect(screen.getByTestId('total-orden')).toHaveTextContent('Total a pagar: $4.920')
  })

  it('EnlaceCarrito se marca activo en la página del carrito', () => {
    renderizarConProveedores(<ul><EnlaceCarrito /></ul>, { ruta: '/carrito' })

    expect(screen.getByRole('link', { name: /Carrito \$0/ })).toHaveClass('active')
  })
})

describe('Campos de formulario', () => {
  it('CampoFormulario dibuja textarea o select según el tipo y muestra la ayuda sin error', () => {
    const { rerender } = render(
      <CampoFormulario id="mensaje" etiqueta="Mensaje" tipo="textarea" valor="" alCambiar={() => {}} ayuda="Máximo 500" />
    )

    expect(screen.getByLabelText('Mensaje').tagName).toBe('TEXTAREA')
    expect(screen.getByText('Máximo 500')).toHaveClass('form-text')

    rerender(
      <CampoFormulario id="pago" etiqueta="Pago" tipo="select" valor="b" alCambiar={() => {}} error="Elige uno" ayuda="Ayuda">
        <option value="a">A</option>
        <option value="b">B</option>
      </CampoFormulario>
    )

    const select = screen.getByLabelText('Pago')
    expect(select).toHaveClass('form-select', 'is-invalid')
    expect(select).toHaveValue('b')
    expect(select).toHaveAttribute('aria-describedby', 'pago-error')
    expect(screen.queryByText('Ayuda')).not.toBeInTheDocument()
  })

  it('SelectorRegionComuna habilita la comuna solo después de elegir región y la limpia al cambiarla', async () => {
    const usuario = userEvent.setup()

    function Formulario() {
      const [ubicacion, setUbicacion] = useState({ region: '', comuna: '' })
      return <SelectorRegionComuna {...ubicacion} alCambiar={setUbicacion} errorComuna="" />
    }

    render(<Formulario />)
    const region = screen.getByLabelText('Región')
    const comuna = screen.getByLabelText('Comuna')

    expect(comuna).toBeDisabled()
    expect(region).toHaveAttribute('autocomplete', 'address-level1')

    await usuario.selectOptions(region, 'Región Metropolitana')
    expect(comuna).toBeEnabled()
    expect(within(comuna).getByRole('option', { name: 'Maipú' })).toBeInTheDocument()

    await usuario.selectOptions(comuna, 'Maipú')
    expect(comuna).toHaveValue('Maipú')

    // al cambiar de región la comuna anterior deja de ser válida y se limpia
    await usuario.selectOptions(region, 'Región de Valparaíso')
    expect(comuna).toHaveValue('')
    expect(within(comuna).queryByRole('option', { name: 'Maipú' })).not.toBeInTheDocument()
  })
})

describe('Rutas protegidas', () => {
  it('sin sesión RutaProtegida manda a iniciar sesión', () => {
    renderizarConProveedores(
      <RutaProtegida roles={['Administrador']}>
        <p>Contenido privado</p>
      </RutaProtegida>
    )

    expect(screen.queryByText('Contenido privado')).not.toBeInTheDocument()
    expect(rutaActual()).toBe('/iniciar-sesion')
  })

  it('con un rol sin permiso muestra "Acceso restringido"; con el rol correcto muestra el contenido', () => {
    iniciarSesionComo(api, 'cliente@gmail.com')
    const { unmount } = renderizarConProveedores(
      <RutaProtegida roles={['Administrador']}>
        <p>Contenido privado</p>
      </RutaProtegida>
    )

    expect(screen.getByRole('heading', { name: 'Acceso restringido' })).toBeInTheDocument()
    unmount()

    iniciarSesionComo(api, 'admin@duoc.cl')
    renderizarConProveedores(
      <RutaProtegida roles={['Administrador']}>
        <p>Contenido privado</p>
      </RutaProtegida>
    )
    expect(screen.getByText('Contenido privado')).toBeInTheDocument()
  })

  it('RutaTienda deja pasar al Cliente y lleva al Vendedor a su panel', () => {
    iniciarSesionComo(api, 'cliente@gmail.com')
    const { unmount } = renderizarConProveedores(<RutaTienda><p>Tienda</p></RutaTienda>)
    expect(screen.getByText('Tienda')).toBeInTheDocument()
    unmount()

    iniciarSesionComo(api, 'vendedor@duoc.cl')
    renderizarConProveedores(
      <RutaTienda destinoVendedor="/admin/productos/FR001"><p>Tienda</p></RutaTienda>
    )
    expect(screen.queryByText('Tienda')).not.toBeInTheDocument()
    expect(rutaActual()).toBe('/admin/productos/FR001')
  })
})
