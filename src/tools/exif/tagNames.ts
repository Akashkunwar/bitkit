import type { ExifTag } from '../../lib/exif'
import type { NoteKey } from '../../lib/photoNotes'
import { formatBytes } from '../../lib/format'
import type { Say } from './stripText'

type Pair = [en: string, hi: string]

/** Everyday names for the tags. One that is not here shows under the name the file gives it. */
const TAGS: Record<string, Pair> = {
  'File size': ['File size', 'फ़ाइल का आकार'],
  Width: ['Width', 'चौड़ाई'],
  Height: ['Height', 'ऊँचाई'],
  'Pixels per unit': ['Pixels per unit', 'प्रति इकाई पिक्सेल'],
  ImageDescription: ['Description', 'विवरण'],
  Make: ['Camera or phone maker', 'कैमरा या फ़ोन कंपनी'],
  Model: ['Camera or phone model', 'कैमरा या फ़ोन मॉडल'],
  Orientation: ['Rotation', 'घुमाव'],
  Software: ['Software', 'सॉफ़्टवेयर'],
  DateTime: ['Last changed', 'आख़िरी बदलाव'],
  DateTimeOriginal: ['Taken on', 'कब खींची गई'],
  DateTimeDigitized: ['Saved by the camera on', 'कैमरे ने कब सेव की'],
  Artist: ['Made by', 'बनाने वाला'],
  Copyright: ['Copyright', 'कॉपीराइट'],
  ExposureTime: ['Exposure (seconds)', 'एक्सपोज़र (सेकंड)'],
  FNumber: ['Aperture (f)', 'अपर्चर (f)'],
  ISO: ['ISO', 'ISO'],
  FocalLength: ['Focal length (mm)', 'फ़ोकल लंबाई (मिमी)'],
  UserComment: ['Comment', 'टिप्पणी'],
  PixelXDimension: ['Width', 'चौड़ाई'],
  PixelYDimension: ['Height', 'ऊँचाई'],
  CameraOwnerName: ['Camera owner', 'कैमरे का मालिक'],
  BodySerialNumber: ['Camera serial number', 'कैमरे का सीरियल नंबर'],
  LensMake: ['Lens maker', 'लेंस कंपनी'],
  LensModel: ['Lens', 'लेंस'],
  LensSerialNumber: ['Lens serial number', 'लेंस का सीरियल नंबर'],
  GPSLatitudeRef: ['North or south', 'उत्तर या दक्षिण'],
  GPSLatitude: ['Latitude (degrees, minutes, seconds)', 'अक्षांश (डिग्री, मिनट, सेकंड)'],
  GPSLongitudeRef: ['East or west', 'पूर्व या पश्चिम'],
  GPSLongitude: ['Longitude (degrees, minutes, seconds)', 'देशांतर (डिग्री, मिनट, सेकंड)'],
  GPSAltitude: ['Height above the sea (m)', 'समुद्र तल से ऊँचाई (मी)'],
  GPSImgDirectionRef: ['North used for the direction', 'दिशा किस उत्तर से'],
  GPSImgDirection: ['Direction the camera faced (degrees)', 'कैमरे का रुख़ (डिग्री)'],
  GPSDateStamp: ['Date of the location', 'लोकेशन की तारीख़'],
  XMP: ['XMP notes', 'XMP नोट'],
  IPTC: ['IPTC notes', 'IPTC नोट'],
  EXIF: ['EXIF', 'EXIF'],
  Comment: ['Comment', 'टिप्पणी'],
  'Last modified': ['Last changed', 'आख़िरी बदलाव'],
  'Content Credentials': ['Content Credentials', 'Content Credentials'],
  'XMP location': ['Location in the XMP notes', 'XMP नोट में लोकेशन'],
  'Content Credentials location': ['Location in the Content Credentials', 'Content Credentials में लोकेशन'],
  'Extra data after the picture': ['Data after the picture', 'तस्वीर के बाद का डेटा'],
  'Location in the extra data': ['Location in that data', 'उस डेटा में लोकेशन'],
  Title: ['Title', 'शीर्षक'],
  Author: ['Made by', 'बनाने वाला'],
  Description: ['Description', 'विवरण'],
}

const GROUPS: Record<string, Pair> = {
  File: ['File', 'फ़ाइल'],
  Image: ['Picture', 'तस्वीर'],
  Camera: ['Camera', 'कैमरा'],
  GPS: ['Location', 'लोकेशन'],
  Document: ['Notes', 'नोट'],
  Text: ['Text', 'टेक्स्ट'],
  Hidden: ['Hidden', 'छिपा हुआ'],
}

const VALUES: Record<string, Pair> = {
  Present: ['Present', 'मौजूद है'],
  'Present, but damaged': ['Present, but damaged', 'मौजूद है, पर ख़राब है'],
}

const TURNS: Pair[] = [
  ['Upright', 'सीधी'],
  ['Mirrored', 'उलटी (आईने जैसी)'],
  ['Upside down', 'उल्टी'],
  ['Upside down and mirrored', 'उल्टी और आईने जैसी'],
  ['On its side and mirrored', 'आड़ी और आईने जैसी'],
  ['On its side (turn right to fix)', 'आड़ी (दाएँ घुमाने पर सीधी)'],
  ['On its side and mirrored', 'आड़ी और आईने जैसी'],
  ['On its side (turn left to fix)', 'आड़ी (बाएँ घुमाने पर सीधी)'],
]

const say = (pair: Pair | undefined, plain: string, L: Say) => (pair ? L(...pair) : plain)
const own = (table: Record<string, Pair>, key: string) => (Object.hasOwn(table, key) ? table[key] : undefined)

export const groupName = (group: string, L: Say) => say(own(GROUPS, group), group, L)
export const tagName = (label: string, L: Say) => say(own(TAGS, label), label, L)

export function tagValue({ label, value }: ExifTag, L: Say): string {
  if (label === 'Orientation') return say(TURNS[Number(value) - 1], value, L)
  const bytes = /^(\d+) bytes$/.exec(value)
  return bytes ? formatBytes(Number(bytes[1])) : say(own(VALUES, value), value, L)
}

export const NOTE_NAMES: Record<Exclude<NoteKey, 'origin'>, Pair> = {
  creator: ['Made by', 'बनाने वाला'],
  rights: ['Copyright', 'कॉपीराइट'],
  credit: ['Credit', 'श्रेय'],
  web: ['Rights page', 'अधिकारों का पेज'],
  title: ['Title', 'शीर्षक'],
  caption: ['Caption', 'कैप्शन'],
  keywords: ['Keywords', 'कीवर्ड'],
  people: ['People named', 'लोगों के नाम'],
  place: ['Place in words', 'शब्दों में जगह'],
  prompt: ['Prompt', 'प्रॉम्प्ट'],
}

/** How a picture came to be, in the words of the IPTC list. */
const ORIGINS: Record<string, Pair> = {
  trainedAlgorithmicMedia: ['Made with AI', 'AI से बनी'],
  compositeWithTrainedAlgorithmicMedia: ['Edited with AI', 'AI से बदली गई'],
  compositeSynthetic: ['Put together, with parts made by a computer', 'जोड़कर बनाई गई, कुछ हिस्से कंप्यूटर के'],
  algorithmicMedia: ['Drawn by a program', 'प्रोग्राम से बनी'],
  algorithmicallyEnhanced: ['Improved by a program', 'प्रोग्राम से सुधारी गई'],
  digitalCapture: ['Taken with a camera', 'कैमरे से खींची गई'],
  computationalCapture: ['Taken with a camera, joined from several shots', 'कैमरे से खींची गई, कई शॉट जोड़कर'],
  digitalCreation: ['Made by a person in a program', 'किसी व्यक्ति ने प्रोग्राम में बनाई'],
  digitalArt: ['Made by a person in a program', 'किसी व्यक्ति ने प्रोग्राम में बनाई'],
  humanEdits: ['Edited by a person', 'किसी व्यक्ति ने बदली'],
  minorHumanEdits: ['Small edits by a person', 'किसी व्यक्ति के छोटे बदलाव'],
  screenCapture: ['Screenshot', 'स्क्रीनशॉट'],
}

export const originName = (origin: string, L: Say) => say(own(ORIGINS, origin), origin, L)

const ACTIONS: Record<string, Pair> = {
  'c2pa.created': ['created', 'बनाई गई'],
  'c2pa.opened': ['opened', 'खोली गई'],
  'c2pa.placed': ['picture added', 'तस्वीर जोड़ी गई'],
  'c2pa.edited': ['edited', 'बदली गई'],
  'c2pa.cropped': ['cropped', 'काटी गई'],
  'c2pa.resized': ['resized', 'आकार बदला गया'],
  'c2pa.converted': ['converted', 'फ़ॉर्मैट बदला गया'],
  'c2pa.transcoded': ['converted', 'फ़ॉर्मैट बदला गया'],
  'c2pa.repackaged': ['repackaged', 'दोबारा पैक की गई'],
  'c2pa.published': ['published', 'प्रकाशित की गई'],
  'c2pa.color_adjustments': ['colours changed', 'रंग बदले गए'],
  'c2pa.filtered': ['filter added', 'फ़िल्टर लगाया गया'],
  'c2pa.drawing': ['drawn on', 'ऊपर चित्र बनाया गया'],
  'c2pa.orientation': ['turned', 'घुमाई गई'],
}

/** Actions in plain words. The unknown ones, which are for programs, are left out. */
export const actionNames = (actions: string[], L: Say) => [
  ...new Set(actions.flatMap((action) => (own(ACTIONS, action) ? [L(...ACTIONS[action])] : []))),
]
