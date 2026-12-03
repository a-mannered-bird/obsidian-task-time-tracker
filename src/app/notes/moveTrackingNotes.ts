import type { App } from 'obsidian'
import type { NoteFailure } from 'core/manage/bulkEdit'
import {
	createParentFolders,
	type DailyNotesConfig,
} from 'core/notes/dailyNotes'
import {
	describeMovePreview,
	describeMoveResult,
	planNoteMoves,
	type NoteMove,
} from 'core/notes/noteLocation'
import { confirm } from 'app/kit/ConfirmModal'
import { showNotice } from 'app/kit/notice'
import { runBehindScreen } from 'app/kit/VaultRunModal'
import type TaskTimeTracker from 'main'

/** The renames from the old tracking notes locations to the current one. */
export function planTrackingNoteMoves(
	plugin: TaskTimeTracker,
	oldLocations: readonly DailyNotesConfig[]
) {
	const { vault } = plugin.app
	return planNoteMoves(
		vault.getMarkdownFiles().map((file) => file.path),
		oldLocations,
		plugin.settings.trackingNotes,
		(path) => vault.getAbstractFileByPath(path) !== null
	)
}

/**
 * Renames the tracking notes of the old locations to the current one, after a
 * preview. A note whose new path got taken meanwhile, or whose rename fails,
 * stays where it is and is listed on the run's screen; running the move
 * again picks up what is left. Resolves how many notes were left in place, or
 * null when cancelled.
 */
export async function moveTrackingNotes(
	plugin: TaskTimeTracker,
	oldLocations: readonly DailyNotesConfig[]
): Promise<number | null> {
	const { app } = plugin
	const plan = planTrackingNoteMoves(plugin, oldLocations)
	const preview = describeMovePreview(plan)
	if (plan.moves.length > 0) {
		const confirmed = await confirm(app, {
			title: 'Move tracking notes',
			...preview,
			confirmText: 'Move',
		})
		if (!confirmed) return null
	}

	const { moved, failures } = await runBehindScreen(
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
			return { moved, failures }
		}
	)
	const leftInPlace = plan.conflicts.map((move) => move.from)
	showNotice(describeMoveResult(moved, leftInPlace))
	await plugin.refreshViews()
	return leftInPlace.length + failures.length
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
