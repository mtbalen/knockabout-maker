import type { AnyCommand, CommandRegistry } from './api.ts'

const FORM = /^[a-z]+\.[a-z][A-Za-z0-9]*$/

export function createRegistry(): CommandRegistry {
  const byId = new Map<string, AnyCommand>()
  return {
    register(owner, commands) {
      const ids = new Set<string>()
      for (const { id } of commands) {
        if (!FORM.test(id) || !id.startsWith(`${owner}.`))
          throw new Error(`${id} is not a name for a command of ${owner}`)
        if (byId.has(id) || ids.has(id)) throw new Error(`Two commands are called ${id}`)
        ids.add(id)
      }
      for (const command of commands) byId.set(command.id, command)
    },
    has: (command) => byId.get(command.id) === command,
    all: () => [...byId.values()],
  }
}
