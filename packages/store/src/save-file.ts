// Writing the .knock file, the only copy that lasts. Spec 04 section 8 and 06 section 4, "Files".
import type { SaveFileResult, Time } from './api.ts'

// Chrome and Edge only, and not in TypeScript's DOM library.
type Permission = (options: { mode: 'readwrite' }) => Promise<PermissionState>
type Handle = FileSystemFileHandle & { requestPermission?: Permission }
type Picker = (options: object) => Promise<Handle>

export interface KnownFile {
  handle: FileSystemFileHandle
  /** When the file was last changed, as we left it. */
  modified: Time | null
}
export interface SaveOptions {
  name: string
  make: () => Promise<Uint8Array<ArrayBuffer>>
  elsewhere?: boolean
  overwrite?: boolean
  downloads?: boolean
  known: KnownFile | null
}
const TYPE = 'application/x-knockabout'
const isAbort = (error: unknown) => (error as Error | null)?.name === 'AbortError'

/** `known` is the file to write back to next time. The click allows a dialog for a few seconds only, so ask first. */
export async function saveFile(
  options: SaveOptions,
): Promise<{ result: SaveFileResult; known: KnownFile | null }> {
  const { name, make, elsewhere, overwrite, downloads, known } = options
  const pick = (window as unknown as { showSaveFilePicker?: Picker }).showSaveFilePicker
  if (!pick || downloads) {
    try {
      download(name, await make())
      return { result: { kind: 'sentToDownloads', name }, known }
    } catch {
      return { result: { kind: 'failed', name }, known }
    }
  }
  let handle: Handle | null = elsewhere ? null : (known?.handle ?? null)
  try {
    if (handle && (await handle.requestPermission?.({ mode: 'readwrite' })) === 'denied')
      return { result: { kind: 'cancelled' }, known }
    const now = handle && (await modifiedTime(handle))
    // Moved or deleted: ask for a place again.
    if (now === null) handle = null
    else if (handle && !overwrite && now !== known?.modified)
      return { result: { kind: 'changedOutside', name: handle.name, at: now }, known }
    handle ??= await pick.call(window, {
      id: 'knockabout',
      suggestedName: name,
      types: [{ description: 'Knockabout project', accept: { [TYPE]: ['.knock'] } }],
    })
  } catch (error) {
    return { result: isAbort(error) ? { kind: 'cancelled' } : { kind: 'failed', name }, known }
  }
  try {
    const bytes = await make()
    // The browser swaps the new file in only when it is closed, so a failure leaves the old one whole.
    const writer = await handle.createWritable()
    try {
      await writer.write(bytes)
      await writer.close()
    } catch (error) {
      await writer.abort().catch(() => {})
      throw error
    }
    const modified = await modifiedTime(handle)
    return { result: { kind: 'written', name: handle.name }, known: { handle, modified } }
  } catch {
    return { result: { kind: 'failed', name: handle.name }, known }
  }
}

/** Null: the file is not there any more. */
export async function modifiedTime(handle: FileSystemFileHandle): Promise<Time | null> {
  try {
    return (await handle.getFile()).lastModified
  } catch (error) {
    if ((error as Error | null)?.name === 'NotFoundError') return null
    throw error
  }
}

function download(name: string, bytes: Uint8Array<ArrayBuffer>) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([bytes], { type: TYPE }))
  link.download = name
  link.click()
  // The browser reads it after the click. A minute is ample, and then the memory is freed.
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
}
