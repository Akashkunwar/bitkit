/** The installable app: its manifest, and what the service worker keeps for offline use. */
import type { VitePWAOptions } from 'vite-plugin-pwa'
import { APP_SHORTCUTS, SCREEN_SIZE, SCREENSHOTS, shortcutIcon } from './app-shortcuts'
import { shellFiles } from './offline-files'

/** Also named in src/lib/offlineTools.ts and public/offline-handler.js. */
export const TOOL_CACHE = 'kit-tools'

/**
 * Stores a file only if it is one. Some hosts answer a missing script with a
 * page, and a page kept under a script's name would break a tool for good. This
 * is copied into the service worker as text, so it can use nothing outside itself.
 */
export const keepIfReal = async ({ response }: { response: Response }): Promise<Response | null> => {
  const type = response.headers.get('content-type') ?? ''
  return response.status === 200 && !type.includes('text/html') ? response : null
}

/** Everything here opens in a tool: see kindOf in src/lib/fileRoutes.ts. */
const OFFICE_AND_ZIP: Record<string, string[]> = {
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': ['.pptx'],
  'application/rtf': ['.rtf'],
  'application/vnd.oasis.opendocument.text': ['.odt'],
  'application/vnd.oasis.opendocument.spreadsheet': ['.ods'],
  'application/vnd.oasis.opendocument.presentation': ['.odp'],
  'application/epub+zip': ['.epub'],
  'message/rfc822': ['.eml'],
  'application/zip': ['.zip'],
  'application/vnd.rar': ['.rar'],
  'application/x-7z-compressed': ['.7z'],
  'application/x-tar': ['.tar'],
  'application/gzip': ['.gz', '.tgz'],
}

export const pwaOptions: Partial<VitePWAOptions> = {
  // 'prompt', never 'autoUpdate': that mode reloads every open tab by itself as
  // soon as a new version installs, and whatever was typed or loaded is gone.
  // StatusBar shows the "new version" message and reloads only when asked.
  registerType: 'prompt',
  includeAssets: ['favicon.svg', 'favicon-32.png', 'apple-touch-icon.png', 'share-handler.js', 'offline-handler.js'],
  manifest: {
    id: '/',
    name: 'BitKit: private browser tools',
    short_name: 'BitKit',
    description:
      'Images to PDF, PDF to images, Word to image, Markdown to PDF, calculators, converters and more. They run in your browser, and your files are never uploaded.',
    // The splash screen and window frame, in the colours of the light theme that BitKit opens with.
    // Once the page is there, index.html puts the visitor's own theme in the frame.
    theme_color: '#f4f3ee',
    background_color: '#f4f3ee',
    display: 'standalone',
    // A file opened from the computer, a shortcut or something shared comes to the window that is
    // already open. Not 'focus-existing': that never loads the page asked for, and since what is
    // shared arrives as a form, it would be lost. The browser asks first if there is unsaved work.
    launch_handler: { client_mode: ['navigate-existing', 'auto'] },
    orientation: 'any',
    categories: ['utilities', 'productivity', 'developer'],
    start_url: '/',
    scope: '/',
    icons: [
      { src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
      { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    screenshots: SCREENSHOTS.map(({ file, form, label }) => ({
      src: `screenshots/${file}.png`,
      sizes: `${SCREEN_SIZE[form].width}x${SCREEN_SIZE[form].height}`,
      type: 'image/png',
      form_factor: form,
      label,
    })),
    shortcuts: APP_SHORTCUTS.map(({ path, name, short }) => ({
      name,
      short_name: short,
      url: path,
      icons: [{ src: shortcutIcon(path), sizes: '192x192', type: 'image/png' }],
    })),
    share_target: {
      action: '/share-target',
      method: 'POST',
      enctype: 'multipart/form-data',
      params: {
        title: 'title',
        text: 'text',
        url: 'url',
        files: [
          {
            name: 'media',
            accept: [
              ...['image/*', 'audio/*', 'video/*', 'text/*', 'application/pdf', 'application/json'],
              ...['.csv', '.heic', '.heif', '.pdf', '.json'],
              ...Object.entries(OFFICE_AND_ZIP).flat(2),
            ],
          },
        ],
      },
    },
    file_handlers: [
      {
        action: '/share',
        accept: {
          'image/*': ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.heic', '.heif', '.avif'],
          'image/svg+xml': ['.svg'],
          'audio/*': ['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.oga', '.opus', '.flac', '.weba'],
          'video/*': ['.mp4', '.m4v', '.mov', '.webm', '.mkv'],
          'application/pdf': ['.pdf'],
          'text/plain': ['.txt', '.md', '.csv'],
          'text/markdown': ['.md'],
          'text/csv': ['.csv'],
          'application/json': ['.json'],
          ...OFFICE_AND_ZIP,
        },
      },
    ],
  },
  workbox: {
    // Only the app's own frame is stored on a first visit. Which files that is
    // gets worked out at the end of a build (scripts/offline-files.ts). Tools
    // are stored when they are opened, and by src/lib/offlineTools.ts when the
    // device has time. Engines are stored once somebody has used them.
    globPatterns: ['app-shell.html', 'offline-files.json', 'assets/*.{js,css,woff2}'],
    manifestTransforms: [
      (entries) => ({
        manifest: entries.filter(
          ({ url }) => shellFiles.has(url) || !/^(?:assets\/|app-shell|offline-files)/.test(url),
        ),
      }),
    ],
    runtimeCaching: [
      {
        // Everything else under /assets. Workers are .mjs; pdf.js reads
        // character maps (.bcmap) and fonts (.pfb, .ttf), OCR its language data
        // (.gz). Names carry a hash or stand in a folder with a version, so
        // a stored file never goes stale. Old ones are cleared away by
        // public/offline-handler.js when a new version takes over.
        urlPattern: /\/assets\/.*\.(?:m?js|css|wasm|woff2?|bcmap|pfb|ttf|gz)$/,
        handler: 'CacheFirst',
        options: { cacheName: TOOL_CACHE, plugins: [{ cacheWillUpdate: keepIfReal }] },
      },
      // No rule for other sites: what BitKit fetches from them is checked and
      // kept by src/lib/pinnedFile.ts, in caches of its own.
    ],
    navigateFallback: '/app-shell.html',
    // The share sheet posts here, and a file such as /robots.txt is not a page.
    // A calculator for other sites needs the headers its own page is sent with.
    navigateFallbackDenylist: [/^\/share-target/, /^\/(?:hi\/)?embed\//, /^\/[^?]*\.[^/?]+(?:\?|$)/],
    importScripts: ['share-handler.js', 'offline-handler.js'],
    // Take charge of the page on the very first visit, so an engine fetched
    // during it is kept too. A later version still waits to be let in.
    clientsClaim: true,
    maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
  },
}
