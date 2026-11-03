import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  resolve: {
    // tsconfig.json 의 paths("@/*") 와 같이 맞춰야 한다
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
})
