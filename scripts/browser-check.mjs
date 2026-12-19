import { chromium } from 'playwright-core'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import express from 'express'

// Use a fresh, local browser context. These checks must never change the
// shared demonstration directory or depend on the issuer being online.
const app = express()
app.use(express.static('dist/preview'))
const server = app.listen(0, '127.0.0.1')
await once(server, 'listening')
let browser
try {
  const release = await readFile('dist/release/app.js', 'utf8')
  assert.doesNotMatch(release, /surge\.local\.v2|Test accounts|Restore sample data|Maya Perera/)
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
  const p = await browser.newPage({
    viewport: { width: 1366, height: 880 },
    reducedMotion: 'reduce',
  })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.setDefaultTimeout(7000)
  await p.goto('http://127.0.0.1:' + server.address().port)
  await p.addScriptTag({ path: 'node_modules/axe-core/axe.min.js' })
  const click = (a) =>
    p
      .locator('[data-a="' + a + '"]')
      .first()
      .click()
  const dialog = p.locator('dialog[open]')
  const text = (value) => p.getByText(value, { exact: true }).first().waitFor()
  const visit = async (actor, title) => {
    await click('account')
    await click('switch')
    await click('identity:' + actor)
    await dialog.waitFor({ state: 'hidden' })
    await p.getByRole('heading', { name: title, exact: true }).waitFor()
  }
  const inspect = async (name) => {
    await p.evaluate(() => document.fonts.ready)
    const failures = await p.evaluate(async () => {
      const results = await window.axe.run({
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
      })
      return results.violations.map((v) => [v.id, v.nodes[0].target])
    })
    assert.deepEqual(failures, [], name + ' accessibility')
    assert.ok(
      await p.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          [...document.querySelectorAll('main,dialog[open]')].every(
            (el) => el.scrollWidth <= el.clientWidth + 1,
          ),
      ),
      name + ' fits viewport',
    )
    console.log('Passed:', name)
  }
  await text('Employee directory')
  await inspect('HR directory')
  await p.keyboard.press('/')
  assert.equal(await p.evaluate(() => document.activeElement.id), 'search')
  await p.keyboard.type('E104')
  assert.equal(await p.locator('[data-row]').count(), 1)
  await p.locator('[data-row] a').click()
  await text('Employee profile')
  await inspect('HR profile')
  await click('edit')
  await dialog.locator('[name="project"]').selectOption('Nova')
  await dialog.getByRole('button', { name: 'Preview access' }).click()
  await text('Review access')
  await inspect('Transfer preview')
  await click('close')
  await p.locator('#search').fill('')
  for (const width of [320, 390, 768]) {
    await p.setViewportSize({ width, height: 820 })
    await inspect('Directory at ' + width + ' pixels')
  }
  await click('new')
  await inspect('Register a hire')
  await p.keyboard.press('Escape')
  await p.setViewportSize({ width: 1366, height: 880 })
  await visit('it', 'Employee directory')
  await p.locator('.issue a').click()
  await text('3 of 4')
  await inspect('Event results')
  await dialog.getByRole('button', { name: 'Retry GitHub' }).click()
  await text('Retry failed. Check tool health.')
  await dialog.getByRole('button', { name: 'Restore GitHub' }).click()
  await text('GitHub is online')
  await dialog.getByRole('button', { name: 'Retry GitHub' }).click()
  await text('4 of 4')
  assert.equal(await dialog.locator('details').count(), 6)
  await click('close')
  await visit('E104', 'My tools')
  await inspect('Employee launchpad')
  await p.locator('.launch a').first().click()
  await text('Mailbox')
  await click('close')
  await visit('M4', 'My team')
  await text('You have no direct reports.')
  await inspect('Empty team')
  await visit('audit', 'Audit log')
  await inspect('Audit log')
  await click('past')
  await inspect('Historical access form')
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  server.close()
}
