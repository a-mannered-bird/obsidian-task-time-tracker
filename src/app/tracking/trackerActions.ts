import { type TFile } from 'obsidian'
import type { DailyLog } from 'core/notes/dailyLogs'
import { rewriteNote, type RewriteOutcome } from 'core/notes/noteRewrite'
import { setNoteTaskTags } from 'core/tracking/rowTags'
import type { ClockTarget } from 'core/tracking/timeline'
import {
	defaultClockTimes,
	describeClockDay,
	parseClockTimes,
} from 'core/tracking/setClock'
import {
	describeTagsChanged,
	describeTaskMove,
	moveTaskLine,
	removeTaskLine,
	taskRemovalToConfirm,
	isLeftRunning,
	staleStopDefault,
	type TaskMove,
} from 'core/tracking/tracker'
import {
	askingTime,
	type TaskChoice,
	type ToggleOptions,
} from 'core/tracking/toggle'
import { NOTICE_ICON, noticeTask } from 'core/model/noticeText'
import { BUSY_NOTICE, CLOCKS_CHANGED_NOTICE } from 'core/tracking/trackingRun'
import {
	describeStart,
	parseEndTime,
	parseStartTime,
} from 'core/tracking/typedTime'
import { confirmAction } from 'app/kit/ConfirmActionModal'
import { promptClock } from './SetClockModal'
import { showNotice } from 'app/kit/notice'
import { askOnTick } from './noteFieldActions'
import { promptTime } from 'app/kit/timePrompt'
import type TaskTimeTracker from 'main'
import { promptFirstDayStart } from './frontmatterTime'
import { promptDayEndWhenOver } from './overnight'
import {
	addClockTo,
	finishClockLine,
	retimeClockLine,
} from 'app/timeline/timelineEdits'
import { noteIo, readNoteContent } from 'app/vault/target'
import { runTrackingSteps, setTaskTicked } from './tracking'
import { commitSilently, showUndoNotice } from 'app/vault/editHistory'
import { isTrackerInView } from 'app/vault/trackerInView'

/**
 * How the user started a task in the tracker tab: Start while nothing ran,
 * Switch (stopping what runs), alongside what runs, or alongside from when
 * the last task ended (the row menu).
 */
export type StartMode = 'start' | 'switch' | 'alongside' | 'fromLastEnd'

/**
 * Start the chosen task, added to the note when it is new. Start and
 * alongside only ever start it: something may have started elsewhere since
 * the tab showed nothing running, and the user did not ask to stop it.
 */
export function startTask(
	plugin: TaskTimeTracker,
	choice: TaskChoice,
	mode: StartMode
): Promise<void> {
	return runFromTab(plugin, [startStep(mode)], choice)
}

/** Start the chosen task like `startTask`, at a time asked first. */
export function startTaskAt(
	plugin: TaskTimeTracker,
	choice: TaskChoice,
	mode: Exclude<StartMode, 'fromLastEnd'>
): Promise<void> {
	return runFromTab(plugin, [askingTime(startStep(mode))], choice)
}

function startStep(mode: StartMode): ToggleOptions {
	return mode === 'switch'
		? { switch: true }
		: { targetState: 'on', fromLastTask: mode === 'fromLastEnd' }
}

/** Stop running tasks at one time; `done` also ticks them. */
export function stopTasks(
	plugin: TaskTimeTracker,
	names: string[],
	done: boolean
): Promise<void> {
	return runFromTab(plugin, [
		{ taskNames: names, targetState: 'off', tick: done },
	])
}

/**
 * Complete a task as its Tracker checkbox does: a running clock stops now,
 * one left running from a day that is over asks when it stopped.
 */
export function completeTask(
	plugin: TaskTimeTracker,
	log: DailyLog,
	taskName: string,
	past: boolean
): Promise<void> {
	const start = log.tasks
		.filter((task) => task.name === taskName)
		.flatMap((task) => task.clocks)
		.find((clock) => clock.end === null)?.start
	if (!start) return setTaskTicked(plugin, taskName, true)
	return isLeftRunning(start, log.date, past)
		? setStop(plugin, log, taskName, start, past, true)
		: stopTasks(plugin, [taskName], true)
}

/** Ask when the interruption started and pause the running tasks there. */
export function startInterruption(plugin: TaskTimeTracker): Promise<void> {
	return runFromTab(plugin, [askingTime({ switch: true, interruption: true })])
}

/** End the interruption now, then say what it was; the paused tasks resume. */
export function endInterruption(plugin: TaskTimeTracker): Promise<void> {
	return runFromTab(plugin, [{ switch: true, interruption: true }])
}

/**
 * End the interruption after a duration typed from its start, then say
 * what it was; the paused tasks resume at that time.
 */
export function setInterruptionDuration(
	plugin: TaskTimeTracker
): Promise<void> {
	return runFromTab(plugin, [
		{ switch: true, interruption: true, setDuration: true },
	])
}

/**
 * End the interruption at a typed time, then say what it was; the paused
 * tasks resume at that time.
 */
export function setInterruptionStop(plugin: TaskTimeTracker): Promise<void> {
	return runFromTab(plugin, [
		{ switch: true, interruption: true, timeTravel: true },
	])
}

/** Stop a running task at the moment the last stopped task ended. */
export function stopFromLastEnd(
	plugin: TaskTimeTracker,
	taskName: string
): Promise<void> {
	return runFromTab(plugin, [
		{ taskName, targetState: 'off', fromLastTask: true },
	])
}

/** Ask how long the running clock lasted and stop it there. */
export function setDuration(
	plugin: TaskTimeTracker,
	taskName: string
): Promise<void> {
	return runFromTab(plugin, [{ taskName, setDuration: true }])
}

/** Move the task's running clock to a task picked next. */
export function migrateClock(
	plugin: TaskTimeTracker,
	taskName: string
): Promise<void> {
	return runFromTab(plugin, [
		{ taskName, migrate: true, placeholder: 'Which task to migrate to?' },
	])
}

/** Move the task's lines up or down among the tasks of its section. */
export async function moveTask(
	plugin: TaskTimeTracker,
	file: TFile,
	taskName: string,
	move: TaskMove
): Promise<void> {
	const edit = plugin.history.begin()
	wrote(
		await rewriteNote(noteIo(plugin, file, edit), (content, day) =>
			moveTaskLine(content, day, taskName, move)
		)
	)
	commitSilently(plugin, edit, describeTaskMove(taskName, move))
}

/** Give the task's line in this note exactly these tags; true when written. */
export async function setTaskTags(
	plugin: TaskTimeTracker,
	file: TFile,
	taskName: string,
	tags: string[]
): Promise<boolean> {
	const edit = plugin.history.begin()
	const written = wrote(
		await rewriteNote(noteIo(plugin, file, edit), (content) =>
			setNoteTaskTags(content, taskName, tags)
		)
	)
	commitSilently(plugin, edit, describeTagsChanged(taskName))
	return written
}

/**
 * Remove the task line and the plugin's lines under it from this note only,
 * asking first when there are any; the vault-wide deletion is in Manage tasks.
 */
export async function deleteTaskFromNote(
	plugin: TaskTimeTracker,
	file: TFile,
	taskName: string
): Promise<void> {
	const removal = taskRemovalToConfirm(
		await readNoteContent(plugin, file),
		taskName
	)
	if (removal) {
		const { message, before, after } = removal
		const confirmed = await confirmAction(plugin.app, {
			title: `Delete "${taskName}"`,
			message: [message],
			diff: { before, after },
			confirmText: 'Delete',
		})
		if (!confirmed) return
	}
	const edit = plugin.history.begin()
	wrote(
		await rewriteNote(noteIo(plugin, file, edit), (current, day) =>
			removeTaskLine(current, day, taskName)
		)
	)
	showUndoNotice(
		plugin,
		edit,
		`${NOTICE_ICON.remove} Deleted ${noticeTask(taskName)} from this note.`
	)
}

/**
 * Run the steps from the tab. Never on a past day, where the tab only sets
 * clocks (`isPastDay`): the latest note tracks at now, even past midnight.
 */
function runFromTab(
	plugin: TaskTimeTracker,
	steps: ToggleOptions[],
	choice?: TaskChoice
): Promise<void> {
	return runTrackingSteps(plugin, steps, { choice, fromTab: true })
}

/** Ask when a running clock really started and move its start there. */
export async function changeStart(
	plugin: TaskTimeTracker,
	file: TFile,
	taskName: string,
	start: Date
): Promise<void> {
	const at = await promptTime(plugin.app, {
		title: `Change when ${taskName} started`,
		description: describeStart(start, new Date()),
		verb: 'Starts',
		parse: (text, now) => parseStartTime(text, start, now),
		confirmText: 'Change',
	})
	if (!at) return
	await retimeClockLine(
		plugin,
		file,
		{ taskName, start, end: null },
		{ start: at, end: null },
		{ notify: !isTrackerInView(file.path) }
	)
}

/**
 * Ask when a running clock stopped and close it there; with `tick`, tick
 * its task in the same write, as Done does. A clock left running from a
 * day that is over (`isLeftRunning`) asks for a time of day only, then for
 * the note's end of day when that was the note's last running clock.
 */
export async function setStop(
	plugin: TaskTimeTracker,
	log: DailyLog,
	taskName: string,
	start: Date,
	past: boolean,
	tick = false
): Promise<void> {
	const now = new Date()
	const stale = isLeftRunning(start, log.date, past)
	const at = await promptTime(plugin.app, {
		title: `When does "${taskName}" stop?`,
		description: describeStart(start, now),
		verb: 'Stops',
		parse: (text, now) => parseEndTime(text, start, now),
		timeOnly: stale ? staleStopDefault(start, log.dayEnd) : undefined,
		confirmText: tick ? 'Done' : 'Stop',
	})
	if (!at) return
	const key = { taskName, start, end: null }
	const options = { notify: !isTrackerInView(log.file.path) }
	const stopped = tick
		? await finishClockLine(plugin, log.file, key, at, options)
		: await retimeClockLine(plugin, log.file, key, { start, end: at }, options)
	if (!stopped) return
	if (tick) await askOnTick(plugin, log.file, [taskName], { notice: false })
	if (stale) await promptDayEndWhenOver(plugin, log)
}

/**
 * Ask for a clock's start and end on the note's day and give it to the
 * task, added to the note when new (Undo takes both back): how a past
 * day's tasks get their time, as nothing runs there. Dismissed, nothing
 * is written. The day's first clock then asks when the day started, when
 * the note does not say, as starting the first task does.
 */
export async function setClock(
	plugin: TaskTimeTracker,
	log: DailyLog,
	target: ClockTarget
): Promise<void> {
	const clocks =
		log.tasks.find((task) => task.name === target.name)?.clocks ?? []
	const times = await promptClock(plugin.app, {
		title: `Add a clock to "${target.name}"`,
		description: describeClockDay(log.date, new Date()),
		initial: defaultClockTimes(log.tasks, log.date, log.dayStart),
		parse: (start, end) => parseClockTimes(start, end, log.date, clocks),
	})
	if (!times || !(await addClockTo(plugin, log.file, target, times))) return
	const firstClock = log.tasks.every((task) => task.clocks.length === 0)
	if (firstClock && !log.dayStart) {
		const day = { date: log.date, path: log.file.path, file: log.file }
		await promptFirstDayStart(plugin, day, times.start)
	}
}

/** Tell about a write that did not happen; true when it did. */
function wrote(outcome: RewriteOutcome): boolean {
	if (outcome === 'gone') showNotice(CLOCKS_CHANGED_NOTICE)
	if (outcome === 'busy') showNotice(BUSY_NOTICE)
	return outcome === 'written'
}
