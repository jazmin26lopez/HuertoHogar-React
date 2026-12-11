import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  test: {
    // jsdom simula el navegador (DOM, localStorage) dentro de Node
    environment: 'jsdom',
    setupFiles: './src/pruebas/configuracion.js',
    include: ['src/pruebas/**/*.test.{js,jsx}'],
    coverage: {
      provider: 'v8',
      // text: tabla en la terminal · html: informe en coverage/index.html
      // json-summary: totales en coverage/coverage-summary.json (para el informe de cobertura)
      reporter: ['text', 'html', 'json-summary'],
      include: ['src/**/*.{js,jsx}'],
      exclude: ['src/pruebas/**', 'src/main.jsx'],
      // Mínimo exigido por el informe de cobertura: si alguna métrica baja de 80 %, las pruebas fallan
      thresholds: { statements: 80, branches: 80, functions: 80, lines: 80 }
    }
  }
})
