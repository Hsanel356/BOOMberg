import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'

const output = new URL('../dist/licenses/', import.meta.url)
const packageRoot = new URL('../node_modules/', import.meta.url)
const projectLicense = new URL('../LICENSE', import.meta.url)
const packages = {
  react: 'react',
  'react-dom': 'react-dom',
  scheduler: 'scheduler',
  'lucide-react': 'lucide-react',
  'lightweight-charts': 'lightweight-charts',
  inter: '@fontsource-variable/inter',
  'ibm-plex-mono': '@fontsource/ibm-plex-mono',
}

await mkdir(output, { recursive: true })
await Promise.all([
  ...Object.entries(packages).map(([name, location]) =>
    copyFile(new URL(location + '/LICENSE', packageRoot), new URL(name + '.txt', output))),
  copyFile(projectLicense, new URL('boomberg.txt', output)),
  writeFile(new URL('lightweight-charts-notice.txt', output),
    'TradingView Lightweight Charts™\nCopyright (с) 2025 TradingView, Inc. https://www.tradingview.com/\n'),
  readFile(projectLicense, 'utf8').then((text) => writeFile(new URL('fancy-canvas.txt', output),
    text.replace('Copyright (c) 2026 BOOMberg contributors', 'Copyright (c) 2019 TradingView, Inc'))),
])
