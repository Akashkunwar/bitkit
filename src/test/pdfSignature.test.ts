import { PDFDocument, StandardFonts } from '@cantoo/pdf-lib'
import { beforeAll, describe, expect, it } from 'vitest'
import { openKeyFile, type SigningKey } from '../lib/certs/keyFile'
import { makeEnvelope } from '../lib/certs/cms'
import { ALL_ALLOWED, protectPdf } from '../lib/pdfLock'
import { lookBeforeSigning, signPdf, type SignWhere } from '../lib/pdfSign'
import { checkSignatures } from '../lib/pdfVerify'

/** One made-up certificate for these tests, locked with "secret" in the old way (3DES and RC2) and the new one (AES). */
const OLD_FILE =
  'MIIDggIBAzCCA0AGCSqGSIb3DQEHAaCCAzEEggMtMIIDKTCCAh8GCSqGSIb3DQEHBqCCAhAwggIMAgEAMIICBQYJKoZIhvcNAQcBMBwGCiqGSI' +
  'b3DQEMAQYwDgQI2X/ebIQV9pcCAggAgIIB2Jxzb0FCTLU6LNqRU/jhRppFLmz+i5dAcVyLosCBimHN6cxBS6A/ltvy7L5+U9mOYfGjP+1V5/vI' +
  'LLJue3sEDYlpLWkbfZ4eA6aur04tr53ILy1x/1SkGcuJm29JR5XkGOMSRJNljEDccCM7+C6oYcneuCTk5ILLI83TrEGR/hCw17i/5cyW97+HYq' +
  'magh9bdN9IxsLAnr6deFYCNG2NsaLUh/LS4pIO/gThgnDN4d3xALak2FRp85Qq5PlN6sKjGG2Ge6ZhEIqEa3Jq9k0zOPp9nd+H6pFVomGnOpJb' +
  'ltyBFyiqwu3U4fCn4LOqrSVC4JboIZtSGnNRmHoJfZLzitpjr5ZvlurAj2QgO7eCpX52wQX/z4aF29raVjQPCiZkqtBLu03uD+74CiN9SgXLFf' +
  'woAor66mr6pvWadNEzwGiHbkqsZOKrb898lEHu5bEio7AWoGvKRt1md1EumI9lk/uJYCMVUKRHennbt4xFOo6i4WKJChAt2NZ67K3k4wWwGG1J' +
  'JJ469N788ut/8hvApt34UWFcOJqB7xa/oYdhZdecOSIlNJT0yDRp6xfyiDO+ymS+C1ev+BLVIvRANtbAR8yBvklgZ1/SrwyaOxfw+PVajL30zs' +
  'WGSyYwggECBgkqhkiG9w0BBwGggfQEgfEwge4wgesGCyqGSIb3DQEMCgECoIG0MIGxMBwGCiqGSIb3DQEMAQMwDgQIxOQ5KYAkZ/kCAggABIGQ' +
  '2NRBIBU4Ec9hS2q78yi8bUNwsg5EBTyPNaGUGvN9qJO4JwrjaEKidVX/2iF50ISOcXvwxmtXr0dK7dqX4s51lS+fx1KJwcgBl49y3d2OktWo4p' +
  'UucfPw8e7u1fU+EgrcZWG9Hud8p6vDiVh+y4MVTjUUsejZWwGX1eW0Ub9HgAPYYabKahejukTearzk/DeGMSUwIwYJKoZIhvcNAQkVMRYEFIk6' +
  'f8iOfkz9TvPU5Ww+HAn5teVDMDkwITAJBgUrDgMCGgUABBQLHBUm2vljVFx+lFKclOs68SRsRgQQ4n2edqlVXFIVM1REsNWJ/gICCAA='
const NEW_FILE =
  'MIIEJAIBAzCCA9IGCSqGSIb3DQEHAaCCA8MEggO/MIIDuzCCAmoGCSqGSIb3DQEHBqCCAlswggJXAgEAMIICUAYJKoZIhvcNAQcBMF8GCSqGSI' +
  'b3DQEFDTBSMDEGCSqGSIb3DQEFDDAkBBBHyCuo7Hai4scA0KRCRCWqAgIIADAMBggqhkiG9w0CCQUAMB0GCWCGSAFlAwQBKgQQu9UBbtMq8Rcx' +
  'ymo469DSXYCCAeBRwFwaSHqNPntWvJk+aZ2seQKYrmf9afAaixgVN9sk6c6IEQVJKxhpm6IeHpxPQlQV7DBdvx9sU/kRk4ZgozrKMpC7BVdD++' +
  '+2cIWxXwf471k8rFk7B6hMy3IT+Mz0bzYeYACXz/d1cWmvO76HVurFdyV709SxEE/0JpGwVMhkx/KFMSRmJ2/C+fyuJAj9pUxPIVzTFzxIOly9' +
  'vLQmOytrpqwtJRozDioBVovPTFzovtgKnkw4WpHEO7VhsASDcBtYFDvzGUbG+zPBuRgHF+GLLkzXCaA/C5bVpu660lJqhrb9Qcd27S7gCvXlGk' +
  'IlQBKs6m9AlM+P7OAhcz0/luKVQY/eLQKbDgJ2DS4ccQIZAtYTbXik5v6BbvlvVhRIjSKIsUTgOeOixulyJ/BNaKFBAUo/WPW+9yTfregDZtxo' +
  '9HlGQfuPmeq5SCFMfO5jYxWYuaddGOI8+WfyjwYDB60eyAmMX3C7tVo+h7MCiCL+jDFiGSKEzj0meUIujnf0o/fIjlkbr/v4gC5DQ3ALm9/tZ/' +
  'QcMxkSITmdUfsl8wahYavbFChWp8DsKQ4QOxtALW01e144CeOxHWGyCC/EDdFwHdW8QRi8VBKOLZjCrpgPScXYoqLW3hJbyWOLOzNGzHAwggFJ' +
  'BgkqhkiG9w0BBwGgggE6BIIBNjCCATIwggEuBgsqhkiG9w0BDAoBAqCB9zCB9DBfBgkqhkiG9w0BBQ0wUjAxBgkqhkiG9w0BBQwwJAQQx3NT12' +
  'x0TRqlM2QHUAz6agICCAAwDAYIKoZIhvcNAgkFADAdBglghkgBZQMEASoEEEqqQicU2jbNRDfL3nADULIEgZCIg0FQhfPKprxgwJANe0ohMDHW' +
  'sJRztzaNV9WJa2YiFspFmbncDWoUC4EDmtSShEPLJo450+lAuCCVOqcyCAubS3W5BI23GCiML68xjuNdQjNxWJkQLv+GP09w19Bf/p1GQ9BQXs' +
  'NCiHBYVK3DXn2Qw5G1GvVXHIvXxx0awDX3s3gddq64uihGGCwCyl9lbKwxJTAjBgkqhkiG9w0BCRUxFgQUiTp/yI5+TP1O89TlbD4cCfm15UMw' +
  'STAxMA0GCWCGSAFlAwQCAQUABCA8cR9iM/rkLQSnEdNkc+y0Ra/RIzfUDW8EUhGGdIVmxgQQr3ir4PYm+Wpm39h6MQtInAICCAA='

const bytesOf = (text: string) => Uint8Array.from(atob(text), (sign) => sign.charCodeAt(0))
const words = { signedBy: 'Digitally signed by', date: 'Date', reason: 'Reason', place: 'Place' }
const now = new Date('2027-01-15T10:00:00Z')
let key: SigningKey

const sign = (bytes: Uint8Array, where: SignWhere = { kind: 'hidden' }) =>
  signPdf(bytes, { key, where, words, now, reason: 'मंज़ूर है' })
const box: SignWhere = { kind: 'box', page: 0, x: 0.1, y: 0.7, w: 0.5, h: 0.15 }

async function letter(useObjectStreams = true): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  doc.addPage([400, 300]).drawText('Agreement', { x: 30, y: 250, font: await doc.embedFont(StandardFonts.Helvetica) })
  doc.addPage([400, 300])
  return doc.save({ useObjectStreams })
}

beforeAll(async () => {
  key = await openKeyFile(bytesOf(NEW_FILE), 'secret')
})

describe('certificate files', () => {
  it('opens old and new ones', async () => {
    for (const file of [OLD_FILE, NEW_FILE]) {
      const opened = await openKeyFile(bytesOf(file), 'secret')
      expect(opened.kind).toBe('EC')
      expect(opened.certificate).toMatchObject({ owner: { name: 'Test Signer', country: 'IN' }, selfSigned: true })
      expect(opened.key.extractable).toBe(false)
      await expect(openKeyFile(bytesOf(file), 'Secret')).rejects.toMatchObject({ kind: 'password' })
    }
    await expect(openKeyFile(new Uint8Array([1, 2, 3]), '')).rejects.toMatchObject({ kind: 'not-a-key-file' })
  })
})

describe('signing a PDF', () => {
  it.each([true, false])('leaves every byte that was there alone (packed: %s)', async (packed) => {
    const before = await letter(packed)
    const signed = await sign(before, box)
    expect(signed.subarray(0, before.length)).toEqual(before)
    const [result] = await checkSignatures(signed)
    expect(result).toMatchObject({
      state: 'intact',
      signer: { owner: { name: 'Test Signer' } },
      time: now,
      reason: 'मंज़ूर है',
      page: 1,
      hash: 'SHA-256',
      outOfDate: false,
      later: { kind: 'none' },
    })
    const doc = await PDFDocument.load(signed)
    expect(doc.getPageCount()).toBe(2)
  })

  it('lets several people sign one after the other', async () => {
    const both = await sign(await sign(await letter(), box))
    const results = await checkSignatures(both)
    expect(results.map(({ name, state, later, page }) => [name, state, later.kind, page])).toEqual([
      ['Signature1', 'intact', 'harmless', 1],
      ['Signature2', 'intact', 'none', null],
    ])
    expect(await lookBeforeSigning(both)).toEqual({ pages: 2, signed: 2, closed: false, fields: [] })
  })

  it('notices one changed byte', async () => {
    const signed = await sign(await letter())
    signed[60] ^= 1
    expect((await checkSignatures(signed))[0].state).toBe('broken')
  })

  it('tells what was changed behind the signature', async () => {
    const signed = await sign(await letter())
    const doc = await PDFDocument.load(signed, { forIncrementalUpdate: true, updateMetadata: false })
    doc.getPage(1).drawText('And pay twice as much.', { x: 30, y: 200 })
    const [result] = await checkSignatures(await doc.commit())
    expect(result).toMatchObject({ state: 'intact', later: { kind: 'changed', pages: [2] } })
  })

  it('refuses a signature that leaves room for hidden text', async () => {
    const signed = await sign(await letter())
    const text = Buffer.from(signed).toString('latin1')
    const range = /\/ByteRange \[0 (\d+) (\d+) (\d+)\]/.exec(text)!
    // One byte before the signature is no longer covered.
    const shorter = range[0].replace(range[1], String(Number(range[1]) - 1))
    const forged = Uint8Array.from(text.replace(range[0], shorter), (sign) => sign.charCodeAt(0))
    expect((await checkSignatures(forged))[0].state).toBe('broken')
  })

  it('fills an empty signature field that the file has', async () => {
    const doc = await PDFDocument.load(await letter(), { updateMetadata: false })
    const { context } = doc
    const page = doc.getPage(0)
    const { PDFString, PDFName } = await import('@cantoo/pdf-lib')
    const field = context.register(
      context.obj({
        Type: 'Annot',
        Subtype: 'Widget',
        FT: 'Sig',
        T: PDFString.of('Tenant'),
        Rect: [30, 30, 200, 90],
        P: page.ref,
      }),
    )
    page.node.addAnnot(field)
    doc.catalog.set(PDFName.of('AcroForm'), context.obj({ Fields: [field] }))
    const bytes = await doc.save()
    expect((await lookBeforeSigning(bytes)).fields).toEqual(['Tenant'])
    const signed = await sign(bytes, { kind: 'field', name: 'Tenant' })
    expect(await checkSignatures(signed)).toMatchObject([{ name: 'Tenant', state: 'intact', page: 1 }])
    expect((await lookBeforeSigning(signed)).fields).toEqual([])
  })

  it('checks a signed file that has a password, on its own bytes', async () => {
    const { PDFName, PDFString, PDFHexString } = await import('@cantoo/pdf-lib')
    const doc = await PDFDocument.load(await letter(), { updateMetadata: false })
    const { context } = doc
    const value = context.obj({ Type: 'Sig', Filter: 'Adobe.PPKLite', SubFilter: 'adbe.pkcs7.detached' })
    value.set(PDFName.of('ByteRange'), context.obj([1000001, 1000002, 1000003, 1000004]))
    value.set(PDFName.of('Contents'), PDFHexString.of('00'.repeat(4000)))
    const field = context.obj({ FT: 'Sig', T: PDFString.of('Owner'), V: context.register(value) })
    doc.catalog.set(PDFName.of('AcroForm'), context.obj({ Fields: [context.register(field)] }))
    const locked = await protectPdf(await doc.save({ useObjectStreams: false }), {
      userPassword: 'open me',
      permissions: ALL_ALLOWED,
    })

    // Signed after the password was set, as the signing programs do it.
    // Not TextDecoder('latin1'): that is windows-1252, which changes the bytes 80 to 9F, and this text becomes a file again.
    const text = Buffer.from(locked).toString('latin1')
    const [gap] = /<[0-9a-fA-F]{8000,}>/.exec(text)!
    const from = text.indexOf(gap)
    const to = from + gap.length
    const range = [0, from, to, locked.length - to].map((number) => String(number).padStart(7, '0'))
    const ready = text.replace(/1000001 1000002 1000003 1000004/, range.join(' '))
    const file = Uint8Array.from(ready, (sign) => sign.charCodeAt(0))
    const signed = new Uint8Array([...file.subarray(0, from), ...file.subarray(to)])
    const envelope = await makeEnvelope(signed, key, now)
    const digits = Array.from(envelope, (byte) => byte.toString(16).padStart(2, '0')).join('')
    file.set(new TextEncoder().encode(digits), from + 1)
    file.fill(48, from + 1 + digits.length, to - 1)

    expect(await checkSignatures(file, 'open me')).toMatchObject([
      { name: 'Owner', state: 'intact', later: { kind: 'none' } },
    ])
  })

  it('says nothing about files without a signature', async () => {
    expect(await checkSignatures(await letter())).toEqual([])
  })
})
