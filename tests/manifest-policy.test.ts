import { assert, test } from 'orca/testing'
import { readFileSync } from 'node:fs'

type Manifest = {
  name: string
  description: string
  version: string
  contributes: {
    panels: { title: string }[]
    customEditors: { title: string }[]
  }
}

const manifest = JSON.parse(
  readFileSync(new URL('../orca-plugin.json', import.meta.url), 'utf8')
) as Manifest

// The plugin directory asked for distinct branding and an explicit unofficial
// disclaimer before it would list the plugin (issue #29). Keep both true.
test('the display name does not read as an official GitHub product', () => {
  assert.doesNotMatch(manifest.name, /^GitHub\b/i)
})

test('the name or description says the plugin is unofficial', () => {
  assert.match(`${manifest.name} ${manifest.description}`, /非官方|unofficial/i)
})

test('the panel and the editor show the same display name', () => {
  assert.equal(manifest.contributes.panels[0]?.title, manifest.contributes.customEditors[0]?.title)
  assert.ok(manifest.contributes.panels[0]?.title)
})

test('the manifest version is a release version', () => {
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/)
})
