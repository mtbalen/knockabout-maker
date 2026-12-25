// One page that starts somewhere else, to look at something rare:
//   node variant.ts <out.html> <attack, defence or title> '{"v_line":60,"v_down":4,"v_choosing":"fourth"}'
import { writeFileSync } from 'node:fs'
import { prepareGame } from '@knockabout/exporter'
import { gameParts } from '@knockabout/exporter/build'
import { files } from './parts.ts'
import { makeProject } from './project.ts'

const [out = '', side = 'attack', values = '{}'] = process.argv.slice(2)
const project = makeProject({
  hands: 'person',
  side: side === 'defence' ? 'defence' : 'attack',
  title: side === 'title',
})
for (const [id, start] of Object.entries(JSON.parse(values) as Record<string, number>)) {
  const value = project.values.find((one) => one.id === id)
  if (!value) throw new Error(`There is no ${id}.`)
  value.start = start
}
const game = await prepareGame({ project, files, parts: await gameParts() })
if (!game.ok) throw new Error(JSON.stringify(game).slice(0, 500))
writeFileSync(out, new Uint8Array(await game.single().bytes.arrayBuffer()))
