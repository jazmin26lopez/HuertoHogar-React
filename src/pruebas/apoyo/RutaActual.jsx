import { useLocation } from 'react-router-dom'

// Escribe la ruta actual en un elemento oculto, para que las pruebas comprueben las redirecciones
export default function RutaActual() {
  const { pathname, search } = useLocation()
  return <span hidden data-testid="ruta-actual">{pathname + search}</span>
}
