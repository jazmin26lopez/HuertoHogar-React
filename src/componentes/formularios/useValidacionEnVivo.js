import { useState } from 'react'

// Validación en tiempo real para los formularios.
// - Un campo empieza a mostrar su error cuando la persona sale de él (evento blur),
//   así no aparecen errores mientras recién está escribiendo por primera vez.
// - Al intentar enviar se muestran los errores de todos los campos.
// - Desde ese momento el error se actualiza con cada tecla: aparece o desaparece al instante.
// validar(datos) es una función de funciones/validaciones.js que devuelve { campo: 'mensaje' }.
export default function useValidacionEnVivo(datos, validar) {
  const [tocados, setTocados] = useState({})
  const [mostrarTodos, setMostrarTodos] = useState(false)

  const todos = validar(datos)

  const errores = mostrarTodos
    ? todos
    : Object.fromEntries(
        Object.entries(todos).filter(([campo]) => tocados[campo])
      )

  // Se pone en el onBlur del <form>: en React el blur de cada campo sube hasta el formulario
  function marcarTocado(evento) {
    const campo = evento.target.name

    setTocados((actuales) => ({ ...actuales, [campo]: true }))
  }

  // Al enviar: muestra todos los errores y devuelve true si el formulario es válido
  function validarTodo() {
    setMostrarTodos(true)

    return Object.keys(todos).length === 0
  }

  // Después de guardar o cancelar, el formulario vuelve a quedar "sin tocar"
  function reiniciar() {
    setTocados({})
    setMostrarTodos(false)
  }

  return { errores, marcarTocado, validarTodo, reiniciar }
}
