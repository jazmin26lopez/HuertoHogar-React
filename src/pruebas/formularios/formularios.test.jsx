import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import {
  validarProducto,
  validarCategoria,
  validarRun,
  validarCorreo,
  validarContrasena,
  validarContacto
} from '../../funciones/validaciones'
import { agregarItem } from '../../funciones/carrito'
import { guardarCarrito } from '../../servicios/carritoServicio'
import { cargarProductos, obtenerProductoPorId } from '../../servicios/productosServicio'
import { instalarApiFalsa, iniciarSesionComo } from '../apoyo/apiFalsa'
import { renderizarApp } from '../apoyo/utilidades'

// Pruebas de los formularios: validaciones nuevas, errores en tiempo real,
// autocompletado y sugerencias para el usuario.

let api

beforeEach(async () => {
  api = instalarApiFalsa()
  await cargarProductos()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

const productoValido = {
  id: 'FR004',
  nombre: 'Peras',
  categoria: 'Frutas Frescas',
  unidad: 'kilo',
  precio: '1500',
  stock: '0',
  imagen: '',
  descripcion: ''
}

const opciones = { codigosExistentes: ['FR001'], categorias: ['Frutas Frescas'] }

describe('Validaciones de producto y categoría', () => {
  it('un producto correcto no tiene errores (el stock puede ser 0)', () => {
    expect(validarProducto(productoValido, opciones)).toEqual({})
  })

  it('revisa cada campo del producto con los límites de la base de datos', () => {
    const errores = validarProducto(
      {
        id: 'CODIGO-LARGO',
        nombre: '  ',
        categoria: 'Otra',
        unidad: '',
        precio: '1.5',
        stock: '-1',
        imagen: 'x'.repeat(201),
        descripcion: 'x'.repeat(1001)
      },
      opciones
    )

    expect(errores).toEqual({
      id: 'El código no puede superar los 10 caracteres.',
      nombre: 'Ingresa el nombre.',
      categoria: 'Elige una categoría válida.',
      unidad: 'Ingresa la unidad de venta.',
      precio: 'El precio debe ser un número entero mayor o igual a 1.',
      stock: 'El stock debe ser un número entero mayor o igual a 0.',
      imagen: 'La ruta de la imagen no puede superar los 200 caracteres.',
      descripcion: 'La descripción no puede superar los 1000 caracteres.'
    })
  })

  it('avisa si el código ya existe y acepta datos que vienen vacíos o nulos', () => {
    expect(validarProducto({ ...productoValido, id: ' FR001 ' }, opciones).id)
      .toBe('Ya existe un producto con ese código.')

    // sin opciones: no hay categorías conocidas ni códigos repetidos
    const errores = validarProducto({ stock: null })
    expect(errores.id).toBe('Ingresa el código.')
    expect(errores.stock).toBe('Ingresa el stock.')
    expect(errores.categoria).toBe('Elige una categoría válida.')
  })

  it('los validadores aceptan valores nulos o ausentes sin fallar', () => {
    expect(validarRun(null)).toBe('Ingresa tu RUN.')
    expect(validarCorreo(undefined)).toBe('Ingresa tu correo electrónico.')
    expect(validarContrasena(null)).toBe('La contraseña debe tener entre 8 y 72 caracteres.')
    expect(validarContacto({}).correo).toBe('Ingresa tu correo electrónico.')
  })

  it('valida la categoría: nombre obligatorio y descripción opcional', () => {
    expect(validarCategoria({ nombre: 'Miel', descripcion: '' })).toEqual({})
    expect(validarCategoria({ nombre: '', descripcion: 'x'.repeat(501) })).toEqual({
      nombre: 'Ingresa el nombre.',
      descripcion: 'La descripción no puede superar los 500 caracteres.'
    })
  })
})

describe('Errores en tiempo real', () => {
  it('iniciar sesión: el error aparece al salir del campo y se va al corregirlo', async () => {
    const usuario = userEvent.setup()
    renderizarApp('/iniciar-sesion')
    const correo = screen.getByLabelText('Correo electrónico')

    // mientras escribe por primera vez no se le muestra ningún error
    await usuario.type(correo, 'ana@')
    expect(correo).not.toHaveAttribute('aria-invalid')

    // al salir del campo aparece el error, sin tener que apretar el botón
    await usuario.tab()
    expect(correo).toHaveAttribute('aria-invalid', 'true')
    expect(correo).toHaveAccessibleDescription('El correo no tiene un formato válido.')
    // la contraseña todavía no se ha visitado, así que no muestra error
    expect(screen.getByLabelText('Contraseña')).toBeValid()

    // se corrige con cada tecla
    await usuario.type(correo, 'gmail.com')
    expect(correo).not.toHaveAttribute('aria-invalid')
    expect(api.llamadas).not.toContainEqual({ metodo: 'POST', ruta: '/auth/login' })
  })

  it('registro: avisa al instante si el dígito verificador del RUN no corresponde', async () => {
    const usuario = userEvent.setup()
    renderizarApp('/registro')
    const run = screen.getByLabelText('RUN')

    // ayudas visibles antes de escribir
    expect(screen.getByText('Solo se aceptan correos @duoc.cl, @profesor.duoc.cl o @gmail.com.')).toBeInTheDocument()
    expect(screen.getByLabelText('Contraseña')).toHaveAccessibleDescription('Entre 8 y 72 caracteres.')

    await usuario.type(run, '12.345.678-9')
    await usuario.tab()
    expect(run).toHaveAccessibleDescription(/El dígito verificador \(9\) no corresponde/)

    await usuario.clear(run)
    await usuario.type(run, '12.345.678-5')
    expect(run).toBeValid()
  })

  it('contacto: después de enviar el formulario queda limpio y sin errores', async () => {
    const usuario = userEvent.setup()
    renderizarApp('/contacto')

    expect(screen.getByLabelText('Asunto')).toHaveAttribute('autocomplete', 'off')
    expect(screen.getByText('0 de 500 caracteres.')).toBeInTheDocument()

    await usuario.type(screen.getByLabelText('Nombre completo'), 'Ana Pérez')
    await usuario.type(screen.getByLabelText('Correo electrónico'), 'ana@hotmail.com')
    await usuario.type(screen.getByLabelText('Asunto'), 'Despacho')
    await usuario.type(screen.getByLabelText('Mensaje'), 'Hola')
    expect(screen.getByText('4 de 500 caracteres.')).toBeInTheDocument()
    await usuario.click(screen.getByRole('button', { name: 'Enviar mensaje' }))

    expect(screen.getByRole('status')).toHaveTextContent('¡Gracias!')
    // asunto y mensaje quedan vacíos pero no se marcan como error
    expect(screen.getByLabelText('Asunto')).toHaveValue('')
    expect(screen.getByLabelText('Asunto')).toBeValid()
    expect(screen.getByLabelText('Mensaje')).toBeValid()
  })

  it('checkout: revisa el dominio del correo apenas se sale del campo', async () => {
    const usuario = userEvent.setup()
    iniciarSesionComo(api, 'cliente@gmail.com')
    guardarCarrito(agregarItem([], obtenerProductoPorId('FR001'), 1))
    renderizarApp('/checkout')

    // autocompletado de la dirección en dos líneas
    expect(screen.getByLabelText('Calle')).toHaveAttribute('autocomplete', 'address-line1')
    expect(screen.getByLabelText('Departamento (opcional)')).toHaveAttribute('autocomplete', 'address-line2')

    const correo = screen.getByLabelText('Correo')
    await usuario.clear(correo)
    await usuario.type(correo, 'cliente@hotmail.com')
    await usuario.tab()

    expect(correo).toHaveAccessibleDescription('Solo se aceptan correos @duoc.cl, @profesor.duoc.cl o @gmail.com.')
    expect(api.llamadas).not.toContainEqual({ metodo: 'POST', ruta: '/boletas' })
  })

  it('productos del administrador: autocompletado apagado y sugerencias de unidad', async () => {
    const usuario = userEvent.setup()
    iniciarSesionComo(api, 'admin@duoc.cl')
    renderizarApp('/admin/productos')

    const codigo = screen.getByLabelText('Código')
    expect(codigo).toHaveAttribute('autocomplete', 'off')
    expect(codigo).toHaveAccessibleDescription('Único, de hasta 10 caracteres.')

    // la unidad sugiere opciones comunes con un datalist
    const unidad = screen.getByLabelText('Unidad de venta')
    expect(unidad).toHaveAttribute('list', 'producto-unidades')
    const sugerencias = document.getElementById('producto-unidades')
    expect([...sugerencias.options].map((opcion) => opcion.value)).toContain('bandeja')

    // al salir de un campo obligatorio vacío aparece su error
    await usuario.click(screen.getByLabelText('Stock'))
    await usuario.tab()
    expect(screen.getByLabelText('Stock')).toHaveAccessibleDescription('Ingresa el stock.')

    // al cancelar, los errores se borran
    await usuario.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.getByLabelText('Stock')).toBeValid()
  })
})
