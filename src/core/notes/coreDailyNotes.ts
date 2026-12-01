import type { App } from 'obsidian'
import type { DailyNotesConfig } from './dailyNotes'

/** Also the core plugin's own defaults for unset options. */
export const DEFAULT_DAILY_NOTES: DailyNotesConfig = {
	folder: '',
	format: 'YYYY-MM-DD',
	template: '',
}

/** The core Daily notes plugin: its settings exist only while it is on. */
export type CoreDailyNotes =
	| { enabled: false }
	| { enabled: true; config: DailyNotesConfig }

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null
}

function readString(value: unknown): string {
	return typeof value === 'string' ? value.trim() : ''
}

/**
 * State and settings of the core Daily notes plugin. `app.internalPlugins`
 * is not part of the public API (verified on 1.13.7 and 1.15.1), so every
 * step is checked at runtime and anything missing reads as off.
 * `getEnabledPluginById` is null while the plugin is off; its `options`
 * are only loaded when it is turned on, so they mean nothing while off,
 * and may still be empty for a moment right after: read this at use time,
 * never once at startup.
 */
export function readCoreDailyNotes(app: App): CoreDailyNotes {
	const { internalPlugins } = app as App & { internalPlugins?: unknown }
	if (!isRecord(internalPlugins)) return { enabled: false }
	const { getEnabledPluginById } = internalPlugins
	if (typeof getEnabledPluginById !== 'function') return { enabled: false }

	const instance: unknown = getEnabledPluginById.call(
		internalPlugins,
		'daily-notes'
	)
	if (!isRecord(instance)) return { enabled: false }
	const options = isRecord(instance.options) ? instance.options : {}
	return {
		enabled: true,
		config: {
			folder: readString(options.folder),
			format: readString(options.format) || DEFAULT_DAILY_NOTES.format,
			template: readString(options.template),
		},
	}
}

/**
 * Calls `listener` whenever a core plugin is turned on or off, once its
 * settings are loaded (`internalPlugins` triggers `change` at the end of
 * enable and disable). Returns the unsubscribe; a no-op where the private
 * API is missing.
 */
export function onCorePluginChange(app: App, listener: () => void): () => void {
	const { internalPlugins } = app as App & { internalPlugins?: unknown }
	if (!isRecord(internalPlugins)) return () => {}
	const { on, offref } = internalPlugins
	if (typeof on !== 'function' || typeof offref !== 'function') return () => {}
	const ref: unknown = on.call(internalPlugins, 'change', listener)
	return () => {
		offref.call(internalPlugins, ref)
	}
}
