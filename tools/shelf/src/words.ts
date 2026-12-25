// What a set may say, and the lists that README.md gives.
import { TRAITS, type TraitType } from '@knockabout/model'

export const GROUPS = [
  ...['People', 'Creatures', 'Food', 'Pick-ups', 'Ground and blocks', 'Buildings', 'Nature', 'Furniture'],
  ...['Vehicles', 'Machines', 'Dangers', 'Shots and effects', 'Buttons and signs', 'Tiles', 'Backdrops'],
] as const
export const STYLES = ['drawn', 'rendered', 'pixel'] as const
export const VIEWS = ['side', 'top', 'isometric'] as const
export const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
export const trait = (type: string) => (Object.hasOwn(TRAITS, type) ? TRAITS[type as TraitType] : undefined)
export const TRAIT_NAMES = Object.keys(TRAITS)

/** Names that others own. Not a complete list: a person looks as well. */
const OWNED =
  /\b(?:mario|luigi|yoshi|goomba|koopa|sonic|pikachu|pok[eé]mon|zelda|kirby|pac-?man|minecraft|creeper|fortnite|roblox|lego|disney|mickey|elsa|batman|superman|spider-?man|hulk|star ?wars|jedi|yoda|harry potter|nintendo|playstation|xbox|barbie|sponge ?bob|minions?|among us|tetris|angry birds?)\b/i
export const ownedName = (text: string) => OWNED.exec(text)?.[0] ?? null
