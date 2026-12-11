
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import {
  listarCategorias,
  crearCategoria,
  actualizarCategoria,
  eliminarCategoria
} from '../../servicios/categoriasServicio'
import { validarCategoria } from '../../funciones/validaciones'
import CampoFormulario from '../../componentes/formularios/CampoFormulario'
import useValidacionEnVivo from '../../componentes/formularios/useValidacionEnVivo'

const formularioInicial = {
  nombre: '',
  descripcion: ''
}

export default function AdministrarCategorias() {
  const [categorias, setCategorias] = useState([])
  const [formulario, setFormulario] = useState(formularioInicial)
  const [editandoId, setEditandoId] = useState(null)
  const [busqueda, setBusqueda] = useState('')
  const [mensaje, setMensaje] = useState('')
  const [error, setError] = useState('')
  const [cargando, setCargando] = useState(true)
  const [guardando, setGuardando] = useState(false)

  // Errores en tiempo real de los campos del formulario
  const { errores, marcarTocado, validarTodo, reiniciar } = useValidacionEnVivo(
    formulario,
    validarCategoria
  )

  async function cargar() {
    setCargando(true)
    setError('')

    try {
      const datos = await listarCategorias()
      setCategorias(datos)
    } catch (err) {
      setError(err.message)
    } finally {
      setCargando(false)
    }
  }

  // Carga inicial: "cargando" ya empieza en true, así que no hace falta cambiar el estado aquí
  useEffect(() => {
    let activo = true

    listarCategorias()
      .then((datos) => {
        if (activo) setCategorias(datos)
      })
      .catch((err) => {
        if (activo) setError(err.message)
      })
      .finally(() => {
        if (activo) setCargando(false)
      })

    return () => {
      activo = false
    }
  }, [])

  function cambiarCampo(evento) {
    const { name, value } = evento.target

    setFormulario(actual => ({
      ...actual,
      [name]: value
    }))
  }

  function limpiar() {
    setFormulario({ ...formularioInicial })
    setEditandoId(null)
    reiniciar()
  }

  function editar(categoria) {
    setEditandoId(categoria.categoriaId)

    setFormulario({
      nombre: categoria.nombre,
      descripcion: categoria.descripcion ?? ''
    })

    setError('')
    setMensaje('')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function guardar(evento) {
    evento.preventDefault()
    setError('')
    setMensaje('')

    if (!validarTodo()) {
      return
    }

    const datos = {
      nombre: formulario.nombre.trim(),
      descripcion: formulario.descripcion.trim()
    }

    setGuardando(true)

    try {
      if (editandoId !== null) {
        await actualizarCategoria(editandoId, datos)
        setMensaje('Categoría actualizada correctamente.')
      } else {
        await crearCategoria(datos)
        setMensaje('Categoría creada correctamente.')
      }

      limpiar()
      await cargar()
    } catch (err) {
      setError(err.message)
    } finally {
      setGuardando(false)
    }
  }

  async function eliminar(categoria) {
    const confirmado = window.confirm(
      `¿Eliminar la categoría "${categoria.nombre}"?`
    )

    if (!confirmado) return

    setError('')
    setMensaje('')
    setGuardando(true)

    try {
      await eliminarCategoria(categoria.categoriaId)
      setMensaje('Categoría eliminada correctamente.')

      if (editandoId === categoria.categoriaId) {
        limpiar()
      }

      await cargar()
    } catch (err) {
      if (err.estado === 409) {
        setError(
          'No se puede eliminar esta categoría porque tiene productos asociados.'
        )
      } else {
        setError(err.message)
      }
    } finally {
      setGuardando(false)
    }
  }

  const filtradas = categorias.filter(categoria =>
    `${categoria.nombre} ${categoria.descripcion ?? ''}`
      .toLocaleLowerCase('es-CL')
      .includes(busqueda.toLocaleLowerCase('es-CL').trim())
  )

  return (
    <main className="pagina-admin-productos flex-grow-1">
      <div className="admin-productos-contenedor">

        <header className="admin-productos-encabezado">
          <p className="admin-productos-etiqueta">
            ADMINISTRACIÓN HUERTOHOGAR
          </p>

          <h1>Administración de categorías</h1>
          <p>
            Crear, editar y eliminar categorías del catálogo.
          </p>

          <Link
            to="/admin"
            className="admin-productos-boton-secundario d-inline-block"
          >
            Volver al panel
          </Link>
        </header>

        {mensaje && (
          <div className="alert alert-success" role="status">
            {mensaje}
          </div>
        )}

        {error && (
          <div className="alert alert-danger" role="alert">
            {error}
          </div>
        )}

        <section className="admin-productos-formulario-tarjeta">
          <h2>
            {editandoId !== null
              ? 'Editar categoría'
              : 'Agregar categoría'}
          </h2>

          <form onSubmit={guardar} onBlur={marcarTocado} noValidate>
            <div className="row g-3">
              <div className="col-md-6">
                <CampoFormulario
                  id="categoria-nombre"
                  name="nombre"
                  etiqueta="Nombre"
                  valor={formulario.nombre}
                  alCambiar={cambiarCampo}
                  error={errores.nombre}
                  disabled={guardando}
                  autoComplete="off"
                  placeholder="Ej: Frutas Frescas"
                  maxLength={100}
                  ayuda="Obligatorio y sin repetir otra categoría."
                />
              </div>

              <div className="col-12">
                <CampoFormulario
                  id="categoria-descripcion"
                  name="descripcion"
                  etiqueta="Descripción"
                  tipo="textarea"
                  valor={formulario.descripcion}
                  alCambiar={cambiarCampo}
                  error={errores.descripcion}
                  disabled={guardando}
                  autoComplete="off"
                  maxLength={500}
                  ayuda={`Opcional. ${formulario.descripcion.length} de 500 caracteres.`}
                />
              </div>
            </div>

            <div className="admin-productos-formulario-acciones">
              <button
                type="submit"
                className="admin-productos-boton-principal"
                disabled={guardando}
              >
                {guardando
                  ? 'Guardando...'
                  : editandoId !== null
                    ? 'Guardar cambios'
                    : 'Agregar categoría'}
              </button>

              <button
                type="button"
                className="admin-productos-boton-secundario"
                onClick={limpiar}
                disabled={guardando}
              >
                Cancelar
              </button>
            </div>
          </form>
        </section>

        <section className="admin-productos-seccion">
          <div className="admin-productos-listado-encabezado">
            <h2>Categorías registradas</h2>
            <span className="admin-productos-total">
              Total: {categorias.length}
            </span>
          </div>

          <div className="admin-productos-filtros">
            <input
              type="search"
              className="form-control"
              placeholder="Buscar categoría"
              aria-label="Buscar categoría"
              value={busqueda}
              onChange={e => setBusqueda(e.target.value)}
            />
          </div>

          {cargando ? (
            <p role="status">Cargando categorías...</p>
          ) : (
            <div className="admin-productos-tabla-contenedor table-responsive">
              <table className="table table-hover align-middle admin-productos-tabla">
                <thead>
                  <tr>
                    <th scope="col">ID</th>
                    <th scope="col">Nombre</th>
                    <th scope="col">Descripción</th>
                    <th scope="col">Acciones</th>
                  </tr>
                </thead>

                <tbody>
                  {filtradas.map(categoria => (
                    <tr key={categoria.categoriaId}>
                      <td>{categoria.categoriaId}</td>
                      <td>{categoria.nombre}</td>
                      <td>{categoria.descripcion || 'Sin descripción'}</td>
                      <td>
                        <div className="admin-productos-acciones">
                          <button
                            type="button"
                            className="admin-productos-boton-editar"
                            onClick={() => editar(categoria)}
                            disabled={guardando}
                          >
                            Editar
                          </button>

                          <button
                            type="button"
                            className="btn btn-outline-danger btn-sm"
                            onClick={() => eliminar(categoria)}
                            disabled={guardando}
                          >
                            Eliminar
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}

                  {filtradas.length === 0 && (
                    <tr>
                      <td colSpan={4} className="text-center">
                        No se encontraron categorías.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </main>
  )
}
