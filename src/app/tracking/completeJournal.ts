import {
	applyCompletion,
	endDayMissingResults,
	goalTaskChoices,
	HAS_GOALS_HEADING,
	HAS_GOALS_NOTE,
	isEmptyPlan,
	planCompletion,
	PLANNED_HEADING,
	PLANNED_NOTE,
	plannedTaskChoices,
	withRemovals,
} from 'core/tracking/complete'
import { MISSING_RESULTS_MESSAGE } from 'core/goals/goalCards'
import { clockChanges, describeStops } from 'core/tracking/handOff'
import { TaskNote } from 'core/model/note'
import { recordWrites, rewriteNote } from 'core/notes/noteRewrite'
import { NOTICE_ICON } from 'core/model/noticeText'
import { BUSY_NOTICE } from 'core/tracking/trackingRun'
import { describeCompletion } from 'core/tracking/tracker'
import { confirmChoosing } from 'app/kit/ConfirmModal'
import { showNotice } from 'app/kit/notice'
import type TaskTimeTracker from 'main'
import { promptEndOfDay } from './frontmatterTime'
import { askOnTick } from './noteFieldActions'
import {
	currentTarget,
	noteIo,
	stopContext,
	readNoteContent,
	readTaskNote,
} from 'app/vault/target'
import { showUndoNotice } from 'app/vault/editHistory'

const CHANGED_MEANWHILE = `${NOTICE_ICON.warning} The note changed meanwhile, the day was not ended.`

export function registerCompleteJournalCommand(plugin: TaskTimeTracker) {
	plugin.addCommand({
		// Kept from when the command was named "Complete journal entry".
		id: 'complete-journal-entry',
		name: 'End day',
		icon: 'book-check',
		callback: () => void endDay(plugin),
	})
}

/**
 * End-of-day cleanup: ask for the end of day, even when the note has one
 * (a time of day only on a past day), the note has no task or every task
 * is already done,
 * then close running clocks at it, tick every clocked task and delete the
 * tasks that were never clocked, except those planned or with goals unless
 * picked.
 */
export async function endDay(
	plugin: TaskTimeTracker,
	{ fromTab = false }: { fromTab?: boolean } = {}
) {
	const { app } = plugin
	const target = await currentTarget(plugin)
	if (!target) return
	const at = await promptEndOfDay(plugin)
	if (!at) return
	// The note may only exist now, created to hold the end of day.
	const file = app.vault.getFileByPath(target.path)
	if (!file || isEmptyPlan(planCompletion(await readTaskNote(plugin, file))))
		return
	if (plugin.settings.askOnEndDay) {
		const { toTick } = planCompletion(await readTaskNote(plugin, file))
		await askOnTick(
			plugin,
			file,
			toTick.map((task) => task.name),
			{ notice: !fromTab, endingDay: true }
		)
	}

	// Read after the end of day was written, or writing the note would undo it.
	const content = await readNoteContent(plugin, file)
	const note = new TaskNote(content, target.date)
	let plan = planCompletion(note)
	const missing = endDayMissingResults(note, plan)
	if (
		plan.toRemove.length > 0 ||
		plan.planned.length > 0 ||
		plan.withGoals.length > 0 ||
		missing.length > 0
	) {
		const picked = await confirmChoosing(app, {
			title: 'End day',
			message: describeCompletion(plan),
			items: plan.toRemove.map((task) => task.name),
			warning: missing.length
				? { message: MISSING_RESULTS_MESSAGE, items: missing }
				: null,
			confirmText: 'End day',
			choices: [
				{
					heading: PLANNED_HEADING,
					note: PLANNED_NOTE,
					options: plannedTaskChoices(plan),
				},
				{
					heading: HAS_GOALS_HEADING,
					note: HAS_GOALS_NOTE,
					options: goalTaskChoices(plan),
					remember: {
						label: 'Always delete unclocked tasks with goals',
						checked: plugin.settings.deleteGoalTasksOnEndDay,
						onChange: (checked) => {
							plugin.settings.deleteGoalTasksOnEndDay = checked
							void plugin.saveSettings()
						},
					},
				},
			],
		})
		if (!picked) return
		plan = withRemovals(plan, picked)
	}

	applyCompletion(note, plan, at)
	const completed = note.toString()
	const edit = plugin.history.begin()
	const recorder = recordWrites(noteIo(plugin, file, edit))
	// Applies what was confirmed, so only to the note it was planned from.
	const outcome = await rewriteNote(recorder.io, (current) =>
		current === content ? completed : null
	)
	if (outcome === 'gone') showNotice(CHANGED_MEANWHILE)
	if (outcome === 'busy') showNotice(BUSY_NOTICE)
	const write = recorder.written()
	if (!write) return
	const summary = `${NOTICE_ICON.dayEnded} Day ended: ${plan.toClose.length} closed, ${plan.toTick.length} ticked, ${plan.toRemove.length} removed.`
	const after = new TaskNote(write.after, target.date).tasks
	const stops = describeStops(
		clockChanges(new TaskNote(write.before, target.date).tasks, after).stopped,
		stopContext(plugin, file.path, write.after)
	)
	showUndoNotice(
		plugin,
		edit,
		[summary, stops].filter((line) => line !== null).join('\n')
	)
}
