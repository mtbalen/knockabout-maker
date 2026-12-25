import { createStore } from '@knockabout/store'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { startOffline } from '../offline/index.ts'
import { App } from './app.tsx'
import { followTheme } from './settings.ts'
import './ui/tokens.css'
import './ui/controls.css'
import './shell.css'

followTheme()
// The tab closes while a number is half typed: a field keeps it when the focus leaves. That has to come before the store says
// its last words, and Chromium asks in the order of asking. So this stands here, before there is any store. It is said to
// the field, for Firefox does not say it by itself in a window that is not in front.
addEventListener(
  'pagehide',
  () => document.activeElement?.dispatchEvent(new FocusEvent('focusout', { bubbles: true })),
  { capture: true },
)
const root = createRoot(document.getElementById('root') as HTMLElement)
// GitHub Pages cannot forbid frames, so a page that puts us in one gets only this: 06 section 8.
if (window.top !== window.self)
  root.render(
    <p className="framed">
      <a className="link" href={location.href} target="_blank" rel="noopener">
        Open Knockabout in its own tab
      </a>
    </p>,
  )
else {
  root.render(
    <StrictMode>
      <App store={createStore()} />
    </StrictMode>,
  )
  // Not while developing: it would show yesterday's code. And not before the page has all that it needs itself.
  if (import.meta.env.PROD) addEventListener('load', () => void startOffline(), { once: true })
}
