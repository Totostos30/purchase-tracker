import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from '@/app/App'
import { installDevHooks } from '@/app/devHooks'
import { initTheme } from '@/lib/theme'
import '@/styles/global.css'

initTheme()
installDevHooks()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
