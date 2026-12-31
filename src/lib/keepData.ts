import { isPersisted, requestPersistence } from './backup'
import { installState } from './install'

/**
 * Asks the browser to keep what the visitor has just saved.
 *
 * A browser may delete a site's data when the disk is full, and Safari does so
 * after a week without a visit. So the first save asks for storage that stays.
 * Asking happens once: Firefox shows a question of its own for it.
 */

const ASKED = 'bitkit-kept-asked'

let asking = false

function askedBefore(): boolean {
  try {
    return localStorage.getItem(ASKED) === '1'
  } catch {
    // Nothing can be remembered here, so once for each visit has to do.
    return asking
  }
}

/** True when the visitor should hear that the data is not safe here: the browser said no, and BitKit is not installed. */
export async function askToKeep(): Promise<boolean> {
  if (asking || askedBefore()) return false
  asking = true
  try {
    localStorage.setItem(ASKED, '1')
  } catch {
    /* private mode */
  }
  const kept = (await isPersisted().catch(() => false)) || (await requestPersistence().catch(() => false))
  return !kept && installState() !== 'installed'
}
