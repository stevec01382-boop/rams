// Imports the 2026 RA / COSHH / Method Statement library into a RAMS site's
// "rams-library" blob store, attaching each approved PDF as the entry's
// source document.
//
// - Entries are matched by ref. An existing entry with the same ref is
//   replaced with the 2026 content; new refs are added.
// - COSHH assessments that are not yet signed off are imported ARCHIVED, so
//   they can't be picked in a RAMS until an admin restores them.
// - Existing entries that are NOT in the 2026 set are listed and left alone,
//   unless you pass --archive-old (they are archived, never deleted, so any
//   draft or template that uses them still works).
// - Before writing, the current lists are saved to a local backup file.
//
// Usage (PowerShell, from C:\dev\hutchi-rams-UAT):
//   $env:SITE_ID       = "<project ID to import into>"
//   $env:NETLIFY_TOKEN = "<personal access token>"
//   node scripts/import-library-2026.mjs                       # dry run
//   node scripts/import-library-2026.mjs --apply               # import
//   node scripts/import-library-2026.mjs --apply --archive-old # import + archive superseded entries

import { getStore } from '@netlify/blobs'
import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const DATA_DIR = path.join(HERE, 'library-import-2026')
const STORE_NAME = 'rams-library'
const KEYS = { ra: 'library-risk-assessments', coshh: 'library-coshh', ms: 'library-method-statements' }
const LABELS = { ra: 'Risk Assessments', coshh: 'COSHH sheets', ms: 'Method Statements' }
const NAME_FIELD = { ra: 'title', coshh: 'product', ms: 'activity' }

const { SITE_ID, NETLIFY_TOKEN } = process.env
const APPLY = process.argv.includes('--apply')
const ARCHIVE_OLD = process.argv.includes('--archive-old')

function fail(msg) {
  console.error(`\nERROR: ${msg}\n`)
  process.exit(1)
}

if (!SITE_ID || !NETLIFY_TOKEN) fail('Set SITE_ID and NETLIFY_TOKEN before running.')

const store = getStore({ name: STORE_NAME, siteID: SITE_ID, token: NETLIFY_TOKEN })

function safeName(filename) {
  return String(filename || 'file').replace(/[^a-zA-Z0-9._-]/g, '_')
}

async function readList(kind) {
  const value = await store.get(KEYS[kind], { type: 'json' })
  if (value === null || value === undefined) return []
  if (!Array.isArray(value)) fail(`${KEYS[kind]} on this site is not a list. Stopping rather than overwriting it.`)
  return value
}

async function main() {
  const incoming = JSON.parse(await readFile(path.join(DATA_DIR, 'library-2026.json'), 'utf8'))

  console.log(`Mode: ${APPLY ? 'APPLY' : 'DRY RUN (no changes)'}${ARCHIVE_OLD ? ' + archive old entries' : ''}`)
  console.log(`Site: ${SITE_ID}\n`)

  const current = {}
  const plans = {}
  for (const kind of Object.keys(KEYS)) {
    current[kind] = await readList(kind)
    const existingRefs = new Map(current[kind].map((e) => [e.ref, e]))
    const newRefs = new Set(incoming[kind].map((e) => e.ref))
    plans[kind] = {
      replace: incoming[kind].filter((e) => existingRefs.has(e.ref)),
      add: incoming[kind].filter((e) => !existingRefs.has(e.ref)),
      leftover: current[kind].filter((e) => !newRefs.has(e.ref)),
    }
    const p = plans[kind]
    const draft = incoming[kind].filter((e) => e.archived)
    console.log(`${LABELS[kind]}: ${current[kind].length} on site now, ${incoming[kind].length} in 2026 set`)
    console.log(`  replace (same ref): ${p.replace.map((e) => e.ref).join(', ') || 'none'}`)
    console.log(`  add (new ref):      ${p.add.map((e) => e.ref).join(', ') || 'none'}`)
    if (draft.length) console.log(`  imported ARCHIVED (not signed off): ${draft.map((e) => e.ref).join(', ')}`)
    if (p.leftover.length) {
      console.log(`  not in 2026 set (${ARCHIVE_OLD ? 'will be ARCHIVED' : 'left as they are'}):`)
      for (const e of p.leftover) console.log(`    ${e.ref} - ${e[NAME_FIELD[kind]] || ''}${e.archived ? ' (already archived)' : ''}`)
    }
    console.log('')
  }

  // Check every PDF is present before touching anything.
  for (const kind of Object.keys(KEYS)) {
    for (const e of incoming[kind]) {
      await readFile(path.join(DATA_DIR, 'pdfs', e._pdf)).catch(() => fail(`Missing PDF: ${e._pdf}`))
    }
  }
  console.log('All 69 PDFs found.')

  if (!APPLY) {
    console.log('\nDry run complete. Re-run with --apply to import.')
    return
  }

  const backupFile = path.join(HERE, `library-backup-${SITE_ID.slice(0, 8)}-${Date.now()}.json`)
  await writeFile(backupFile, JSON.stringify(current, null, 1))
  console.log(`\nBackup of current lists saved to ${backupFile}`)

  const now = new Date().toISOString()
  const importedBy = { name: 'Library import 2026', email: '' }

  for (const kind of Object.keys(KEYS)) {
    console.log(`\nImporting ${LABELS[kind]}...`)
    const result = []
    for (const e of incoming[kind]) {
      const { _pdf, ...entry } = e
      const buffer = await readFile(path.join(DATA_DIR, 'pdfs', _pdf))
      const key = `library-file-${kind}-${entry.ref}-${Date.now()}-${safeName(_pdf)}`
      await store.set(key, buffer, { metadata: { contentType: 'application/pdf' } })
      result.push({
        ...entry,
        sourceFile: { key, filename: _pdf, contentType: 'application/pdf', uploadedAt: now },
        updatedAt: now,
        updatedBy: importedBy,
      })
      console.log(`  ${entry.ref}${entry.archived ? ' (archived)' : ''}`)
    }
    for (const old of plans[kind].leftover) {
      result.push(ARCHIVE_OLD ? { ...old, archived: true } : old)
    }
    await store.setJSON(KEYS[kind], result)
  }

  const history = (await store.get('library-history', { type: 'json' })) || []
  const summaries = Object.keys(KEYS).map((kind) => ({
    kind,
    ref: '2026 import',
    action: 'import',
    changedBy: importedBy.name,
    changedByEmail: '',
    summary: `Imported 2026 ${LABELS[kind]}: ${plans[kind].replace.length} replaced, ${plans[kind].add.length} added${ARCHIVE_OLD && plans[kind].leftover.length ? `, ${plans[kind].leftover.length} older entries archived` : ''} (with source PDFs)`,
    at: now,
  }))
  await store.setJSON('library-history', [...summaries, ...history].slice(0, 500))

  console.log('\nVerifying...')
  for (const kind of Object.keys(KEYS)) {
    const list = await readList(kind)
    const missing = incoming[kind].filter((e) => !list.find((x) => x.ref === e.ref && x.sourceFile?.key))
    if (missing.length) fail(`${LABELS[kind]} missing after import: ${missing.map((e) => e.ref).join(', ')}`)
    const live = list.filter((x) => !x.archived).length
    console.log(`  ${LABELS[kind]}: ${list.length} entries (${live} live, ${list.length - live} archived)`)
  }
  console.log('\nDone.')
}

main().catch((err) => fail(err.message || String(err)))
