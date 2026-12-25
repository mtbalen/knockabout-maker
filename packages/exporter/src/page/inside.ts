// Where the game's own page finds the game: inside itself, or beside itself on a web host.
import type { Asset, ProjectDoc } from '@knockabout/model'
import type { EdgeRecord } from '@knockabout/runtime'
import type { Credits } from '../credits.ts'

const TYPES: Readonly<Record<string, string>> = {
  ...{ png: 'image/png', webp: 'image/webp', wav: 'audio/wav', mp3: 'audio/mpeg' },
  ...{ ttf: 'font/ttf', otf: 'font/otf', woff: 'font/woff', woff2: 'font/woff2' },
}
const typeOf = (file: string) => TYPES[file.slice(file.lastIndexOf('.') + 1)] ?? ''

export interface Inside {
  project: ProjectDoc
  credits: Credits
  edges: EdgeRecord | undefined
  file(asset: Asset): Promise<Blob>
}
/** The game plays without them, so nothing here may stop it. */
function readEdges(page: Document): EdgeRecord | undefined {
  try {
    return JSON.parse(page.getElementById('edges')?.textContent ?? '') as EdgeRecord
  } catch {
    return undefined
  }
}
export async function readInside(page: Document): Promise<Inside> {
  const credits = JSON.parse(page.getElementById('credits')?.textContent ?? '') as Credits
  const edges = readEdges(page)
  const project = page.getElementById('project')?.textContent
  if (project) {
    const files = new Map(
      [...page.querySelectorAll<HTMLElement>('script[data-file]')].map((each) => [each.dataset.file, each]),
    )
    return {
      ...{ credits, edges },
      project: JSON.parse(project) as ProjectDoc,
      async file({ file }) {
        const text = files.get(file)?.textContent
        if (!text) throw new Error('This file was missing when the game was made.')
        const bytes = Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0))
        return new Blob([bytes], { type: typeOf(file) })
      },
    }
  }
  const get = async (path: string) => {
    const answer = await fetch(`./${path}`)
    if (!answer.ok) throw new Error(`${path} could not be read.`)
    return answer
  }
  return {
    ...{ credits, edges },
    project: (await (await get('project.json')).json()) as ProjectDoc,
    // Some hosts state a wrong type, or none.
    file: async ({ file }) => new Blob([await (await get(file)).arrayBuffer()], { type: typeOf(file) }),
  }
}
