import { PDFDocument } from '@cantoo/pdf-lib'
import { describe, expect, it } from 'vitest'
import { inspectPdfBytes } from '../lib/pdfInspect'
import { ALL_ALLOWED, protectPdf, restrictPdf } from '../lib/pdfLock'

async function plain(): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  doc.addPage([300, 300]).drawText('Secret words')
  doc.setTitle('Yearly plan')
  await doc.attach(new TextEncoder().encode('one hundred'), 'salaries.txt')
  return doc.save()
}

describe('inspecting a PDF with a password', () => {
  it('reads names and attached files once the password is there', async () => {
    const locked = await protectPdf(await plain(), { userPassword: 'open me', permissions: ALL_ALLOWED })
    expect(await inspectPdfBytes(locked, 'wrong')).toMatchObject({ scrambled: true, encryption: { encrypted: true } })
    const report = await inspectPdfBytes(locked, 'open me')
    expect(report).toMatchObject({
      scrambled: false,
      encryption: { encrypted: true },
      info: { Title: 'Yearly plan' },
      attachments: [{ name: 'salaries.txt' }],
    })
    expect(new TextDecoder().decode(report.attachments[0].data!)).toBe('one hundred')
    expect(report.notes.join()).not.toContain('scrambled')
  })

  it('needs no password for a file that only forbids changes', async () => {
    const limited = await restrictPdf(await plain(), 'owner', { ...ALL_ALLOWED, modify: false })
    expect(await inspectPdfBytes(limited)).toMatchObject({ scrambled: false, info: { Title: 'Yearly plan' } })
  })
})
