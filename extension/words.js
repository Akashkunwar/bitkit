/* global t */
/** Fills in the words of a page from _locales, in the browser's language. */
document.documentElement.lang = chrome.i18n.getUILanguage()
document.title = t(document.documentElement.dataset.title || 'name')
for (const node of document.querySelectorAll('[data-t]')) node.textContent = t(node.dataset.t)
for (const node of document.querySelectorAll('[data-t-hint]')) node.placeholder = t(node.dataset.tHint)
