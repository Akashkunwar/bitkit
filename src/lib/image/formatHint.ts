/** Honest warnings for formats this toolbox does not fully handle. */
export function imageFormatHint(file: Blob, language: 'en' | 'hi' = 'en'): string | null {
  const type = file.type.toLowerCase()
  const name = file instanceof File ? file.name.toLowerCase() : ''
  if (isHeicLike(file)) {
    return language === 'hi'
      ? 'अगर यह ब्राउज़र HEIC नहीं खोल पाता, तो BitKit पहली बार अपना कनवर्टर लाता है। आपकी फ़ोटो अपलोड नहीं होती।'
      : 'If this browser cannot decode HEIC, BitKit loads a local decoder the first time. Your photo is not uploaded.'
  }
  if (type === 'image/gif' || name.endsWith('.gif')) {
    return language === 'hi'
      ? 'चलती GIF का सिर्फ़ पहला फ़्रेम लिया जाता है।'
      : 'Animated GIFs use the first frame only. This is not a GIF editor.'
  }
  return null
}

export function isHeicLike(file: Blob): boolean {
  const type = file.type.toLowerCase()
  const name = file instanceof File ? file.name.toLowerCase() : ''
  return type.includes('heic') || type.includes('heif') || /\.hei[cf]$/i.test(name)
}
