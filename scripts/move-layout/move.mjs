/**
 * One-shot move of src/ to the layout of PLAN.md Phase 21, driven by
 * map.json (old → new path, relative to src/). Test files follow their
 * module. Imports in src/ are rewritten to the project convention: same
 * folder relative (`./x`), anything else through the tsconfig paths
 * (`core/model/parser`, `app/vault/target`, `main`). Specs under test/ keep
 * relative paths into src/. Files are moved with a plain rename, so nothing
 * is staged. Run from the repository root: `node scripts/move-layout/move.mjs`
 * (`--dry-run` prints the plan without touching anything).
 */
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'

const DRY = process.argv.includes('--dry-run')
const SRC = 'src'
const ALIASES = ['core/', 'app/', 'types/', 'test/', 'commands/', 'ui/', 'components/', 'views/']
const SOURCE_FILE = /\.(ts|svelte)$/

function walk(dir) {
	return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const full = path.join(dir, entry.name)
		return entry.isDirectory() ? walk(full) : [full]
	})
}

const map = JSON.parse(fs.readFileSync(new URL('./map.json', import.meta.url), 'utf8'))

/** Repository-relative old path → new path, for every file under src/. */
const moves = new Map()
for (const file of walk(SRC)) moves.set(file, file)
for (const [from, to] of Object.entries(map)) {
	const source = path.join(SRC, from)
	if (!moves.has(source)) throw new Error(`map.json names a missing file: ${from}`)
	moves.set(source, path.join(SRC, to))
	const test = source.replace(/\.ts$/, '.test.ts')
	if (test !== source && moves.has(test)) {
		moves.set(test, path.join(SRC, to.replace(/\.ts$/, '.test.ts')))
	}
}
const targets = new Map()
for (const [from, to] of moves) {
	if (targets.has(to)) throw new Error(`${from} and ${targets.get(to)} both move to ${to}`)
	targets.set(to, from)
}

/** The old file a specifier points at and the suffix the specifier left out. */
function resolveOld(importer, spec) {
	let base
	if (spec.startsWith('.')) {
		base = path.join(path.dirname(importer), spec)
		// Specs' own helpers under test/ do not move.
		if (!base.startsWith(SRC + path.sep)) return null
	} else if (spec === 'main') base = path.join(SRC, 'main')
	else if (ALIASES.some((alias) => spec.startsWith(alias))) base = path.join(SRC, spec)
	else return null
	for (const suffix of ['', '.ts', '.d.ts', '/index.ts']) {
		if (moves.has(base + suffix)) return { file: base + suffix, suffix }
	}
	throw new Error(`${importer}: cannot resolve '${spec}'`)
}

function newSpecifier(importerNew, targetNew, suffix, relativeOnly) {
	const target = suffix ? targetNew.slice(0, -suffix.length) : targetNew
	const fromDir = path.dirname(importerNew)
	if (relativeOnly || path.dirname(targetNew) === fromDir) {
		const relative = path.relative(fromDir, target)
		return relative.startsWith('.') ? relative : `./${relative}`
	}
	return path.relative(SRC, target)
}

const IMPORT = /(\bfrom\s+|\bimport\s+)(['"])([^'"\n]+)\2/g

function rewrite(file, fileNew, relativeOnly) {
	const text = fs.readFileSync(file, 'utf8')
	let changed = 0
	const next = text.replace(IMPORT, (whole, lead, quote, spec) => {
		const old = resolveOld(file, spec)
		if (!old) return whole
		const updated = newSpecifier(fileNew, moves.get(old.file), old.suffix, relativeOnly)
		if (updated === spec) return whole
		changed++
		return `${lead}${quote}${updated}${quote}`
	})
	return { text: next, changed }
}

const outputs = []
for (const [from, to] of moves) {
	if (!SOURCE_FILE.test(from)) continue
	outputs.push({ from, to, ...rewrite(from, to, false) })
}
for (const spec of walk('test/specs').filter((file) => SOURCE_FILE.test(file))) {
	outputs.push({ from: spec, to: spec, ...rewrite(spec, spec, true) })
}

const moved = [...moves].filter(([from, to]) => from !== to)
const imports = outputs.reduce((sum, output) => sum + output.changed, 0)
console.log(`${moved.length} files move, ${imports} imports rewritten in ${outputs.filter((o) => o.changed).length} files`)
if (DRY) {
	for (const [from, to] of moved) console.log(`  ${from} → ${to}`)
	process.exit(0)
}

for (const [from, to] of moved) {
	fs.mkdirSync(path.dirname(to), { recursive: true })
	fs.renameSync(from, to)
}
for (const output of outputs) {
	if (output.changed) fs.writeFileSync(output.to, output.text)
}
for (const dir of ['commands', 'ui', 'components', 'views'].map((d) => path.join(SRC, d))) {
	const left = fs.existsSync(dir) ? walk(dir).filter((f) => !f.endsWith('.DS_Store')) : []
	if (left.length) console.log(`left in ${dir}: ${left.join(', ')}`)
	else fs.rmSync(dir, { recursive: true, force: true })
}
