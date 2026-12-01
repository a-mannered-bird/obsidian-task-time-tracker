/**
 * Writes the folder graphs of ARCHITECTURE.md from the code, between its
 * `<!-- graph:core -->` / `<!-- graph:app -->` markers, so the diagrams cannot
 * drift from the imports. `--check` only reports a stale file (CI).
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import process from 'node:process'

const FILE = 'ARCHITECTURE.md'

function graph(layer) {
	return execFileSync(
		'npx',
		[
			'depcruise',
			'src',
			'--config',
			'.dependency-cruiser.cjs',
			'--include-only',
			`^src/${layer}/`,
			'--exclude',
			'\\.test\\.ts$',
			'--collapse',
			`^src/${layer}/[^/]+`,
			'--output-type',
			'mermaid',
		],
		{ encoding: 'utf8' }
	).trim()
}

let text = fs.readFileSync(FILE, 'utf8')
for (const layer of ['core', 'app']) {
	const block = new RegExp(
		`(<!-- graph:${layer} -->\\n)[\\s\\S]*?(\\n<!-- /graph:${layer} -->)`
	)
	if (!block.test(text))
		throw new Error(`${FILE} has no graph:${layer} markers`)
	text = text.replace(
		block,
		(_, open, close) =>
			// Blank lines around the fence, as Prettier formats it.
			`${open}\n\`\`\`mermaid\n${graph(layer)}\n\`\`\`\n${close}`
	)
}

if (process.argv.includes('--check')) {
	if (text !== fs.readFileSync(FILE, 'utf8')) {
		console.error(`${FILE} is out of date: run npm run docs:graph`)
		process.exit(1)
	}
} else {
	fs.writeFileSync(FILE, text)
}
