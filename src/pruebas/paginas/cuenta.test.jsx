import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { obtenerUsuarioActual } from '../../servicios/sesionServicio'
import { instalarApiFalsa, iniciarSesionComo } from '../apoyo/apiFalsa'
import { renderizarApp, rutaActual } from '../apoyo/utilidades'

// Pruebas de las páginas de cuenta: iniciar sesión y registro (con la API falsa)

let api

beforeEach(() => {
  api = instalarApiFalsa()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('Iniciar sesión', () => {
  it('valida el formulario antes de llamar a la API', async () => {
    const usuario = userEvent.setup()
    renderizarApp('/iniciar-sesion')

    expect(screen.getByLabelText('Contraseña')).toHaveAttribute('autocomplete', 'current-password')

    await usuario.click(screen.getByRole('button', { name: 'Iniciar sesión' }))

    expect(screen.getByText('Ingresa tu correo electrónico.')).toBeInTheDocument()
    expect(screen.getByText('La contraseña debe tener entre 8 y 72 caracteres.')).toBeInTheDocument()
    expect(api.llamadas).not.toContainEqual({ metodo: 'POST', ruta: '/auth/login' })
  })

  it('el Vendedor entra directo a su panel de productos', async () => {
    const usuario = userEvent.setup()
    renderizarApp('/iniciar-sesion')

    await usuario.type(screen.getByLabelText('Correo electrónico'), 'vendedor@duoc.cl')
    await usuario.type(screen.getByLabelText('Contraseña'), 'Vendedor2026!')
    await usuario.click(screen.getByRole('button', { name: 'Iniciar sesión' }))

    expect(await screen.findByRole('heading', { name: 'Administración de productos' })).toBeInTheDocument()
    expect(rutaActual()).toBe('/admin/productos')
    expect(obtenerUsuarioActual().rol).toBe('Vendedor')
  })

  it('si el backend está apagado muestra el mensaje de conexión', async () => {
    const usuario = userEvent.setup()
    api.sinConexion = true
    renderizarApp('/iniciar-sesion')

    await usuario.type(screen.getByLabelText('Correo electrónico'), 'cliente@gmail.com')
    await usuario.type(screen.getByLabelText('Contraseña'), 'Cliente2026!')
    await usuario.click(screen.getByRole('button', { name: 'Iniciar sesión' }))

    // el aviso del catálogo también lo dice: se busca el mensaje dentro del formulario
    expect(await within(screen.getByRole('main')).findByText(/No se pudo conectar con el servidor/))
      .toHaveClass('alert-danger')
    expect(screen.getByRole('button', { name: 'Iniciar sesión' })).toBeEnabled()
  })

  it('quien ya tiene sesión es llevado al inicio', () => {
    iniciarSesionComo(api, 'cliente@gmail.com')
    renderizarApp('/iniciar-sesion')

    expect(rutaActual()).toBe('/')
  })
})

describe('Registro', () => {
  it('crea la cuenta como Cliente y deja la sesión iniciada', async () => {
    const usuario = userEvent.setup()
    renderizarApp('/registro')

    await usuario.type(screen.getByLabelText('RUN'), '7.654.321-6')
    await usuario.type(screen.getByLabelText('Nombre'), 'Ana')
    await usuario.type(screen.getByLabelText('Apellidos'), 'Pérez Soto')
    await usuario.type(screen.getByLabelText('Correo electrónico'), 'ana@gmail.com')
    await usuario.selectOptions(screen.getByLabelText('Región'), 'Región Metropolitana')
    await usuario.selectOptions(screen.getByLabelText('Comuna'), 'Maipú')
    await usuario.type(screen.getByLabelText('Dirección'), 'Pasaje Uno 123')
    await usuario.type(screen.getByLabelText('Contraseña'), 'Segura2026!')
    await usuario.type(screen.getByLabelText('Confirmar contraseña'), 'Segura2026!')
    await usuario.click(screen.getByRole('button', { name: 'Crear cuenta' }))

    expect(await screen.findByText('Hola, Ana')).toBeInTheDocument()
    await waitFor(() => expect(rutaActual()).toBe('/'))
    expect(api.usuarios.at(-1)).toMatchObject({ run: '76543216', rol: 'Cliente', comuna: 'Maipú' })
  })

  it('muestra los errores en cada campo y no llama a la API', async () => {
    const usuario = userEvent.setup()
    renderizarApp('/registro')

    await usuario.type(screen.getByLabelText('RUN'), '12.345.678-9')
    await usuario.type(screen.getByLabelText('Contraseña'), 'Segura2026!')
    await usuario.type(screen.getByLabelText('Confirmar contraseña'), 'Otra2026!')
    await usuario.click(screen.getByRole('button', { name: 'Crear cuenta' }))

    expect(screen.getByLabelText('RUN')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText('Ingresa tu nombre.')).toBeInTheDocument()
    expect(screen.getByText('Las contraseñas no coinciden.')).toBeInTheDocument()
    expect(api.llamadas).not.toContainEqual({ metodo: 'POST', ruta: '/auth/registro' })
  })

  it('quien ya tiene sesión es llevado al inicio', () => {
    iniciarSesionComo(api, 'cliente@gmail.com')
    renderizarApp('/registro')

    expect(rutaActual()).toBe('/')
  })
})
