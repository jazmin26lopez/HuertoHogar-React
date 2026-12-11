import { vi } from 'vitest'
import { URL_API } from '../../servicios/apiCliente'
import { guardarSesion } from '../../servicios/sesionServicio'

// API falsa en memoria para las pruebas: reemplaza a fetch y responde igual que el backend
// (mismas rutas, mismos códigos 200/201/204/401/403/404/409 y mismo formato JSON),
// así las pruebas no necesitan el backend ni Oracle encendidos.
//
// Tablas en memoria (igual que en Oracle): usuarios, categorias, productos y boletas (con sus detalles).
// Reglas de roles (igual que SecurityConfig del backend):
//   - GET /categorias y GET /productos: públicos
//   - crear, editar o eliminar categorías y productos: solo Administrador
//   - POST /boletas (comprar): Cliente o Administrador
//   - GET /boletas: Administrador o Vendedor
//   - /usuarios: solo Administrador

function codificar(objeto) {
  return btoa(JSON.stringify(objeto)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')
}

// Token con la misma forma que un JWT (cabecera.contenido.firma) para que el frontend pueda leer "exp"
export function crearTokenFalso(usuarioId, minutos = 60) {
  const exp = Math.floor(Date.now() / 1000) + minutos * 60
  return `${codificar({ alg: 'HS256' })}.${codificar({ sub: String(usuarioId), exp })}.firma`
}

const usuariosIniciales = [
  {
    usuarioId: 1,
    run: '123456785',
    nombre: 'Administrador',
    apellidos: 'HuertoHogar',
    correo: 'admin@duoc.cl',
    contrasena: 'Admin2026!',
    fechaNacimiento: null,
    region: 'Región Metropolitana',
    comuna: 'Santiago',
    direccion: 'Av. Principal 123',
    rol: 'Administrador',
    activo: 'S'
  },
  {
    usuarioId: 2,
    run: '111111111',
    nombre: 'Cliente',
    apellidos: 'Demostración',
    correo: 'cliente@gmail.com',
    contrasena: 'Cliente2026!',
    fechaNacimiento: null,
    region: 'Región Metropolitana',
    comuna: 'Maipú',
    direccion: 'Calle Los Olivos 456',
    rol: 'Cliente',
    activo: 'S'
  },
  {
    usuarioId: 3,
    run: '999999999',
    nombre: 'Vendedor',
    apellidos: 'HuertoHogar',
    correo: 'vendedor@duoc.cl',
    contrasena: 'Vendedor2026!',
    fechaNacimiento: null,
    region: 'Región Metropolitana',
    comuna: 'Santiago',
    direccion: 'Calle Comercio 10',
    rol: 'Vendedor',
    activo: 'S'
  }
]

const categoriasIniciales = [
  { categoriaId: 1, nombre: 'Frutas Frescas', descripcion: 'Frutas de temporada' },
  { categoriaId: 2, nombre: 'Verduras Orgánicas', descripcion: 'Verduras sin pesticidas' },
  { categoriaId: 3, nombre: 'Productos Lácteos', descripcion: null },
  { categoriaId: 4, nombre: 'Categoría Vacía', descripcion: 'Sin productos asociados' }
]

// Productos con el formato de la API (productoId, codigo, categoriaId, unidadMedida, descuentoOferta...)
// Hay uno de cada estado de stock: disponible, crítico, agotado y sin definir.
const productosIniciales = [
  {
    productoId: 1,
    codigo: 'FR001',
    nombre: 'Manzanas Fuji',
    categoriaId: 1,
    precio: 1200,
    stock: 150,
    unidadMedida: 'kilo',
    origen: 'Valle del Maule',
    descripcion: 'Manzanas crujientes y dulces.',
    imagen: '/imagenes/manzanas.jpg',
    descuentoOferta: 20,
    activo: 'S'
  },
  {
    productoId: 2,
    codigo: 'FR002',
    nombre: 'Naranjas Valencia',
    categoriaId: 1,
    precio: 1000,
    stock: 3,
    unidadMedida: 'kilo',
    origen: null,
    descripcion: null,
    imagen: '/imagenes/naranjas.jpg',
    descuentoOferta: 0,
    activo: 'S'
  },
  {
    productoId: 3,
    codigo: 'FR003',
    nombre: 'Plátanos Cavendish',
    categoriaId: 1,
    precio: 800,
    stock: 0,
    unidadMedida: 'kilo',
    origen: null,
    descripcion: 'Plátanos maduros.',
    imagen: '/imagenes/platanos.jpg',
    descuentoOferta: 0,
    activo: 'S'
  },
  {
    productoId: 4,
    codigo: 'VR001',
    nombre: 'Zanahorias Orgánicas',
    categoriaId: 2,
    precio: 900,
    stock: 100,
    unidadMedida: 'kilo',
    origen: 'Región de O’Higgins',
    descripcion: 'Zanahorias cultivadas sin pesticidas.',
    imagen: '/imagenes/zanahorias.jpg',
    descuentoOferta: 15,
    activo: 'S'
  },
  {
    productoId: 5,
    codigo: 'PL001',
    nombre: 'Leche Entera',
    categoriaId: 3,
    precio: 1100,
    stock: null,
    unidadMedida: 'litro',
    origen: null,
    descripcion: null,
    imagen: '/imagenes/leche.jpg',
    descuentoOferta: 0,
    activo: 'S'
  }
]

// Dos órdenes ya registradas para las pantallas de consulta (Administrador y Vendedor)
const boletasIniciales = [
  {
    boleta: {
      boletaId: 1,
      codigo: 'BOL-0001',
      usuarioId: 2,
      nombreCliente: 'Cliente',
      apellidosCliente: 'Demostración',
      correoCliente: 'cliente@gmail.com',
      calle: 'Calle Los Olivos 456',
      departamento: '12B',
      region: 'Región Metropolitana',
      comuna: 'Maipú',
      indicaciones: 'Dejar en conserjería',
      tipoEntrega: 'domicilio',
      metodoPago: 'tarjeta',
      estado: 'PAGADA',
      subtotal: 1920,
      costoEnvio: 3000,
      total: 4920,
      fechaBoleta: '2026-11-20T15:30:00'
    },
    detalles: [
      { detalleId: 1, boletaId: 1, productoId: 1, cantidad: 2, precioUnitario: 960, subtotal: 1920 }
    ]
  },
  {
    boleta: {
      boletaId: 2,
      codigo: 'BOL-0002',
      usuarioId: 2,
      nombreCliente: 'Cliente',
      apellidosCliente: 'Demostración',
      correoCliente: 'cliente@gmail.com',
      calle: 'Calle Los Olivos 456',
      departamento: null,
      region: 'Región Metropolitana',
      comuna: 'Maipú',
      indicaciones: null,
      tipoEntrega: 'retiro',
      metodoPago: 'tarjeta-rechazada',
      estado: 'FALLIDA',
      subtotal: 1000,
      costoEnvio: 0,
      total: 1000,
      fechaBoleta: '2026-11-21T10:00:00'
    },
    detalles: [
      { detalleId: 2, boletaId: 2, productoId: 99, cantidad: 1, precioUnitario: 1000, subtotal: 1000 }
    ]
  }
]

// Arma una respuesta HTTP como la del backend (también la usan las pruebas con estado.interceptar)
export function responder(estado, cuerpo) {
  if (cuerpo === undefined) {
    return new Response(null, { status: estado })
  }

  return new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: { 'Content-Type': 'application/json' }
  })
}

function publico(usuario) {
  const copia = { ...usuario }
  delete copia.contrasena
  return copia
}

function copiar(lista) {
  return lista.map((elemento) => structuredClone(elemento))
}

// Instala la API falsa en lugar de fetch y devuelve su estado (las "tablas" en memoria):
//   estado.usuarios, estado.categorias, estado.productos, estado.boletas
//   estado.llamadas    → lista de { metodo, ruta } recibidas
//   estado.sinConexion → si es true, fetch falla como si el backend estuviera apagado
//   estado.interceptar → función opcional (metodo, ruta) => Response para forzar una respuesta puntual
export function instalarApiFalsa() {
  const estado = {
    usuarios: copiar(usuariosIniciales),
    categorias: copiar(categoriasIniciales),
    productos: copiar(productosIniciales),
    boletas: copiar(boletasIniciales),
    siguienteId: 4,
    siguienteCategoria: 5,
    siguienteProducto: 6,
    siguienteBoleta: 3,
    llamadas: [],
    sinConexion: false,
    interceptar: null
  }

  function usuarioDelToken(cabeceras) {
    const texto = cabeceras?.Authorization ?? ''

    if (!texto.startsWith('Bearer ')) {
      return null
    }

    try {
      const contenido = texto.slice(7).split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
      const id = Number(JSON.parse(atob(contenido)).sub)
      return estado.usuarios.find((u) => u.usuarioId === id && u.activo === 'S') ?? null
    } catch {
      return null
    }
  }

  function respuestaAuth(usuario, estadoHttp = 200) {
    return responder(estadoHttp, {
      token: crearTokenFalso(usuario.usuarioId),
      tipo: 'Bearer',
      expiraEnMinutos: 60,
      usuario: publico(usuario)
    })
  }

  function validarDuplicados(datos, idPropio = null) {
    const otros = estado.usuarios.filter((u) => u.usuarioId !== idPropio)

    if (idPropio === null && otros.some((u) => u.run === datos.run)) {
      return responder(409, { status: 409, message: 'RUN ya registrado' })
    }

    if (otros.some((u) => u.correo.toLowerCase() === datos.correo.toLowerCase())) {
      return responder(409, { status: 409, message: 'Correo ya registrado' })
    }

    return null
  }

  // Devuelve una respuesta de error si el usuario no tiene uno de los roles; null si puede pasar
  function exigirRol(actual, roles) {
    if (!actual) {
      return responder(401, { status: 401 })
    }

    if (!roles.includes(actual.rol)) {
      return responder(403, { status: 403 })
    }

    return null
  }

  function manejarCategorias(metodo, ruta, cuerpo, actual) {
    const id = Number(ruta.split('/')[2])

    if (metodo === 'GET' && ruta === '/categorias') {
      return responder(200, estado.categorias)
    }

    const sinPermiso = exigirRol(actual, ['Administrador'])
    if (sinPermiso) {
      return sinPermiso
    }

    if (metodo === 'POST') {
      const nueva = { categoriaId: estado.siguienteCategoria++, ...cuerpo }
      estado.categorias.push(nueva)
      return responder(201, nueva)
    }

    const categoria = estado.categorias.find((c) => c.categoriaId === id)
    if (!categoria) {
      return responder(404, { status: 404, message: 'Categoría no encontrada' })
    }

    if (metodo === 'PUT') {
      Object.assign(categoria, cuerpo)
      return responder(200, categoria)
    }

    // DELETE: el backend no deja borrar una categoría con productos (409)
    if (estado.productos.some((p) => p.categoriaId === id)) {
      return responder(409, { status: 409, message: 'La categoría tiene productos asociados' })
    }

    estado.categorias = estado.categorias.filter((c) => c.categoriaId !== id)
    return responder(204)
  }

  function manejarProductos(metodo, ruta, cuerpo, actual) {
    const id = Number(ruta.split('/')[2])

    if (metodo === 'GET' && ruta === '/productos') {
      return responder(200, estado.productos.filter((p) => p.activo === 'S'))
    }

    const sinPermiso = exigirRol(actual, ['Administrador'])
    if (sinPermiso) {
      return sinPermiso
    }

    if (metodo === 'POST') {
      if (estado.productos.some((p) => p.codigo === cuerpo.codigo)) {
        return responder(409, { status: 409, message: 'Ya existe un producto con ese código' })
      }

      const nuevo = { productoId: estado.siguienteProducto++, ...cuerpo, activo: 'S' }
      estado.productos.push(nuevo)
      return responder(201, nuevo)
    }

    const producto = estado.productos.find((p) => p.productoId === id)
    if (!producto) {
      return responder(404, { status: 404, message: 'Producto no encontrado' })
    }

    if (metodo === 'PUT') {
      Object.assign(producto, cuerpo)
      return responder(200, producto)
    }

    // DELETE: el producto queda inactivo (deja de aparecer en la tienda)
    producto.activo = 'N'
    return responder(204)
  }

  function manejarBoletas(metodo, ruta, cuerpo, actual) {
    if (metodo === 'POST' && ruta === '/boletas') {
      const sinPermiso = exigirRol(actual, ['Cliente', 'Administrador'])
      if (sinPermiso) {
        return sinPermiso
      }

      // El backend calcula los precios con el descuento y revisa el stock
      const detalles = []
      for (const pedido of cuerpo.productos) {
        const producto = estado.productos.find(
          (p) => p.productoId === pedido.productoId && p.activo === 'S'
        )

        if (!producto) {
          return responder(404, { status: 404, message: 'Producto no encontrado' })
        }

        if (producto.stock !== null && producto.stock < pedido.cantidad) {
          return responder(409, { status: 409, message: `Stock insuficiente para ${producto.nombre}` })
        }

        const precioUnitario = Math.round(producto.precio * (1 - producto.descuentoOferta / 100))
        detalles.push({
          detalleId: detalles.length + 1,
          productoId: producto.productoId,
          cantidad: pedido.cantidad,
          precioUnitario,
          subtotal: precioUnitario * pedido.cantidad
        })
      }

      // Solo si el pago fue aprobado se descuenta el stock
      if (cuerpo.pagoAprobado) {
        detalles.forEach((detalle) => {
          const producto = estado.productos.find((p) => p.productoId === detalle.productoId)
          if (producto.stock !== null) {
            producto.stock -= detalle.cantidad
          }
        })
      }

      const subtotal = detalles.reduce((suma, d) => suma + d.subtotal, 0)
      const costoEnvio = cuerpo.tipoEntrega === 'domicilio' ? 3000 : 0
      const boletaId = estado.siguienteBoleta++
      const boleta = {
        boletaId,
        codigo: `BOL-${String(boletaId).padStart(4, '0')}`,
        usuarioId: actual.usuarioId,
        ...cuerpo,
        estado: cuerpo.pagoAprobado ? 'PAGADA' : 'FALLIDA',
        subtotal,
        costoEnvio,
        total: subtotal + costoEnvio
      }
      delete boleta.productos
      delete boleta.pagoAprobado

      estado.boletas.push({ boleta, detalles })
      // Igual que el backend: la respuesta del POST todavía no trae la fecha (la pone la base de datos)
      return responder(201, { boleta, detalles })
    }

    const sinPermiso = exigirRol(actual, ['Administrador', 'Vendedor'])
    if (sinPermiso) {
      return sinPermiso
    }

    if (ruta === '/boletas') {
      return responder(200, estado.boletas)
    }

    const id = Number(ruta.split('/')[2])
    const encontrada = estado.boletas.find((b) => b.boleta.boletaId === id)
    return encontrada
      ? responder(200, encontrada)
      : responder(404, { status: 404, message: 'Boleta no encontrada' })
  }

  async function manejar(url, opciones = {}) {
    const metodo = opciones.method ?? 'GET'
    const ruta = String(url).replace(URL_API, '')
    const cuerpo = opciones.body ? JSON.parse(opciones.body) : undefined
    const actual = usuarioDelToken(opciones.headers)

    estado.llamadas.push({ metodo, ruta })

    // Backend apagado: fetch lanza un TypeError, igual que el navegador
    if (estado.sinConexion) {
      throw new TypeError('Failed to fetch')
    }

    // Una prueba puede reemplazar la respuesta de una ruta puntual (por ejemplo, un error 500)
    const reemplazo = estado.interceptar?.(metodo, ruta)
    if (reemplazo) {
      return reemplazo
    }

    // --- autenticación ---
    if (metodo === 'POST' && ruta === '/auth/login') {
      const encontrado = estado.usuarios.find(
        (u) =>
          u.correo.toLowerCase() === cuerpo.correo.toLowerCase() &&
          u.activo === 'S' &&
          u.contrasena === cuerpo.contrasena
      )

      return encontrado
        ? respuestaAuth(encontrado)
        : responder(401, { status: 401, message: 'Credenciales invalidas' })
    }

    if (metodo === 'POST' && ruta === '/auth/registro') {
      const duplicado = validarDuplicados(cuerpo)
      if (duplicado) {
        return duplicado
      }

      // el rol nunca viene del cliente: el registro público siempre crea un Cliente
      const nuevo = { ...cuerpo, usuarioId: estado.siguienteId++, rol: 'Cliente', activo: 'S' }
      estado.usuarios.push(nuevo)
      return respuestaAuth(nuevo, 201)
    }

    if (ruta === '/auth/me' || ruta === '/auth/refresh') {
      return actual
        ? ruta === '/auth/me'
          ? responder(200, publico(actual))
          : respuestaAuth(actual)
        : responder(401, { status: 401 })
    }

    // --- catálogo y compras ---
    if (ruta.startsWith('/categorias')) {
      return manejarCategorias(metodo, ruta, cuerpo, actual)
    }

    if (ruta.startsWith('/productos')) {
      return manejarProductos(metodo, ruta, cuerpo, actual)
    }

    if (ruta.startsWith('/boletas')) {
      return manejarBoletas(metodo, ruta, cuerpo, actual)
    }

    // --- usuarios: solo Administrador ---
    if (ruta.startsWith('/usuarios')) {
      const sinPermiso = exigirRol(actual, ['Administrador'])
      if (sinPermiso) {
        return sinPermiso
      }

      const id = Number(ruta.split('/')[2])
      const objetivo = estado.usuarios.find((u) => u.usuarioId === id)

      if (metodo === 'GET' && ruta === '/usuarios') {
        return responder(200, estado.usuarios.map(publico))
      }

      if (metodo === 'POST' && ruta === '/usuarios') {
        const duplicado = validarDuplicados(cuerpo)
        if (duplicado) {
          return duplicado
        }

        const nuevo = { ...cuerpo, usuarioId: estado.siguienteId++, activo: 'S' }
        estado.usuarios.push(nuevo)
        return responder(201, publico(nuevo))
      }

      if (!objetivo) {
        return responder(404, { status: 404, message: 'Usuario no encontrado' })
      }

      if (metodo === 'GET') {
        return responder(200, publico(objetivo))
      }

      if (metodo === 'PUT') {
        const duplicado = validarDuplicados(cuerpo, id)
        if (duplicado) {
          return duplicado
        }

        // el RUN no se modifica y una contraseña ausente no se cambia
        Object.assign(objetivo, { ...cuerpo, run: objetivo.run })
        return responder(200, publico(objetivo))
      }

      if (metodo === 'DELETE') {
        objetivo.activo = 'N'
        return responder(204)
      }
    }

    return responder(404, { status: 404 })
  }

  vi.stubGlobal('fetch', vi.fn(manejar))
  return estado
}

// Deja guardada una sesión válida del usuario con ese correo, como si hubiera iniciado sesión antes.
// "minutos" permite crear un token a punto de vencer para probar la renovación automática.
export function iniciarSesionComo(api, correo, minutos = 60) {
  const usuario = api.usuarios.find((u) => u.correo === correo)
  guardarSesion({ token: crearTokenFalso(usuario.usuarioId, minutos), usuario: publico(usuario) })
  return publico(usuario)
}
