// What goes wrong with a file that the browser can write back to. tests/store has the rest, with real files.
import { afterEach, expect, it, vi } from 'vitest'
import { saveFile } from './save-file.ts'

const make = async () => new Uint8Array([1])
const fails = (name: string) => () => Promise.reject(new DOMException('No', name))
/** A file last changed at 100, unless `more` says otherwise. */
const known = (more: object) => ({
  handle: {
    name: 'one.knock',
    getFile: async () => ({ lastModified: 100 }),
    ...more,
  } as unknown as FileSystemFileHandle,
  modified: 100,
})
const picker = (pick: () => Promise<unknown>) => vi.stubGlobal('window', { showSaveFilePicker: pick })
afterEach(() => {
  vi.unstubAllGlobals()
})

it.each([
  ['AbortError', { kind: 'cancelled' }],
  ['SecurityError', { kind: 'failed', name: 'tide.knock' }],
])('a dialog that ends with %s', async (error, result) => {
  picker(fails(error))
  expect(await saveFile({ name: 'tide.knock', make, known: null })).toEqual({ result, known: null })
})
it('a maker who does not allow writing has cancelled, and nothing is written', async () => {
  picker(fails('SecurityError'))
  const createWritable = vi.fn()
  const file = known({ requestPermission: async () => 'denied', createWritable })
  expect(await saveFile({ name: 'tide.knock', make, known: file })).toEqual({
    result: { kind: 'cancelled' },
    known: file,
  })
  expect(createWritable).not.toHaveBeenCalled()
})
it('a file that cannot be looked at is a failure, not a file that has gone', async () => {
  const pick = vi.fn(fails('AbortError'))
  picker(pick)
  const file = known({ getFile: fails('NotReadableError') })
  expect((await saveFile({ name: 'tide.knock', make, known: file })).result.kind).toBe('failed')
  expect(pick).not.toHaveBeenCalled()
})
it('a disk that fills up while writing leaves the old file whole, and says so', async () => {
  picker(fails('SecurityError'))
  const writer = { write: fails('QuotaExceededError'), close: vi.fn(), abort: vi.fn(async () => {}) }
  const file = known({ createWritable: async () => writer })
  expect(await saveFile({ name: 'tide.knock', make, known: file })).toEqual({
    result: { kind: 'failed', name: 'one.knock' },
    known: file,
  })
  expect(writer.abort).toHaveBeenCalledOnce()
  expect(writer.close).not.toHaveBeenCalled()
})
