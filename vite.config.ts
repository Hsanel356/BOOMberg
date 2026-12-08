import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'BOOMBERG_')
  const port = process.env.BOOMBERG_API_PORT ?? env.BOOMBERG_API_PORT ?? '4174'
  const webPort = Number(process.env.BOOMBERG_WEB_PORT ?? env.BOOMBERG_WEB_PORT ?? '5173')
  if (!Number.isInteger(webPort) || webPort < 1 || webPort > 65_535) {
    throw new Error('BOOMBERG_WEB_PORT must be an integer from 1 to 65535.')
  }
  const proxy = { '/api': { target: `http://127.0.0.1:${port}` } }

  return {
    plugins: [react()],
    server: { host: '127.0.0.1', port: webPort, strictPort: true, proxy },
    preview: { host: '127.0.0.1', port: webPort, strictPort: true, proxy },
  }
})
