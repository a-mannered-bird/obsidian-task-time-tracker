// Regenerates src/core/model/lucideData.ts: the icons the picker leaves
// out (icon-exclusions.mjs), and the tags and categories Lucide gives the
// others, for the icons of the newest Obsidian in .obsidian-cache (run
// `npm run test:e2e` once to download it). Obsidian still ships the names
// Lucide has since renamed; they take the data of the icon they became.
//
// Usage: npm run icons:metadata

import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { excludedIcons } from './icon-exclusions.mjs'

const CACHE = '.obsidian-cache/obsidian-app'
const OUTPUT = 'src/core/model/lucideData.ts'
const LUCIDE_API = 'https://lucide.dev/api'
// Lucide's own list of the names it renamed, as lucide-react ships it.
const ALIASES =
	'https://unpkg.com/lucide-react@latest/dist/esm/dynamicIconImports.mjs'

function newestAsar() {
	const version = (name) =>
		name
			.replace(/^obsidian-|\.asar$/g, '')
			.split('.')
			.map(Number)
	const asars = readdirSync(CACHE).filter((name) => name.endsWith('.asar'))
	if (!asars.length) {
		console.error(`No Obsidian in ${CACHE}: run npm run test:e2e once.`)
		process.exit(1)
	}
	asars.sort((a, b) => {
		const [x, y] = [version(a), version(b)]
		const at = x.findIndex((part, i) => part !== y[i])
		return at < 0 ? 0 : x[at] - y[at]
	})
	return asars[asars.length - 1]
}

/** A file of an asar archive: a pickled JSON header, then the files. */
function readFromAsar(file, wanted) {
	const archive = readFileSync(file)
	const headerSize = archive.readUInt32LE(4)
	const jsonSize = archive.readUInt32LE(12)
	const header = JSON.parse(archive.toString('utf8', 16, 16 + jsonSize))
	const entry = header.files[wanted]
	const start = 8 + headerSize + Number(entry.offset)
	return archive.toString('utf8', start, start + entry.size)
}

/**
 * The icons Obsidian draws: the keys of its table of Lucide path data,
 * quoted only when the minifier must (`"heart-pulse"`, but `heart`).
 */
function obsidianIcons(appJs) {
	const names = new Set()
	const keys = /[{,](?:"([a-z0-9-]+)"|([a-z][a-z0-9]*)):\[\[\d,"/g
	for (const [, quoted, bare] of appJs.matchAll(keys)) {
		names.add(quoted ?? bare)
	}
	return [...names].sort()
}

async function fetchText(url) {
	const response = await fetch(url)
	if (!response.ok) throw new Error(`${url}: ${response.status}`)
	return response.text()
}

const asar = newestAsar()
const icons = obsidianIcons(readFromAsar(path.join(CACHE, asar), 'app.js'))
const [tags, categories, aliasSource] = await Promise.all([
	fetchText(`${LUCIDE_API}/tags`).then(JSON.parse),
	fetchText(`${LUCIDE_API}/categories`).then(JSON.parse),
	fetchText(ALIASES),
])
const aliases = new Map(
	[
		...aliasSource.matchAll(
			/"([a-z0-9-]+)": \(\) => import\('\.\/icons\/([a-z0-9-]+)\.mjs'\)/g
		),
	].map(([, alias, name]) => [alias, name])
)

// Obsidian spells some names without a hyphen before a digit or a single
// letter (calendar-x2 for calendar-x-2); compared without hyphens, they match.
const squeeze = (name) => name.replace(/-/g, '')
const bySqueezed = new Map()
for (const name of Object.keys(tags)) bySqueezed.set(squeeze(name), name)
for (const [alias, name] of aliases) {
	if (!bySqueezed.has(squeeze(alias))) bySqueezed.set(squeeze(alias), name)
}
function lucideName(icon) {
	if (tags[icon]) return icon
	const renamed = aliases.get(icon)
	if (renamed && tags[renamed]) return renamed
	return bySqueezed.get(squeeze(icon)) ?? null
}

/** Tags the name already says are left out: the name is searched anyway. */
function tagsOf(name) {
	const words = new Set(name.split('-'))
	const spelled = name.replace(/-/g, ' ')
	return [...new Set(tags[name])].filter(
		(tag) => !words.has(tag) && tag !== spelled
	)
}

const named = []
const renamed = []
const unknown = []
for (const icon of icons) {
	const name = lucideName(icon)
	if (!name) unknown.push(icon)
	else if (name === icon) named.push(icon)
	else renamed.push([icon, name])
}
const excluded = excludedIcons(icons, renamed)
const left = new Set([...excluded.values()].flat())
// Only the icons offered need their tags and categories: the picker never
// searches or groups the others.
const offeredRenames = renamed.filter(([icon]) => !left.has(icon))
const names = [
	...new Set([
		...named.filter((icon) => !left.has(icon)),
		...offeredRenames.map(([, name]) => name),
	]),
].sort()

const tagList = [...new Set(names.flatMap(tagsOf))].sort()
const tagIndex = new Map(tagList.map((tag, index) => [tag, index]))
const categoryList = [
	...new Set(names.flatMap((name) => categories[name] ?? [])),
].sort()
const categoryIndex = new Map(categoryList.map((id, index) => [id, index]))
const base36 = (index) => index.toString(36)

const encoded = names
	.map((name) => {
		const inCategories = (categories[name] ?? [])
			.map((id) => base36(categoryIndex.get(id)))
			.join(',')
		const tagged = tagsOf(name)
			.map((tag) => base36(tagIndex.get(tag)))
			.join(',')
		return `${name}:${inCategories}:${tagged}`
	})
	.join(';')
const renames = offeredRenames
	.map(([icon, name]) => `${icon}=${name}`)
	.join(';')
const hidden = [...left].sort().join(';')

// Tags may hold any punctuation ("->|"): they are separated by line breaks.
for (const value of [...tagList, ...categoryList]) {
	if (value.includes('\n')) throw new Error(`Line break in "${value}"`)
}
for (const name of [...names, ...renamed.flat(), ...left]) {
	if (!/^[a-z0-9-]+$/.test(name)) throw new Error(`Unexpected name "${name}"`)
}

writeFileSync(
	OUTPUT,
	`// Generated by scripts/lucide-metadata.mjs (npm run icons:metadata) from
// lucide.dev for the icons of Obsidian ${asar.replace(/^obsidian-|\.asar$/g, '')}. Do not edit.
// Decoded by parseIconMetadata (iconMetadata.ts).

export const LUCIDE_DATA = {
	tags: ${JSON.stringify(tagList.join('\n'))},
	categories: ${JSON.stringify(categoryList.join('\n'))},
	icons: ${JSON.stringify(encoded)},
	renamed: ${JSON.stringify(renames)},
	hidden: ${JSON.stringify(hidden)},
}
`
)
console.log(
	`${OUTPUT}: ${names.length} icons with data, ${offeredRenames.length} renamed, ${left.size} left out, ${tagList.length} tags, ${categoryList.length} categories.`
)
for (const [rule, left] of excluded) {
	console.log(
		`Left out, ${rule.toLowerCase()} (${left.length}): ${left.sort().join(', ')}`
	)
}
if (unknown.length) {
	console.log(`Without Lucide data: ${unknown.join(', ')}`)
}
