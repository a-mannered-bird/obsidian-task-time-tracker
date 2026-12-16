import { TaskNote } from 'core/model/note'
import { noteDayHeading } from 'core/tracking/overnight'
import type { PickTaskRequest, TaskChoice } from 'core/tracking/toggle'
import type { UsualTimes, VaultPickerEntries } from 'core/tracking/taskPicker'
import { pickTask, type PickerNote } from 'app/kit/TaskSuggestModal'
import type TaskTimeTracker from 'main'
import { trackingDay } from './target'

/**
 * The task picker over the request's choices of the note, kept current
 * while the note changes, followed (when asked)
 * by the vault's other tasks, and creating one from the typed text.
 */
export function pickNoteTask(
	plugin: TaskTimeTracker,
	path: string,
	note: TaskNote,
	request: PickTaskRequest & { usualTimes?: Promise<UsualTimes> }
): Promise<TaskChoice | null> {
	const { app, settings } = plugin
	const shown = (version: TaskNote): PickerNote => ({
		tasks: request.choices(version),
		names: version.tasks.map((task) => task.name),
	})
	return pickTask(app, {
		placeholder: request.placeholder,
		first: request.first,
		tagMappings: settings.tagMappings,
		note: shown(note),
		watch: (update) =>
			watchNote(plugin, path, (version) => update(shown(version))),
		vaultEntries: request.includeVault ? loadVaultEntries(plugin) : undefined,
		usualTimes: request.usualTimes,
		noteHeading: noteDayHeading(trackingDay(plugin, path), new Date()),
	})
}

/** The vault's tasks for a picker, split by the hide flags. */
export async function loadVaultEntries(
	plugin: TaskTimeTracker
): Promise<VaultPickerEntries> {
	const { settings, vaultTasks } = plugin
	await vaultTasks.ensureBuilt()
	const hidden = new Set(settings.hiddenTasks)
	const infos = vaultTasks.snapshot()
	return {
		visible: infos.filter((info) => !hidden.has(info.name)),
		hidden: infos.filter((info) => hidden.has(info.name)),
	}
}

/**
 * Call `onNote` with each new version of the note until unsubscribed. Reads
 * can resolve out of order, so only the newest one is passed on.
 */
function watchNote(
	plugin: TaskTimeTracker,
	path: string,
	onNote: (note: TaskNote) => void
): () => void {
	const day = trackingDay(plugin, path)
	let latest = 0
	return plugin.dailyLogs.onChange((change) => {
		if (change && change.path !== path) return
		// Looked up on each change: the note may only be created meanwhile.
		const file = plugin.app.vault.getFileByPath(path)
		if (!file) return
		const read = ++latest
		plugin.app.vault.cachedRead(file).then(
			(content) => {
				if (read === latest) onNote(new TaskNote(content, day))
			},
			// Deleted or renamed meanwhile: the picker keeps the last version.
			() => {}
		)
	})
}
