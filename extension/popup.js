/* global t, getOrigin, findTools, toolTitle, webOrigin, isPdfAddress */
const search = document.querySelector('#search')
const found = document.querySelector('#found')
const note = document.querySelector('#note')
const byId = (id) => document.querySelector(`#${id}`)
found.setAttribute('aria-label', t('searchLabel'))

let chosen = 0
let asked = 0

async function openPath(path) {
  await chrome.tabs.create({ url: `${await getOrigin()}${path}` })
  window.close()
}

function mark(next) {
  const rows = [...found.children]
  if (!rows.length) return
  chosen = (next + rows.length) % rows.length
  rows.forEach((row, i) => row.setAttribute('aria-selected', String(i === chosen)))
  search.setAttribute('aria-activedescendant', rows[chosen].id)
  rows[chosen].scrollIntoView({ block: 'nearest' })
}

search.addEventListener('input', async () => {
  const turn = (asked += 1)
  const list = await findTools(search.value)
  if (turn !== asked) return
  found.replaceChildren(
    ...list.map((tool, i) => {
      const row = document.createElement('button')
      row.type = 'button'
      row.id = `tool-${i}`
      row.tabIndex = -1
      row.setAttribute('role', 'option')
      row.textContent = toolTitle(tool)
      row.addEventListener('click', () => void openPath(tool.path))
      return row
    }),
  )
  byId('page').hidden = Boolean(search.value.trim())
  search.setAttribute('aria-expanded', String(list.length > 0))
  search.removeAttribute('aria-activedescendant')
  note.textContent = search.value.trim() && !list.length ? t('searchNone') : ''
  mark(0)
})

search.addEventListener('keydown', (event) => {
  if (event.key === 'ArrowDown') mark(chosen + 1)
  else if (event.key === 'ArrowUp') mark(chosen - 1)
  else if (event.key === 'Enter') found.children[chosen]?.click()
  else return
  event.preventDefault()
})

byId('home').addEventListener('click', () => void openPath('/'))
byId('options').addEventListener('click', () => {
  void chrome.runtime.openOptionsPage()
  window.close()
})

async function send(action) {
  await chrome.runtime.sendMessage({ type: 'run', action })
  window.close()
}

// Opening the pop-up is what lets the extension see the address of this one tab.
chrome.tabs.query({ active: true, currentWindow: true }).then(([tab]) => {
  const address = tab?.url || ''
  if (!webOrigin(address)) return
  byId('qr').hidden = false
  byId('qr').addEventListener('click', () => void send({ type: 'text', text: address, to: 'qr' }))
  if (!isPdfAddress(address)) return
  byId('pdf').hidden = false
  byId('pdf').addEventListener('click', () => void send({ type: 'file', kind: 'pdf', address }))
})
