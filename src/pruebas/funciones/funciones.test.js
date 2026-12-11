import { describe, it, expect } from 'vitest'

import {
  OPCIONES_ENTREGA,
  METODOS_PAGO,
  limiteStock,
  agregarItem,
  cambiarCantidadItem,
  quitarItem,
  calcularSubtotal,
  contarUnidades,
  calcularTotales,
  simularPago
} from '../../funciones/carrito'
import { obtenerEstadoStock, LIMITE_STOCK_CRITICO } from '../../funciones/estadoStock'
import { formatearPrecio, formatearFecha, formatearRun } from '../../funciones/formato'
import { porcentajeOferta, esOferta, precioConOferta } from '../../funciones/ofertas'
import {
  ROLES,
  paginaInicialPorRol,
  esPersonalInterno,
  esVendedor,
  esAdministrador
} from '../../funciones/roles'
import { validarContacto } from '../../funciones/validaciones'
import { manzanas, naranjas } from '../apoyo/utilidades'

// Pruebas unitarias de las funciones puras (no dibujan nada: reciben datos y devuelven un resultado)

describe('Funciones del carrito', () => {
  it('limiteStock: sin stock informado no hay tope; con stock el tope es ese número', () => {
    expect(limiteStock({})).toBe(Infinity)
    expect(limiteStock({ stock: null })).toBe(Infinity)
    expect(limiteStock({ stock: '' })).toBe(Infinity)
    expect(limiteStock({ stock: 'abc' })).toBe(Infinity)
    expect(limiteStock({ stock: -2 })).toBe(Infinity)
    expect(limiteStock({ stock: 7 })).toBe(7)
    expect(limiteStock({ stock: 0 })).toBe(0)
  })

  it('agregarItem crea el ítem con el precio de oferta y no modifica el arreglo original', () => {
    const vacio = []
    const items = agregarItem(vacio, manzanas, 2)

    expect(vacio).toHaveLength(0)
    expect(items).toEqual([
      expect.objectContaining({ id: 'FR001', cantidad: 2, precio: 960, precioNormal: 1200, stock: null })
    ])
  })

  it('agregarItem suma unidades a un ítem existente y respeta el stock', () => {
    let items = agregarItem([], naranjas, 2)
    items = agregarItem(items, naranjas, 5)

    // naranjas tiene stock 3: nunca pasa de 3
    expect(items[0].cantidad).toBe(3)

    // si ya está en el máximo, devuelve el mismo arreglo (sin cambios)
    expect(agregarItem(items, naranjas)).toBe(items)

    // cantidades menores que 1 no agregan nada
    expect(agregarItem([], manzanas, 0)).toEqual([])

    // con varios ítems solo cambia el producto agregado
    const dos = agregarItem(items, manzanas, 1)
    const actualizado = agregarItem(dos, manzanas, 1)
    expect(actualizado[0]).toBe(dos[0])
    expect(actualizado[1].cantidad).toBe(2)
  })

  it('cambiarCantidadItem acota entre 1 y el stock, e ignora valores no numéricos', () => {
    const items = agregarItem(agregarItem([], naranjas, 1), manzanas, 1)

    expect(cambiarCantidadItem(items, 'FR002', 10)[0].cantidad).toBe(3)
    expect(cambiarCantidadItem(items, 'FR002', -4)[0].cantidad).toBe(1)
    expect(cambiarCantidadItem(items, 'FR001', '7')[1].cantidad).toBe(7)
    expect(cambiarCantidadItem(items, 'FR001', 'abc')).toBe(items)
  })

  it('quita ítems y calcula subtotal, unidades y totales con envío', () => {
    let items = agregarItem([], manzanas, 2) // 2 x 960
    items = agregarItem(items, naranjas, 1) // 1 x 1000

    expect(calcularSubtotal(items)).toBe(2920)
    expect(contarUnidades(items)).toBe(3)
    expect(calcularTotales(items, 3000)).toEqual({ subtotal: 2920, envio: 3000, total: 5920 })
    expect(calcularTotales(items)).toEqual({ subtotal: 2920, envio: 0, total: 2920 })
    expect(quitarItem(items, 'FR001')).toHaveLength(1)
  })

  it('el pago simulado solo rechaza la tarjeta de prueba', () => {
    expect(simularPago('tarjeta').aprobado).toBe(true)
    expect(simularPago('transferencia').aprobado).toBe(true)
    expect(simularPago('tarjeta-rechazada').aprobado).toBe(false)
    expect(METODOS_PAGO.map((m) => m.id)).toContain('tarjeta-rechazada')
    expect(OPCIONES_ENTREGA.find((o) => o.id === 'domicilio').costo).toBe(3000)
  })
})

describe('Validación del formulario de contacto', () => {
  it('acepta cualquier dominio pero revisa formato y largo del correo', () => {
    const datos = { nombre: 'Ana', correo: 'ana@hotmail.com', asunto: 'Hola', mensaje: 'Consulta' }

    expect(validarContacto(datos)).toEqual({})
    expect(validarContacto({ ...datos, correo: `${'a'.repeat(95)}@x.com` }).correo)
      .toBe('El correo no puede superar los 100 caracteres.')
    expect(validarContacto({ ...datos, correo: 'ana@' }).correo).toBe('El correo no tiene un formato válido.')
    expect(validarContacto({ ...datos, mensaje: 'x'.repeat(501) }).mensaje)
      .toBe('Tu mensaje no puede superar los 500 caracteres.')
  })
})

describe('Estado del stock', () => {
  it('clasifica el stock en disponible, crítico, agotado o sin definir', () => {
    expect(obtenerEstadoStock(50).nivel).toBe('disponible')
    expect(obtenerEstadoStock(LIMITE_STOCK_CRITICO).nivel).toBe('critico')
    expect(obtenerEstadoStock(1).clase).toBe('bg-warning text-dark')
    expect(obtenerEstadoStock(0).nombre).toBe('Agotado')
    expect(obtenerEstadoStock(null).nivel).toBe('sin-definir')
    expect(obtenerEstadoStock('').nivel).toBe('sin-definir')
    expect(obtenerEstadoStock(2.5).nivel).toBe('sin-definir')
    expect(obtenerEstadoStock(-1).nivel).toBe('sin-definir')
  })
})

describe('Formato de datos', () => {
  it('formatea precios en pesos chilenos', () => {
    expect(formatearPrecio(1200)).toBe('$1.200')
    expect(formatearPrecio('10400')).toBe('$10.400')
    expect(formatearPrecio('no es número')).toBe('$0')
  })

  it('formatea fechas y RUN', () => {
    expect(formatearFecha('2026-11-20T15:30:00')).toMatch(/20.11.2026/)
    expect(formatearFecha('fecha inválida')).toBe('')
    expect(formatearRun('123456785')).toBe('12.345.678-5')
    expect(formatearRun('12345678k')).toBe('12.345.678-K')
    expect(formatearRun('5')).toBe('5')
    expect(formatearRun(null)).toBe('')
  })
})

describe('Ofertas', () => {
  it('usa el descuento del backend y, si no viene, la tabla de respaldo', () => {
    expect(porcentajeOferta({ id: 'XX', descuento: 30 })).toBe(30)
    expect(porcentajeOferta({ id: 'FR001' })).toBe(20)
    expect(porcentajeOferta({ id: 'XX' })).toBe(0)
    expect(porcentajeOferta(undefined)).toBe(0)
    expect(esOferta({ id: 'VR001' })).toBe(true)
    expect(esOferta({ id: 'FR001', descuento: 0 })).toBe(false)
    expect(precioConOferta({ id: 'XX', precio: 1000, descuento: 15 })).toBe(850)
  })
})

describe('Roles', () => {
  it('cada rol tiene su página inicial y sus permisos', () => {
    expect(ROLES).toEqual(['Cliente', 'Vendedor', 'Administrador'])
    expect(paginaInicialPorRol('Administrador')).toBe('/admin/usuarios')
    expect(paginaInicialPorRol('Vendedor')).toBe('/admin/productos')
    expect(paginaInicialPorRol('Cliente')).toBe('/')

    expect(esPersonalInterno({ rol: 'Vendedor' })).toBe(true)
    expect(esPersonalInterno({ rol: 'Administrador' })).toBe(true)
    expect(esPersonalInterno({ rol: 'Cliente' })).toBe(false)
    expect(esPersonalInterno(null)).toBe(false)
    expect(esVendedor({ rol: 'Vendedor' })).toBe(true)
    expect(esAdministrador({ rol: 'Vendedor' })).toBe(false)
  })
})
