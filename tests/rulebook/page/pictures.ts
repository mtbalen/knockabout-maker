import type { Pictures } from '../../../packages/editor/src/shell/ui/index.ts'

// Small drawings, so that the page needs no files. They are only for these tests.
const DRAWINGS: Record<string, string> = {
  Crumb:
    '<path d="M16 15C9 3 2 5 3 13s8 9 13 5c5 4 12 3 13-5S23 3 16 15Z" fill="#e9b872" stroke="#3a2417" stroke-width="2"/><path d="M16 12v13" stroke="#3a2417" stroke-width="5"/>',
  Jumper:
    '<path d="M10 5h12l7 6-4 6-3-2v13H10V15l-3 2-4-6Z" fill="#d6543c" stroke="#3a1712" stroke-width="2"/><path d="M11 17h10M11 21h10" stroke="#ffe2b0" stroke-width="2"/>',
  Mothball:
    '<circle cx="16" cy="16" r="12" fill="#eef0fa" stroke="#23233a" stroke-width="2"/><path d="M9 12l5 2M23 12l-5 2M11 22q5-4 10 0" stroke="#23233a" stroke-width="2" fill="none"/>',
  Bubble:
    '<circle cx="16" cy="16" r="12" fill="#a8e0f5" stroke="#24627b" stroke-width="2"/><path d="M10 13q2-4 6-4" stroke="#fff" stroke-width="3" fill="none"/>',
  Crab: '<ellipse cx="16" cy="19" rx="11" ry="8" fill="#e8633f" stroke="#57180a" stroke-width="2"/><path d="M6 14 3 6l6 3M26 14l3-8-6 3" fill="#e8633f" stroke="#57180a" stroke-width="2"/>',
  Gull: '<path d="M3 13q7-8 13 2q6-10 13-2q-7 0-13 10Q10 13 3 13Z" fill="#fff" stroke="#38424e" stroke-width="2"/>',
  Shield: '<path d="M5 5h22v9q0 10-11 14Q5 24 5 14Z" fill="#8aa35c" stroke="#29341a" stroke-width="2"/>',
}
const other = (name: string) => {
  const hue = [...name].reduce((sum, letter) => sum + letter.charCodeAt(0) * 7, 0) % 360
  return `<rect x="5" y="5" width="22" height="22" fill="hsl(${hue} 55% 62%)" stroke="hsl(${hue} 60% 20%)" stroke-width="2"/>`
}
export const pictures: Pictures = {
  blob: async () => null,
  portrait(project, look) {
    const name = project.things.find(({ looks }) => looks.some(({ id }) => id === look.id))?.name ?? ''
    return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">${DRAWINGS[name] ?? other(name)}</svg>`)}`
  },
  subscribe: () => () => {},
  version: () => 0,
  destroy() {},
}
