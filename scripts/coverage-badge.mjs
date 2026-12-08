// Turns the line coverage of `npm run test:coverage` into the JSON a
// Shields endpoint badge reads (https://shields.io/badges/endpoint-badge).
// CI publishes it on the `badges` branch; the README's badge points there.
//
// Usage: node scripts/coverage-badge.mjs <output.json>

import { readFileSync, writeFileSync } from 'node:fs'
import process from 'node:process'

const output = process.argv[2]
if (!output) {
	console.error('Usage: node scripts/coverage-badge.mjs <output.json>')
	process.exit(1)
}

const summary = JSON.parse(
	readFileSync('coverage/coverage-summary.json', 'utf8')
)
const lines = summary.total.lines.pct

/** Shields' named colors, red to green; the first floor reached wins. */
const COLORS = [
	[95, 'brightgreen'],
	[90, 'green'],
	[80, 'yellowgreen'],
	[70, 'yellow'],
	[60, 'orange'],
	[0, 'red'],
]
const color = COLORS.find(([floor]) => lines >= floor)[1]

writeFileSync(
	output,
	JSON.stringify({
		schemaVersion: 1,
		label: 'core coverage',
		message: `${lines.toFixed(1)}%`,
		color,
	}) + '\n'
)
console.log(`Coverage badge: ${lines}% of lines, ${color}.`)
