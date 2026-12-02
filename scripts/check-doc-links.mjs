// Fails when a relative link or image of the Markdown docs points nowhere:
// a missing file, or a `#heading` that file does not have (GitHub's anchors).
// External links are left to the reader: checking them needs the network.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import process from 'node:process'

const ROOT = resolve(import.meta.dirname, '..')
const ROOT_DOCS = [
	'README.md',
	'CONTRIBUTING.md',
	'ARCHITECTURE.md',
	'AGENTS.md',
	'PLAN.md',
]

function markdownFiles(dir) {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name)
		if (statSync(path).isDirectory()) return markdownFiles(path)
		return name.endsWith('.md') ? [path] : []
	})
}

/** The text outside fenced code blocks and inline code. */
function prose(markdown) {
	return markdown
		.replace(/^(```|~~~)[^\n]*\n[\s\S]*?^\1[^\n]*$/gm, '')
		.replace(/`[^`\n]*`/g, '')
}

/** GitHub's heading anchors: lower case, punctuation dropped, spaces to dashes. */
function anchors(markdown) {
	const seen = new Map()
	const result = new Set()
	for (const [, heading] of prose(markdown).matchAll(
		/^#{1,6}\s+(.+?)\s*#*$/gm
	)) {
		const slug = heading
			.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
			.replace(/<[^>]+>/g, '')
			.toLowerCase()
			.replace(/[^\p{L}\p{N}\s_-]/gu, '')
			.replace(/\s/g, '-')
		const count = seen.get(slug) ?? 0
		seen.set(slug, count + 1)
		result.add(count === 0 ? slug : `${slug}-${count}`)
	}
	return result
}

function links(markdown) {
	const text = prose(markdown)
	const inline = [
		...text.matchAll(/!?\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g),
	]
	const html = [
		...text.matchAll(/<(?:img|source)\b[^>]*?\s(?:src|srcset)="([^"]+)"/g),
	]
	return [...inline, ...html].map((match) => match[1])
}

const files = [
	...ROOT_DOCS.map((name) => join(ROOT, name)).filter(existsSync),
	...(existsSync(join(ROOT, 'docs')) ? markdownFiles(join(ROOT, 'docs')) : []),
]

const anchorCache = new Map()
const anchorsOf = (path) => {
	if (!anchorCache.has(path))
		anchorCache.set(path, anchors(readFileSync(path, 'utf8')))
	return anchorCache.get(path)
}

const broken = []
for (const file of files) {
	for (const target of links(readFileSync(file, 'utf8'))) {
		if (/^[a-z][a-z0-9+.-]*:/i.test(target)) continue
		const [pathPart, anchor] = target.split('#')
		const path = pathPart ? resolve(dirname(file), decodeURI(pathPart)) : file
		const where = relative(ROOT, file)
		if (!existsSync(path)) {
			broken.push(`${where}: ${target} (no such file)`)
		} else if (anchor && path.endsWith('.md') && !anchorsOf(path).has(anchor)) {
			broken.push(`${where}: ${target} (no such heading)`)
		}
	}
}

if (broken.length > 0) {
	console.error(
		`Broken links in the docs:\n${broken.map((b) => `  ${b}`).join('\n')}`
	)
	process.exit(1)
}
console.log(`Checked the links of ${files.length} Markdown files.`)
