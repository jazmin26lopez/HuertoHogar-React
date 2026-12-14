import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { screen, within } from '@testing-library/react'

import { cargarProductos } from '../../servicios/productosServicio'
import { instalarApiFalsa, iniciarSesionComo } from '../apoyo/apiFalsa'
import { renderizarApp } from '../apoyo/utilidades'

// Pruebas de las etiquetas semánticas de HTML5 (header, nav, main, section, article, address, time, footer)

let api

beforeEach(async () => {
  api = instalarApiFalsa()
  await cargarProductos()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('Etiquetas semánticas', () => {
  it('la estructura general: encabezado, menú, contenido principal y pie', () => {
    renderizarApp('/')

    expect(screen.getByRole('banner')).toBeInTheDocument() // <header>
    expect(screen.getByRole('main')).toBeInTheDocument() // <main>

    const pie = screen.getByRole('contentinfo') // <footer>
    // los grupos de enlaces del pie son <nav> con nombre
    expect(within(pie).getByRole('navigation', { name: 'Enlaces del sitio' })).toBeInTheDocument()
    expect(within(pie).getByRole('navigation', { name: 'Mi cuenta y ayuda' })).toBeInTheDocument()
    // los datos de contacto están dentro de <address>
    expect(pie.querySelector('address')).toHaveTextContent('Contacto')
  })

  it('el catálogo es una sección y cada producto un artículo', () => {
    renderizarApp('/productos')

    const lista = screen.getByRole('region', { name: 'Lista de productos' })
    expect(within(lista).getAllByRole('article')).toHaveLength(5)
  })

  it('el detalle de un producto es un artículo con su título', () => {
    renderizarApp('/productos/FR001')

    const producto = screen.getByRole('article')
    expect(within(producto).getByRole('heading', { level: 1, name: 'Manzanas Fuji' })).toBeInTheDocument()
  })

  it('las fechas de las órdenes usan <time> con la fecha exacta', async () => {
    iniciarSesionComo(api, 'admin@duoc.cl')
    renderizarApp('/admin/pedidos')

    await screen.findByText('BOL-0001')
    const fechas = document.querySelectorAll('time[datetime]')

    expect(fechas.length).toBeGreaterThan(0)
    expect(fechas[0]).toHaveAttribute('datetime', expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/))
  })
})
