import type { App } from 'obsidian'
import type { NoteFailure } from 'core/manage/bulkEdit'
import { readCoreDailyNotes } from 'core/notes/coreDailyNotes'
import {
	createParentFolders,
	getDailyNoteDate,
	type DailyNotesConfig,
} from 'core/notes/dailyNotes'
import {
	describeMovePreview,
	describeMoveResult,
	locationsWithNotes,
	planNoteMoves,
	type NoteMove,
} from 'core/notes/noteLocation'
import { confirm } from 'app/kit/ConfirmModal'
import { showNotice } from 'app/kit/notice'
import { runBehindScreen } from 'app/kit/VaultRunModal'
import type TaskTimeTracker from 'main'

/**
 * The notes that may be old tracking notes. Daily notes never are: the user
 * may have pointed them at a folder that tracking notes used before.
 */
function candidatePaths(app: App): string[] {
	const core = readCoreDailyNotes(app)
	const paths = app.vault.getMarkdownFiles().map((file) => file.path)
	return core.enabled
		? paths.filter((path) => !getDailyNoteDate(core.config, path))
		: paths
}

/** Points the tracking notes elsewhere, remembering where notes are left. */
export async function changeTrackingNotes(
	plugin: TaskTimeTracker,
	next: DailyNotesConfig
): Promise<void> {
	const { settings } = plugin
	settings.oldTrackingNotes = locationsWithNotes(
		candidatePaths(plugin.app),
		[...settings.oldTrackingNotes, settings.trackingNotes],
		next
	)
	settings.trackingNotes = next
	await plugin.saveSettings()
}

/** The renames from the old tracking notes locations to the current one. */
export function planTrackingNoteMoves(plugin: TaskTimeTracker) {
	const { vault } = plugin.app
	return planNoteMoves(
		candidatePaths(plugin.app),
		plugin.settings.oldTrackingNotes,
		plugin.settings.trackingNotes,
		(path) => vault.getAbstractFileByPath(path) !== null
	)
}

/**
 * Renames the tracking notes of the old locations to the current one, after a
 * preview. A note whose new path got taken meanwhile, or whose rename fails,
 * stays where it is and is listed on the run's screen; running the move
 * again picks up what is left. Once nothing is, the old locations are
 * forgotten. Resolves false when cancelled.
 */
export async function moveTrackingNotes(
	plugin: TaskTimeTracker
): Promise<boolean> {
	const { app } = plugin
	const plan = planTrackingNoteMoves(plugin)
	const preview = describeMovePreview(plan)
	if (plan.moves.length > 0) {
		const confirmed = await confirm(app, {
			title: 'Move tracking notes',
			...preview,
			confirmText: 'Move',
		})
		if (!confirmed) return false
	}

	const { moved } = await runBehindScreen(
		plugin,
		{ title: 'Moving tracking notes', done: 'moved' },
		async (onProgress) => {
			let moved = 0
			const failures: NoteFailure[] = []
			for (const [index, move] of plan.moves.entries()) {
				try {
					await moveNote(app, move)
					moved++
				} catch (error) {
					const message = error instanceof Error ? error.message : String(error)
					failures.push({ path: move.from, message })
				}
				onProgress(index + 1, plan.moves.length)
			}
			if (failures.length === 0 && plan.conflicts.length === 0) {
				plugin.settings.oldTrackingNotes = []
				await plugin.saveSettings()
			}
			return { moved, failures }
		}
	)
	const leftInPlace = plan.conflicts.map((move) => move.from)
	showNotice(describeMoveResult(moved, leftInPlace))
	await plugin.refreshViews()
	return true
}

async function moveNote(app: App, move: NoteMove): Promise<void> {
	const file = app.vault.getFileByPath(move.from)
	if (!file) throw new Error('File not found')
	if (app.vault.getAbstractFileByPath(move.to)) {
		throw new Error(`A note already exists at ${move.to}`)
	}
	await createParentFolders(app, move.to)
	await app.fileManager.renameFile(file, move.to)
}
