import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import '@fontsource-variable/inter/index.css'
import '@fontsource/ibm-plex-mono/latin-400.css'
import '@fontsource/ibm-plex-mono/latin-500.css'
import '@fontsource/ibm-plex-mono/latin-600.css'
import './styles.css'

const root = document.getElementById('root')
if (!root) throw new Error('BOOMberg mount element is missing.')
createRoot(root).render(<StrictMode><App /></StrictMode>)
