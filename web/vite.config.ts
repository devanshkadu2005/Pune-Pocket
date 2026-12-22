import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // some tested files load the Supabase client, which needs an address and key; the tests never call it
  test: { env: { VITE_SUPABASE_URL: 'http://127.0.0.1:54321', VITE_SUPABASE_ANON_KEY: 'test' } },
  resolve: { alias: { '@': path.resolve(import.meta.dirname, './src') } },
  // the database client changes less often than the app: its own chunk stays cached across releases
  build: { rollupOptions: { output: { manualChunks: (id) => (id.includes('@supabase') ? 'supabase' : undefined) } } },
})
