// Puts the whole demo in one HTML file that opens by double-click: no server, no other files, no network.
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

const demo = fileURLToPath(new URL('../demo/', import.meta.url))
const result = await build({
  configFile: false,
  logLevel: 'warn',
  build: { write: false, lib: { entry: `${demo}main.ts`, formats: ['iife'], name: 'soundMaker' } },
})
const output = Array.isArray(result) ? result[0] : result
if (!output || !('output' in output)) throw new Error('Vite built nothing')
const script = output.output[0].code.replaceAll('</script', '<\\/script')
const page = readFileSync(`${demo}template.html`, 'utf8')
  .replace('/*STYLE*/', () => `\n${readFileSync(`${demo}style.css`, 'utf8')}`)
  .replace('/*SCRIPT*/', () => script)
const file = `${demo}sound-maker.html`
writeFileSync(file, page)
console.log(`${file}, ${Math.round(page.length / 1024)} KB`)
