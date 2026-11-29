import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // 3000 is the default; Vite moves to the next free port if taken, and config.jsonc allows any localhost port for magic links.
  server: { port: 3000 },
})
