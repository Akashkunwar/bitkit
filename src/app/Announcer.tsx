import { useEffect, useState } from 'react'
import { bindAnnouncer } from '../lib/announce'

/** The page's one live region for messages that have no place of their own on screen. */
export function Announcer() {
  // Two boxes in turn, so the same message twice in a row is read twice.
  const [said, setSaid] = useState<{ box: 0 | 1; text: string }>({ box: 0, text: '' })

  useEffect(() => bindAnnouncer((text) => setSaid((last) => ({ box: last.box === 0 ? 1 : 0, text }))), [])

  return (
    <>
      {[0, 1].map((box) => (
        <div key={box} className="visually-hidden" role="status">
          {said.box === box ? said.text : ''}
        </div>
      ))}
    </>
  )
}
