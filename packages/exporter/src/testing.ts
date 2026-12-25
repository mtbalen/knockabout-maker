// What the exporter's tests share.
import type { ProjectDoc } from '@knockabout/model'
import type { GameParts } from './parts.ts'

/** Small ones, for tests that do not run the game. */
export const PARTS: GameParts = {
  script: 'start()',
  scriptHash: "'sha256-SCRIPT'",
  style: 'p{}',
  styleHash: "'sha256-STYLE'",
  programs: [{ title: 'A program (MIT)', text: 'Its licence.' }],
}
/** Each has ended a script, opened a tag or run code somewhere. */
export const HOSTILE = [
  '</script><script>hacked("script")</script>',
  '</title><script>hacked("title")</script>',
  '</SCRIPT ><img src=x onerror=hacked("image")>',
  '<!--<script>',
  '-->]]><svg onload=hacked("svg")>',
  '"><iframe srcdoc="<script>parent.hacked()</script>">',
  "'+hacked('quote')+'",
  '&lt;/title&gt;&lt;script&gt;hacked("entity")&lt;/script&gt;',
  'line\u2028line\u2029\u202Eback',
  '$& $1 $`',
] as const
export const ALL_HOSTILE = HOSTILE.join(' ')

/** Puts words into every place of a project that takes words of the maker's own. */
export function withWords(project: ProjectDoc, words: string): ProjectDoc {
  const named = <T extends { name: string }>(item: T): T => ({ ...item, name: words })
  return {
    ...project,
    ...{ title: words, author: words },
    scenes: project.scenes.map((scene) => ({ ...named(scene), layers: scene.layers.map(named) })),
    things: project.things.map((thing) => ({
      ...named(thing),
      looks: thing.looks.map(named),
      ...(thing.text ? { text: { ...thing.text, content: words } } : {}),
    })),
    values: [
      ...project.values.map(named),
      { id: 'v_words', name: words, type: 'text', start: words, saved: true },
    ],
    controls: project.controls.map(named),
    assets: project.assets.map((asset, i) => ({
      ...named(asset),
      ...{ author: words, licence: 'custom', licenceText: words },
      sourceUrl: i === 0 ? 'javascript:hacked("link")' : 'https://example.org/"><script>hacked()</script>',
    })),
  }
}
