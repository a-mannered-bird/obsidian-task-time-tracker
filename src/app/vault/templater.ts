import type { App, TFile } from 'obsidian'
import { isRecord } from 'core/model/records'
import {
	hasTemplaterCommands,
	TEMPLATER_OFF_NOTICE,
} from 'core/notes/noteTemplate'
import { showNotice } from 'app/kit/notice'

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

export function findTemplater(app: App): TemplaterEngine | null {
	const { plugins } = app as App & { plugins?: unknown }
	if (!isRecord(plugins)) return null
	const { getPlugin } = plugins
	if (typeof getPlugin !== 'function') return null
	// Null unless Templater is installed, enabled and loaded.
	const plugin: unknown = getPlugin.call(plugins, TEMPLATER_ID)
	if (!isRecord(plugin) || !isRecord(plugin.templater)) return null
	const { templater } = plugin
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
 * Runs Templater on a note just created from the template, whether or not
 * its own trigger on new notes is on, so the note holds the result before
 * anything is written to it. Templater reports its own errors.
 */
export async function runTemplaterOnNewNote(
	app: App,
	file: TFile
): Promise<void> {
	if (!hasTemplaterCommands(await app.vault.read(file))) return
	const templater = findTemplater(app)
	if (templater) await templater.runInNote(file)
	else showNotice(TEMPLATER_OFF_NOTICE)
}
