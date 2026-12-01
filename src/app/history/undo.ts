import { CONTROL_COMMANDS } from 'core/tracking/shortcuts'
import type TaskTimeTracker from 'main'
import { redoLatest, undoLatest } from 'app/vault/editHistory'

export function registerHistory(plugin: TaskTimeTracker): void {
	plugin.addCommand({
		id: CONTROL_COMMANDS.undo,
		name: 'Undo last tracking change',
		icon: 'undo-2',
		callback: () => void undoLatest(plugin),
	})
	plugin.addCommand({
		id: CONTROL_COMMANDS.redo,
		name: 'Redo tracking change',
		icon: 'redo-2',
		callback: () => void redoLatest(plugin),
	})
	plugin.registerEvent(
		plugin.app.vault.on('rename', (file, oldPath) =>
			plugin.history.renamed(oldPath, file.path)
		)
	)
}
