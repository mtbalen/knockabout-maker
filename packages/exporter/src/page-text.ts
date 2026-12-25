// The page around a game, as text. This is the only place where words from a project meet HTML.
import type { EdgeRecord } from '@knockabout/runtime'
import type { Credits } from './credits.ts'
import type { GameParts } from './parts.ts'

/** Safe inside `<title>`. Signs that nobody can see, or that turn text round, are taken out. */
export const titleText = (title: string): string =>
  (
    title
      .replace(/[\p{C}\p{Zl}\p{Zp}]+/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim() || 'Untitled'
  )
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')

/** JSON that cannot end the script element it stands in, nor start a comment there. */
export const dataText = (data: unknown): string => JSON.stringify(data).replaceAll('<', '\\u003c')

/** A piece at a time, because a list of arguments may not be too long. A multiple of three, so that pieces join. */
const PIECE = 3 * 8192
export function base64(bytes: Uint8Array): string {
  let text = ''
  for (let at = 0; at < bytes.length; at += PIECE)
    text += btoa(String.fromCharCode(...bytes.subarray(at, at + PIECE)))
  return text
}

/** Our own mark, for a game that has no picture to show. */
const MARK =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20'%3E%3Ccircle cx='10' cy='10' r='10' fill='%2314231e'/%3E%3Cpath d='M7.5 5.5l7 4.5-7 4.5z' fill='%23ffd23f'/%3E%3C/svg%3E"

export interface PageText {
  title: string
  credits: Credits
  parts: GameParts
  icon: Uint8Array | null
  /** Null: the player's browser measures the pictures. */
  edges: EdgeRecord | null
}
const policyOf = (script: string, connect: string, styleHash: string) =>
  [
    "default-src 'none'",
    `script-src ${script}`,
    `style-src ${styleHash}`,
    'img-src blob: data:',
    'media-src blob:',
    'font-src blob:',
    ...(connect ? [`connect-src ${connect}`] : []),
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ')

/** The start of either page, up to its scripts. */
function start({ title, credits, parts, icon, edges }: PageText, policy: string, wait: string): string {
  const picture = icon ? `data:image/png;base64,${base64(icon)}` : MARK
  return [
    '<!doctype html><html lang="en-GB"><head><meta charset="utf-8">',
    `<meta http-equiv="Content-Security-Policy" content="${policy}">`,
    '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">',
    '<meta name="referrer" content="no-referrer"><meta name="mobile-web-app-capable" content="yes">',
    `<title>${titleText(title)}</title>`,
    `<link rel="icon" href="${picture}">`,
    icon ? `<link rel="apple-touch-icon" href="${picture}">` : '',
    `<style>${parts.style}</style></head><body><p id="wait">${wait}</p>`,
    `<script type="application/json" id="credits">${dataText(credits)}</script>`,
    edges ? `<script type="application/json" id="edges">${dataText(edges)}</script>` : '',
  ].join('')
}
const END = '</body></html>'

/** Everything in one page. In pieces, because one text may not be as long as a large game. */
export function singlePage(
  text: PageText,
  project: unknown,
  files: ReadonlyMap<string, Uint8Array>,
): string[] {
  const { script, scriptHash, styleHash } = text.parts
  return [
    start(text, policyOf(scriptHash, '', styleHash), 'This game needs a browser that runs scripts.'),
    `<script type="application/json" id="project">${dataText(project)}</script>`,
    // The names are ours: assetName() has read them.
    ...[...files].flatMap(([name, bytes]) => [
      `<script type="text/plain" data-file="${name}">`,
      base64(bytes),
      '</script>',
    ]),
    `<script type="module">${script}</script>${END}`,
  ]
}
/** The page beside its script and its files, for a web host. */
export function hostedPage(text: PageText): string {
  const wait =
    'This game has to be put on a web site. It cannot start from a folder. To play from a folder, export one HTML file.'
  const policy = policyOf("'self'", "'self'", text.parts.styleHash)
  return `${start(text, policy, wait)}<script type="module" src="./game.js"></script>${END}`
}
