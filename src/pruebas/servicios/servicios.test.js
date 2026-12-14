import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

import { peticion, ErrorApi, registrarAlExpirarSesion } from '../../servicios/apiCliente'
import {
  CLAVE_SESION,
  leerDatosToken,
  segundosRestantes,
  obtenerSesion,
  obtenerToken,
  cerrarSesion
} from '../../servicios/sesionServicio'
import { CLAVE_CARRITO, obtenerCarrito, guardarCarrito } from '../../servicios/carritoServicio'
import { CLAVE_MENSAJES, obtenerMensajes, guardarMensaje } from '../../servicios/contactoServicio'
import {
  CLAVE_ORDENES,
  obtenerOrdenes,
  obtenerOrdenPorId,
  registrarOrden,
  listarBoletas,
  obtenerBoleta,
  guardarBorrador,
  obtenerBorrador,
  borrarBorrador
} from '../../servicios/ordenesServicio'
import {
  desdeApi,
  haciaApi,
  cargarProductos,
  obtenerProductos,
  obtenerProductoPorId,
  obtenerCategorias,
  estadoCatalogo,
  suscribirseAProductos,
  crearProducto,
  actualizarProducto,
  desactivarProducto
} from '../../servicios/productosServicio'
import {
  listarCategorias,
  crearCategoria,
  actualizarCategoria,
  eliminarCategoria
} from '../../servicios/categoriasServicio'
import { actualizarUsuario, obtenerUsuario, crearUsuario } from '../../servicios/usuariosServicio'
import { registrarApi } from '../../servicios/authServicio'
import { instalarApiFalsa, iniciarSesionComo, crearTokenFalso, responder } from '../apoyo/apiFalsa'

// Pruebas de los servicios: la capa que habla con la API (fetch) y con el almacenamiento del navegador

// fetch falso que siempre responde lo mismo (para probar cada código HTTP por separado)
function responderSiempre(estado, cuerpo) {
  const falso = vi.fn(async () => new Response(cuerpo, { status: estado }))
  vi.stubGlobal('fetch', falso)
  return falso
}

afterEach(() => {
  registrarAlExpirarSesion(null)
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('apiCliente: peticion()', () => {
  it('envía el token solo cuando hay sesión y conToken no es false', async () => {
    const api = instalarApiFalsa()
    iniciarSesionComo(api, 'admin@duoc.cl')

    await peticion('/categorias', { metodo: 'POST', cuerpo: { nombre: 'Nueva' } })
    const [, opciones] = fetch.mock.calls.at(-1)
    expect(opciones.headers.Authorization).toMatch(/^Bearer /)
    expect(opciones.headers['Content-Type']).toBe('application/json')

    await peticion('/productos', { conToken: false })
    const [, sinToken] = fetch.mock.calls.at(-1)
    expect(sinToken.headers.Authorization).toBeUndefined()
    expect(sinToken.body).toBeUndefined()
  })

  it('traduce cada código HTTP a un mensaje legible y usa el mensaje del backend si viene', async () => {
    const casos = {
      400: 'Los datos enviados no son válidos.',
      403: 'No tienes permiso para realizar esta acción.',
      404: 'No se encontró lo que buscabas.',
      409: 'Ya existe un registro con esos datos.',
      500: 'Ocurrió un error en el servidor. Intenta nuevamente.'
    }

    for (const [estado, mensaje] of Object.entries(casos)) {
      responderSiempre(Number(estado), '')
      await expect(peticion('/x')).rejects.toMatchObject({ message: mensaje, estado: Number(estado) })
    }

    responderSiempre(409, JSON.stringify({ message: 'Correo ya registrado' }))
    await expect(peticion('/x')).rejects.toThrow('Correo ya registrado')
  })

  it('devuelve null cuando la respuesta viene vacía o no es JSON', async () => {
    responderSiempre(204, null)
    expect(await peticion('/x')).toBeNull()

    responderSiempre(200, 'esto no es json')
    expect(await peticion('/x')).toBeNull()
  })

  it('sin conexión lanza un ErrorApi con estado 0', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch') }))

    const error = await peticion('/productos').catch((e) => e)
    expect(error).toBeInstanceOf(ErrorApi)
    expect(error.estado).toBe(0)
    expect(error.message).toMatch(/No se pudo conectar/)
  })

  it('un 401 con token avisa que la sesión expiró; sin token no avisa', async () => {
    const alExpirar = vi.fn()
    registrarAlExpirarSesion(alExpirar)
    responderSiempre(401, '')

    await expect(peticion('/x')).rejects.toMatchObject({ estado: 401 })
    expect(alExpirar).not.toHaveBeenCalled()

    localStorage.setItem(CLAVE_SESION, JSON.stringify({ token: crearTokenFalso(1), usuario: { nombre: 'A' } }))
    await expect(peticion('/x')).rejects.toThrow('Tu sesión no es válida o expiró. Inicia sesión nuevamente.')
    expect(alExpirar).toHaveBeenCalledTimes(1)
  })
})

describe('sesionServicio', () => {
  it('lee el vencimiento del token y calcula los segundos restantes', () => {
    const token = crearTokenFalso(1, 30)

    expect(leerDatosToken(token).sub).toBe('1')
    expect(segundosRestantes(token)).toBeGreaterThan(29 * 60)
    expect(leerDatosToken('basura')).toBeNull()
    expect(segundosRestantes('basura')).toBe(0)
    expect(segundosRestantes(crearTokenFalso(1, -5))).toBe(0)
  })

  it('descarta una sesión dañada o vencida', () => {
    localStorage.setItem(CLAVE_SESION, '{dañado')
    expect(obtenerSesion()).toBeNull()
    expect(localStorage.getItem(CLAVE_SESION)).toBeNull()

    localStorage.setItem(CLAVE_SESION, JSON.stringify({ token: crearTokenFalso(1, -1), usuario: {} }))
    expect(obtenerToken()).toBeNull()

    localStorage.setItem(CLAVE_SESION, JSON.stringify({ token: crearTokenFalso(1), usuario: { nombre: 'A' } }))
    expect(obtenerToken()).not.toBeNull()
    cerrarSesion()
    expect(obtenerToken()).toBeNull()
  })
})

describe('Almacenamiento local: carrito, contacto y borrador', () => {
  it('el carrito se guarda y un contenido dañado se trata como carrito vacío', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})

    expect(guardarCarrito([{ id: 'FR001', cantidad: 1 }])).toBe(true)
    expect(obtenerCarrito()).toHaveLength(1)

    localStorage.setItem(CLAVE_CARRITO, '{"no":"es arreglo"}')
    expect(obtenerCarrito()).toEqual([])

    localStorage.setItem(CLAVE_CARRITO, '{dañado')
    expect(obtenerCarrito()).toEqual([])

    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('almacenamiento lleno')
    })
    expect(guardarCarrito([])).toBe(false)
  })

  it('los mensajes de contacto se guardan sin espacios sobrantes y con número correlativo', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})

    guardarMensaje({ nombre: ' Ana ', correo: 'ana@gmail.com ', asunto: ' Hola ', mensaje: ' Consulta ' })
    guardarMensaje({ nombre: 'Luis', correo: 'luis@gmail.com', asunto: 'Pedido', mensaje: 'Otra' })

    const mensajes = obtenerMensajes()
    expect(mensajes.map((m) => m.id)).toEqual([1, 2])
    expect(mensajes[0]).toMatchObject({ nombre: 'Ana', correo: 'ana@gmail.com', asunto: 'Hola' })

    localStorage.setItem(CLAVE_MENSAJES, 'x')
    expect(obtenerMensajes()).toEqual([])
    localStorage.setItem(CLAVE_MENSAJES, '{}')
    expect(obtenerMensajes()).toEqual([])

    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('sin espacio')
    })
    expect(guardarMensaje({ nombre: 'a', correo: 'b', asunto: 'c', mensaje: 'd' })).toBe(false)
  })

  it('el borrador del checkout se guarda en sessionStorage y se puede borrar', () => {
    expect(obtenerBorrador()).toBeNull()

    guardarBorrador({ nombre: 'Ana' })
    expect(obtenerBorrador()).toEqual({ nombre: 'Ana' })

    borrarBorrador()
    expect(obtenerBorrador()).toBeNull()

    sessionStorage.setItem('huertohogar_checkout_borrador', '{dañado')
    expect(obtenerBorrador()).toBeNull()
  })
})

describe('Catálogo: productosServicio y categoriasServicio', () => {
  let api

  beforeEach(async () => {
    api = instalarApiFalsa()
    await cargarProductos()
  })

  it('convierte los productos entre el formato de la API y el de las pantallas', () => {
    const categorias = [{ categoriaId: 1, nombre: 'Frutas Frescas' }]

    expect(desdeApi(api.productos[0], categorias)).toMatchObject({
      id: 'FR001',
      productoId: 1,
      categoria: 'Frutas Frescas',
      unidad: 'kilo',
      descuento: 20
    })

    // categoría desconocida y campos opcionales vacíos
    expect(desdeApi({ codigo: 'X1', categoriaId: 9, precio: '500' }, categorias)).toMatchObject({
      categoria: '',
      precio: 500,
      descripcion: '',
      origen: '',
      descuento: 0
    })

    expect(haciaApi({ id: 'X1', nombre: 'Kiwi', categoriaId: '2', precio: '700', stock: '4', unidad: 'kilo' }))
      .toEqual({
        codigo: 'X1',
        nombre: 'Kiwi',
        categoriaId: 2,
        precio: 700,
        stock: 4,
        unidadMedida: 'kilo',
        origen: null,
        descripcion: null,
        imagen: null,
        descuentoOferta: 0
      })
  })

  it('descarga el catálogo de la API y avisa a las pantallas suscritas', async () => {
    expect(obtenerProductos()).toHaveLength(5)
    expect(obtenerCategorias()).toHaveLength(4)
    expect(obtenerProductoPorId('VR001').categoria).toBe('Verduras Orgánicas')
    expect(estadoCatalogo()).toEqual({ cargado: true, cargando: false, error: '' })

    const aviso = vi.fn()
    const dejarDeEscuchar = suscribirseAProductos(aviso)
    await cargarProductos()
    // avisa al empezar y al terminar la descarga
    expect(aviso).toHaveBeenCalledTimes(2)

    dejarDeEscuchar()
    await cargarProductos()
    expect(aviso).toHaveBeenCalledTimes(2)
  })

  it('si el backend está apagado deja el error en estadoCatalogo()', async () => {
    api.sinConexion = true
    await cargarProductos()

    expect(estadoCatalogo().error).toMatch(/No se pudo conectar con el servidor/)
  })

  it('el Administrador crea, edita y desactiva productos (y el catálogo se recarga)', async () => {
    iniciarSesionComo(api, 'admin@duoc.cl')

    await crearProducto({ id: 'VR009', nombre: 'Lechugas', categoriaId: 2, precio: 600, stock: 30, unidad: 'unidad' })
    expect(obtenerProductoPorId('VR009').nombre).toBe('Lechugas')

    const { productoId } = obtenerProductoPorId('VR009')
    await actualizarProducto(productoId, { id: 'VR009', nombre: 'Lechugas Hidropónicas', categoriaId: 2, precio: 650, stock: 30, unidad: 'unidad' })
    expect(obtenerProductoPorId('VR009').precio).toBe(650)

    await desactivarProducto(productoId)
    expect(obtenerProductoPorId('VR009')).toBeUndefined()
  })

  it('un Cliente no puede modificar el catálogo (403)', async () => {
    iniciarSesionComo(api, 'cliente@gmail.com')

    await expect(crearProducto({ id: 'Z1', nombre: 'Z', categoriaId: 1, precio: 1, stock: 1, unidad: 'u' }))
      .rejects.toMatchObject({ estado: 403 })
  })

  it('CRUD de categorías y bloqueo al eliminar una categoría con productos', async () => {
    iniciarSesionComo(api, 'admin@duoc.cl')

    const nueva = await crearCategoria({ nombre: 'Miel', descripcion: 'Miel de abeja' })
    expect((await listarCategorias()).map((c) => c.nombre)).toContain('Miel')

    await actualizarCategoria(nueva.categoriaId, { nombre: 'Miel y derivados', descripcion: '' })
    expect(obtenerCategorias().find((c) => c.categoriaId === nueva.categoriaId).nombre).toBe('Miel y derivados')

    await eliminarCategoria(nueva.categoriaId)
    expect(obtenerCategorias().some((c) => c.categoriaId === nueva.categoriaId)).toBe(false)

    await expect(eliminarCategoria(1)).rejects.toMatchObject({ estado: 409 })
  })
})

describe('Órdenes: ordenesServicio', () => {
  let api

  const datosCompra = {
    cliente: { nombre: 'Cliente', apellidos: 'Demostración', correo: 'cliente@gmail.com' },
    direccion: { calle: 'Los Olivos 456', departamento: '', region: 'Región Metropolitana', comuna: 'Maipú', indicaciones: '' },
    entrega: { id: 'domicilio', nombre: 'Despacho a domicilio', costo: 3000 },
    metodoPago: 'tarjeta'
  }

  beforeEach(async () => {
    api = instalarApiFalsa()
    await cargarProductos()
  })

  it('registra una compra pagada: el backend calcula el precio y descuenta el stock', async () => {
    iniciarSesionComo(api, 'cliente@gmail.com')

    // el ítem no trae productoId: se busca en el catálogo por su código
    const orden = await registrarOrden({
      ...datosCompra,
      items: [{ id: 'FR001', nombre: 'Manzanas Fuji', precio: 1200, cantidad: 2 }],
      estado: 'pagada'
    })

    expect(orden).toMatchObject({ estado: 'pagada', subtotal: 1920, envio: 3000, total: 4920 })
    expect(orden.items[0].precio).toBe(960)
    expect(orden.fecha).toBeTruthy()
    expect(api.productos[0].stock).toBe(148)
    expect(obtenerOrdenPorId(orden.id).codigo).toBe(orden.codigo)
    expect(api.boletas.at(-1).boleta.departamento).toBeNull()
  })

  it('una compra con pago rechazado queda fallida y no descuenta stock', async () => {
    iniciarSesionComo(api, 'cliente@gmail.com')
    // ya había una compra anterior guardada en el navegador: se conserva
    localStorage.setItem(CLAVE_ORDENES, JSON.stringify([{ id: '1', estado: 'pagada' }]))

    const orden = await registrarOrden({
      ...datosCompra,
      items: [{ id: 'FR002', productoId: 2, nombre: 'Naranjas', precio: 1000, cantidad: 1 }],
      estado: 'fallida'
    })

    expect(orden.estado).toBe('fallida')
    expect(api.productos[1].stock).toBe(3)
    expect(obtenerOrdenes().map((o) => o.id)).toEqual(['1', orden.id])
  })

  it('rechaza productos que ya no existen y compras sin stock suficiente', async () => {
    iniciarSesionComo(api, 'cliente@gmail.com')

    await expect(registrarOrden({ ...datosCompra, items: [{ id: 'NO-EXISTE', cantidad: 1 }], estado: 'pagada' }))
      .rejects.toThrow('Algunos productos de tu carrito ya no están disponibles')

    await expect(registrarOrden({ ...datosCompra, items: [{ id: 'FR002', cantidad: 10 }], estado: 'pagada' }))
      .rejects.toThrow('Stock insuficiente para Naranjas Valencia')
  })

  it('el Vendedor consulta las boletas; el Cliente no puede (403)', async () => {
    iniciarSesionComo(api, 'vendedor@duoc.cl')
    expect(await listarBoletas()).toHaveLength(2)
    expect((await obtenerBoleta(1)).boleta.codigo).toBe('BOL-0001')
    await expect(obtenerBoleta(50)).rejects.toMatchObject({ estado: 404 })

    iniciarSesionComo(api, 'cliente@gmail.com')
    await expect(listarBoletas()).rejects.toMatchObject({ estado: 403 })
  })

  it('si el backend no devuelve el detalle de un producto se conserva el precio del carrito', async () => {
    iniciarSesionComo(api, 'cliente@gmail.com')
    api.interceptar = (metodo, ruta) =>
      metodo === 'POST' && ruta === '/boletas'
        ? responder(201, {
          boleta: { boletaId: 9, codigo: 'BOL-0009', estado: 'PAGADA', subtotal: 1200, costoEnvio: 0, total: 1200, fechaBoleta: '2026-12-01T09:00:00' },
          detalles: []
        })
        : undefined

    const orden = await registrarOrden({
      ...datosCompra,
      items: [{ id: 'FR001', nombre: 'Manzanas Fuji', precio: 1200, cantidad: 1 }],
      estado: 'pagada'
    })

    expect(orden.items[0].precio).toBe(1200)
    expect(orden.fecha).toBe('2026-12-01T09:00:00')
  })

  it('las órdenes guardadas dañadas se tratan como lista vacía', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})

    localStorage.setItem(CLAVE_ORDENES, '{dañado')
    expect(obtenerOrdenes()).toEqual([])
    localStorage.setItem(CLAVE_ORDENES, '"texto"')
    expect(obtenerOrdenes()).toEqual([])
    expect(obtenerOrdenPorId('1')).toBeUndefined()
  })
})

describe('Usuarios y autenticación', () => {
  let api

  beforeEach(() => {
    api = instalarApiFalsa()
  })

  it('el registro normaliza el RUN y envía null en los campos opcionales vacíos', async () => {
    const respuesta = await registrarApi({
      run: '7.654.321-6',
      nombre: 'Ana',
      apellidos: 'Pérez',
      correo: 'ana@gmail.com',
      contrasena: 'Segura2026!',
      fechaNacimiento: '',
      region: '',
      comuna: '',
      direccion: ''
    })

    expect(respuesta.usuario.rol).toBe('Cliente')
    expect(api.usuarios.at(-1)).toMatchObject({ run: '76543216', region: null, direccion: null })
  })

  it('al crear un usuario se envían los campos opcionales completos', async () => {
    iniciarSesionComo(api, 'admin@duoc.cl')

    await crearUsuario({
      run: '7.654.321-6',
      nombre: 'Ana',
      apellidos: 'Pérez',
      correo: 'ana@duoc.cl',
      contrasena: 'Segura2026!',
      fechaNacimiento: '2000-05-10',
      region: 'Región Metropolitana',
      comuna: 'Santiago',
      direccion: 'Calle 1',
      rol: 'Vendedor'
    })

    expect(api.usuarios.at(-1)).toMatchObject({
      run: '76543216',
      fechaNacimiento: '2000-05-10',
      comuna: 'Santiago',
      rol: 'Vendedor',
      contrasena: 'Segura2026!'
    })

    // los opcionales vacíos viajan como null
    await crearUsuario({
      run: '22.222.222-2', nombre: 'Luis', apellidos: 'Soto', correo: 'luis@duoc.cl',
      contrasena: 'Segura2026!', region: '', comuna: '', direccion: '', rol: 'Cliente'
    })
    expect(api.usuarios.at(-1)).toMatchObject({ fechaNacimiento: null, region: null, comuna: null, direccion: null })
  })

  it('al editar sin contraseña no se envía el campo contrasena', async () => {
    iniciarSesionComo(api, 'admin@duoc.cl')
    const cliente = await obtenerUsuario(2)

    await actualizarUsuario(2, { ...cliente, nombre: 'Cliente Editado', contrasena: '' })

    const cuerpo = JSON.parse(fetch.mock.calls.at(-1)[1].body)
    expect(cuerpo).not.toHaveProperty('contrasena')
    expect(api.usuarios[1]).toMatchObject({ nombre: 'Cliente Editado', contrasena: 'Cliente2026!' })
  })
})
