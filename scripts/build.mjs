import { build } from 'esbuild'
import { createHash } from 'node:crypto'
import { mkdir, copyFile, rm, readdir, readFile, writeFile } from 'node:fs/promises'
for (const mode of ['preview', 'release']) {
  const out = 'dist/' + mode
  await rm(out, { recursive: true, force: true })
  await mkdir(out, { recursive: true })
  const copy = (from, name) => copyFile(from, out + '/' + name)
  for (const name of ['index.html', 'style.css', 'surge.svg', 'help.html'])
    await copy('ui/' + name, name)
  for (const family of ['instrument-sans', 'inter-tight']) {
    const base = 'node_modules/@fontsource-variable/' + family
    await copy(base + '/files/' + family + '-latin-wght-normal.woff2', family + '.woff2')
    await copy(base + '/LICENSE', family + '-licence.txt')
  }
  await copy('node_modules/@material/web/LICENSE', 'material-licence.txt')
  await copy('node_modules/lit/LICENSE', 'lit-licence.txt')
  await copy('node_modules/lucide/LICENSE', 'lucide-licence.txt')
  // Keep browser-only fixtures, the role picker and clock out of the hosted bundle.
  await build({
    entryPoints: ['ui/index.js'],
    bundle: true,
    minify: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    outfile: out + '/app.js',
    define: { __PREVIEW__: String(mode === 'preview') },
    alias: { 'hub-adapter': './ui/' + mode + '.js' },
    legalComments: 'eof',
  })
}

// Use the same build identifier on Windows and Linux, even with a CRLF checkout.
const inputs = ['package.json', 'package-lock.json', 'scripts/build.mjs']
for (const dir of ['src', 'ui'])
  for (const file of await readdir(dir)) inputs.push(dir + '/' + file)
const hash = createHash('sha256')
for (const filename of inputs.sort()) {
  hash.update(filename + '\0')
  hash.update((await readFile(filename, 'utf8')).replaceAll('\r\n', '\n'))
  hash.update('\0')
}
const buildId = hash.digest('hex').slice(0, 16)
for (const mode of ['preview', 'release'])
  await writeFile('dist/' + mode + '/build.txt', buildId + '\n')
console.log('Application build', buildId)
