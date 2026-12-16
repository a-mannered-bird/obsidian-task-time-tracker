import type { TFile } from 'obsidian'
import {
	findTemplateFile,
	readDailyNoteTemplate,
	type DailyTarget,
} from 'core/notes/dailyNotes'
import {
	hasTemplaterCommands,
	isBlankNote,
	TEMPLATE_APPLIED,
	templaterErrorNotice,
} from 'core/notes/noteTemplate'
import { rewriteNote } from 'core/notes/noteRewrite'
import { showNotice } from 'app/kit/notice'
import type TaskTimeTracker from 'main'
import { showUndoNotice } from './editHistory'
import {
	createTrackingNote,
	noteIo,
	warnIfTemplateMissing,
	wrote,
} from './target'
import { findTemplater, warnTemplaterSkipped } from './templater'

/**
 * Starts the target's note from the template: creates it when missing,
 * otherwise fills it while it is still blank, as one undoable write.
 * Returns the note, or null when nothing was written.
 */
export async function applyTemplate(
	plugin: TaskTimeTracker,
	target: DailyTarget
): Promise<TFile | null> {
	const { app } = plugin
	const existing = app.vault.getFileByPath(target.path)
	if (!existing) return createTrackingNote(plugin, target.date)

	const config = plugin.getDailyNotesConfig()
	if (!config) return null
	const templateFile = findTemplateFile(app, config.template)
	if (!templateFile) {
		warnIfTemplateMissing(plugin, config)
		return null
	}
	const text = await renderTemplate(
		plugin,
		await readDailyNoteTemplate(app, config, target.date),
		templateFile,
		existing
	)
	if (text === null) return null

	const edit = plugin.history.begin()
	// Typed in while Templater asked its questions: that text stays.
	const outcome = await rewriteNote(
		noteIo(plugin, existing, edit),
		(current) => (isBlankNote(current) ? text : current)
	)
	if (!wrote(outcome) || outcome === 'unchanged') return null
	showUndoNotice(plugin, edit, TEMPLATE_APPLIED)
	return existing
}

/** The template's Templater commands run for the note, or null after an error. */
async function renderTemplate(
	plugin: TaskTimeTracker,
	text: string,
	templateFile: TFile,
	note: TFile
): Promise<string | null> {
	if (!hasTemplaterCommands(text)) return text
	const templater = findTemplater(plugin.app)
	if (templater.kind !== 'ready') {
		warnTemplaterSkipped(plugin.app, templater)
		return text
	}
	try {
		return await templater.engine.render(text, templateFile, note)
	} catch (error) {
		showNotice(
			templaterErrorNotice(
				error instanceof Error ? error.message : String(error)
			)
		)
		return null
	}
}
