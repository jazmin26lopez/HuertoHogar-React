import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import Encabezado from '../../componentes/compartidos/Encabezado'
import Productos from '../../paginas/tienda/Productos'
import {
  CLAVE_SESION,
  obtenerSesion,
  segundosRestantes
} from '../../servicios/sesionServicio'
import { instalarApiFalsa, iniciarSesionComo } from '../apoyo/apiFalsa'
import { renderizarConProveedores } from '../apoyo/utilidades'

// Pruebas de los contextos (estado global): SesionProvider y CatalogoProvider

let api

beforeEach(() => {
  api = instalarApiFalsa()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

// Avisa a la página que el localStorage cambió en otra pestaña (lo hace el navegador)
function avisarCambioEnOtraPestana(clave) {
  act(() => {
    window.dispatchEvent(new StorageEvent('storage', { key: clave }))
  })
}

describe('SesionProvider', () => {
  it('al recargar la página recupera la sesión y actualiza los datos con GET /auth/me', async () => {
    iniciarSesionComo(api, 'cliente@gmail.com')
    // el nombre cambió en la base de datos después de iniciar sesión
    api.usuarios[1].nombre = 'Clienta'

    renderizarConProveedores(<Encabezado />)

    expect(screen.getByText('Hola, Cliente')).toBeInTheDocument()
    expect(await screen.findByText('Hola, Clienta')).toBeInTheDocument()
    expect(obtenerSesion().usuario.nombre).toBe('Clienta')
  })

  it('si el backend rechaza el token (usuario desactivado) cierra la sesión', async () => {
    iniciarSesionComo(api, 'cliente@gmail.com')
    api.usuarios[1].activo = 'N'

    renderizarConProveedores(<Encabezado />)

    expect(await screen.findByRole('link', { name: 'Iniciar sesión' })).toBeInTheDocument()
    expect(localStorage.getItem(CLAVE_SESION)).toBeNull()
  })

  it('si el backend está apagado conserva la sesión guardada', async () => {
    iniciarSesionComo(api, 'cliente@gmail.com')
    api.sinConexion = true

    renderizarConProveedores(<Encabezado />)

    await waitFor(() => expect(api.llamadas).toContainEqual({ metodo: 'GET', ruta: '/auth/me' }))
    expect(screen.getByText('Hola, Cliente')).toBeInTheDocument()
    expect(obtenerSesion()).not.toBeNull()
  })

  it('renueva el token automáticamente cuando le quedan menos de 10 minutos', async () => {
    // solo se simulan los temporizadores: fetch y las promesas siguen funcionando normal
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    iniciarSesionComo(api, 'cliente@gmail.com', 5)
    const tokenAnterior = obtenerSesion().token

    renderizarConProveedores(<Encabezado />)
    expect(segundosRestantes(tokenAnterior)).toBeLessThanOrEqual(5 * 60)

    // pasa un minuto: el proveedor revisa el token y pide uno nuevo
    await act(async () => {
      vi.advanceTimersByTime(60 * 1000)
    })

    await waitFor(() => expect(obtenerSesion().token).not.toBe(tokenAnterior))
    expect(segundosRestantes(obtenerSesion().token)).toBeGreaterThan(50 * 60)
    expect(api.llamadas).toContainEqual({ metodo: 'POST', ruta: '/auth/refresh' })
  })

  it('no renueva un token que todavía tiene tiempo, y si la renovación falla conserva la sesión', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    iniciarSesionComo(api, 'cliente@gmail.com', 60)
    renderizarConProveedores(<Encabezado />)

    await act(async () => {
      vi.advanceTimersByTime(60 * 1000)
    })
    expect(api.llamadas).not.toContainEqual({ metodo: 'POST', ruta: '/auth/refresh' })

    // token a punto de vencer pero sin conexión: no se cae, lo reintenta en la próxima revisión
    iniciarSesionComo(api, 'cliente@gmail.com', 5)
    api.sinConexion = true
    await act(async () => {
      vi.advanceTimersByTime(60 * 1000)
    })

    expect(api.llamadas).toContainEqual({ metodo: 'POST', ruta: '/auth/refresh' })
    expect(screen.getByText('Hola, Cliente')).toBeInTheDocument()
  })

  it('si la sesión desapareció del almacenamiento, la revisión periódica la cierra', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    iniciarSesionComo(api, 'cliente@gmail.com')
    renderizarConProveedores(<Encabezado />)

    localStorage.removeItem(CLAVE_SESION)
    await act(async () => {
      vi.advanceTimersByTime(60 * 1000)
    })

    expect(screen.getByRole('link', { name: 'Iniciar sesión' })).toBeInTheDocument()
  })

  it('se entera cuando en otra pestaña se cierra o se inicia sesión', () => {
    renderizarConProveedores(<Encabezado />)
    expect(screen.getByRole('link', { name: 'Iniciar sesión' })).toBeInTheDocument()

    // otra pestaña inicia sesión
    iniciarSesionComo(api, 'cliente@gmail.com')
    avisarCambioEnOtraPestana(CLAVE_SESION)
    expect(screen.getByText('Hola, Cliente')).toBeInTheDocument()

    // otra pestaña cierra la sesión
    localStorage.removeItem(CLAVE_SESION)
    avisarCambioEnOtraPestana(CLAVE_SESION)
    expect(screen.getByRole('link', { name: 'Iniciar sesión' })).toBeInTheDocument()

    // otra clave del almacenamiento no afecta la sesión
    iniciarSesionComo(api, 'admin@duoc.cl')
    avisarCambioEnOtraPestana('huertohogar_carrito')
    expect(screen.queryByText('Hola, Administrador')).not.toBeInTheDocument()

    // localStorage.clear() en otra pestaña llega con key = null
    avisarCambioEnOtraPestana(null)
    expect(screen.getByText('Hola, Administrador')).toBeInTheDocument()
  })
})

describe('CatalogoProvider', () => {
  it('si no se puede cargar el catálogo muestra un aviso y el botón Reintentar lo recupera', async () => {
    const usuario = userEvent.setup()
    api.sinConexion = true

    renderizarConProveedores(<Productos />, { conCatalogo: true })

    const aviso = await screen.findByRole('alert')
    expect(aviso).toHaveTextContent('No se pudo cargar el catálogo')
    expect(screen.getByText('0 productos disponibles')).toBeInTheDocument()

    // se enciende el backend y el usuario reintenta
    api.sinConexion = false
    await usuario.click(screen.getByRole('button', { name: 'Reintentar' }))

    expect(await screen.findByText('5 productos disponibles')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
