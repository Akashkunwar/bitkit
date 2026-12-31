import { describe, expect, it } from 'vitest'
import { readTar, tarPack } from '../lib/tar'

const entry = (name: string, text: string) => ({ name, data: new TextEncoder().encode(text) })
const packed = tarPack([entry('one.txt', 'first'), entry('two.txt', 'second')], 0)

describe('a tar that stops early', () => {
  it('is not opened as if the missing files had never been there', () => {
    // One file is 1024 bytes: its header, and its content filled up to 512.
    expect(() => readTar(packed.slice(0, 1024 + 200))).toThrow(/cut short/)
    expect(() => readTar(packed.slice(0, 1024 + 512))).toThrow(/cut short/)
    const long = tarPack([entry('one.txt', 'first'), entry(`${'x'.repeat(130)}.txt`, 'second')], 0)
    expect(() => readTar(long.slice(0, 2048))).toThrow(/cut short/)
  })

  it('opens without the zeros at the end, and with anything behind them', () => {
    expect(readTar(packed.slice(0, 2048)).files).toHaveLength(2)
    expect(readTar(new Uint8Array([...packed.slice(0, 2560), 7, 7, 7])).files).toHaveLength(2)
  })
})
