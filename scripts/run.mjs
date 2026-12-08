import { spawn } from 'node:child_process'
import { access } from 'node:fs/promises'

const preview = process.argv[2] === 'preview'
if (preview) {
  try {
    await access('dist/index.html')
  } catch {
    console.error('Run npm run build before starting the production build.')
    process.exit(1)
  }
}

const children = [
  spawn(process.execPath, ['server/index.mjs'], { stdio: 'inherit' }),
  spawn(process.execPath, ['node_modules/vite/bin/vite.js', ...(preview ? ['preview'] : [])], { stdio: 'inherit' }),
]

let stopping = false
function stop(code) {
  if (stopping) return
  stopping = true
  for (const child of children) child.kill()
  process.exitCode = code
}

for (const child of children) {
  child.on('error', (error) => {
    console.error(error.message)
    stop(1)
  })
  child.on('exit', (code) => stop(code ?? 1))
}
process.on('SIGINT', () => stop(130))
process.on('SIGTERM', () => stop(143))
