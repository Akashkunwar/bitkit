/**
 * Asks before a game under way is thrown away by a settings row: another
 * category, another first player, a level that deals again.
 *
 *     onChange={(value) => askFirst(() => { setCategory(value); restart(value) })}
 *
 * Runs at once when there is nothing to lose. New game and Restart in the
 * frame ask by themselves.
 */

type AskOptions = {
  /** False when this choice keeps the game, such as a level with a save of its own. */
  lost?: boolean
  /** True when the choice also drops a saved game that is waiting for Resume. */
  waiting?: boolean
}

type Handler = (run: () => void, options: AskOptions) => void

let handler: Handler | null = null

/** GameShell is the one frame on a page and answers for it. */
export function answerAsk(next: Handler): () => void {
  handler = next
  return () => {
    if (handler === next) handler = null
  }
}

export function askFirst(run: () => void, options: AskOptions = {}) {
  if (handler && options.lost !== false) handler(run, options)
  else run()
}
