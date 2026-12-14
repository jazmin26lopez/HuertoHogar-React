import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { screen, within, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { agregarItem } from '../../funciones/carrito'
import { guardarCarrito, obtenerCarrito } from '../../servicios/carritoServicio'
import { cargarProductos, obtenerProductoPorId } from '../../servicios/productosServicio'
import { obtenerBorrador, obtenerOrdenPorId } from '../../servicios/ordenesServicio'
import { instalarApiFalsa, iniciarSesionComo } from '../apoyo/apiFalsa'
import { renderizarApp, rutaActual } from '../apoyo/utilidades'

// Pruebas del flujo de compra completo: carrito → checkout → POST /boletas → compra exitosa o fallida

let api

beforeEach(async () => {
  api = instalarApiFalsa()
  await cargarProductos()
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

// Deja productos del catálogo en el carrito guardado, por ejemplo [['FR001', 2], ['FR002', 1]]
function llenarCarrito(pedidos) {
  const items = pedidos.reduce(
    (lista, [codigo, cantidad]) => agregarItem(lista, obtenerProductoPorId(codigo), cantidad),
    []
  )
  guardarCarrito(items)
}

function filaDe(nombre) {
  return screen.getByText(nombre, { selector: 'td' }).closest('tr')
}

describe('Carrito', () => {
  it('vacío invita a ver productos y sugiere productos para agregar', async () => {
    const usuario = userEvent.setup()
    renderizarApp('/carrito')

    expect(screen.getByRole('heading', { name: 'Tu carrito está vacío' })).toBeInTheDocument()

    const sugerencias = screen.getByRole('region', { name: 'También podrías agregar esto' })
    expect(within(sugerencias).getAllByRole('article')).toHaveLength(5)

    // el producto en oferta muestra su precio anterior tachado
    const manzanas = within(sugerencias).getByRole('heading', { name: 'Manzanas Fuji' }).closest('article')
    expect(manzanas.querySelector('del')).toHaveTextContent('$1.200')

    await usuario.click(within(sugerencias).getByRole('button', { name: /Añadir\s*Manzanas Fuji al carrito/ }))

    expect(screen.getByText('Manzanas Fuji se agregó al carrito.')).toBeInTheDocument()
    expect(screen.getByTestId('total-carrito')).toHaveTextContent('$960')
    // ya está en el carrito: deja de sugerirse
    expect(within(sugerencias).getAllByRole('article')).toHaveLength(4)
  })

  it('una sugerencia agotada no se agrega', async () => {
    const usuario = userEvent.setup()
    renderizarApp('/carrito')

    await usuario.click(screen.getByRole('button', { name: /Añadir\s*Plátanos Cavendish al carrito/ }))
    expect(screen.getByText('No hay más stock disponible de Plátanos Cavendish.')).toBeInTheDocument()
  })

  it('cambia cantidades con los botones y el campo, respetando el stock', async () => {
    const usuario = userEvent.setup()
    llenarCarrito([['FR001', 2], ['FR002', 1]])
    renderizarApp('/carrito')

    expect(screen.getByTestId('total-carrito')).toHaveTextContent('$2.920')
    expect(within(filaDe('Manzanas Fuji')).getByText('Oferta')).toHaveClass('badge')

    const disminuir = screen.getByRole('button', { name: 'Disminuir cantidad de Naranjas Valencia' })
    const aumentar = screen.getByRole('button', { name: 'Aumentar cantidad de Naranjas Valencia' })
    expect(disminuir).toBeDisabled()

    await usuario.click(aumentar)
    await usuario.click(aumentar)
    expect(screen.getByLabelText('Cantidad de Naranjas Valencia')).toHaveValue(3)
    // stock de naranjas = 3: el botón + se deshabilita
    expect(aumentar).toBeDisabled()
    expect(disminuir).toBeEnabled()

    await usuario.click(disminuir)
    expect(screen.getByLabelText('Cantidad de Naranjas Valencia')).toHaveValue(2)

    fireEvent.change(screen.getByLabelText('Cantidad de Manzanas Fuji'), { target: { value: '5' } })
    expect(within(filaDe('Manzanas Fuji')).getByText('$4.800')).toBeInTheDocument()
    expect(screen.getByTestId('total-carrito')).toHaveTextContent('$6.800')
    expect(obtenerCarrito().find((item) => item.id === 'FR001').cantidad).toBe(5)
  })

  it('un producto sin stock informado no tiene tope en el carrito', async () => {
    const usuario = userEvent.setup()
    llenarCarrito([['PL001', 40]])
    renderizarApp('/carrito')

    expect(screen.getByLabelText('Cantidad de Leche Entera')).not.toHaveAttribute('max')
    await usuario.click(screen.getByRole('button', { name: 'Aumentar cantidad de Leche Entera' }))
    expect(screen.getByLabelText('Cantidad de Leche Entera')).toHaveValue(41)
    expect(screen.getByRole('button', { name: 'Aumentar cantidad de Leche Entera' })).toBeEnabled()
  })

  it('elimina productos, limpia el carrito y avanza al checkout', async () => {
    const usuario = userEvent.setup()
    llenarCarrito([['FR001', 1], ['FR002', 1], ['VR001', 1]])
    const { unmount } = renderizarApp('/carrito')

    await usuario.click(within(filaDe('Naranjas Valencia')).getByRole('button', { name: 'Eliminar' }))
    expect(screen.queryByText('Naranjas Valencia', { selector: 'td' })).not.toBeInTheDocument()
    expect(obtenerCarrito()).toHaveLength(2)

    await usuario.click(screen.getByRole('button', { name: 'Comprar ahora' }))
    expect(rutaActual()).toBe('/checkout')
    unmount()

    renderizarApp('/carrito')
    await usuario.click(screen.getByRole('button', { name: 'Limpiar carrito' }))
    expect(screen.getByRole('heading', { name: 'Tu carrito está vacío' })).toBeInTheDocument()
    expect(obtenerCarrito()).toEqual([])
  })
})

describe('Checkout', () => {
  it('con el carrito vacío no muestra el formulario', () => {
    renderizarApp('/checkout')

    expect(screen.getByText('No tienes productos en el carrito para pagar.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ir al catálogo' })).toHaveAttribute('href', '/productos')
  })

  it('sin sesión pide iniciar sesión y conserva el carrito', () => {
    llenarCarrito([['FR001', 1]])
    renderizarApp('/checkout')

    expect(screen.getByRole('heading', { name: 'Inicia sesión para pagar' })).toBeInTheDocument()
    expect(within(screen.getByRole('main')).getByRole('link', { name: 'Iniciar sesión' }))
      .toHaveAttribute('href', '/iniciar-sesion')
    expect(screen.getByRole('link', { name: 'Regístrate aquí' })).toHaveAttribute('href', '/registro')
    expect(obtenerCarrito()).toHaveLength(1)
  })

  it('completa los datos con la cuenta del cliente y recalcula el total según la entrega', async () => {
    const usuario = userEvent.setup()
    iniciarSesionComo(api, 'cliente@gmail.com')
    llenarCarrito([['FR001', 2]])
    renderizarApp('/checkout')

    expect(screen.getByLabelText('Nombre')).toHaveValue('Cliente')
    expect(screen.getByLabelText('Correo')).toHaveValue('cliente@gmail.com')
    expect(screen.getByLabelText('Correo')).toHaveAttribute('autocomplete', 'email')
    expect(screen.getByLabelText('Calle')).toHaveValue('Calle Los Olivos 456')
    expect(screen.getByLabelText('Región')).toHaveValue('Región Metropolitana')
    expect(screen.getByLabelText('Comuna')).toHaveValue('Maipú')

    // despacho a domicilio ($3.000) viene marcado por defecto
    expect(screen.getByTestId('total-pagar')).toHaveTextContent('$4.920')

    await usuario.click(screen.getByLabelText(/Retiro en tienda/))
    expect(screen.getByTestId('total-pagar')).toHaveTextContent('$1.920')
    expect(screen.getByText(/Envío: Gratis/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Pagar ahora $1.920' })).toBeInTheDocument()
  })

  it('valida los datos antes de enviar la compra', async () => {
    const usuario = userEvent.setup()
    iniciarSesionComo(api, 'cliente@gmail.com')
    llenarCarrito([['FR001', 1]])
    renderizarApp('/checkout')

    await usuario.clear(screen.getByLabelText('Nombre'))
    await usuario.clear(screen.getByLabelText('Correo'))
    await usuario.type(screen.getByLabelText('Correo'), 'ana@hotmail.com')
    await usuario.selectOptions(screen.getByLabelText('Región'), 'Región de Valparaíso')
    await usuario.click(screen.getByRole('button', { name: /Pagar ahora/ }))

    expect(screen.getByText('Ingresa tu nombre.')).toBeInTheDocument()
    expect(screen.getByText('Solo se aceptan correos @duoc.cl, @profesor.duoc.cl o @gmail.com.')).toBeInTheDocument()
    expect(screen.getByText('Selecciona una comuna.')).toBeInTheDocument()
    expect(screen.getByLabelText('Nombre')).toHaveAttribute('aria-invalid', 'true')
    expect(api.llamadas).not.toContainEqual({ metodo: 'POST', ruta: '/boletas' })
  })

  it('compra aprobada: guarda la boleta, descuenta stock, vacía el carrito y muestra el comprobante', async () => {
    const usuario = userEvent.setup()
    const imprimir = vi.spyOn(window, 'print').mockImplementation(() => {})
    iniciarSesionComo(api, 'cliente@gmail.com')
    llenarCarrito([['FR001', 2]])
    renderizarApp('/checkout')

    await usuario.type(screen.getByLabelText('Departamento (opcional)'), '12B')
    await usuario.click(screen.getByRole('button', { name: 'Pagar ahora $4.920' }))

    expect(await screen.findByRole('heading', { name: '¡Compra realizada exitosamente!' })).toBeInTheDocument()
    expect(rutaActual()).toBe('/compra-exitosa?orden=3')
    expect(screen.getByText('BOL-0003')).toBeInTheDocument()
    expect(screen.getByTestId('total-orden')).toHaveTextContent('Total pagado: $4.920')
    expect(screen.getByLabelText('Departamento (opcional)')).toHaveValue('12B')

    // efectos de la compra
    expect(api.productos[0].stock).toBe(148)
    expect(api.boletas.at(-1).boleta).toMatchObject({ estado: 'PAGADA', usuarioId: 2, tipoEntrega: 'domicilio' })
    expect(obtenerCarrito()).toEqual([])
    expect(screen.getByRole('link', { name: /Carrito \$0/ })).toBeInTheDocument()

    await usuario.click(screen.getByRole('button', { name: 'Enviar boleta por email' }))
    expect(screen.getByText('Boleta enviada a cliente@gmail.com (simulado).')).toBeInTheDocument()

    await usuario.click(screen.getByRole('button', { name: 'Imprimir boleta en PDF' }))
    expect(imprimir).toHaveBeenCalledTimes(1)
  })

  it('pago rechazado: conserva el carrito y los datos para reintentar', async () => {
    const usuario = userEvent.setup()
    iniciarSesionComo(api, 'cliente@gmail.com')
    llenarCarrito([['FR002', 1]])
    renderizarApp('/checkout')

    await usuario.type(screen.getByLabelText('Indicaciones para la entrega (opcional)'), 'Casa verde')
    await usuario.selectOptions(screen.getByLabelText('Método de pago (simulado)'), 'tarjeta-rechazada')
    await usuario.click(screen.getByRole('button', { name: /Pagar ahora/ }))

    expect(await screen.findByRole('heading', { name: 'No se pudo realizar el pago' })).toBeInTheDocument()
    expect(rutaActual()).toBe('/compra-fallida?orden=3')
    expect(screen.getByTestId('total-orden')).toHaveTextContent('Total a pagar: $4.000')
    expect(obtenerOrdenPorId('3').estado).toBe('fallida')

    // no se cobró: el stock y el carrito siguen igual, y los datos quedan guardados
    expect(api.productos[1].stock).toBe(3)
    expect(obtenerCarrito()).toHaveLength(1)
    expect(obtenerBorrador()).toMatchObject({ indicaciones: 'Casa verde', metodoPago: 'tarjeta' })

    await usuario.click(screen.getByRole('button', { name: 'Volver a realizar el pago' }))
    expect(rutaActual()).toBe('/checkout')
    expect(screen.getByLabelText('Indicaciones para la entrega (opcional)')).toHaveValue('Casa verde')
    expect(screen.getByLabelText('Método de pago (simulado)')).toHaveValue('tarjeta')
  })

  it('si el backend rechaza la compra (sin stock) muestra el error y permite reintentar', async () => {
    const usuario = userEvent.setup()
    iniciarSesionComo(api, 'cliente@gmail.com')
    llenarCarrito([['FR002', 3]])
    // mientras tanto otro cliente compró naranjas
    api.productos[1].stock = 1
    renderizarApp('/checkout')

    await usuario.click(screen.getByRole('button', { name: /Pagar ahora/ }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Stock insuficiente para Naranjas Valencia')
    expect(rutaActual()).toBe('/checkout')
    expect(screen.getByRole('button', { name: /Pagar ahora/ })).toBeEnabled()
  })
})

describe('Páginas de resultado de la compra', () => {
  it('una orden inexistente o con otro estado no se muestra', () => {
    const { unmount } = renderizarApp('/compra-exitosa?orden=999')
    expect(screen.getByRole('heading', { name: 'No encontramos esa compra' })).toBeInTheDocument()
    unmount()

    renderizarApp('/compra-fallida?orden=999')
    expect(screen.getByRole('heading', { name: 'No encontramos ese pago' })).toBeInTheDocument()
  })

  it('desde la compra fallida se puede volver a revisar el carrito', async () => {
    const usuario = userEvent.setup()
    localStorage.setItem('huertohogar_ordenes', JSON.stringify([{
      id: '7',
      codigo: 'BOL-0007',
      estado: 'fallida',
      cliente: { nombre: 'Ana', apellidos: 'Pérez', correo: 'ana@gmail.com' },
      direccion: { calle: 'Uno 1', region: 'Región Metropolitana', comuna: 'Maipú' },
      entrega: { nombre: 'Retiro en tienda' },
      items: [],
      subtotal: 0,
      envio: 0,
      total: 0,
      fecha: '2026-11-20T10:00:00'
    }]))

    const { unmount } = renderizarApp('/compra-exitosa?orden=7')
    // una orden fallida no aparece como compra exitosa
    expect(screen.getByRole('heading', { name: 'No encontramos esa compra' })).toBeInTheDocument()
    unmount()

    renderizarApp('/compra-fallida?orden=7')
    expect(screen.getByText('#7')).toBeInTheDocument()
    await usuario.click(screen.getByRole('link', { name: 'Revisar mi carrito' }))
    expect(rutaActual()).toBe('/carrito')
  })
})
