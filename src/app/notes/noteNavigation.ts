import type { TFile } from 'obsidian'
import {
	getAdjacentDailyNoteFile,
	getDailyNoteFile,
	isSameDay,
	type DailyNotesConfig,
} from 'core/notes/dailyNotes'
import { NO_NEXT_NOTE, NO_PREVIOUS_NOTE } from 'core/notes/noteLocation'
import { NOTICE_ICON } from 'core/model/noticeText'
import { showNotice } from 'app/kit/notice'
import { closeSettings } from 'app/kit/settingsTabs'
import type TaskTimeTracker from 'main'
import {
	createTrackingNote,
	currentTarget,
	resolveCurrentTarget,
} from 'app/vault/target'

/** Today's note, created when it does not exist yet. */
export async function todayNote(
	plugin: TaskTimeTracker,
	config: DailyNotesConfig
): Promise<TFile> {
	const today = new Date()
	return (
		getDailyNoteFile(plugin.app, config, today) ??
		(await createTrackingNote(plugin, today))
	)
}

async function openInWorkspace(plugin: TaskTimeTracker, file: TFile) {
	await plugin.app.workspace.getLeaf(false).openFile(file)
}

/** The note before or after the one commands act on (see currentTarget). */
async function openAdjacentNote(plugin: TaskTimeTracker, direction: -1 | 1) {
	const target = await currentTarget(plugin)
	const config = plugin.getDailyNotesConfig()
	if (!target || !config) return
	const file = getAdjacentDailyNoteFile(
		plugin.app,
		config,
		target.date,
		direction
	)
	if (file) await openInWorkspace(plugin, file)
	else showNotice(direction === -1 ? NO_PREVIOUS_NOTE : NO_NEXT_NOTE)
}

async function openTodayNote(plugin: TaskTimeTracker) {
	if (!(await currentTarget(plugin))) return
	const config = plugin.getDailyNotesConfig()
	if (config) await openInWorkspace(plugin, await todayNote(plugin, config))
}

/**
 * Has the daily view show today. Its note is only opened, and created if
 * need be, when the view would follow another day's.
 */
export async function leaveOtherDay(plugin: TaskTimeTracker) {
	const config = plugin.getDailyNotesConfig()
	if (!config) return
	const today = new Date()
	const shown = await resolveCurrentTarget(plugin, config, today)
	if (isSameDay(shown.date, today)) return
	await openInWorkspace(plugin, await todayNote(plugin, config))
}

/** Has the daily view show this note, opening it when it follows another. */
export async function followNote(plugin: TaskTimeTracker, path: string) {
	const config = plugin.getDailyNotesConfig()
	const file = plugin.app.vault.getFileByPath(path)
	if (!config || !file) return
	if ((await resolveCurrentTarget(plugin, config)).path === path) return
	await openInWorkspace(plugin, file)
}

export function registerNoteNavigationCommands(plugin: TaskTimeTracker) {
	plugin.addCommand({
		id: 'open-previous-note',
		name: 'Open previous note',
		icon: 'chevron-left',
		callback: () => void openAdjacentNote(plugin, -1),
	})
	plugin.addCommand({
		id: 'open-next-note',
		name: 'Open next note',
		icon: 'chevron-right',
		callback: () => void openAdjacentNote(plugin, 1),
	})
	plugin.addCommand({
		id: 'open-today-note',
		name: "Open today's note",
		icon: 'calendar',
		callback: () => void openTodayNote(plugin),
	})
}

/**
 * Open the note in the current leaf, scrolled to and highlighting the line,
 * closing Settings if the way here started there.
 */
export async function openNoteAtLine(
	plugin: TaskTimeTracker,
	path: string,
	line: number
): Promise<void> {
	const file = plugin.app.vault.getFileByPath(path)
	if (!file) {
		showNotice(`${NOTICE_ICON.warning} ${path} no longer exists.`)
		return
	}
	closeSettings(plugin.app)
	await plugin.app.workspace.getLeaf(false).openFile(file, { eState: { line } })
}
