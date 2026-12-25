// The credits, built from the project's own records and never typed by hand: spec 05 section 10.
import { isWebLink } from '@knockabout/format'
import type { Asset, ProjectDoc } from '@knockabout/model'

export interface Credit {
  names: string[]
  licence: string
  /** '' if there is none. */
  licenceLink: string
  link: string
}
export interface Notice {
  title: string
  text: string
}
export interface Credits {
  title: string
  /** The maker of the game. '' if they did not say. */
  maker: string
  people: { name: string; credits: Credit[] }[]
  /** Texts that a licence says must travel with a file. */
  notices: Notice[]
  /** The programs that run the game, with their licences. */
  programs: Notice[]
}

const LICENCES: Readonly<Record<string, [name: string, link: string]>> = {
  'CC0-1.0': ['CC0, free for any use', 'https://creativecommons.org/publicdomain/zero/1.0/'],
  'CC-BY-3.0': ['CC BY 3.0', 'https://creativecommons.org/licenses/by/3.0/'],
  'CC-BY-4.0': ['CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/'],
  'CC-BY-SA-3.0': ['CC BY-SA 3.0', 'https://creativecommons.org/licenses/by-sa/3.0/'],
  'CC-BY-SA-4.0': ['CC BY-SA 4.0', 'https://creativecommons.org/licenses/by-sa/4.0/'],
  'OFL-1.1': ['SIL Open Font License 1.1', 'https://openfontlicense.org/'],
}
const isFree = ({ licence }: Asset) => licence === 'CC0-1.0'
/** The maker need not have said where a file is from. Those files are listed once, and it blocks nothing. */
export const isUnstated = ({ licence, licenceText }: Asset): boolean =>
  licence === 'custom' && ['', 'Not stated'].includes(licenceText?.trim() ?? '')

/** `project` holds only what the game uses. `hideFree` leaves out CC0 files, the only ones that need no credit. */
export function creditsOf(
  project: ProjectDoc,
  { hideFree = false, programs = [] }: { hideFree?: boolean; programs?: readonly Notice[] } = {},
): Credits {
  const people = new Map<string, Map<string, Credit>>()
  const texts = new Map<string, Notice>()
  for (const asset of project.assets) {
    const { name, author, licence, licenceText = '', sourceUrl } = asset
    if (licence !== 'custom' && licenceText !== '')
      texts.set(licenceText, { title: LICENCES[licence]?.[0] ?? licence, text: licenceText })
    if (hideFree && isFree(asset)) continue
    const [words, licenceLink] = Object.hasOwn(LICENCES, licence)
      ? (LICENCES[licence] as [string, string])
      : [licence === 'custom' ? licenceText || 'Not stated' : licence, '']
    const link = isWebLink(sourceUrl) ? sourceUrl : ''
    const person = author.trim() || 'Maker not stated'
    const credits = people.get(person) ?? new Map<string, Credit>()
    people.set(person, credits)
    const key = JSON.stringify([words, link])
    const credit = credits.get(key) ?? { names: [], licence: words, licenceLink, link }
    credits.set(key, credit)
    if (!credit.names.includes(name)) credit.names.push(name)
  }
  return {
    title: project.title,
    maker: project.author.trim(),
    people: [...people].map(([name, credits]) => ({ name, credits: [...credits.values()] })),
    notices: [...texts.values()],
    programs: [...programs],
  }
}

/** For credits.txt. */
export function creditsText({ title, maker, people, notices, programs }: Credits): string {
  const line = (text: string) => text.replace(/\s+/g, ' ').trim()
  const parts = [`${line(title)}${maker ? `\nMade by ${line(maker)}` : ''}\nMade with Knockabout`]
  for (const { name, credits } of people) {
    const lines = credits.map(({ names, licence, licenceLink, link }) =>
      [names.map(line).join(', '), licence, licenceLink, link]
        .filter(Boolean)
        .map((text) => `  ${text}`)
        .join('\n'),
    )
    parts.push(`${line(name)}\n${lines.join('\n\n')}`)
  }
  for (const { title, text } of [...notices, ...programs])
    parts.push(`---- ${line(title)} ----\n\n${text.trim()}`)
  return `${parts.join('\n\n')}\n`
}
