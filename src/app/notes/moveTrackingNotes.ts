import {
	createParentFolders,
	type DailyNotesConfig,
} from 'core/notes/dailyNotes'
import {
	describeMovePreview,
	describeMoveResult,
	planNoteMoves,
} from 'core/notes/noteLocation'
import { confirm } from 'app/kit/ConfirmModal'
import { showNotice } from 'app/kit/notice'
import { withProgressNotice } from 'app/kit/progressNotice'
import type TaskTimeTracker from 'main'

/** The renames from an old tracking notes location to the current one. */
export function planTrackingNoteMoves(
	plugin: TaskTimeTracker,
	from: DailyNotesConfig
) {
	const { vault } = plugin.app
	return planNoteMoves(
		vault.getMarkdownFiles().map((file) => file.path),
		from,
		plugin.settings.trackingNotes,
		(path) => vault.getAbstractFileByPath(path) !== null
	)
}

/**
 * Renames the tracking notes of an old location to the current one, after a
 * preview. A note whose new path got taken meanwhile, or whose rename fails,
 * stays where it is and is named in the closing notice; running the move
 * again picks up what is left. Resolves false when cancelled.
 */
export async function moveTrackingNotes(
	plugin: TaskTimeTracker,
	from: DailyNotesConfig
): Promise<boolean> {
	const { app } = plugin
	const plan = planTrackingNoteMoves(plugin, from)
	const preview = describeMovePreview(plan)
	if (plan.moves.length > 0) {
		const confirmed = await confirm(app, {
			title: 'Move tracking notes',
			...preview,
			confirmText: 'Move',
		})
		if (!confirmed) return false
	}

	const skipped = plan.conflicts.map((move) => move.from)
	let moved = 0
	await withProgressNotice('Moving tracking notes', async (onProgress) => {
		for (const [index, move] of plan.moves.entries()) {
			const file = app.vault.getFileByPath(move.from)
			if (file && !app.vault.getAbstractFileByPath(move.to)) {
				try {
					await createParentFolders(app, move.to)
					await app.fileManager.renameFile(file, move.to)
					moved++
				} catch {
					skipped.push(move.from)
				}
			} else skipped.push(move.from)
			onProgress(index + 1, plan.moves.length)
		}
	})
	showNotice(describeMoveResult(moved, skipped))
	await plugin.refreshViews()
	return true
}
