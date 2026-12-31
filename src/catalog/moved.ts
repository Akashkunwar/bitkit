import type { ToolCategory } from './types'

/**
 * Old addresses that have moved, so saved links and search results keep working.
 * Add an entry whenever a tool is renamed or folded into another one. The new
 * address may carry a query, e.g. '/image-metadata?mode=strip'.
 */
export const MOVED: Record<string, string> = {
  '/pong': '/paddle',
  '/breakout': '/bricks',
  '/asteroids': '/rocks',
  '/body': '/health',
  '/shrink': '/compress-pdf',
  '/figures': '/gpa-calculator',
  '/counter': '/word-counter',
  '/text': '/case-converter',
  '/textlab': '/codes',
  '/glyphs': '/text-extract',
  '/finish': '/photo-editor',
  '/image': '/image-tools',
  '/favicon': '/app-icons?mode=image&for=web',
  '/social': '/mockup',
  '/mix': '/palette-generator?mode=mix',
  '/carousel': '/split-image?mode=carousel',
  '/screenshot-frame': '/device-mockup?frame=window-mac',
  '/everyday-tools': '/calculators',
  '/notes-and-data': '/writing-tools',
  '/device-tests': '/test-and-explore',
  '/labs': '/test-and-explore',
}

/** Categories that were split or joined, for links such as /?category=Daily. */
export const MOVED_CATEGORIES: Record<string, ToolCategory> = {
  Daily: 'Calculators',
  Notes: 'Writing',
  Diagnostics: 'Explore',
  Labs: 'Explore',
}

/** Ids of tools folded into another one, so a pin on the old tool becomes a pin on the new one. */
export const MOVED_IDS: Record<string, string> = {
  body: 'health',
  textlab: 'codes',
  glyphs: 'extract',
  favicon: 'appicons',
  social: 'mockup',
  frame: 'devicemock',
}
