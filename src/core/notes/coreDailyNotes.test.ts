import { describe, expect, it } from 'vitest'
import type { App } from 'obsidian'
import { readCoreDailyNotes } from './coreDailyNotes'

/** An app whose internal plugins hold Daily notes in the given state. */
function appWith(dailyNotes: { enabled: boolean; options?: unknown }): App {
	const plugins: Record<string, { enabled: boolean; instance: unknown }> = {
		'daily-notes': {
			enabled: dailyNotes.enabled,
			instance: { options: dailyNotes.options },
		},
	}
	// Obsidian's own implementation, read in its 1.15.1 source.
	const internalPlugins = {
		getEnabledPluginById(id: string) {
			const plugin = plugins[id]
			return plugin?.enabled ? plugin.instance : null
		},
	}
	const app: Partial<App> & { internalPlugins: unknown } = { internalPlugins }
	return app as App
}

describe('readCoreDailyNotes', () => {
	it('reads the folder, format and template while the plugin is on', () => {
		expect(
			readCoreDailyNotes(
				appWith({
					enabled: true,
					options: {
						folder: ' Journal ',
						format: 'YYYY/MM/DD',
						template: 'Templates/Daily',
					},
				})
			)
		).toEqual({
			enabled: true,
			config: {
				folder: 'Journal',
				format: 'YYYY/MM/DD',
				template: 'Templates/Daily',
			},
		})
	})

	it('uses the core defaults for options left unset', () => {
		expect(readCoreDailyNotes(appWith({ enabled: true, options: {} }))).toEqual(
			{
				enabled: true,
				config: { folder: '', format: 'YYYY-MM-DD', template: '' },
			}
		)
	})

	it('reads as off while the plugin is off, whatever options it kept', () => {
		expect(
			readCoreDailyNotes(
				appWith({ enabled: false, options: { folder: 'Journal' } })
			)
		).toEqual({ enabled: false })
	})

	it('reads as off when the private API is missing', () => {
		expect(readCoreDailyNotes({} as App)).toEqual({ enabled: false })
	})
})
