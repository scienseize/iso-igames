import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Port 3000 matches auth.site_url in supabase/config.jsonc (magic-link redirects).
  server: { port: 3000 },
})
