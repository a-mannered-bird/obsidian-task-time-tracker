import { browser } from '@wdio/globals'
import assert from 'node:assert'
import { readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { TIPS } from '../../src/core/manage/tips'

/**
 * Every command users can run is documented in the user guide. The names
 * come from the running plugin, as some commands are registered in loops
 * (tracking variants, one per daily view tab), out of reach of a text search
 * of the source.
 */
describe('user guide', function () {
	it('names every command of the plugin', async function () {
		const commands = await browser.executeObsidian(({ plugins }) => [
			...plugins.obsidianTaskTimeTracker.commandNames.values(),
		])
		const guide = resolve('docs/guide')
		const text = readdirSync(guide)
			.filter((name) => name.endsWith('.md'))
			.map((name) => readFileSync(join(guide, name), 'utf8'))
			.join('\n')

		const missing = commands.filter((name) => !text.includes(name))
		assert.deepStrictEqual(
			missing,
			[],
			`Commands missing from docs/guide/: ${missing.join(', ')}`
		)
	})

	it('has the commands the tips quote', async function () {
		const commands = await browser.executeObsidian(({ plugins }) => [
			...plugins.obsidianTaskTimeTracker.commandNames.values(),
		])
		const unknown = TIPS.flatMap(({ command }) => command ?? []).filter(
			(name) => !commands.includes(name)
		)
		assert.deepStrictEqual(unknown, [])
	})
})
