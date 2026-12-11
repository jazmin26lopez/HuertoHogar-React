import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { BLOGS } from '../../datos/blogs'
import { obtenerMensajes } from '../../servicios/contactoServicio'
import { instalarApiFalsa, iniciarSesionComo } from '../apoyo/apiFalsa'
import { renderizarApp, rutaActual } from '../apoyo/utilidades'

// Pruebas de las páginas informativas: Nosotros, Blogs, detalle de blog, Contacto y página no encontrada

let api

beforeEach(() => {
  api = instalarApiFalsa()
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('Nosotros', () => {
  it('muestra la historia, la misión, la visión y las ciudades', () => {
    renderizarApp('/nosotros')

    expect(screen.getByRole('heading', { name: 'Nuestra historia', level: 1 })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Nuestra misión' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Nuestra visión' })).toBeInTheDocument()

    const ciudades = screen.getByRole('heading', { name: 'HuertoHogar está presente en Chile' })
      .closest('section')
      .querySelector('ul')
    expect(within(ciudades).getAllByRole('listitem')).toHaveLength(7)
    expect(within(ciudades).getByText('Concepción')).toBeInTheDocument()
  })
})

describe('Blogs', () => {
  it('lista los artículos y abre el detalle de uno', async () => {
    const usuario = userEvent.setup()
    renderizarApp('/blogs')

    const lista = screen.getByRole('region', { name: 'Artículos de HuertoHogar' })
    expect(within(lista).getAllByRole('article')).toHaveLength(BLOGS.length)

    await usuario.click(screen.getByRole('link', { name: `Ver caso: ${BLOGS[0].titulo}` }))

    expect(rutaActual()).toBe(`/blogs/${BLOGS[0].id}`)
    expect(screen.getByRole('heading', { name: BLOGS[0].tituloArticulo, level: 1 })).toBeInTheDocument()
    // cada sección del artículo es un <section> con su título
    for (const seccion of BLOGS[0].secciones) {
      expect(screen.getByRole('heading', { name: seccion.titulo, level: 2 })).toBeInTheDocument()
    }
    expect(screen.getByRole('link', { name: 'Ver más noticias' })).toHaveAttribute('href', '/blogs')
  })

  it('un artículo que no existe muestra "Artículo no encontrado"', () => {
    renderizarApp('/blogs/999')

    expect(screen.getByRole('heading', { name: 'Artículo no encontrado' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Volver a Blogs' })).toHaveAttribute('href', '/blogs')
  })
})

describe('Contacto', () => {
  it('muestra un error por cada campo vacío o inválido', async () => {
    const usuario = userEvent.setup()
    renderizarApp('/contacto')

    await usuario.click(screen.getByRole('button', { name: 'Enviar mensaje' }))

    expect(screen.getByText('Ingresa tu nombre.')).toBeInTheDocument()
    expect(screen.getByText('Ingresa tu correo electrónico.')).toBeInTheDocument()
    expect(screen.getByText('Ingresa el asunto.')).toBeInTheDocument()
    expect(screen.getByText('Ingresa tu mensaje.')).toBeInTheDocument()
    expect(screen.getByLabelText('Mensaje')).toHaveAttribute('aria-describedby', 'mensaje-error')

    await usuario.type(screen.getByLabelText('Correo electrónico'), 'ana@')
    await usuario.click(screen.getByRole('button', { name: 'Enviar mensaje' }))
    expect(screen.getByText('El correo no tiene un formato válido.')).toBeInTheDocument()
    expect(obtenerMensajes()).toEqual([])
  })

  it('guarda el mensaje, confirma el envío y limpia asunto y mensaje', async () => {
    const usuario = userEvent.setup()
    renderizarApp('/contacto')

    // el formulario tiene etiquetas, autocompletado y largo máximo
    expect(screen.getByLabelText('Nombre completo')).toHaveAttribute('autocomplete', 'name')
    expect(screen.getByLabelText('Mensaje')).toHaveAttribute('maxlength', '500')

    await usuario.type(screen.getByLabelText('Nombre completo'), 'Ana Pérez')
    await usuario.type(screen.getByLabelText('Correo electrónico'), 'ana@hotmail.com')
    await usuario.type(screen.getByLabelText('Asunto'), 'Despacho')
    await usuario.type(screen.getByLabelText('Mensaje'), '¿Llegan a Maipú?')
    await usuario.click(screen.getByRole('button', { name: 'Enviar mensaje' }))

    expect(screen.getByRole('status')).toHaveTextContent('¡Gracias! Recibimos tu mensaje')
    expect(screen.getByRole('status')).toHaveClass('alert-success')
    expect(screen.getByLabelText('Asunto')).toHaveValue('')
    expect(screen.getByLabelText('Mensaje')).toHaveValue('')
    expect(screen.getByLabelText('Nombre completo')).toHaveValue('Ana Pérez')
    expect(obtenerMensajes()[0]).toMatchObject({ correo: 'ana@hotmail.com', asunto: 'Despacho' })
  })

  it('con sesión iniciada completa el nombre y el correo', () => {
    iniciarSesionComo(api, 'cliente@gmail.com')
    renderizarApp('/contacto')

    expect(screen.getByLabelText('Nombre completo')).toHaveValue('Cliente Demostración')
    expect(screen.getByLabelText('Correo electrónico')).toHaveValue('cliente@gmail.com')
  })

  it('si no se puede guardar avisa con un mensaje de error', async () => {
    const usuario = userEvent.setup()
    renderizarApp('/contacto')

    await usuario.type(screen.getByLabelText('Nombre completo'), 'Ana')
    await usuario.type(screen.getByLabelText('Correo electrónico'), 'ana@gmail.com')
    await usuario.type(screen.getByLabelText('Asunto'), 'Hola')
    await usuario.type(screen.getByLabelText('Mensaje'), 'Prueba')

    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('almacenamiento lleno')
    })
    await usuario.click(screen.getByRole('button', { name: 'Enviar mensaje' }))

    expect(screen.getByRole('status')).toHaveTextContent('No pudimos guardar tu mensaje. Inténtalo de nuevo.')
    expect(screen.getByRole('status')).toHaveClass('alert-danger')
  })
})

describe('Ruta desconocida', () => {
  it('muestra "Página no encontrada"', () => {
    renderizarApp('/esta-pagina-no-existe')

    expect(screen.getByRole('heading', { name: 'Página no encontrada' })).toBeInTheDocument()
  })
})
