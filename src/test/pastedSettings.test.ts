import { describe, expect, it } from 'vitest'
import { convertConfig, detectFormat } from '../lib/config'
import { fileFromPaste, recognise } from '../lib/pasteKind'

/** What the settings converter makes of a paste sent from Home. */
function arrives(text: string) {
  const file = fileFromPaste(recognise(text)!)!
  return { name: file.name, format: detectFormat(text, file.name) }
}

describe('settings pasted on Home', () => {
  it.each(['[server]\nport = 80\nhost = "x"', 'a = 1\nb = "two"', '# notes\ntitle = "x"\n\n[owner]\nname = "Asha"'])(
    'reads TOML as TOML: %j',
    (text) => {
      const { name, format } = arrives(text)
      expect(name).toBe('pasted.toml')
      expect(format).toBe('toml')
      expect(convertConfig(text, format, 'json').error).toBeNull()
    },
  )

  it('reads YAML as YAML', () => {
    expect(arrives('name: app\nports:\n  - 80')).toEqual({ name: 'pasted.yaml', format: 'yaml' })
    expect(arrives('url: https://a.test/?b=1\nmode: x=y')).toEqual({ name: 'pasted.yaml', format: 'yaml' })
  })
})
