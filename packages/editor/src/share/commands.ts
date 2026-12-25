import type { AssetId } from '@knockabout/model'
import type { AnyCommand, Command } from '../state/index.ts'

/** Who made a file, and why it may be used, as the maker says it. */
export const sayWhoMade: Command<{ id: AssetId; author: string; may: string }> = {
  id: 'share.sayWhoMade',
  label: (project, { id }) =>
    `say who made ${project.assets.find((each) => each.id === id)?.name ?? 'a file'}`,
  run: (project, { id, author, may }) => ({
    ...project,
    assets: project.assets.map((asset) =>
      asset.id === id ? { ...asset, author, licence: 'custom', licenceText: may } : asset,
    ),
  }),
}
export const SHARE_COMMANDS: readonly AnyCommand[] = [sayWhoMade]
