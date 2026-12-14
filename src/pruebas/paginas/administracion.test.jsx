import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { act, screen, within, waitFor, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { cargarProductos } from '../../servicios/productosServicio'
import { instalarApiFalsa, iniciarSesionComo, responder } from '../apoyo/apiFalsa'
import { renderizarApp, rutaActual } from '../apoyo/utilidades'

// Pruebas de las pantallas internas (Administrador y Vendedor) y del control de acceso por rol.
// Todas usan la aplicación completa y la API falsa, que aplica las mismas reglas de roles que el backend.

let api

beforeEach(() => {
  api = instalarApiFalsa()
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

// Inicia sesión con ese correo y abre la aplicación en la ruta indicada
function entrarComo(correo, ruta) {
  iniciarSesionComo(api, correo)
  return renderizarApp(ruta)
}

// Valor del indicador (tarjeta con un título y un número) dentro de una sección
function indicador(contenedor, titulo) {
  return within(contenedor).getByText(titulo, { selector: 'p' }).closest('article').querySelector('strong')
}

function fila(nombre) {
  return screen.getByRole('row', { name: new RegExp(nombre) })
}

describe('Detalle de producto del panel (solo consulta)', () => {
  // Primera prueba del archivo: el catálogo todavía no se ha descargado
  it('muestra "Cargando producto..." y luego el detalle con oferta y origen', async () => {
    entrarComo('vendedor@duoc.cl', '/admin/productos/FR001')

    expect(screen.getByText('Cargando producto...')).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'Manzanas Fuji', level: 1 })).toBeInTheDocument()
    expect(screen.getByText('Código: FR001 · Categoría: Frutas Frescas')).toBeInTheDocument()
    expect(screen.getByText('-20%')).toHaveClass('badge')
    expect(screen.getByText('$960')).toBeInTheDocument()
    expect(screen.getByText('Valle del Maule')).toBeInTheDocument()
    expect(screen.getByText('Vista de solo consulta.')).toBeInTheDocument()
    // no tiene botón de compra
    expect(screen.queryByRole('button', { name: /carrito/i })).not.toBeInTheDocument()
  })

  it('un producto sin stock informado ni descripción, y uno inexistente', async () => {
    await cargarProductos()
    const { unmount } = entrarComo('admin@duoc.cl', '/admin/productos/PL001')

    expect(screen.getByText('Sin descripción.')).toBeInTheDocument()
    expect(screen.getByText('No informado')).toBeInTheDocument()
    expect(screen.queryByText(/Precio con oferta/)).not.toBeInTheDocument()
    unmount()

    renderizarApp('/admin/productos/NO-EXISTE')
    expect(await screen.findByRole('heading', { name: 'Producto no encontrado' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '← Volver a productos' })).toHaveAttribute('href', '/admin/productos')
  })
})

describe('Panel de administración (Dashboard)', () => {
  beforeEach(async () => {
    await cargarProductos()
  })

  it('resume el inventario y lista las alertas de stock', () => {
    entrarComo('admin@duoc.cl', '/admin')

    const resumen = screen.getByRole('region', { name: 'Resumen de inventario' })
    expect(indicador(resumen, 'Productos')).toHaveTextContent('5')
    expect(indicador(resumen, 'Disponibles')).toHaveTextContent('2')
    expect(indicador(resumen, 'Stock crítico')).toHaveTextContent('1')
    expect(indicador(resumen, 'Agotados')).toHaveTextContent('1')

    expect(fila('Naranjas Valencia')).toHaveTextContent('Stock crítico')
    expect(fila('Plátanos Cavendish')).toHaveTextContent('Agotado')
    expect(screen.getByText('Productos sin stock definido:')).toHaveTextContent('1')
    expect(screen.getAllByRole('link', { name: 'Abrir módulo' })).toHaveLength(5)
  })

  it('muestra solo 5 alertas cuando hay más, y un aviso cuando no hay ninguna', async () => {
    for (let numero = 1; numero <= 4; numero++) {
      api.productos.push({ ...api.productos[2], productoId: 10 + numero, codigo: `AG00${numero}`, nombre: `Agotado ${numero}` })
    }
    await cargarProductos()
    const { unmount } = entrarComo('admin@duoc.cl', '/admin')

    expect(screen.getByText('Se muestran 5 de 6 alertas.')).toBeInTheDocument()
    unmount()

    api.productos = api.productos.slice(0, 2).map((p) => ({ ...p, stock: 50 }))
    await cargarProductos()
    renderizarApp('/admin')
    expect(screen.getByText('No hay productos con stock crítico o agotado.')).toBeInTheDocument()
  })
})

describe('Administración de productos', () => {
  beforeEach(async () => {
    await cargarProductos()
  })

  it('el Administrador agrega un producto nuevo (POST /productos)', async () => {
    const usuario = userEvent.setup()
    entrarComo('admin@duoc.cl', '/admin/productos')

    await usuario.type(screen.getByLabelText('Código'), 'VR009')
    await usuario.type(screen.getByLabelText('Nombre'), 'Lechugas')
    await usuario.selectOptions(screen.getByLabelText('Categoría'), 'Verduras Orgánicas')
    await usuario.clear(screen.getByLabelText('Unidad de venta'))
    await usuario.type(screen.getByLabelText('Unidad de venta'), 'unidad')
    await usuario.type(screen.getByLabelText('Precio (CLP)'), '600')
    await usuario.type(screen.getByLabelText('Stock'), '30')
    await usuario.click(screen.getByRole('button', { name: 'Agregar producto' }))

    expect(await screen.findByText('Producto agregado correctamente.')).toBeInTheDocument()
    expect(fila('Lechugas')).toHaveTextContent('VR009')
    expect(screen.getByText('Total: 6')).toBeInTheDocument()
    expect(api.productos.at(-1)).toMatchObject({ codigo: 'VR009', categoriaId: 2, unidadMedida: 'unidad', precio: 600 })
    // el formulario queda limpio
    expect(screen.getByLabelText('Código')).toHaveValue('')
  })

  it('valida los datos y no permite códigos repetidos', async () => {
    const usuario = userEvent.setup()
    entrarComo('admin@duoc.cl', '/admin/productos')
    const formulario = screen.getByRole('button', { name: 'Agregar producto' }).closest('form')

    // al enviar vacío, cada campo obligatorio muestra su error debajo
    fireEvent.submit(formulario)
    expect(screen.getByRole('status')).toHaveTextContent('Revisa los campos marcados en rojo.')
    expect(screen.getByLabelText('Código')).toHaveAccessibleDescription('Ingresa el código.')
    expect(screen.getByLabelText('Precio (CLP)')).toHaveAccessibleDescription('Ingresa el precio.')
    expect(screen.getByLabelText('Stock')).toHaveAccessibleDescription('Ingresa el stock.')

    // los errores se actualizan mientras se escribe
    await usuario.type(screen.getByLabelText('Código'), 'FR001')
    expect(screen.getByLabelText('Código')).toHaveAccessibleDescription('Ya existe un producto con ese código.')
    await usuario.type(screen.getByLabelText('Nombre'), 'Otra manzana')
    await usuario.type(screen.getByLabelText('Precio (CLP)'), '0')
    expect(screen.getByLabelText('Precio (CLP)')).toHaveAccessibleDescription('El precio debe ser un número entero mayor o igual a 1.')
    await usuario.type(screen.getByLabelText('Precio (CLP)'), '5')
    expect(screen.getByLabelText('Precio (CLP)')).toBeValid()
    await usuario.type(screen.getByLabelText('Stock'), '5')
    fireEvent.submit(formulario)

    expect(screen.getByRole('status')).toHaveTextContent('Revisa los campos marcados en rojo.')
    expect(api.llamadas).not.toContainEqual({ metodo: 'POST', ruta: '/productos' })
  })

  it('edita un producto existente (PUT) y cancela la edición', async () => {
    const usuario = userEvent.setup()
    entrarComo('admin@duoc.cl', '/admin/productos')

    await usuario.click(within(fila('Naranjas Valencia')).getByRole('button', { name: 'Editar' }))

    expect(screen.getByRole('heading', { name: 'Editar producto' })).toBeInTheDocument()
    expect(screen.getByLabelText('Código')).toHaveValue('FR002')
    expect(screen.getByLabelText('Código')).toBeDisabled()

    await usuario.clear(screen.getByLabelText('Precio (CLP)'))
    await usuario.type(screen.getByLabelText('Precio (CLP)'), '1100')
    await usuario.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(await screen.findByText('Producto actualizado correctamente.')).toBeInTheDocument()
    expect(api.productos[1].precio).toBe(1100)
    expect(fila('Naranjas Valencia')).toHaveTextContent('$1.100')

    await usuario.click(within(fila('Manzanas Fuji')).getByRole('button', { name: 'Editar' }))
    await usuario.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.getByRole('heading', { name: 'Agregar producto' })).toBeInTheDocument()
  })

  it('desactiva un producto solo si se confirma', async () => {
    const usuario = userEvent.setup()
    const confirmar = vi.spyOn(window, 'confirm').mockReturnValue(false)
    entrarComo('admin@duoc.cl', '/admin/productos')

    await usuario.click(within(fila('Leche Entera')).getByRole('button', { name: 'Desactivar' }))
    expect(confirmar).toHaveBeenCalledWith('¿Desactivar "Leche Entera"? Dejará de aparecer en la tienda.')
    expect(api.productos[4].activo).toBe('S')

    // si se estaba editando ese producto, el formulario se limpia
    await usuario.click(within(fila('Leche Entera')).getByRole('button', { name: 'Editar' }))
    confirmar.mockReturnValue(true)
    await usuario.click(within(fila('Leche Entera')).getByRole('button', { name: 'Desactivar' }))

    expect(await screen.findByText('Producto desactivado correctamente.')).toBeInTheDocument()
    expect(api.productos[4].activo).toBe('N')
    expect(screen.queryByRole('row', { name: /Leche Entera/ })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Agregar producto' })).toBeInTheDocument()
  })

  it('muestra el error de la API si no se puede guardar o desactivar', async () => {
    const usuario = userEvent.setup()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    entrarComo('admin@duoc.cl', '/admin/productos')

    await usuario.click(within(fila('Naranjas Valencia')).getByRole('button', { name: 'Editar' }))
    api.sinConexion = true
    await usuario.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByText(/No se pudo conectar con el servidor/)).toBeInTheDocument()

    await usuario.click(within(fila('Manzanas Fuji')).getByRole('button', { name: 'Desactivar' }))
    await waitFor(() => expect(api.llamadas).toContainEqual({ metodo: 'DELETE', ruta: '/productos/1' }))
    expect(screen.getByRole('status')).toHaveTextContent(/No se pudo conectar/)
  })

  it('busca por texto y filtra por estado del stock', async () => {
    const usuario = userEvent.setup()
    entrarComo('admin@duoc.cl', '/admin/productos')

    await usuario.type(screen.getByRole('searchbox', { name: 'Buscar productos' }), 'zanah')
    expect(screen.getAllByRole('row')).toHaveLength(2) // encabezado + 1 producto
    expect(fila('Zanahorias Orgánicas')).toBeInTheDocument()

    await usuario.clear(screen.getByRole('searchbox', { name: 'Buscar productos' }))
    await usuario.selectOptions(screen.getByLabelText('Filtrar por estado del stock'), 'sin-definir')
    expect(fila('Leche Entera')).toHaveTextContent('Sin definir')
    expect(screen.queryByRole('row', { name: /Manzanas Fuji/ })).not.toBeInTheDocument()

    await usuario.type(screen.getByRole('searchbox', { name: 'Buscar productos' }), 'xyz')
    expect(screen.getByText('No se encontraron productos.')).toBeInTheDocument()

    // el resumen cuenta todos los productos, sin importar el filtro
    expect(screen.getByText('Total: 5')).toBeInTheDocument()
  })

  it('el Vendedor solo consulta: sin formulario ni botones de editar o desactivar', () => {
    entrarComo('vendedor@duoc.cl', '/admin/productos')

    expect(screen.getByRole('heading', { name: 'Administración de productos' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Agregar producto' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Editar' })).not.toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'Acciones' })).not.toBeInTheDocument()
    expect(within(fila('Manzanas Fuji')).getByRole('link', { name: 'Ver' })).toHaveAttribute('href', '/admin/productos/FR001')
  })
})

describe('Reportes de inventario', () => {
  beforeEach(async () => {
    await cargarProductos()
  })

  it('calcula el valor del inventario y filtra por estado', async () => {
    const usuario = userEvent.setup()
    entrarComo('admin@duoc.cl', '/admin/reportes')

    const resumen = screen.getByRole('region', { name: 'Resumen del inventario' })
    // 1200×150 + 1000×3 + 800×0 + 900×100 (la leche sin stock no se suma)
    expect(indicador(resumen, 'Valor del inventario')).toHaveTextContent('$273.000')
    expect(screen.getByText(/Hay 1 productos sin stock/)).toBeInTheDocument()
    expect(screen.getByText('5 productos')).toBeInTheDocument()

    await usuario.selectOptions(screen.getByLabelText('Filtrar inventario'), 'critico')
    expect(screen.getByText('1 producto')).toBeInTheDocument()
    expect(fila('Naranjas Valencia')).toBeInTheDocument()
  })

  it('sin productos para el filtro muestra un aviso', async () => {
    const usuario = userEvent.setup()
    api.productos = api.productos.slice(0, 2)
    await cargarProductos()
    entrarComo('admin@duoc.cl', '/admin/reportes')

    await usuario.selectOptions(screen.getByLabelText('Filtrar inventario'), 'agotado')
    expect(screen.getByText('No existen productos para el filtro seleccionado.')).toBeInTheDocument()
  })

  it('DOM: descarga el reporte como archivo CSV con los productos filtrados', async () => {
    const usuario = userEvent.setup()
    let archivo
    let nombreDescarga
    URL.createObjectURL = vi.fn((blob) => {
      archivo = blob
      return 'blob:reporte'
    })
    URL.revokeObjectURL = vi.fn()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () {
      nombreDescarga = this.download
    })

    entrarComo('admin@duoc.cl', '/admin/reportes')
    await usuario.selectOptions(screen.getByLabelText('Filtrar inventario'), 'sin-definir')
    await usuario.click(screen.getByRole('button', { name: 'Descargar reporte CSV' }))

    expect(nombreDescarga).toBe('reporte_inventario_huertohogar.csv')
    expect(archivo.type).toBe('text/csv;charset=utf-8;')
    const contenido = await archivo.text()
    expect(contenido).toContain('"Código";"Producto";"Categoría";"Precio CLP";"Stock";"Estado"')
    expect(contenido).toContain('"PL001";"Leche Entera";"Productos Lácteos";"1100";"Sin definir";"Sin definir"')
    expect(contenido).not.toContain('FR001')
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:reporte')
    // el enlace temporal se elimina del documento
    expect(document.querySelector('a[download]')).toBeNull()

    delete URL.createObjectURL
    delete URL.revokeObjectURL
  })
})

describe('Administración de categorías', () => {
  beforeEach(async () => {
    await cargarProductos()
  })

  it('lista las categorías y crea una nueva', async () => {
    const usuario = userEvent.setup()
    entrarComo('admin@duoc.cl', '/admin/categorias')

    expect(screen.getByText('Cargando categorías...')).toBeInTheDocument()
    expect(await screen.findByText('Total: 4')).toBeInTheDocument()
    expect(fila('Productos Lácteos')).toHaveTextContent('Sin descripción')

    await usuario.type(screen.getByLabelText('Nombre'), 'Miel')
    await usuario.type(screen.getByLabelText('Descripción'), 'Miel de abeja')
    await usuario.click(screen.getByRole('button', { name: 'Agregar categoría' }))

    expect(await screen.findByText('Categoría creada correctamente.')).toBeInTheDocument()
    expect(await screen.findByText('Total: 5')).toBeInTheDocument()
    expect(fila('Miel')).toHaveTextContent('Miel de abeja')
  })

  it('valida el nombre y el largo de la descripción', async () => {
    const usuario = userEvent.setup()
    entrarComo('admin@duoc.cl', '/admin/categorias')
    await screen.findByText('Total: 4')

    // el error no aparece mientras se escribe por primera vez, sino al salir del campo
    await usuario.type(screen.getByLabelText('Nombre'), '   ')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await usuario.tab()
    expect(screen.getByRole('alert')).toHaveTextContent('Ingresa el nombre.')
    expect(screen.getByLabelText('Nombre')).toBeInvalid()

    // y desaparece apenas el dato queda correcto
    await usuario.type(screen.getByLabelText('Nombre'), 'Granos')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    // la descripción ya fue visitada (con tab), así que su error aparece al instante
    expect(screen.getByText('Opcional. 0 de 500 caracteres.')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Descripción'), { target: { value: 'x'.repeat(501) } })
    expect(screen.getByRole('alert')).toHaveTextContent('La descripción no puede superar los 500 caracteres.')
    await usuario.click(screen.getByRole('button', { name: 'Agregar categoría' }))
    expect(screen.getByRole('alert')).toHaveTextContent('La descripción no puede superar los 500 caracteres.')
    expect(api.llamadas).not.toContainEqual({ metodo: 'POST', ruta: '/categorias' })
  })

  it('edita una categoría y busca por nombre', async () => {
    const usuario = userEvent.setup()
    entrarComo('admin@duoc.cl', '/admin/categorias')

    await usuario.click(within(await screen.findByRole('row', { name: /Productos Lácteos/ })).getByRole('button', { name: 'Editar' }))
    expect(screen.getByRole('heading', { name: 'Editar categoría' })).toBeInTheDocument()
    expect(screen.getByLabelText('Nombre')).toHaveValue('Productos Lácteos')

    await usuario.type(screen.getByLabelText('Descripción'), 'Leche y quesos')
    await usuario.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(await screen.findByText('Categoría actualizada correctamente.')).toBeInTheDocument()
    expect(api.categorias[2].descripcion).toBe('Leche y quesos')

    await usuario.type(screen.getByRole('searchbox', { name: 'Buscar categoría' }), 'quesos')
    expect(screen.getAllByRole('row')).toHaveLength(2)

    await usuario.type(screen.getByRole('searchbox', { name: 'Buscar categoría' }), 'zzz')
    expect(screen.getByText('No se encontraron categorías.')).toBeInTheDocument()
  })

  it('no elimina una categoría con productos (409) y sí una vacía', async () => {
    const usuario = userEvent.setup()
    const confirmar = vi.spyOn(window, 'confirm').mockReturnValue(true)
    entrarComo('admin@duoc.cl', '/admin/categorias')

    await usuario.click(within(await screen.findByRole('row', { name: /Frutas Frescas/ })).getByRole('button', { name: 'Eliminar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se puede eliminar esta categoría porque tiene productos asociados.'
    )
    expect(confirmar).toHaveBeenCalledWith('¿Eliminar la categoría "Frutas Frescas"?')

    // estaba editando la categoría que se elimina: el formulario vuelve a "Agregar"
    await usuario.click(within(fila('Categoría Vacía')).getByRole('button', { name: 'Editar' }))
    await usuario.click(within(fila('Categoría Vacía')).getByRole('button', { name: 'Eliminar' }))

    expect(await screen.findByText('Categoría eliminada correctamente.')).toBeInTheDocument()
    expect(screen.queryByRole('row', { name: /Categoría Vacía/ })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Agregar categoría' })).toBeInTheDocument()

    // si no se confirma, no se llama a la API
    confirmar.mockReturnValue(false)
    const llamadas = api.llamadas.length
    await usuario.click(within(fila('Productos Lácteos')).getByRole('button', { name: 'Eliminar' }))
    expect(api.llamadas).toHaveLength(llamadas)
  })

  it('muestra los errores de conexión al cargar, guardar y eliminar', async () => {
    const usuario = userEvent.setup()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    api.sinConexion = true
    const { unmount } = entrarComo('admin@duoc.cl', '/admin/categorias')

    expect(await within(screen.getByRole('main')).findByRole('alert')).toHaveTextContent(/No se pudo conectar/)
    unmount()

    api.sinConexion = false
    renderizarApp('/admin/categorias')
    await screen.findByText('Total: 4')
    api.sinConexion = true

    await usuario.type(screen.getByLabelText('Nombre'), 'Granos')
    await usuario.click(screen.getByRole('button', { name: 'Agregar categoría' }))
    expect(await within(screen.getByRole('main')).findByRole('alert')).toHaveTextContent(/No se pudo conectar/)

    await usuario.click(within(fila('Categoría Vacía')).getByRole('button', { name: 'Eliminar' }))
    await waitFor(() => expect(api.llamadas).toContainEqual({ metodo: 'DELETE', ruta: '/categorias/4' }))
    expect(within(screen.getByRole('main')).getByRole('alert')).toHaveTextContent(/No se pudo conectar/)
  })
})

describe('Órdenes (Administrador y Vendedor)', () => {
  beforeEach(async () => {
    await cargarProductos()
  })

  it('el Vendedor ve las órdenes (la más nueva primero) y abre el detalle', async () => {
    const usuario = userEvent.setup()
    entrarComo('vendedor@duoc.cl', '/admin/pedidos')

    expect(screen.getByText('Cargando órdenes...')).toBeInTheDocument()
    expect(await screen.findByText('2 órdenes registradas')).toBeInTheDocument()

    const filas = screen.getAllByRole('row')
    expect(filas[1]).toHaveTextContent('BOL-0002')
    expect(filas[1]).toHaveTextContent('Retiro en tienda')
    expect(within(filas[1]).getByText('Fallida')).toHaveClass('admin-usuarios-rol-inactivo')
    expect(filas[2]).toHaveTextContent('Despacho a domicilio')
    expect(filas[2]).toHaveTextContent('$4.920')

    await usuario.click(within(filas[2]).getByRole('link', { name: 'Ver' }))

    expect(await screen.findByRole('heading', { name: 'Orden BOL-0001' })).toBeInTheDocument()
    expect(screen.getByText(/Pagada/)).toBeInTheDocument()
    expect(screen.getByText('Despacho a domicilio: Calle Los Olivos 456, 12B, Maipú, Región Metropolitana'))
      .toBeInTheDocument()
    expect(screen.getByText('Indicaciones: Dejar en conserjería')).toBeInTheDocument()
    expect(fila('Manzanas Fuji')).toHaveTextContent('$1.920')
    expect(fila('^Total')).toHaveTextContent('$4.920')
  })

  it('una orden con retiro y un producto que ya no existe', async () => {
    entrarComo('admin@duoc.cl', '/admin/pedidos/2')

    expect(screen.getByText('Cargando orden...')).toBeInTheDocument()
    expect(await screen.findByText(/Pago fallido/)).toBeInTheDocument()
    expect(screen.getByText('Retiro en tienda')).toBeInTheDocument()
    expect(screen.getByText('Producto #99')).toBeInTheDocument()
    expect(screen.queryByText(/Indicaciones/)).not.toBeInTheDocument()
  })

  it('una orden inexistente muestra "Orden no encontrada"', async () => {
    entrarComo('admin@duoc.cl', '/admin/pedidos/50')

    expect(await screen.findByRole('heading', { name: 'Orden no encontrada' })).toBeInTheDocument()
    expect(screen.getByText('Boleta no encontrada')).toBeInTheDocument()
  })

  it('sin órdenes o sin conexión muestra el aviso correspondiente', async () => {
    api.boletas = []
    const { unmount } = entrarComo('admin@duoc.cl', '/admin/pedidos')
    expect(await screen.findByText('Todavía no hay órdenes registradas.')).toBeInTheDocument()
    expect(screen.getByText('0 órdenes registradas')).toBeInTheDocument()
    unmount()

    api.sinConexion = true
    renderizarApp('/admin/pedidos')
    expect(await screen.findByText(/No se pudieron cargar las órdenes/)).toBeInTheDocument()
  })
})

describe('Administración de usuarios', () => {
  it('desactiva un usuario después de confirmar y muestra sus datos formateados', async () => {
    const usuario = userEvent.setup()
    entrarComo('admin@duoc.cl', '/admin/usuarios')

    expect(screen.getByText('Cargando usuarios...')).toBeInTheDocument()
    const cliente = await screen.findByRole('row', { name: /Cliente Demostración/ })
    expect(within(cliente).getByText('11.111.111-1')).toBeInTheDocument()
    expect(within(cliente).getByText('Cliente')).toHaveClass('admin-usuarios-rol-cliente')
    expect(within(fila('Vendedor HuertoHogar')).getByText('Vendedor')).toHaveClass('admin-usuarios-rol-vendedor')

    // primero se cancela
    await usuario.click(within(cliente).getByRole('button', { name: 'Desactivar' }))
    expect(screen.getByRole('alert')).toHaveTextContent('¿Desactivar a Cliente Demostración? Ya no podrá iniciar sesión.')
    await usuario.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    // luego se confirma
    await usuario.click(within(cliente).getByRole('button', { name: 'Desactivar' }))
    await usuario.click(screen.getByRole('button', { name: 'Sí, desactivar' }))

    expect(await screen.findByText('Se desactivó a Cliente Demostración.')).toBeInTheDocument()
    expect(within(cliente).getByText('Inactivo')).toBeInTheDocument()
    expect(within(cliente).getByRole('button', { name: 'Desactivar' })).toBeDisabled()
    expect(api.usuarios[1].activo).toBe('N')
  })

  it('muestra los errores al cargar la lista y al desactivar', async () => {
    const usuario = userEvent.setup()
    const { unmount } = entrarComo('admin@duoc.cl', '/admin/usuarios')

    const cliente = await screen.findByRole('row', { name: /Cliente Demostración/ })
    api.sinConexion = true
    await usuario.click(within(cliente).getByRole('button', { name: 'Desactivar' }))
    await usuario.click(screen.getByRole('button', { name: 'Sí, desactivar' }))
    expect(await within(screen.getByRole('main')).findByRole('alert')).toHaveTextContent(/No se pudo conectar/)
    unmount()

    renderizarApp('/admin/usuarios')
    expect(await screen.findByText(/No se pudieron cargar los usuarios/)).toBeInTheDocument()
  })

  it('al editar un usuario inexistente muestra "Usuario no encontrado"', async () => {
    entrarComo('admin@duoc.cl', '/admin/usuarios/99/editar')

    expect(screen.getByText('Cargando usuario...')).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'Usuario no encontrado' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Volver al listado' })).toHaveAttribute('href', '/admin/usuarios')
  })

  it('el botón Cancelar del nuevo usuario vuelve al listado', async () => {
    const usuario = userEvent.setup()
    entrarComo('admin@duoc.cl', '/admin/usuarios/nuevo')

    expect(screen.getByRole('heading', { name: 'Nuevo usuario' })).toBeInTheDocument()
    await usuario.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(rutaActual()).toBe('/admin/usuarios')
  })
})

describe('Control de acceso por rol', () => {
  it('sin sesión, las páginas internas llevan a iniciar sesión', () => {
    renderizarApp('/admin')

    expect(rutaActual()).toBe('/iniciar-sesion')
    expect(screen.getByRole('heading', { name: '¡Qué bueno verte de nuevo!' })).toBeInTheDocument()
  })

  it('el Cliente ve "Acceso restringido" en administración y órdenes', () => {
    const { unmount } = entrarComo('cliente@gmail.com', '/admin/usuarios')
    expect(screen.getByRole('heading', { name: 'Acceso restringido' })).toBeInTheDocument()
    unmount()

    renderizarApp('/admin/pedidos')
    expect(screen.getByRole('heading', { name: 'Acceso restringido' })).toBeInTheDocument()
  })

  it('el Vendedor es llevado a su panel si abre la tienda, y no entra a usuarios ni reportes', () => {
    const { unmount } = entrarComo('vendedor@duoc.cl', '/')
    expect(rutaActual()).toBe('/admin/productos')
    unmount()

    const segundo = renderizarApp('/productos/FR002')
    expect(rutaActual()).toBe('/admin/productos/FR002')
    segundo.unmount()

    const tercero = renderizarApp('/admin/usuarios')
    expect(screen.getByRole('heading', { name: 'Acceso restringido' })).toBeInTheDocument()
    tercero.unmount()

    renderizarApp('/admin/reportes')
    expect(screen.getByRole('heading', { name: 'Acceso restringido' })).toBeInTheDocument()
  })

  it('el Administrador también puede usar la tienda', () => {
    entrarComo('admin@duoc.cl', '/carrito')

    expect(rutaActual()).toBe('/carrito')
    expect(screen.getByRole('heading', { name: 'Carrito de compras' })).toBeInTheDocument()
  })
})

describe('Casos especiales de administración', () => {
  beforeEach(async () => {
    await cargarProductos()
  })

  it('no guarda un producto que otro administrador desactivó mientras se editaba', async () => {
    const usuario = userEvent.setup()
    entrarComo('admin@duoc.cl', '/admin/productos')

    await usuario.click(within(fila('Naranjas Valencia')).getByRole('button', { name: 'Editar' }))

    // mientras tanto el producto se desactiva y el catálogo se actualiza
    api.productos[1].activo = 'N'
    await act(async () => {
      await cargarProductos()
    })

    await usuario.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(screen.getByRole('status')).toHaveTextContent('El producto que intentas editar ya no existe.')
    expect(api.llamadas).not.toContainEqual({ metodo: 'PUT', ruta: '/productos/2' })
  })

  it('exige una categoría válida y usa la imagen de respaldo si la ruta queda vacía', async () => {
    const usuario = userEvent.setup()
    // la categoría por defecto del formulario (Frutas Frescas) ya no existe
    api.categorias = api.categorias.filter((categoria) => categoria.categoriaId !== 1)
    await cargarProductos()
    entrarComo('admin@duoc.cl', '/admin/productos')
    const formulario = screen.getByRole('button', { name: 'Agregar producto' }).closest('form')

    await usuario.type(screen.getByLabelText('Código'), 'VR010')
    await usuario.type(screen.getByLabelText('Nombre'), 'Acelgas')
    await usuario.type(screen.getByLabelText('Precio (CLP)'), '500')
    await usuario.type(screen.getByLabelText('Stock'), '10')
    fireEvent.submit(formulario)
    expect(screen.getByLabelText('Categoría')).toHaveAccessibleDescription('Elige una categoría válida.')
    expect(api.llamadas).not.toContainEqual({ metodo: 'POST', ruta: '/productos' })

    await usuario.selectOptions(screen.getByLabelText('Categoría'), 'Verduras Orgánicas')
    await usuario.clear(screen.getByLabelText('Ruta de imagen'))
    fireEvent.submit(formulario)

    expect(await screen.findByText('Producto agregado correctamente.')).toBeInTheDocument()
    expect(api.productos.at(-1).imagen).toBe('/imagenes/placeholder.svg')
  })

  it('al salir de una página antes de que responda la API no actualiza nada', async () => {
    const rutas = ['/admin/pedidos', '/admin/pedidos/1', '/admin/usuarios', '/admin/usuarios/2/editar', '/admin/categorias']
    iniciarSesionComo(api, 'admin@duoc.cl')

    for (const sinConexion of [false, true]) {
      api.sinConexion = sinConexion
      for (const ruta of rutas) {
        const { unmount } = renderizarApp(ruta)
        unmount()
      }
    }

    // se espera a que las respuestas lleguen con las páginas ya cerradas
    await act(async () => {
      await new Promise((resolver) => setTimeout(resolver, 20))
    })
    expect(api.llamadas.filter((llamada) => llamada.ruta.startsWith('/boletas'))).toHaveLength(4)
  })

  it('detalle de orden: respuesta vacía y despacho sin departamento', async () => {
    api.interceptar = (metodo, ruta) => (ruta === '/boletas/2' ? responder(200) : undefined)
    api.boletas[0].boleta.departamento = null
    const { unmount } = entrarComo('admin@duoc.cl', '/admin/pedidos/2')

    expect(await screen.findByText('La orden que buscas no existe.')).toBeInTheDocument()
    unmount()

    renderizarApp('/admin/pedidos/1')
    expect(await screen.findByText('Despacho a domicilio: Calle Los Olivos 456, Maipú, Región Metropolitana'))
      .toBeInTheDocument()
  })

  it('listado de usuarios: singular, vacío y sin opción de desactivarse a sí mismo', async () => {
    const administrador = { ...api.usuarios[0] }
    delete administrador.contrasena
    api.interceptar = (metodo, ruta) => (ruta === '/usuarios' ? responder(200, [administrador]) : undefined)
    const { unmount } = entrarComo('admin@duoc.cl', '/admin/usuarios')

    expect(await screen.findByText('1 usuario registrado')).toBeInTheDocument()
    const propio = within(fila('Administrador HuertoHogar')).getByRole('button', { name: 'Desactivar' })
    expect(propio).toBeDisabled()
    expect(propio).toHaveAttribute('title', 'No puedes desactivar tu propia cuenta')
    expect(within(fila('Administrador HuertoHogar')).getByText('Administrador')).toHaveClass('admin-usuarios-rol-admin')
    unmount()

    api.interceptar = (metodo, ruta) => (ruta === '/usuarios' ? responder(200, []) : undefined)
    renderizarApp('/admin/usuarios')
    expect(await screen.findByText('No hay usuarios registrados.')).toBeInTheDocument()
    expect(screen.getByText('0 usuarios registrados')).toBeInTheDocument()
  })

  it('categorías: si la recarga falla después de guardar, muestra ambos mensajes', async () => {
    const usuario = userEvent.setup()
    let fallarRecarga = false
    api.interceptar = (metodo, ruta) =>
      fallarRecarga && metodo === 'GET' && ruta === '/categorias' ? responder(500) : undefined
    entrarComo('admin@duoc.cl', '/admin/categorias')
    await screen.findByText('Total: 4')

    fallarRecarga = true
    await usuario.type(screen.getByLabelText('Nombre'), 'Granos')
    await usuario.click(screen.getByRole('button', { name: 'Agregar categoría' }))

    expect(await screen.findByText('Categoría creada correctamente.')).toBeInTheDocument()
    expect(within(screen.getByRole('main')).getByRole('alert'))
      .toHaveTextContent('Ocurrió un error en el servidor. Intenta nuevamente.')
  })

  it('crear un usuario con un correo repetido muestra el error del backend', async () => {
    const usuario = userEvent.setup()
    entrarComo('admin@duoc.cl', '/admin/usuarios/nuevo')

    await usuario.type(screen.getByLabelText('RUN'), '7.654.321-6')
    await usuario.type(screen.getByLabelText('Nombre'), 'Ana')
    await usuario.type(screen.getByLabelText('Apellidos'), 'Pérez')
    await usuario.type(screen.getByLabelText('Correo electrónico'), 'cliente@gmail.com')
    await usuario.selectOptions(screen.getByLabelText('Región'), 'Región Metropolitana')
    await usuario.selectOptions(screen.getByLabelText('Comuna'), 'Santiago')
    await usuario.type(screen.getByLabelText('Dirección'), 'Calle 1')
    await usuario.selectOptions(screen.getByLabelText('Rol'), 'Vendedor')
    await usuario.type(screen.getByLabelText('Contraseña'), 'Segura2026!')
    await usuario.type(screen.getByLabelText('Confirmar contraseña'), 'Segura2026!')
    await usuario.click(screen.getByRole('button', { name: 'Crear usuario' }))

    expect(await within(screen.getByRole('main')).findByRole('alert')).toHaveTextContent('Correo ya registrado')
    expect(rutaActual()).toBe('/admin/usuarios/nuevo')
    expect(screen.getByRole('button', { name: 'Crear usuario' })).toBeEnabled()
  })
})

// Casos agregados a partir del informe de cobertura (ramas que no recorría ninguna prueba)
describe('Casos adicionales del informe de cobertura', () => {
  beforeEach(async () => {
    await cargarProductos()
  })

  it('al eliminar otra categoría, la que se está editando sigue en el formulario', async () => {
    const usuario = userEvent.setup()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    entrarComo('admin@duoc.cl', '/admin/categorias')

    await usuario.click(within(await screen.findByRole('row', { name: /Frutas Frescas/ })).getByRole('button', { name: 'Editar' }))
    await usuario.click(within(fila('Categoría Vacía')).getByRole('button', { name: 'Eliminar' }))

    expect(await screen.findByText('Categoría eliminada correctamente.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Editar categoría' })).toBeInTheDocument()
    expect(screen.getByLabelText('Nombre')).toHaveValue('Frutas Frescas')
  })

  it('al desactivar otro producto, el que se está editando sigue en el formulario', async () => {
    const usuario = userEvent.setup()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    entrarComo('admin@duoc.cl', '/admin/productos')

    await usuario.click(within(fila('Naranjas Valencia')).getByRole('button', { name: 'Editar' }))
    await usuario.click(within(fila('Leche Entera')).getByRole('button', { name: 'Desactivar' }))

    expect(await screen.findByText('Producto desactivado correctamente.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Editar producto' })).toBeInTheDocument()
    expect(screen.getByLabelText('Código')).toHaveValue('FR002')
  })

  it('con una sola orden el título usa singular', async () => {
    api.boletas = api.boletas.slice(0, 1)
    entrarComo('admin@duoc.cl', '/admin/pedidos')

    expect(await screen.findByText('1 orden registrada')).toBeInTheDocument()
  })

  it('el CSV muestra el stock numérico y deja vacío un dato que falta', async () => {
    const usuario = userEvent.setup()
    let archivo
    URL.createObjectURL = vi.fn((blob) => {
      archivo = blob
      return 'blob:reporte'
    })
    URL.revokeObjectURL = vi.fn()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    // un producto sin categoría conocida (categoriaId 99) llega con la categoría vacía
    api.productos.push({ ...api.productos[0], productoId: 50, codigo: 'XX001', nombre: 'Producto suelto', categoriaId: 99 })
    await cargarProductos()

    entrarComo('admin@duoc.cl', '/admin/reportes')
    await usuario.click(screen.getByRole('button', { name: 'Descargar reporte CSV' }))

    const contenido = await archivo.text()
    expect(contenido).toContain('"FR001";"Manzanas Fuji";"Frutas Frescas";"1200";"150"')
    expect(contenido).toContain('"XX001";"Producto suelto";"";')
  })

  it('si la API no devuelve el usuario a editar, muestra el aviso por defecto', async () => {
    api.interceptar = (metodo, ruta) => (ruta === '/usuarios/2' ? responder(200) : undefined)
    entrarComo('admin@duoc.cl', '/admin/usuarios/2/editar')

    expect(await screen.findByText('El usuario que intentas editar no existe.')).toBeInTheDocument()
  })
})
