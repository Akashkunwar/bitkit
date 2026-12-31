import { describe, expect, it } from 'vitest'
import { showCell } from '../lib/cellFormat'
import type { TableBlock } from '../lib/docBlocks'
import { readOds } from '../lib/odf'
import { fileToBlocks, numberColumns } from '../lib/office'
import { readXlsxWorkbook } from '../lib/xlsx'
import { zipStore } from '../lib/zip'

const text = (value: string) => new TextEncoder().encode(value)
const pack = (files: Record<string, string>) =>
  zipStore(Object.entries(files).map(([name, data]) => ({ name, data: text(data) })))
const NS =
  'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'

const FORMATS = ['General', 'dd\\-mmm\\-yyyy', '[$₹-4009]\\ #,##0.00', '0.0%', '#,##0;[Red]\\(#,##0\\)', 'h:mm AM/PM']

function workbook(rows: string, more = ''): Uint8Array {
  const custom = FORMATS.map(
    (code, i) => `<numFmt numFmtId="${164 + i}" formatCode="${code.replaceAll('"', '&quot;')}"/>`,
  )
  return pack({
    'xl/workbook.xml': `<workbook ${NS}><sheets><sheet name="Sales" sheetId="1" r:id="rId1"/><sheet name="Secret" sheetId="2" state="hidden" r:id="rId2"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels':
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="x/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="x/worksheet" Target="worksheets/sheet2.xml"/></Relationships>',
    'xl/styles.xml': `<styleSheet ${NS}><numFmts>${custom.join('')}</numFmts><cellXfs>${FORMATS.map((_, i) => `<xf numFmtId="${164 + i}"/>`).join('')}</cellXfs></styleSheet>`,
    'xl/worksheets/sheet1.xml': `<worksheet ${NS}>${more}<sheetData>${rows}</sheetData></worksheet>`,
    'xl/worksheets/sheet2.xml': `<worksheet ${NS}><sheetData><row r="1"><c r="A1"><v>42</v></c></row></sheetData></worksheet>`,
  })
}
const asFile = (name: string, bytes: Uint8Array) =>
  ({ name, type: '', size: bytes.length, arrayBuffer: async () => bytes.slice().buffer }) as unknown as File

const ROWS =
  '<row r="1"><c r="A1" t="inlineStr"><is><t>Day</t></is></c><c r="B1" t="inlineStr"><is><t>Paid</t></is></c><c r="C1" t="inlineStr"><is><t>Share</t></is></c><c r="D1" t="inlineStr"><is><t>Open</t></is></c></row>' +
  '<row r="2"><c r="A2" s="1"><v>45292</v></c><c r="B2" s="2"><v>1234.5</v></c><c r="C2" s="3"><v>0.125</v></c><c r="D2" t="b"><v>1</v></c></row>' +
  '<row r="3" hidden="1"><c r="A3" s="1"><v>45293</v></c><c r="B3" s="4"><v>-1500</v></c><c r="C3" s="5"><v>0.75</v></c><c r="D3" t="b"><v>0</v></c></row>'

describe('sums without a saved answer', () => {
  it('says how many cells are empty for want of one', async () => {
    const rows =
      '<row r="1"><c r="A1" t="inlineStr"><is><t>Sum</t></is></c><c r="B1"><f>1+1</f><v></v></c><c r="C1"><f>2+2</f></c><c r="D1"><f>3</f><v>3</v></c><c r="E1" t="str"><f>""</f><v></v></c></row>'
    const read = await fileToBlocks(asFile('made.xlsx', workbook(rows)))
    expect(read.lost.formulas).toBe(2)
    const whole = await fileToBlocks(asFile('made.xlsx', workbook(ROWS)))
    expect(whole.lost.formulas).toBeUndefined()
  })
})

describe('Excel values as Excel shows them', () => {
  it('formats dates, money, percent, brackets, times and yes or no', async () => {
    const [sheet] = await readXlsxWorkbook(workbook(ROWS))
    expect(sheet.shown[1]).toEqual(['01-Jan-2024', '₹ 1,234.50', '12.5%', 'TRUE'])
    expect(sheet.shown[2]).toEqual(['02-Jan-2024', '(1,500)', '6:00 PM', 'FALSE'])
  })

  it('leaves out hidden sheets and rows, and says so', async () => {
    const { blocks, lost } = await fileToBlocks(asFile('a.xlsx', workbook(ROWS)))
    const tables = blocks.filter((block): block is TableBlock => block.kind === 'table')
    expect(tables).toHaveLength(1)
    expect(tables[0].rows).toEqual([
      ['Day', 'Paid', 'Share', 'Open'],
      ['01-Jan-2024', '₹ 1,234.50', '12.5%', 'TRUE'],
    ])
    expect(tables[0].right).toEqual([false, true, true, false])
    expect(lost).toEqual({ hiddenSheets: 1, hiddenCells: 1 })
  })

  it('shows common codes', () => {
    const show = (value: number, code: string) => showCell(value, code, {})
    expect(show(1234567.891, '#,##0.00')).toBe('1,234,567.89')
    expect(show(0.5, '# ?/?').trim()).toBe('1/2')
    expect(show(1.5, '[h]:mm')).toBe('36:00')
    expect(show(-5, '0;"minus "0')).toBe('minus 5')
    expect(show(12345, '0.00E+00')).toBe('1.23E+04')
  })
})

describe('number columns', () => {
  it('finds them by what is below the names', () => {
    const rows = [
      ['A', 'B', 'C', 'D'],
      ['1,200.50', 'x1', '-', '(₹ 45)'],
      ['30%', '2', '7 days', '$1.20'],
    ]
    expect(numberColumns(rows)).toEqual([true, false, false, true])
  })
})

const ODF =
  'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"'

describe('OpenDocument spreadsheets', () => {
  it('reads what is shown, repeats cells and stops at the endless empty ones', async () => {
    const cell = (shown: string, more = '') => `<table:table-cell ${more}><text:p>${shown}</text:p></table:table-cell>`
    const { sheets, lost } = await readOds(
      pack({
        'content.xml': `<office:document-content ${ODF}><office:automatic-styles><style:style style:name="ta2" style:family="table"><style:table-properties table:display="false"/></style:style></office:automatic-styles><office:body><office:spreadsheet>
          <table:table table:name="One"><table:table-column/>
            <table:table-row>${cell('Day')}${cell('Sum')}<table:table-cell table:number-columns-repeated="16382"/></table:table-row>
            <table:table-row table:number-rows-repeated="2">${cell('01/02/24', 'office:value-type="date" office:date-value="2024-02-01"')}${cell('₹1,200.00', 'office:value="1200"')}</table:table-row>
            <table:table-row table:number-rows-repeated="1048573"><table:table-cell table:number-columns-repeated="16384"/></table:table-row>
          </table:table>
          <table:table table:name="Two" table:style-name="ta2"><table:table-row>${cell('no')}</table:table-row></table:table>
        </office:spreadsheet></office:body></office:document-content>`,
      }),
    )
    expect(sheets).toEqual([
      {
        name: 'One',
        shown: [
          ['Day', 'Sum'],
          ['01/02/24', '₹1,200.00'],
          ['01/02/24', '₹1,200.00'],
        ],
      },
    ])
    expect(lost.hiddenSheets).toBe(1)
  })
})
