/* global t, getOrigin, webOrigin, sitePattern, DEFAULT_ORIGIN */
const input = document.querySelector('#origin')
const status = document.querySelector('#status')
const siteList = document.querySelector('#site-list')

function say(message, tone) {
  status.textContent = message
  status.className = tone
}

async function save(origin) {
  // BitKit's own address is allowed from the start; another one needs a yes. Asked
  // before anything else, because Firefox opens its window only straight from the press.
  if (origin !== DEFAULT_ORIGIN) {
    const allowed = await chrome.permissions.request({ origins: [sitePattern(origin)] }).catch(() => false)
    if (!allowed) return say(t('optionsRefused'), 'bad')
  }
  const before = await getOrigin()
  await chrome.storage.local.set({ origin })
  if (sitePattern(before) !== sitePattern(origin) && before !== DEFAULT_ORIGIN) {
    await chrome.permissions.remove({ origins: [sitePattern(before)] }).catch(() => {})
  }
  input.value = origin
  say(t('optionsSaved'), 'good')
  return showSites()
}

async function showSites() {
  const own = new Set([DEFAULT_ORIGIN, await getOrigin()].map(sitePattern))
  const { origins = [] } = await chrome.permissions.getAll()
  const others = origins.filter((origin) => !own.has(origin))
  document.querySelector('#sites').hidden = !others.length
  siteList.replaceChildren(
    ...others.map((origin) => {
      const row = document.createElement('button')
      row.type = 'button'
      row.textContent = t('optionsForget', origin.replace(/^(?:https?|\*):\/\/|\/\*$/g, ''))
      row.addEventListener('click', async () => {
        await chrome.permissions.remove({ origins: [origin] }).catch(() => {})
        await showSites()
      })
      return row
    }),
  )
}

document.querySelector('#form').addEventListener('submit', (event) => {
  event.preventDefault()
  const typed = input.value.trim()
  // A copy on this computer rarely has a certificate.
  const scheme = /^(?:localhost|127\.|\[::1\])/i.test(typed) ? 'http' : 'https'
  const origin = webOrigin(/^[a-z]+:\/\//i.test(typed) ? typed : `${scheme}://${typed}`)
  if (!typed || !origin) say(t('optionsBad'), 'bad')
  else void save(origin)
})
document.querySelector('#reset').addEventListener('click', () => void save(DEFAULT_ORIGIN))

void getOrigin().then((origin) => {
  input.value = origin
})
void showSites()
