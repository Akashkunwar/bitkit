/**
 * Builds the HTML document for the code playground. The preview runs in an
 * iframe with `sandbox="allow-scripts allow-modals"` and no
 * `allow-same-origin`, so it gets an opaque origin and cannot read the
 * parent page or its storage. A small bridge script forwards console calls
 * and errors to the parent with `postMessage`, tagged with a per-run token.
 */

export type PlaygroundCode = { html: string; css: string; js: string }

export type ConsoleLevel = 'log' | 'info' | 'warn' | 'error' | 'debug' | 'clear'

export type ConsoleMessage = { channel: 'bitkit-playground'; token: string; level: ConsoleLevel; text: string }

export const CHANNEL = 'bitkit-playground'

/** Stops user text from closing the element it is placed in. */
export function escapeForTag(code: string, tag: 'script' | 'style'): string {
  return code.replace(new RegExp(`</(${tag})`, 'gi'), '<\\/$1')
}

const BRIDGE = `(function () {
  var TOKEN = __TOKEN__;
  var ORIGIN = __ORIGIN__;
  var JS_LINE = __JSLINE__;
  var MAX = 4000;
  function show(value, depth, seen) {
    if (typeof value === 'string') return depth ? JSON.stringify(value) : value;
    if (value === undefined) return 'undefined';
    if (value === null || typeof value === 'number' || typeof value === 'boolean') return String(value);
    if (typeof value === 'bigint') return value + 'n';
    if (typeof value === 'symbol') return value.toString();
    if (typeof value === 'function') return 'ƒ ' + (value.name || 'anonymous') + '()';
    if (value instanceof Error) return value.name + ': ' + value.message;
    if (typeof Node !== 'undefined' && value instanceof Node) {
      var html = value.outerHTML || value.textContent || value.nodeName;
      return String(html).slice(0, 300);
    }
    if (depth > 3) return Array.isArray(value) ? '[…]' : '{…}';
    if (seen.indexOf(value) >= 0) return '[Circular]';
    seen = seen.concat([value]);
    try {
      if (Array.isArray(value)) {
        return '[' + value.slice(0, 100).map(function (v) { return show(v, depth + 1, seen); }).join(', ') + (value.length > 100 ? ', …' : '') + ']';
      }
      if (value instanceof Map) {
        return 'Map(' + value.size + ') {' + Array.from(value).slice(0, 50).map(function (e) { return show(e[0], depth + 1, seen) + ' => ' + show(e[1], depth + 1, seen); }).join(', ') + '}';
      }
      if (value instanceof Set) {
        return 'Set(' + value.size + ') {' + Array.from(value).slice(0, 50).map(function (v) { return show(v, depth + 1, seen); }).join(', ') + '}';
      }
      var keys = Object.keys(value).slice(0, 100);
      var name = value.constructor && value.constructor.name && value.constructor.name !== 'Object' ? value.constructor.name + ' ' : '';
      return name + '{' + keys.map(function (k) { return k + ': ' + show(value[k], depth + 1, seen); }).join(', ') + '}';
    } catch (err) {
      return String(value);
    }
  }
  function send(level, args) {
    var text = Array.prototype.map.call(args, function (a) { return show(a, 0, []); }).join(' ');
    if (text.length > MAX) text = text.slice(0, MAX) + ' …';
    try { parent.postMessage({ channel: 'bitkit-playground', token: TOKEN, level: level, text: text }, ORIGIN); } catch (err) {}
  }
  ['log', 'info', 'warn', 'error', 'debug'].forEach(function (level) {
    var original = console[level];
    console[level] = function () {
      send(level, arguments);
      if (original) original.apply(console, arguments);
    };
  });
  console.table = console.log;
  var clear = console.clear;
  console.clear = function () { send('clear', []); if (clear) clear.call(console); };
  window.addEventListener('error', function (event) {
    var line = event.lineno && JS_LINE ? event.lineno - JS_LINE + 1 : 0;
    var where = line > 0 ? ' (JS line ' + line + ')' : '';
    send('error', ['Uncaught ' + (event.error ? show(event.error, 0, []) : event.message) + where]);
  });
  window.addEventListener('unhandledrejection', function (event) {
    send('error', ['Unhandled rejection: ' + show(event.reason, 0, [])]);
  });
})();`

function lineCount(text: string): number {
  return text.split('\n').length
}

/**
 * The document the preview frame runs. With `bridge` it forwards console output
 * to `bridge.origin`; without it, it is the plain page used for download.
 */
export function buildDocument(code: PlaygroundCode, bridge?: { token: string; origin: string }): string {
  const style = `<style>\n${escapeForTag(code.css, 'style')}\n</style>`
  const bridgeTag = bridge
    ? `<script>${BRIDGE.replace('__TOKEN__', JSON.stringify(bridge.token)).replace('__ORIGIN__', JSON.stringify(bridge.origin))}</script>\n`
    : ''
  // The preview frame sits on a themed page; give it the white sheet a plain tab would have.
  const base = bridge ? '<style>html { background: #fff; color-scheme: light; }</style>\n' : ''
  const head = `<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n${bridgeTag}${base}${style}`
  const html = code.html
  const isFull = /<html[\s>]|<!doctype/i.test(html)
  let before: string
  let after: string
  if (isFull) {
    const headOpen = /<head[^>]*>/i.exec(html)
    let doc = headOpen
      ? html.slice(0, headOpen.index + headOpen[0].length) +
        '\n' +
        head +
        html.slice(headOpen.index + headOpen[0].length)
      : html.replace(/<html[^>]*>/i, (tag) => `${tag}\n<head>\n${head}\n</head>`)
    if (!/<html[\s>]/i.test(doc)) doc = `<head>\n${head}\n</head>\n${doc}`
    const close = doc.search(/<\/body>/i)
    before = close >= 0 ? doc.slice(0, close) : doc
    after = close >= 0 ? doc.slice(close) : ''
  } else {
    before = `<!doctype html>\n<html lang="en">\n<head>\n${head}\n</head>\n<body>\n${html}\n`
    after = '</body>\n</html>\n'
  }
  const opening = `${before}<script>\n`
  const jsLine = lineCount(opening)
  const script = `${escapeForTag(code.js, 'script')}\n</script>\n`
  return opening.replace('__JSLINE__', String(jsLine)) + script + after
}

export function isConsoleMessage(data: unknown, token: string): data is ConsoleMessage {
  if (!data || typeof data !== 'object') return false
  const msg = data as Partial<ConsoleMessage>
  return msg.channel === CHANNEL && msg.token === token && typeof msg.text === 'string' && typeof msg.level === 'string'
}

export type Starter = { id: string; label: string; code: PlaygroundCode }

export const STARTERS: Starter[] = [
  {
    id: 'hello',
    label: 'Hello',
    code: {
      html: '<main>\n  <h1>Hello</h1>\n  <p>Edit the HTML, CSS, and JavaScript, then press Run.</p>\n  <button id="go">Click me</button>\n</main>',
      css: 'body {\n  font-family: system-ui, sans-serif;\n  margin: 2rem;\n  line-height: 1.5;\n}\n\nbutton {\n  font: inherit;\n  padding: 0.5rem 1rem;\n}',
      js: "let clicks = 0\ndocument.querySelector('#go').addEventListener('click', () => {\n  clicks += 1\n  console.log('Clicked', clicks, 'times')\n})\nconsole.info('Ready')",
    },
  },
  {
    id: 'counter',
    label: 'Counter',
    code: {
      html: '<div class="counter">\n  <button id="minus" aria-label="Minus">-</button>\n  <output id="value">0</output>\n  <button id="plus" aria-label="Plus">+</button>\n</div>',
      css: 'body {\n  display: grid;\n  place-items: center;\n  min-height: 90vh;\n  font-family: system-ui, sans-serif;\n}\n\n.counter {\n  display: flex;\n  gap: 1rem;\n  align-items: center;\n  font-size: 2rem;\n}\n\nbutton {\n  font-size: 2rem;\n  width: 3rem;\n  height: 3rem;\n}',
      js: "const out = document.querySelector('#value')\nlet n = 0\nconst show = () => {\n  out.textContent = n\n  console.log({ n })\n}\ndocument.querySelector('#plus').onclick = () => { n += 1; show() }\ndocument.querySelector('#minus').onclick = () => { n -= 1; show() }",
    },
  },
  {
    id: 'canvas',
    label: 'Canvas',
    code: {
      html: '<canvas id="c" width="320" height="200"></canvas>',
      css: 'body {\n  margin: 1rem;\n  background: #111;\n}\n\ncanvas {\n  max-width: 100%;\n  background: #000;\n}',
      js: "const ctx = document.querySelector('#c').getContext('2d')\nlet t = 0\nfunction frame() {\n  ctx.fillStyle = 'rgba(0, 0, 0, 0.15)'\n  ctx.fillRect(0, 0, 320, 200)\n  ctx.fillStyle = `hsl(${t % 360} 80% 60%)`\n  ctx.beginPath()\n  ctx.arc(160 + Math.cos(t / 30) * 100, 100 + Math.sin(t / 20) * 60, 10, 0, Math.PI * 2)\n  ctx.fill()\n  t += 1\n  requestAnimationFrame(frame)\n}\nframe()",
    },
  },
  {
    id: 'errors',
    label: 'Console and errors',
    code: {
      html: '<p>Open the console below.</p>',
      css: 'body {\n  font-family: system-ui, sans-serif;\n  margin: 1rem;\n}',
      js: "console.log('A string', 42, true, null, undefined)\nconsole.info({ user: { name: 'Asha', roles: ['admin'] } })\nconsole.warn('Something to look at')\nconsole.error(new Error('Something went wrong'))\nPromise.reject(new Error('Nobody caught this'))\nsetTimeout(() => missingFunction(), 100)",
    },
  },
]
