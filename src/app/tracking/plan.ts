import { rewriteNote } from 'core/notes/noteRewrite'
import { noteDayHeading } from 'core/tracking/overnight'
import type { TaskChoice } from 'core/tracking/toggle'
import { addTaskLine, describeTaskPlanned } from 'core/tracking/tracker'
import { BUSY_NOTICE } from 'core/tracking/trackingRun'
import { pickTask } from 'app/kit/TaskSuggestModal'
import { showNotice } from 'app/kit/notice'
import type TaskTimeTracker from 'main'
import { currentTarget, readTaskNote, targetIo } from 'app/vault/target'
import { loadVaultEntries } from 'app/vault/notePicker'
import { commitSilently } from 'app/vault/editHistory'

/** Add a task to the note's plan without starting it. */
export async function addToPlan(
	plugin: TaskTimeTracker,
	{ name, tags, goals }: TaskChoice
): Promise<void> {
	const target = await currentTarget(plugin)
	if (!target) return
	const edit = plugin.history.begin()
	const outcome = await rewriteNote(
		targetIo(plugin, target, edit),
		(content, day) => addTaskLine(content, day, name, tags, goals)
	)
	if (outcome === 'busy') showNotice(BUSY_NOTICE)
	commitSilently(plugin, edit, describeTaskPlanned(name))
}

/**
 * Pick a task and add it to the note's plan without starting it: the other
 * notes' tasks or a new one, as the note's own are already planned.
 */
async function planTask(plugin: TaskTimeTracker): Promise<void> {
	const target = await currentTarget(plugin)
	if (!target) return
	const note = target.file ? await readTaskNote(plugin, target.file) : null
	const picked = await pickTask(plugin.app, {
		placeholder: 'Which task to plan?',
		tagMappings: plugin.settings.tagMappings,
		note: { tasks: [], names: note?.tasks.map((task) => task.name) ?? [] },
		vaultEntries: loadVaultEntries(plugin),
		noteHeading: noteDayHeading(target.date, new Date()),
	})
	if (picked) await addToPlan(plugin, picked)
}

export function registerPlanCommand(plugin: TaskTimeTracker) {
	plugin.addCommand({
		id: 'plan-task',
		name: 'Plan a task',
		icon: 'list-plus',
		callback: () => void planTask(plugin),
	})
}
