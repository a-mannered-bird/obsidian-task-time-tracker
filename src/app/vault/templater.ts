import type { App, TFile } from 'obsidian'
import { isRecord } from 'core/model/records'
import {
	hasTemplaterCommands,
	TEMPLATER_OFF_NOTICE,
	TEMPLATER_TRIGGER_OFF_NOTICE,
	TEMPLATER_TRIGGER_SETTING,
} from 'core/notes/noteTemplate'
import { showNotice } from 'app/kit/notice'
import { openSettingAt } from 'app/kit/settingsTabs'
import { showActionNotice } from 'app/kit/undoNotice'

const TEMPLATER_ID = 'templater-obsidian'

/**
 * Templater's `RunMode.OverwriteFile`, the mode it runs a new note's own
 * commands in: `tp.file` describes the target note. The enum is not
 * exported; 2 is its position in 2.27.0
 * (CreateNewFromTemplate, AppendActiveFile, OverwriteFile, …).
 */
const OVERWRITE_FILE = 2

/**
 * The part of Templater the plugin uses. Templater has no public API:
 * these are methods of its `templater` object (checked against 2.27.0,
 * `src/core/Templater.ts`), each checked at runtime, anything missing
 * reading as Templater off.
 */
export type TemplaterEngine = {
	/**
	 * Runs the commands of a note in place, as Templater does for a note
	 * created with its "Trigger on new file creation" setting. It marks the
	 * note as pending first, synchronously, so that trigger skips it.
	 */
	runInNote(file: TFile): Promise<void>
	/** The text with its commands run for `target`, written nowhere; throws on a template error. */
	render(text: string, template: TFile, target: TFile): Promise<string>
}

/**
 * Templater, when the plugin may run it: installed, enabled, and with its
 * trigger on new notes on. A user who left that trigger off has not agreed
 * to run the commands of new notes, so a template's commands stay as
 * written ('untriggered').
 */
export type TemplaterState =
	| { kind: 'off' }
	| { kind: 'untriggered' }
	| { kind: 'ready'; engine: TemplaterEngine }

export function findTemplater(app: App): TemplaterState {
	const plugin = templaterPlugin(app)
	const engine = plugin ? templaterEngine(app, plugin) : null
	if (!plugin || !engine) return { kind: 'off' }
	return triggersOnNewNotes(app, plugin)
		? { kind: 'ready', engine }
		: { kind: 'untriggered' }
}

function templaterPlugin(app: App): Record<string, unknown> | null {
	const { plugins } = app as App & { plugins?: unknown }
	if (!isRecord(plugins)) return null
	const { getPlugin } = plugins
	if (typeof getPlugin !== 'function') return null
	// Null unless Templater is installed, enabled and loaded.
	const plugin: unknown = getPlugin.call(plugins, TEMPLATER_ID)
	return isRecord(plugin) ? plugin : null
}

function templaterEngine(
	app: App,
	plugin: Record<string, unknown>
): TemplaterEngine | null {
	const { templater } = plugin
	if (!isRecord(templater)) return null
	const { overwrite_file_commands, parse_template } = templater
	if (
		typeof overwrite_file_commands !== 'function' ||
		typeof parse_template !== 'function'
	)
		return null
	return {
		runInNote: async (file) => {
			const done: unknown = overwrite_file_commands.call(templater, file)
			await done
		},
		render: async (text, template, target) => {
			const config = {
				template_file: template,
				target_file: target,
				run_mode: OVERWRITE_FILE,
				active_file: app.workspace.getActiveFile(),
			}
			const parsed: unknown = await parse_template.call(templater, config, text)
			if (typeof parsed !== 'string')
				throw new Error('Templater returned no text.')
			return parsed
		},
	}
}

/**
 * Templater 2.x keeps the trigger in the vault's local storage
 * (`templater-local-settings`, checked against 2.27.0); older versions kept
 * it in their settings.
 */
function triggersOnNewNotes(
	app: App,
	plugin: Record<string, unknown>
): boolean {
	const local: unknown = app.loadLocalStorage(TEMPLATER_LOCAL_SETTINGS)
	if (isRecord(local) && typeof local.trigger_on_file_creation === 'boolean')
		return local.trigger_on_file_creation
	const { settings } = plugin
	return isRecord(settings) && settings.trigger_on_file_creation === true
}

const TEMPLATER_LOCAL_SETTINGS = 'templater-local-settings'

/**
 * Tells why a template's commands were left as written. The trigger
 * warning stays until dismissed: it needs a setting changed elsewhere.
 */
export function warnTemplaterSkipped(
	app: App,
	state: Exclude<TemplaterState, { kind: 'ready' }>
): void {
	if (state.kind === 'off') {
		showNotice(TEMPLATER_OFF_NOTICE)
		return
	}
	const notice = showActionNotice(
		TEMPLATER_TRIGGER_OFF_NOTICE,
		[
			{ label: 'Dismiss', run: () => notice.hide() },
			{
				label: 'Open settings',
				run: () => {
					notice.hide()
					openSettingAt(app, TEMPLATER_ID, TEMPLATER_TRIGGER_SETTING)
				},
			},
		],
		0
	)
}

/**
 * Runs Templater on a note just created from the template, before its own
 * trigger would, so the note holds the result before anything is written
 * to it. Templater reports its own errors.
 */
export async function runTemplaterOnNewNote(
	app: App,
	file: TFile
): Promise<void> {
	if (!hasTemplaterCommands(await app.vault.read(file))) return
	const templater = findTemplater(app)
	if (templater.kind === 'ready') await templater.engine.runInNote(file)
	else warnTemplaterSkipped(app, templater)
}
