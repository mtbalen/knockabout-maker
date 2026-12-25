// The licence gate: 05 section 7. What has no good record does not go in.
import { isWebLink, licenceAllowed, type Source, type SourceRecord } from '@knockabout/format'
import { SLUG } from './words.ts'

/** What we make ourselves. AI agents make it, and the record says so. */
export const OWN_SOURCES = ['knockabout-art', 'knockabout-sounds']

export function gate(id: string, record: SourceRecord): string[] {
  const wrong: string[] = []
  const say = (what: string) => void wrong.push(`${id}: ${what}`)
  const isOurs = OWN_SOURCES.includes(id)
  if (record.id !== id || !SLUG.test(id)) say(`its id is ${record.id}`)
  if (!record.title) say('it has no title')
  if (!record.author?.name) say('it has no author')
  if (!isOurs && !isWebLink(record.sourceUrl ?? ''))
    say('it has no address of the page that states the licence')
  // The Shelf has pictures and sound only. Fonts are another matter.
  if (!licenceAllowed(record.licence, { kind: 'image' })) say(`its licence is ${record.licence}, not CC0-1.0`)
  const { quote, archiveLicence, checkedOn, checkedBy } = record.evidence ?? {}
  if (!quote || !archiveLicence || !checkedBy || !/^\d{4}-\d\d-\d\d$/.test(checkedOn ?? ''))
    say('the evidence for its licence is not complete')
  if (record.authorship !== 'original' && record.authorship !== 'commissioned')
    say('its authorship is not clear')
  if (record.ai !== (isOurs ? 'disclosed' : 'none-declared')) say(`"ai" is ${record.ai}`)
  if (!['active', 'hold', 'removed'].includes(record.status)) say(`its status is ${record.status}`)
  return wrong
}
/** What leaves the repository. */
export const publicOf = ({ id, title, author, sourceUrl, licence }: SourceRecord): Source => ({
  ...{ id, title, author, sourceUrl, licence },
})
