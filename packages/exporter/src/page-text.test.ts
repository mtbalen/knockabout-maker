import * as fc from 'fast-check'
import { describe, expect, test } from 'vitest'
import { creditsOf } from './credits.ts'
import { base64, dataText, hostedPage, singlePage, titleText } from './page-text.ts'
import { ALL_HOSTILE, HOSTILE, PARTS } from './testing.ts'

const words = fc.oneof(
  fc.string({ unit: 'binary' }),
  fc.array(fc.constantFrom(...HOSTILE, '<', '>', '&', '"', '/script', '!--')).map((parts) => parts.join('')),
)

test('a title has no sign that HTML reads as its own', async () => {
  await fc.assert(
    fc.property(words, (title) => {
      const text = titleText(title)
      expect(text).not.toMatch(/[<>\p{C}\p{Zl}\p{Zp}]/u)
      expect(text.replace(/&(amp|lt|gt);/g, '')).not.toContain('&')
      expect(text).not.toBe('')
    }),
  )
  expect(titleText('Fish & <Chips>')).toBe('Fish &amp; &lt;Chips&gt;')
  expect(titleText(' \n ')).toBe('Untitled')
  expect(titleText('a\n\u202Eb')).toBe('a b')
})
test('data in a script holds no tag, and comes back the same', async () => {
  await fc.assert(
    fc.property(words, (text) => {
      const data = dataText([text])
      expect(data).not.toContain('<')
      expect(JSON.parse(data)).toEqual([text])
    }),
  )
})
test('base64 is the same as everybody’s, at every length', async () => {
  await fc.assert(
    fc.property(fc.uint8Array({ maxLength: 300 }), (bytes) => {
      expect(base64(bytes)).toBe(Buffer.from(bytes).toString('base64'))
    }),
  )
  const large = Uint8Array.from({ length: 100_001 }, (_, i) => (i * 7) % 251)
  expect(base64(large)).toBe(Buffer.from(large).toString('base64'))
})

describe('the pages', () => {
  const project = { title: ALL_HOSTILE, author: ALL_HOSTILE, assets: [] }
  const credits = creditsOf(project as never)
  const text = { title: ALL_HOSTILE, credits, parts: PARTS, icon: null, edges: null }
  const files = new Map([['assets/x.png', new Uint8Array([1, 2, 3])]])
  const single = singlePage(text, project, files).join('')
  const hosted = hostedPage(text)
  const tags = (page: string) => [...page.matchAll(/<\/?[a-z!][^>]*>/gi)].map(([tag]) => tag)

  test('hostile words add no tag to them', () => {
    const plain = { title: 'Plain', credits: creditsOf({ ...project, title: 'x', author: 'y' } as never) }
    expect(tags(single)).toEqual(tags(singlePage({ ...text, ...plain }, {}, files).join('')))
    expect(tags(hosted)).toEqual(tags(hostedPage({ ...text, ...plain })))
    expect(tags(single).filter((tag) => /^<script/i.test(tag))).toEqual([
      '<script type="application/json" id="credits">',
      '<script type="application/json" id="project">',
      '<script type="text/plain" data-file="assets/x.png">',
      '<script type="module">',
    ])
  })
  const policyIn = (page: string) => /Content-Security-Policy" content="([^"]*)"/.exec(page)?.[1]?.split('; ')
  test('the policy allows one script and one style, and nothing from outside', () => {
    expect(policyIn(single)).toEqual([
      ...["default-src 'none'", "script-src 'sha256-SCRIPT'", "style-src 'sha256-STYLE'"],
      ...[
        'img-src blob: data:',
        'media-src blob:',
        'font-src blob:',
        "base-uri 'none'",
        "form-action 'none'",
      ],
    ])
    expect(policyIn(hosted)).toEqual([
      ...["default-src 'none'", "script-src 'self'", "style-src 'sha256-STYLE'", 'img-src blob: data:'],
      ...['media-src blob:', 'font-src blob:', "connect-src 'self'", "base-uri 'none'", "form-action 'none'"],
    ])
  })
  test('the policy comes before everything that it governs', () => {
    for (const page of [single, hosted]) {
      const at = page.indexOf('Content-Security-Policy')
      for (const each of ['<title', '<link', '<style', '<script'])
        expect(page.indexOf(each)).toBeGreaterThan(at)
      // Browsers look for the letters' code only at the start.
      expect(page.indexOf('<meta charset="utf-8">')).toBeLessThan(200)
    }
  })
  test('no address in them leads outside', () => {
    expect(single + hosted).not.toMatch(/(?:src|href)="(?!data:|\.\/)/)
  })
})
