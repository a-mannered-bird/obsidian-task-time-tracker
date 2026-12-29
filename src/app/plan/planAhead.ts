import type { TFile } from 'obsidian'
import type { DailyLog } from 'core/notes/dailyLogs'
import { addDays, startOfDay, targetOf } from 'core/notes/dailyNotes'
import { rewriteNote } from 'core/notes/noteRewrite'
import {
	raiseEstimate,
	takeRemaining,
	writeEstimates,
	type TakenEstimate,
} from 'core/plan/planEdits'
import { describeMovedToDay } from 'core/plan/planText'
import { showUndoNotice } from 'app/vault/editHistory'
import {
	currentDayTarget,
	currentTarget,
	ensureTargetFile,
	noteIo,
	wrote,
} from 'app/vault/target'
import type TaskTimeTracker from 'main'

/** The note being created: a second press waits for it, not for another. */
let creating: Promise<TFile> | null = null

/** The day's note, created from the template when it does not exist yet. */
export async function noteToPlan(
	plugin: TaskTimeTracker,
	date: Date
): Promise<TFile | null> {
	if (creating) await creating.catch(() => null)
	const config = plugin.getDailyNotesConfig()
	if (!config) return null
	creating = ensureTargetFile(plugin, targetOf(plugin.app, config, date))
	try {
		return await creating
	} finally {
		creating = null
	}
}

/**
 * Move what is left of a task's estimate to the note of another day, created
 * if need be: both notes change in one edit. An undo takes both changes
 * back, but leaves the note, as for any note an action created.
 */
export async function moveToDay(
	plugin: TaskTimeTracker,
	{ file }: DailyLog,
	name: string,
	date: Date
): Promise<void> {
	const config = plugin.getDailyNotesConfig()
	// Created first: failing there leaves the estimate where it was.
	const target = await noteToPlan(plugin, date)
	if (!config || !target) return
	const now = new Date()
	const edit = plugin.history.begin()
	const source = noteIo(plugin, file, edit)
	// The last ones are what was written: a note changed meanwhile is redone.
	const attempts: TakenEstimate[] = []
	const outcome = await rewriteNote(source, (content, day) => {
		const taken = takeRemaining(content, day, name, now)
		if (taken) attempts.push(taken)
		return taken?.content ?? null
	})
	const taken = attempts[attempts.length - 1]
	if (!wrote(outcome) || !taken) return
	const { minutes, estimate, task } = taken
	const totals: number[] = []
	const added = await rewriteNote(
		noteIo(plugin, target, edit),
		(content, day) => {
			const raised = raiseEstimate(content, day, task, minutes)
			totals.push(raised.total)
			return raised.content
		}
	)
	if (!wrote(added)) {
		await rewriteNote(source, (content, day) =>
			writeEstimates(content, day, [
				{ name, minutes: estimate, tags: [], goals: [] },
			])
		)
		return
	}
	const currentDay = (await currentDayTarget(plugin, config, now)).date
	const total = totals[totals.length - 1] ?? minutes
	showUndoNotice(
		plugin,
		edit,
		describeMovedToDay(name, date, currentDay, { minutes, total })
	)
}

/** The day after the note shown, or after the current day from a past note. */
async function planNextDay(plugin: TaskTimeTracker): Promise<void> {
	const target = await currentTarget(plugin)
	const config = plugin.getDailyNotesConfig()
	if (!target || !config) return
	const now = new Date()
	const after = addDays(target.date, 1)
	const date =
		after >= startOfDay(now)
			? after
			: addDays((await currentDayTarget(plugin, config, now)).date, 1)
	const file = await noteToPlan(plugin, date)
	if (!file) return
	await plugin.app.workspace.getLeaf(false).openFile(file)
	await plugin.openDailyViewTab('plan')
}

export function registerPlanNextDayCommand(plugin: TaskTimeTracker) {
	plugin.addCommand({
		id: 'plan-next-day',
		name: 'Plan the next day',
		icon: 'calendar-plus',
		callback: () => void planNextDay(plugin),
	})
}
