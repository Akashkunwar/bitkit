import { db, getPref, setPref, updatePref } from './db'
import { DEVICE_PREF, isPrivate, PRIVATE_KEYS } from './deviceData'
import { ensurePermission, listDirectory, nameKey, pickDirectory, uniqueName, writeNewFile } from './folder'

/** When the last backup was made here, the monthly reminder, and the folder backups go to. None of it is in the backup. */

const STATE = `${DEVICE_PREF}backup`
const FOLDER = `${DEVICE_PREF}backup-folder`
const MONTH = 30 * 86_400_000

export type BackupState = {
  /** When a backup was last saved on this device, or null. */
  at: number | null
  /** What the count of days starts from without a backup: when there was first something to lose, or "Later". */
  since: number | null
  remind: boolean
}

const START: BackupState = { at: null, since: null, remind: true }

export const readBackupState = () => getPref<BackupState>(STATE, START)

const change = (patch: Partial<BackupState>) =>
  updatePref<BackupState>(STATE, START, (state) => ({ ...START, ...state, ...patch }))

export const noteBackup = (now = Date.now()) => change({ at: now, since: now })
export const setReminder = (remind: boolean) => change({ remind })
/** Asks again in a month. */
export const remindLater = (now = Date.now()) => change({ since: now })

export const daysAgo = (at: number, now = Date.now()) => Math.max(0, Math.floor((now - at) / 86_400_000))

export function isDue(state: BackupState, now = Date.now()): boolean {
  return state.remind && state.since !== null && now - state.since >= MONTH
}

/** Pins and settings can be set up again in a minute. Notes, accounts and drafts cannot. */
async function hasSomethingToLose(): Promise<boolean> {
  if (await db.notes.count()) return true
  const rows = await db.prefs.bulkGet([...PRIVATE_KEYS, 'pipelines'])
  return rows.some(
    (row) =>
      row &&
      (row.key === 'pipelines' || isPrivate(row.key, row.value)) &&
      Object.keys((row.value as object | null) ?? {}).length > 0,
  )
}

/** Whether to mention a backup now. The first call with something to lose starts the month. */
export async function backupIsDue(now = Date.now()): Promise<BackupState | null> {
  const state = await readBackupState()
  if (!state.remind || !(await hasSomethingToLose())) return null
  if (state.since === null) {
    await change({ since: now })
    return null
  }
  return isDue(state, now) ? state : null
}

/* ---------- A folder of the visitor's choice ---------- */

export const readBackupFolder = () => getPref<FileSystemDirectoryHandle | null>(FOLDER, null)
export const forgetBackupFolder = () => db.prefs.delete(FOLDER)

export async function chooseBackupFolder(): Promise<FileSystemDirectoryHandle | null> {
  const folder = await pickDirectory('readwrite')
  if (folder) await setPref(FOLDER, folder)
  return folder
}

/** Writes the file beside earlier backups, never over one. Returns its name, or null without permission. */
export async function saveToFolder(
  folder: FileSystemDirectoryHandle,
  blob: Blob,
  name: string,
): Promise<string | null> {
  if (!(await ensurePermission(folder))) return null
  const { files, folders } = await listDirectory(folder)
  const free = uniqueName(name, new Set([...files.map((file) => file.name), ...folders].map(nameKey)))
  await writeNewFile(folder, free, blob)
  return free
}
