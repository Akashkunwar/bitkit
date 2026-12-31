export type PictureSize = { id: string; en: string; hi: string; width: number; height: number }

export const PICTURE_SIZES: PictureSize[] = [
  { id: 'desktop', en: 'Computer screen', hi: 'कंप्यूटर स्क्रीन', width: 1920, height: 1080 },
  { id: 'desktop-4k', en: 'Computer screen, 4K', hi: 'कंप्यूटर स्क्रीन, 4K', width: 3840, height: 2160 },
  { id: 'phone', en: 'Phone wallpaper', hi: 'फ़ोन वॉलपेपर', width: 1440, height: 3200 },
  { id: 'square', en: 'Square post', hi: 'चौकोर पोस्ट', width: 1080, height: 1080 },
  { id: 'story', en: 'Story', hi: 'स्टोरी', width: 1080, height: 1920 },
  { id: 'share', en: 'Link preview', hi: 'लिंक की झलक', width: 1200, height: 630 },
  { id: 'divider', en: 'Website divider', hi: 'वेबसाइट की पट्टी', width: 1440, height: 320 },
]

export const MOST_SIDE = 8000

/** The one that is these two numbers, or null for a size typed by hand. */
export const sizeNamed = (width: number, height: number) =>
  PICTURE_SIZES.find((size) => size.width === width && size.height === height) ?? null
