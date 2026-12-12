import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': path.resolve(import.meta.dirname, './src') } },
  // the database client changes less often than the app: its own chunk stays cached across releases
  build: { rollupOptions: { output: { manualChunks: (id) => (id.includes('@supabase') ? 'supabase' : undefined) } } },
})
