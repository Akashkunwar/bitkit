import { useState } from 'react'

/** What a button just did, said right under it: at the top of the page nobody on a phone would see it. */
export function useResult() {
  const [said, setSaid] = useState<{ part: string; text: string } | null>(null)
  return {
    say: (part: string, text: string) => setSaid({ part, text }),
    result: (part: string) => (
      <p className="cap-result" role="status">
        {said?.part === part ? said.text : ''}
      </p>
    ),
  }
}
