
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import useSesion from '../../contextos/useSesion'
import { esAdministrador } from '../../funciones/roles'

import {
  obtenerProductos,
  obtenerCategorias,
  suscribirseAProductos,
  crearProducto,
  actualizarProducto,
  desactivarProducto
} from '../../servicios/productosServicio'

import {
  obtenerEstadoStock,
  LIMITE_STOCK_CRITICO
} from '../../funciones/estadoStock'

import { formatearPrecio } from '../../funciones/formato'
import { validarProducto } from '../../funciones/validaciones'
import CampoFormulario from '../../componentes/formularios/CampoFormulario'
import useValidacionEnVivo from '../../componentes/formularios/useValidacionEnVivo'

const formularioVacio = {
  id: '',
  nombre: '',
  categoria: 'Frutas Frescas',
  precio: '',
  unidad: 'kilo',
  stock: '',
  imagen: '/imagenes/placeholder.svg',
  descripcion: ''
}

export default function AdministrarProductos() {
  // El Vendedor solo consulta: ve la lista pero sin formulario ni botones de editar o eliminar
  const { usuario } = useSesion()
  const puedeEditar = esAdministrador(usuario)

  const [productos, setProductos] = useState(obtenerProductos)
  const [formulario, setFormulario] = useState(formularioVacio)
  const [editando, setEditando] = useState(false)
  const [mensaje, setMensaje] = useState('')
  const [busqueda, setBusqueda] = useState('')
  const [filtroStock, setFiltroStock] = useState('todos')

  // El catálogo viene de la API: se actualiza cuando termina de cargar o cambia
  useEffect(() => {
    const actualizar = () => setProductos(obtenerProductos())

    actualizar()

    return suscribirseAProductos(actualizar)
  }, [])

  const categorias = obtenerCategorias()

  // Errores en tiempo real: al crear se avisa si el código ya existe
  const { errores, marcarTocado, validarTodo, reiniciar } = useValidacionEnVivo(
    formulario,
    (datos) =>
      validarProducto(datos, {
        codigosExistentes: editando ? [] : productos.map((p) => p.id),
        categorias: categorias.map((c) => c.nombre)
      })
  )

  // ACTUALIZAR CAMPOS
  function cambiarCampo(evento) {
    const { name, value } = evento.target

    setFormulario((actual) => ({
      ...actual,
      [name]: value
    }))
  }

  // LIMPIAR FORMULARIO
  function limpiarFormulario() {
    setFormulario({ ...formularioVacio })
    setEditando(false)
    reiniciar()
  }

  // AGREGAR O EDITAR PRODUCTO (POST o PUT a la API)
  async function guardarFormulario(evento) {
    evento.preventDefault()

    if (!validarTodo()) {
      setMensaje('Revisa los campos marcados en rojo.')
      return
    }

    const id = formulario.id.trim()

    if (editando && !productos.some((p) => p.id === id)) {
      setMensaje('El producto que intentas editar ya no existe.')
      return
    }

    const categoria = categorias.find(
      (c) => c.nombre === formulario.categoria
    )

    const producto = {
      ...formulario,
      id,
      nombre: formulario.nombre.trim(),
      precio: Number(formulario.precio),
      stock: Number(formulario.stock),
      categoria: categoria.nombre,
      categoriaId: categoria.categoriaId,
      unidad: formulario.unidad.trim(),
      imagen:
        formulario.imagen.trim() ||
        '/imagenes/placeholder.svg',
      descripcion: formulario.descripcion.trim()
    }

    try {
      if (editando) {
        const existente = productos.find((p) => p.id === id)

        await actualizarProducto(existente.productoId, producto)
      } else {
        await crearProducto(producto)
      }

      setMensaje(
        editando
          ? 'Producto actualizado correctamente.'
          : 'Producto agregado correctamente.'
      )
      limpiarFormulario()
    } catch (error) {
      setMensaje(error.message)
    }
  }

  // EDITAR PRODUCTO
  function editarProducto(producto) {
    setFormulario({
      ...formularioVacio,
      ...producto
    })

    setEditando(true)
    setMensaje('')

    window.scrollTo({
      top: 0,
      behavior: 'smooth'
    })
  }

  // DESACTIVAR PRODUCTO (DELETE a la API: deja de aparecer en la tienda)
  async function eliminarProducto(producto) {
    if (!window.confirm(`¿Desactivar "${producto.nombre}"? Dejará de aparecer en la tienda.`)) {
      return
    }

    try {
      await desactivarProducto(producto.productoId)

      setMensaje('Producto desactivado correctamente.')

      if (formulario.id === producto.id) {
        limpiarFormulario()
      }
    } catch (error) {
      setMensaje(error.message)
    }
  }

  // RESUMEN DE STOCK
  const resumenStock = {
    disponibles: 0,
    criticos: 0,
    agotados: 0,
    sinDefinir: 0
  }

  productos.forEach((producto) => {
    const nivel = obtenerEstadoStock(producto.stock).nivel

    if (nivel === 'disponible') {
      resumenStock.disponibles += 1
    }

    if (nivel === 'critico') {
      resumenStock.criticos += 1
    }

    if (nivel === 'agotado') {
      resumenStock.agotados += 1
    }

    if (nivel === 'sin-definir') {
      resumenStock.sinDefinir += 1
    }
  })

  // FILTROS
  const productosFiltrados = productos.filter((producto) => {
    const texto =
      `${producto.nombre} ${producto.id} ${producto.categoria}`
        .toLocaleLowerCase('es-CL')

    const coincideBusqueda = texto.includes(
      busqueda.toLocaleLowerCase('es-CL').trim()
    )

    const coincideStock =
      filtroStock === 'todos' ||
      obtenerEstadoStock(producto.stock).nivel === filtroStock

    return coincideBusqueda && coincideStock
  })

  const indicadores = [
    {
      titulo: 'Disponibles',
      cantidad: resumenStock.disponibles,
      clase: 'disponibles'
    },
    {
      titulo: 'Stock crítico',
      cantidad: resumenStock.criticos,
      clase: 'criticos'
    },
    {
      titulo: 'Agotados',
      cantidad: resumenStock.agotados,
      clase: 'agotados'
    },
    {
      titulo: 'Sin definir',
      cantidad: resumenStock.sinDefinir,
      clase: 'sin-definir'
    }
  ]

  return (
    <main className="pagina-admin-productos flex-grow-1">
      <div className="admin-productos-contenedor">

        {/* ENCABEZADO */}
        <header className="admin-productos-encabezado">
          <p className="admin-productos-etiqueta">
            ADMINISTRACIÓN HUERTOHOGAR
          </p>

          <h1>Administración de productos</h1>

          <p>
            Gestión de productos e inventario de HuertoHogar.
          </p>
        </header>

        {/* RESUMEN DE INVENTARIO */}
        <section className="admin-productos-seccion">
          <h2>Resumen de inventario</h2>

          <div className="admin-productos-indicadores">
            {indicadores.map((indicador) => (
              <article
                key={indicador.titulo}
                className={`admin-productos-indicador admin-productos-${indicador.clase}`}
              >
                <p>{indicador.titulo}</p>

                <strong>{indicador.cantidad}</strong>
              </article>
            ))}
          </div>

          <p className="admin-productos-nota">
            Stock crítico: entre 1 y {LIMITE_STOCK_CRITICO} unidades.
            Stock agotado: 0 unidades.
          </p>
        </section>

        {/* MENSAJES */}
        {mensaje && (
          <div className="alert alert-info" role="status">
            {mensaje}
          </div>
        )}

        {/* FORMULARIO (solo Administrador) */}
        {puedeEditar && (
        <section className="admin-productos-formulario-tarjeta">
          <h2>
            {editando ? 'Editar producto' : 'Agregar producto'}
          </h2>

          <form onSubmit={guardarFormulario} onBlur={marcarTocado} noValidate>
            <div className="row g-3">
              <div className="col-md-4">
                <CampoFormulario
                  id="producto-id"
                  name="id"
                  etiqueta="Código"
                  valor={formulario.id}
                  alCambiar={cambiarCampo}
                  error={errores.id}
                  disabled={editando}
                  autoComplete="off"
                  placeholder="Ej: FR004"
                  maxLength={10}
                  ayuda={editando ? 'El código no se puede cambiar.' : 'Único, de hasta 10 caracteres.'}
                />
              </div>

              <div className="col-md-8">
                <CampoFormulario
                  id="producto-nombre"
                  name="nombre"
                  etiqueta="Nombre"
                  valor={formulario.nombre}
                  alCambiar={cambiarCampo}
                  error={errores.nombre}
                  autoComplete="off"
                  placeholder="Ej: Peras"
                  maxLength={100}
                />
              </div>

              <div className="col-md-6">
                <CampoFormulario
                  id="producto-categoria"
                  name="categoria"
                  etiqueta="Categoría"
                  tipo="select"
                  valor={formulario.categoria}
                  alCambiar={cambiarCampo}
                  error={errores.categoria}
                >
                  {categorias.map((c) => (
                    <option key={c.categoriaId} value={c.nombre}>
                      {c.nombre}
                    </option>
                  ))}
                </CampoFormulario>
              </div>

              <div className="col-md-6">
                <CampoFormulario
                  id="producto-unidad"
                  name="unidad"
                  etiqueta="Unidad de venta"
                  valor={formulario.unidad}
                  alCambiar={cambiarCampo}
                  error={errores.unidad}
                  autoComplete="off"
                  list="producto-unidades"
                  maxLength={20}
                  ayuda="Por ejemplo kilo, unidad, litro o bandeja."
                />

                {/* Sugerencias para la unidad: el navegador las muestra al escribir */}
                <datalist id="producto-unidades">
                  <option value="kilo" />
                  <option value="unidad" />
                  <option value="litro" />
                  <option value="bandeja" />
                  <option value="malla" />
                </datalist>
              </div>

              <div className="col-md-6">
                <CampoFormulario
                  id="producto-precio"
                  name="precio"
                  etiqueta="Precio (CLP)"
                  tipo="number"
                  min="1"
                  step="1"
                  valor={formulario.precio}
                  alCambiar={cambiarCampo}
                  error={errores.precio}
                  autoComplete="off"
                  ayuda="Número entero, sin puntos. Ej: 1500"
                />
              </div>

              <div className="col-md-6">
                <CampoFormulario
                  id="producto-stock"
                  name="stock"
                  etiqueta="Stock"
                  tipo="number"
                  min="0"
                  step="1"
                  valor={formulario.stock}
                  alCambiar={cambiarCampo}
                  error={errores.stock}
                  autoComplete="off"
                  ayuda={`Unidades disponibles. Con ${LIMITE_STOCK_CRITICO} o menos queda como stock crítico.`}
                />
              </div>

              <div className="col-12">
                <CampoFormulario
                  id="producto-imagen"
                  name="imagen"
                  etiqueta="Ruta de imagen"
                  valor={formulario.imagen}
                  alCambiar={cambiarCampo}
                  error={errores.imagen}
                  autoComplete="off"
                  placeholder="/imagenes/manzanas.jpg"
                  maxLength={200}
                  ayuda="Las imágenes deben estar en public/imagenes. Si la dejas vacía se usa una imagen genérica."
                />
              </div>

              <div className="col-12">
                <CampoFormulario
                  id="producto-descripcion"
                  name="descripcion"
                  etiqueta="Descripción"
                  tipo="textarea"
                  valor={formulario.descripcion}
                  alCambiar={cambiarCampo}
                  error={errores.descripcion}
                  autoComplete="off"
                  maxLength={1000}
                />
              </div>
            </div>

            <div className="admin-productos-formulario-acciones">
              <button
                type="submit"
                className="admin-productos-boton-principal"
              >
                {editando
                  ? 'Guardar cambios'
                  : 'Agregar producto'}
              </button>

              <button
                type="button"
                className="admin-productos-boton-secundario"
                onClick={limpiarFormulario}
              >
                Cancelar
              </button>
            </div>
          </form>
        </section>
        )}

        {/* PRODUCTOS REGISTRADOS */}
        <section className="admin-productos-seccion">
          <div className="admin-productos-listado-encabezado">
            <h2>Productos registrados</h2>

            <span className="admin-productos-total">
              Total: {productos.length}
            </span>
          </div>

          {/* BUSCADOR Y FILTROS */}
          <div className="admin-productos-filtros">
            <input
              type="search"
              className="form-control"
              placeholder="Buscar por código, nombre o categoría"
              aria-label="Buscar productos"
              value={busqueda}
              onChange={(evento) =>
                setBusqueda(evento.target.value)
              }
            />

            <select
              className="form-select"
              aria-label="Filtrar por estado del stock"
              value={filtroStock}
              onChange={(evento) =>
                setFiltroStock(evento.target.value)
              }
            >
              <option value="todos">Todos los estados</option>
              <option value="disponible">Disponibles</option>
              <option value="critico">Stock crítico</option>
              <option value="agotado">Agotados</option>
              <option value="sin-definir">Sin definir</option>
            </select>
          </div>

          {/* TABLA */}
          <div className="admin-productos-tabla-contenedor table-responsive">
            <table className="table table-hover align-middle admin-productos-tabla">
              <thead>
                <tr>
                  <th scope="col">Imagen</th>
                  <th scope="col">Código</th>
                  <th scope="col">Producto</th>
                  <th scope="col">Categoría</th>
                  <th scope="col">Precio</th>
                  <th scope="col">Stock</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Detalle</th>
                  {puedeEditar && <th scope="col">Acciones</th>}
                </tr>
              </thead>

              <tbody>
                {productosFiltrados.map((producto) => {
                  const estado = obtenerEstadoStock(
                    producto.stock
                  )

                  return (
                    <tr key={producto.id}>
                      <td>
                        <img
                          src={producto.imagen}
                          alt={producto.nombre}
                          className="admin-productos-imagen"
                        />
                      </td>

                      <td>{producto.id}</td>

                      <td className="admin-productos-nombre">
                        {producto.nombre}
                      </td>

                      <td>{producto.categoria}</td>

                      <td>
                        {formatearPrecio(producto.precio)}
                      </td>

                      <td>
                        {estado.nivel === 'sin-definir'
                          ? 'Sin definir'
                          : producto.stock}
                      </td>

                      <td>
                        <span
                          className={`badge ${estado.clase}`}
                        >
                          {estado.nombre}
                        </span>
                      </td>

                      <td>
                        <Link
                          to={`/admin/productos/${producto.id}`}
                          className="admin-productos-boton-editar"
                        >
                          Ver
                        </Link>
                      </td>

                      {puedeEditar && (
                      <td>
                        <div className="admin-productos-acciones">
                          <button
                            type="button"
                            className="admin-productos-boton-editar"
                            onClick={() =>
                              editarProducto(producto)
                            }
                          >
                            Editar
                          </button>

                          <button
                            type="button"
                            className="admin-productos-boton-eliminar"
                            onClick={() =>
                              eliminarProducto(producto)
                            }
                          >
                            Desactivar
                          </button>
                        </div>
                      </td>
                      )}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {productosFiltrados.length === 0 && (
            <p className="admin-productos-sin-resultados">
              No se encontraron productos.
            </p>
          )}
        </section>

      </div>
    </main>
  )
}
