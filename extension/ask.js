/* global t, getOrigin, webOrigin, sitePattern */
const byId = (id) => document.querySelector(`#${id}`)
const key = `ask:${new URLSearchParams(location.search).get('id')}`
/** The address of the file is not kept once the question is answered. */
const closeTab = async () => {
  await chrome.storage.session.remove(key)
  await chrome.tabs.remove((await chrome.tabs.getCurrent()).id)
}

function show(job) {
  const pdf = job?.kind === 'pdf'
  const why = job?.why ?? 'refused'
  byId('host').textContent = job ? webOrigin(job.address).replace(/^https?:\/\//, '') : ''
  if (why === 'ask') {
    byId('title').textContent = t(pdf ? 'askTitlePdf' : 'askTitleImage')
    byId('text').textContent = t('askText')
  } else {
    byId('title').textContent = t(pdf ? 'failTitlePdf' : 'failTitleImage')
    byId('text').textContent = t({ large: 'failLarge', kind: pdf ? 'failNotPdf' : 'failNotImage' }[why] ?? 'failText')
  }
  byId('allow').hidden = why !== 'ask'
  byId('allow-part').hidden = why !== 'ask'
  byId('open').hidden = why === 'ask'
}

chrome.storage.session.get(key).then(({ [key]: job }) => {
  show(job)
  if (!job) return
  const origins = [sitePattern(job.address)]

  byId('allow').addEventListener('click', async () => {
    byId('allow').disabled = true
    const allowed = await chrome.permissions.request({ origins }).catch(() => false)
    if (!allowed) {
      byId('allow').disabled = false
      byId('status').textContent = t('askRefused')
      return
    }
    byId('status').textContent = t('askWorking')
    const reply = await chrome.runtime.sendMessage({ type: 'fetch-allowed', address: job.address, kind: job.kind })
    if (!byId('keep').checked) await chrome.permissions.remove({ origins }).catch(() => {})
    byId('status').textContent = ''
    if (reply?.ok) await closeTab()
    else show({ ...job, why: reply?.why ?? 'refused' })
  })
})

byId('close').addEventListener('click', () => void closeTab())
byId('open').addEventListener('click', async () => {
  await chrome.tabs.create({ url: await getOrigin() })
  await closeTab()
})
