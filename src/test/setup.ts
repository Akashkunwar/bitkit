import { indexedDB, IDBKeyRange } from 'fake-indexeddb'

if (!globalThis.indexedDB) {
  Object.defineProperty(globalThis, 'indexedDB', { value: indexedDB })
  Object.defineProperty(globalThis, 'IDBKeyRange', { value: IDBKeyRange })
}

if (!globalThis.crypto?.randomUUID) {
  let n = 0
  Object.defineProperty(globalThis.crypto, 'randomUUID', {
    value: () => {
      n += 1
      return `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
    },
  })
}

// Node 25 and later have a localStorage of their own, without a file to keep it in, and it hides the page's.
const page = (globalThis as { jsdom?: { window: Window } }).jsdom?.window
if (page) {
  for (const name of ['localStorage', 'sessionStorage'] as const) {
    Object.defineProperty(globalThis, name, { value: page[name], configurable: true, writable: true })
  }
}
