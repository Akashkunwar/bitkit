import { describe, expect, it } from 'vitest'
import { acronym, anagrams, isPalindrome, stripAccents, stripFormatChars } from '../lib/glyphs'
import { bionicPieces, reverseText } from '../lib/shape'
import { applyCase, loremParagraphs } from '../lib/textbench'

describe('case converter', () => {
  it('writes title case around apostrophes and accents', () => {
    expect(applyCase("don't STOP, o'neil’s été", 'title')).toBe("Don't Stop, O'Neil’s Été")
    expect(applyCase('élan ñandú d’souza', 'title')).toBe('Élan Ñandú D’Souza')
    expect(applyCase('नमस्ते WORLD', 'title')).toBe('नमस्ते World')
  })

  it('starts sentences with a capital in any alphabet', () => {
    expect(applyCase('ÉCOUTE. “OUI,” DIT-IL. ÇA VA?', 'sentence')).toBe('Écoute. “Oui,” dit-il. Ça va?')
    expect(applyCase('ONE\n\nTWO (THREE) I THINK I’M, I.E. HERE', 'sentence')).toBe(
      'One\n\nTwo (three) I think I’m, i.e. here',
    )
  })

  it('makes names for code out of accents, apostrophes and other scripts', () => {
    expect(applyCase("L'été à Paris: don't stop", 'slug')).toBe('lete-a-paris-dont-stop')
    expect(applyCase('Straße Łódź', 'snake')).toBe('strasse_lodz')
    expect(applyCase('नमस्ते दुनिया', 'kebab')).toBe('नमस्ते-दुनिया')
  })

  it('takes one code style apart to make another, a line at a time', () => {
    expect(applyCase('XMLHttpRequest\nuser_id\nmyURLs\n\nbase64Text', 'snake')).toBe(
      'xml_http_request\nuser_id\nmy_urls\n\nbase64_text',
    )
    expect(applyCase('get-user name', 'camel')).toBe('getUserName')
    expect(applyCase('getUserName', 'pascal')).toBe('GetUserName')
  })

  it('removes extra spaces at the ends of lines as well', () => {
    expect(applyCase('  a   b \n \n\n  c\u00a0 d ', 'squeeze')).toBe('a b\n\nc d')
  })
})

describe('marks and hidden characters', () => {
  it('takes off accents and leaves Hindi, Korean and Tamil whole', () => {
    expect(stripAccents('Café नमस्ते 한국 வணக்கம்')).toBe('Cafe नमस्ते 한국 வணக்கம்')
    expect(stripAccents('Z̷̢̛a̴͎̿l̵͕̔g̶͇̈o')).toBe('Zalgo')
    expect(stripAccents('1️⃣')).toBe('1️⃣')
  })

  it('removes what is hidden without breaking emoji or Hindi letters', () => {
    expect(stripFormatChars('a\u200bb\u200dc\u00adc\ufeff\u202ed')).toBe('abccd')
    expect(stripFormatChars('hi\u{e0041}\u{e0042}')).toBe('hi')
    for (const whole of ['👨‍👩‍👧', '❤️‍🔥', '👩🏽‍💻', '🏴󠁧󠁢󠁷󠁬󠁳󠁿', 'क्‍ष', 'می‌خواهم']) expect(stripFormatChars(whole)).toBe(whole)
  })

  it('plays with whole letters', () => {
    expect(reverseText('👨‍👩‍👧é!')).toBe('!é👨‍👩‍👧')
    expect(bionicPieces('किताब')[0]).toEqual({ text: 'कि', bold: true })
    expect(acronym('भारतीय जनता पार्टी')).toBe('भाजपा')
    expect(acronym('don’t repeat yourself')).toBe('DRY')
    expect(isPalindrome('नवजीवन')).toBe(true)
    expect(isPalindrome('भारत')).toBe(false)
    expect(isPalindrome('Été')).toBe(true)
    expect(anagrams('किमा').split('\n').sort()).toEqual(['किमा', 'माकि'].sort())
  })
})

describe('lorem ipsum', () => {
  it('opens with the words people know and does not repeat a few words over and over', () => {
    const text = loremParagraphs(12, 1)
    expect(text.split('\n\n')).toHaveLength(12)
    expect(text).toMatch(/^Lorem ipsum dolor sit amet, consectetur/)
    const words = text.toLowerCase().match(/[a-z]+/g)!
    expect(new Set(words).size).toBeGreaterThan(30)
    expect(words.some((word, at) => word === words[at + 1])).toBe(false)
    expect(loremParagraphs(12, 2)).not.toBe(text)
    expect(loremParagraphs(12, 1)).toBe(text)
  })
})
