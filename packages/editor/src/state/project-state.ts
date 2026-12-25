import { indexProject, type ProjectDoc, validate } from '@knockabout/model'
import { freeze } from 'immer'
import type {
  Checked,
  Command,
  CommandRegistry,
  Commit,
  Drag,
  EditOptions,
  EditResult,
  Edits,
  OpenStep,
  Place,
  ProjectSnapshot,
  ProjectState,
} from './api.ts'
import { reuse } from './same.ts'
import { createSignal } from './signal.ts'

/** Spec 04 section 8: at least 200. */
export const STEPS_KEPT = 200

interface Step {
  id: number
  label: string
  where: Place
  before: ProjectDoc
  after: ProjectDoc
  /** The command and key that may still merge into this step. */
  merge: string | null
  /** The open step it is part of. */
  part: object | null
}
interface Applied {
  project: ProjectDoc
  label: string
  where: Place
}

/** Undo and redo come back to documents that were checked before. */
const known = new WeakMap<ProjectDoc, Checked>()

function check(project: ProjectDoc): { checked: Checked; repaired: ProjectDoc | null } {
  const before = known.get(project)
  if (before) return { checked: before, repaired: null }
  const result = validate(project)
  if (!result.ok) throw new Error(result.findings.map((finding) => finding.message).join(' '))
  const repairs = result.findings.some((finding) => finding.level === 'repair')
  const { findings, unfinished } = result
  const checked = { index: indexProject(project), findings, unfinished }
  if (!repairs) known.set(project, checked)
  return { checked, repaired: repairs ? result.project : null }
}

/** `project` must have come through `validate`, as everything from the store has. */
export function createProjectState(
  opened: ProjectDoc,
  commands: CommandRegistry,
  readOnlyAtFirst = false,
): ProjectState {
  const start = freeze(opened, true)
  let committed = start
  let checked = check(start).checked
  let readOnly = readOnlyAtFirst
  let done: Step[] = []
  let undone: Step[] = [] // the next to redo is last
  let sealed = true
  let nextId = 1
  let drag: { preview: ProjectDoc | null; commit(): EditResult; cancel(): void } | null = null
  let open: { close(): void } | null = null
  let snapshot: ProjectSnapshot | null = null
  const changed = createSignal<true>()
  const commits = createSignal<Commit>()

  const refresh = () => {
    snapshot = null
    changed.send(true)
  }
  const get = (): ProjectSnapshot => {
    snapshot ??= Object.freeze({
      project: drag?.preview ?? committed,
      committed,
      checked,
      undo: done.at(-1)?.label ?? null,
      redo: undone.at(-1)?.label ?? null,
      dragging: drag !== null,
      readOnly,
    })
    return snapshot
  }
  /** Everything is in place before anyone is told. */
  const moveTo = (
    project: ProjectDoc,
    now: Checked,
    why: Commit['why'],
    { label, where }: Applied | Step,
  ) => {
    const before = committed
    committed = project
    checked = now
    refresh()
    commits.send({ project, before, why, label, where })
  }

  function apply<A>(command: Command<A>, args: A, from: ProjectDoc): Applied {
    return {
      project: freeze(command.run(from, args), true),
      label: command.label(from, args),
      where: command.where?.(from, args) ?? {},
    }
  }
  function record(edit: Applied, merge: string | null, part: object | null): EditResult {
    if (edit.project.id !== committed.id) throw new Error('A command may not change the id of the project')
    if (reuse(committed, edit.project) === committed) return 'unchanged'
    let { project } = edit
    let result = check(project)
    if (result.repaired) {
      project = freeze(reuse(committed, result.repaired), true)
      if (project === committed) return 'unchanged'
      result = check(project)
    }
    const last = done.at(-1)
    const joins = !sealed && merge !== null && last?.merge === merge && last.part === part
    const before = joins ? last.before : committed
    if (joins) done.pop()
    undone = []
    sealed = false
    if (joins && reuse(before, project) === before) {
      // Typed and rubbed out again: there is nothing to undo.
      project = before
      result = check(project)
      sealed = true
    } else {
      done.push({ id: nextId++, label: edit.label, where: edit.where, before, after: project, merge, part })
      if (done.length > STEPS_KEPT) done.shift()
    }
    moveTo(project, result.checked, 'edit', edit)
    return 'changed'
  }

  const editsFor = (step: { close(): void } | null): Edits => {
    /** Ends whatever else is going on. Gives the open step to add to, if it is still open. */
    const begin = (known: boolean, id: string) => {
      if (!known) throw new Error(`${id} is not registered`)
      drag?.commit()
      if (open !== step) open?.close()
      return open
    }
    return {
      run<A>(command: Command<A>, args: A, options: EditOptions = {}) {
        const part = begin(commands.has(command), command.id)
        if (readOnly) return 'readOnly'
        const merge = options.merge === undefined ? null : `${command.id} ${options.merge}`
        const last = done.at(-1)
        const edit = apply(command, args, committed)
        // The label tells of the whole step, so it needs the document from before the first of them.
        if (!sealed && merge !== null && last?.merge === merge && last.part === part)
          edit.label = command.label(last.before, args)
        return record(edit, merge, part)
      },
      drag<A>(command: Command<A>): Drag<A> {
        const part = begin(commands.has(command), command.id)
        let latest: Applied | null = null
        const end = () => {
          if (drag === mine) drag = null
        }
        const mine = {
          preview: null as ProjectDoc | null,
          commit(): EditResult {
            if (drag !== mine) return readOnly ? 'readOnly' : 'unchanged'
            end()
            try {
              const result = latest ? record(latest, null, part) : 'unchanged'
              if (result === 'unchanged') refresh()
              return result
            } catch (error) {
              refresh()
              throw error
            }
          },
          cancel() {
            if (drag !== mine) return
            end()
            refresh()
          },
        }
        if (!readOnly) {
          drag = mine
          refresh()
        }
        return {
          preview(args) {
            if (drag !== mine) return
            latest = apply(command, args, committed)
            mine.preview = latest.project
            refresh()
          },
          commit: mine.commit,
          cancel: mine.cancel,
          get active() {
            return drag === mine
          },
        }
      },
    }
  }

  const travel = (from: Step[], to: Step[], why: 'undo' | 'redo'): Place | null => {
    if (drag) {
      drag.cancel()
      return null
    }
    if (readOnly) return null
    const step = from.at(-1)
    if (!step) return null
    if (why === 'undo' && step.part !== open) open?.close()
    from.pop()
    to.push(step)
    sealed = true
    const project = why === 'undo' ? step.before : step.after
    moveTo(project, check(project).checked, why, step)
    return step.where
  }

  return {
    ...editsFor(null),
    get,
    subscribe: (listener) => changed.add(listener),
    onCommit: (listener) => commits.add(listener),
    openStep(label) {
      drag?.commit()
      open?.close()
      const mine = {
        close() {
          if (open !== mine) return
          drag?.commit()
          open = null
          sealed = true
          // Any other edit would have closed it, so its steps are together at the end.
          const parts = done.filter((step) => step.part === mine)
          for (const step of undone) if (step.part === mine) step.part = null
          const [first] = parts
          const last = parts.at(-1)
          if (!first || !last) return
          done = done.slice(0, -parts.length)
          // The same data as before it opened: go back to the very same document, which nobody needs to hear of.
          if (reuse(first.before, last.after) === first.before) committed = first.before
          else {
            done.push({ ...last, id: nextId++, label, before: first.before, merge: null, part: null })
          }
          checked = check(committed).checked
          refresh()
        },
      }
      if (!readOnly) open = mine
      const step: OpenStep = {
        ...editsFor(mine),
        close: mine.close,
        get active() {
          return open === mine
        },
      }
      return step
    },
    seal() {
      sealed = true
    },
    undo: () => travel(done, undone, 'undo'),
    redo: () => travel(undone, done, 'redo'),
    steps: () => [
      ...done.map(({ id, label, where }) => ({ id, label, where, done: true })),
      ...undone.toReversed().map(({ id, label, where }) => ({ id, label, where, done: false })),
    ],
    setReadOnly(next) {
      if (next === readOnly) return
      if (next) {
        drag?.cancel()
        open?.close()
      }
      readOnly = next
      refresh()
    },
  }
}
