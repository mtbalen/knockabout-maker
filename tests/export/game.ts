// What the tests of exported games share.
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { pathToFileURL } from 'node:url'
import { prepareGame } from '@knockabout/exporter'
import { gameParts } from '@knockabout/exporter/build'
import type { ProjectDoc } from '@knockabout/model'
import type { Runtime, Snapshot } from '@knockabout/runtime'
import type { Page } from '@playwright/test'
import { assetFor, png } from '../../packages/format/src/testing.ts'
import moth from '../../packages/model/fixtures/tiny-moth-supper.json' with { type: 'json' }

declare global {
  interface Window {
    runtime: Runtime
  }
}
/** Fills with everything a sealed game must not do. Call it before the page is opened. */
export async function watch(page: Page, host = 'file:'): Promise<string[]> {
  const faults: string[] = []
  page.on('pageerror', ({ message }) => faults.push(message))
  page.on('dialog', (dialog) => {
    faults.push(`a dialog: ${dialog.message()}`)
    void dialog.dismiss()
  })
  page.on('console', (message) => {
    if (message.type() === 'error') faults.push(message.text())
  })
  page.on('request', (request) => {
    const url = request.url()
    if (!url.startsWith(host) && !/^(blob|data):/.test(url)) faults.push(`asked for ${url}`)
    // Of the disk, only the page itself.
    if (host === 'file:' && url.startsWith(host) && !request.isNavigationRequest())
      faults.push(`asked for ${url}`)
  })
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', ({ violatedDirective, blockedURI }) =>
      console.error(`refused: ${violatedDirective} ${blockedURI}`),
    )
  })
  return faults
}
export const look = (page: Page): Promise<Snapshot> => page.evaluate(() => window.runtime.inspect())

/** Moth Supper with pictures of one colour, changed by the caller, as one file on the disk. */
export async function fileOf(path: string, change: (project: ProjectDoc) => ProjectDoc): Promise<string> {
  const project = structuredClone(moth) as unknown as ProjectDoc
  const files = new Map<string, Uint8Array<ArrayBuffer>>()
  for (const [i, { id, name, width = 1, height = 1 }] of project.assets.entries()) {
    const bytes = png(width, height, 90 + 50 * i)
    const asset = await assetFor(id, bytes, 'png', { name, width, height })
    project.assets[i] = asset
    files.set(asset.file, bytes)
  }
  const made = await prepareGame({ project: change(project), files, parts: await gameParts() })
  if (!made.ok) throw new Error(made.detail)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, await made.single().bytes.text())
  return pathToFileURL(path).href
}
