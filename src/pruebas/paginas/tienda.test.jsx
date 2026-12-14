import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { screen, within, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { obtenerCarrito } from '../../servicios/carritoServicio'
import { cargarProductos } from '../../servicios/productosServicio'
import { instalarApiFalsa } from '../apoyo/apiFalsa'
import { renderizarApp, rutaActual } from '../apoyo/utilidades'

// Pruebas de las páginas de la tienda con la aplicación completa y la API falsa:
// el catálogo se descarga de GET /categorias y GET /productos igual que en el navegador.

let api

beforeEach(() => {
  api = instalarApiFalsa()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

// El enlace del carrito del encabezado muestra el total acumulado
function enlaceCarrito() {
  return screen.getByRole('link', { name: /Carrito \$/ })
}

describe('Detalle de producto', () => {
  // Debe ser la primera prueba del archivo: el catálogo todavía no se ha descargado nunca
  it('mientras el catálogo se descarga muestra "Cargando producto..."', async () => {
    renderizarApp('/productos/FR001')

    expect(screen.getByText('Cargando producto...')).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'Manzanas Fuji', level: 1 })).toBeInTheDocument()
  })

  it('muestra los datos del producto y agrega la cantidad elegida al carrito', async () => {
    const usuario = userEvent.setup()
    renderizarApp('/productos/FR001')

    await screen.findByRole('heading', { name: 'Manzanas Fuji', level: 1 })
    expect(screen.getByText('Categoría: Frutas Frescas')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '$1.200 / kilo' })).toBeInTheDocument()
    expect(screen.getByText('Disponible')).toHaveClass('badge', 'bg-success')
    expect(screen.getByText('150 unidades')).toBeInTheDocument()

    const cantidad = screen.getByLabelText('Cantidad')
    fireEvent.change(cantidad, { target: { value: '3' } })
    expect(cantidad).toHaveValue(3)
    expect(screen.getByText('$3.600')).toBeInTheDocument()

    // una cantidad inválida vuelve a 1
    fireEvent.change(cantidad, { target: { value: '0' } })
    expect(cantidad).toHaveValue(1)
    fireEvent.change(cantidad, { target: { value: '3' } })

    await usuario.click(screen.getByRole('button', { name: 'Agregar al carrito' }))

    expect(screen.getByText('Manzanas Fuji se agregó al carrito.')).toBeInTheDocument()
    expect(obtenerCarrito()[0]).toMatchObject({ id: 'FR001', cantidad: 3, precio: 960 })
    expect(enlaceCarrito()).toHaveTextContent('$2.880')
  })

  it('con stock crítico avisa y no deja pedir más que el stock', async () => {
    const usuario = userEvent.setup()
    renderizarApp('/productos/FR002')

    await screen.findByRole('heading', { name: 'Naranjas Valencia', level: 1 })
    expect(screen.getByText('Quedan pocas unidades disponibles.')).toBeInTheDocument()
    expect(screen.getByText('Producto fresco y de calidad de HuertoHogar.')).toBeInTheDocument()

    const cantidad = screen.getByLabelText('Cantidad')
    expect(cantidad).toHaveAttribute('max', '3')
    fireEvent.change(cantidad, { target: { value: '10' } })
    expect(cantidad).toHaveValue(3)

    await usuario.click(screen.getByRole('button', { name: 'Agregar al carrito' }))
    await usuario.click(screen.getByRole('button', { name: 'Agregar al carrito' }))
    expect(screen.getByText('No hay más stock disponible de Naranjas Valencia.')).toBeInTheDocument()
  })

  it('un producto agotado no se puede comprar', async () => {
    renderizarApp('/productos/FR003')

    await screen.findByRole('heading', { name: 'Plátanos Cavendish', level: 1 })
    expect(screen.getByText('Este producto se encuentra agotado.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Producto agotado' })).toBeDisabled()
    expect(screen.getByLabelText('Cantidad')).toBeDisabled()
    expect(screen.getByLabelText('Cantidad')).toHaveValue(0)
  })

  it('un producto sin stock informado no tiene tope de cantidad', async () => {
    renderizarApp('/productos/PL001')

    await screen.findByRole('heading', { name: 'Leche Entera', level: 1 })
    expect(screen.getByText('No informado')).toBeInTheDocument()
    expect(screen.getByLabelText('Cantidad')).not.toHaveAttribute('max')

    fireEvent.change(screen.getByLabelText('Cantidad'), { target: { value: '50' } })
    expect(screen.getByLabelText('Cantidad')).toHaveValue(50)
  })

  it('un código que no existe muestra "Producto no encontrado"', async () => {
    renderizarApp('/productos/NO-EXISTE')

    expect(await screen.findByRole('heading', { name: 'Producto no encontrado' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Volver al catálogo' })).toHaveAttribute('href', '/productos')
  })
})

describe('Inicio', () => {
  it('muestra los productos destacados que existen en el catálogo', async () => {
    renderizarApp('/')

    expect(screen.getByRole('heading', { name: /Del campo/ })).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: 'Ver detalle de Manzanas Fuji' }))
      .toHaveAttribute('href', '/productos/FR001')

    // de los 6 destacados solo existen 4 en la API falsa (VR002 y VR003 no)
    const seccion = screen.getByRole('heading', { name: 'Frescura directamente del campo' }).closest('section')
    expect(within(seccion).getAllByRole('article')).toHaveLength(4)
    expect(within(seccion).getByText('$900 / kilo')).toBeInTheDocument()
  })
})

describe('Categorías', () => {
  it('agrupa los productos por categoría y enlaza al catálogo filtrado', async () => {
    renderizarApp('/categorias')

    const frutas = (await screen.findByRole('heading', { name: 'Frutas Frescas' })).closest('article')
    expect(within(frutas).getByText('3 productos disponibles')).toBeInTheDocument()
    expect(within(frutas).getByRole('link', { name: 'Ver productos' }))
      .toHaveAttribute('href', '/productos?categoria=Frutas%20Frescas')

    const lacteos = screen.getByRole('heading', { name: 'Productos Lácteos' }).closest('article')
    expect(within(lacteos).getByText('1 producto disponible')).toBeInTheDocument()
  })

  it('una categoría sin imagen propia usa la imagen de respaldo', async () => {
    api.productos[4].categoriaId = 4
    // el catálogo en memoria se actualiza antes de mostrar la página
    await cargarProductos()
    renderizarApp('/categorias')

    expect(await screen.findByRole('img', { name: 'Categoría Vacía' }))
      .toHaveAttribute('src', '/imagenes/placeholder.svg')
  })

  it('sin productos muestra que no hay categorías', async () => {
    api.productos = []
    // el catálogo en memoria se actualiza antes de mostrar la página
    await cargarProductos()
    renderizarApp('/categorias')

    expect(await screen.findByRole('heading', { name: 'No hay categorías disponibles' })).toBeInTheDocument()
  })
})

describe('Catálogo de productos', () => {
  it('lista todos los productos y agrega al carrito desde la tarjeta', async () => {
    const usuario = userEvent.setup()
    renderizarApp('/productos')

    expect(await screen.findByText('5 productos disponibles')).toBeInTheDocument()

    const manzanas = screen.getByRole('heading', { name: 'Manzanas Fuji' }).closest('article')
    await usuario.click(within(manzanas).getByRole('button', { name: 'Agregar al carrito' }))

    expect(screen.getByRole('status')).toHaveTextContent('Manzanas Fuji se agregó al carrito.')
    expect(enlaceCarrito()).toHaveTextContent('$960')

    // un producto agotado no se agrega
    const platanos = screen.getByRole('heading', { name: 'Plátanos Cavendish' }).closest('article')
    await usuario.click(within(platanos).getByRole('button', { name: 'Agregar al carrito' }))
    expect(screen.getByRole('status')).toHaveTextContent('No hay más stock disponible de Plátanos Cavendish.')
  })

  it('filtra por la categoría que viene en la dirección', async () => {
    const usuario = userEvent.setup()
    renderizarApp('/productos?categoria=Verduras%20Org%C3%A1nicas')

    expect(screen.getByRole('heading', { name: 'Verduras Orgánicas', level: 1 })).toBeInTheDocument()
    expect(screen.getByText('CATEGORÍA SELECCIONADA')).toBeInTheDocument()
    expect(await screen.findByText('1 producto disponible')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Zanahorias Orgánicas' })).toBeInTheDocument()

    await usuario.click(screen.getByRole('link', { name: 'Ver todos los productos' }))
    expect(rutaActual()).toBe('/productos')
    expect(screen.getByRole('heading', { name: 'Nuestros productos', level: 1 })).toBeInTheDocument()
  })

  it('una categoría sin productos muestra el mensaje de catálogo vacío', async () => {
    renderizarApp('/productos?categoria=Categor%C3%ADa%20Vac%C3%ADa')

    expect(await screen.findByRole('heading', { name: 'No hay productos disponibles' })).toBeInTheDocument()
    expect(screen.getByText('0 productos disponibles')).toBeInTheDocument()
  })
})

describe('Ofertas', () => {
  it('muestra solo los productos con descuento y permite agregarlos', async () => {
    const usuario = userEvent.setup()
    renderizarApp('/ofertas')

    const lista = await screen.findByRole('region', { name: 'Productos en oferta' })
    await within(lista).findByText('Zanahorias Orgánicas')
    expect(within(lista).getAllByRole('article')).toHaveLength(2)
    expect(within(lista).getByText('-15%')).toBeInTheDocument()
    expect(within(lista).queryByText('Naranjas Valencia')).not.toBeInTheDocument()

    const zanahorias = within(lista).getByText('Zanahorias Orgánicas').closest('article')
    await usuario.click(within(zanahorias).getByRole('button', { name: 'Agregar al carrito' }))
    expect(screen.getByText('Zanahorias Orgánicas se agregó al carrito.')).toBeInTheDocument()
    expect(enlaceCarrito()).toHaveTextContent('$765')
  })

  it('avisa cuando un producto en oferta ya no tiene stock', async () => {
    const usuario = userEvent.setup()
    api.productos[0].stock = 0
    // el catálogo en memoria se actualiza antes de mostrar la página
    await cargarProductos()
    renderizarApp('/ofertas')

    const lista = await screen.findByRole('region', { name: 'Productos en oferta' })
    const manzanas = (await within(lista).findByText('Manzanas Fuji')).closest('article')
    await usuario.click(within(manzanas).getByRole('button', { name: 'Agregar al carrito' }))

    expect(screen.getByText('No hay más stock disponible de Manzanas Fuji.')).toBeInTheDocument()
  })

  it('sin descuentos muestra que no hay ofertas', async () => {
    api.productos.forEach((producto) => {
      producto.descuentoOferta = 0
    })
    // el catálogo en memoria se actualiza antes de mostrar la página
    await cargarProductos()
    renderizarApp('/ofertas')

    expect(await screen.findByRole('heading', { name: 'No hay ofertas disponibles' })).toBeInTheDocument()
  })
})
