import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  server: {
    proxy: Object.fromEntries(['/api', '/identity'].map((path) => [path, { target: loadEnv(mode, process.cwd(), '').MONEYSAVER_PROXY_TARGET || 'https://moneysaver.local', changeOrigin: true, secure: false }])),
  },
}))
