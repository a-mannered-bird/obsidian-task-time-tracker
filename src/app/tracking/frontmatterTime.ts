import { type IconName } from 'obsidian'
import type { DailyTarget } from 'core/notes/dailyNotes'
import { setFrontmatterValue } from 'core/model/frontmatter'
import { rewriteNote } from 'core/notes/noteRewrite'
import { BUSY_NOTICE } from 'core/tracking/trackingRun'
import {
	DAY_END_PROPERTY,
	DAY_START_PROPERTY,
	formatLocalDateTime,
	readFrontmatterTime,
} from 'core/model/time'
import {
	DAY_MARK_PROPERTY,
	dayMarkQuestion,
	describeMarkSet,
	dayMarkReminder,
	pastDayMarkDefault,
	previousDayEndQuestion,
	previousDayToEnd,
	type DayMark,
} from 'core/tracking/dayBoundaries'
import { formatTimeOfDay } from 'core/tracking/timeline'
import { firstDayStartRequest } from 'core/tracking/trackingRun'
import {
	dayEndFloor,
	parseDayEnd,
	parseDayStart,
} from 'core/tracking/typedTime'
import { showNotice } from 'app/kit/notice'
import { promptTime } from 'app/kit/timePrompt'
import type TaskTimeTracker from 'main'
import {
	currentTarget,
	isDayPast,
	readTaskNote,
	targetIo,
} from 'app/vault/target'
import { showUndoNotice } from 'app/vault/editHistory'

export type TimeCommand = {
	id: string
	name: string
	icon: IconName
	/** The end of day comes after the start of day and every clock. */
	mark: DayMark
}

export const DAY_START_COMMAND: TimeCommand = {
	id: 'set-day-start',
	name: 'Set start of day',
	icon: 'sunrise',
	mark: 'start',
}

export const DAY_END_COMMAND: TimeCommand = {
	id: 'set-day-end',
	name: 'Set end of day',
	icon: 'sunset',
	mark: 'end',
}

export const TIME_COMMANDS: TimeCommand[] = [DAY_START_COMMAND, DAY_END_COMMAND]

export function registerFrontmatterTimeCommands(plugin: TaskTimeTracker) {
	for (const command of TIME_COMMANDS) {
		plugin.addCommand({
			id: command.id,
			name: command.name,
			icon: command.icon,
			callback: () => void runTimeCommand(plugin, command),
		})
	}
}

/**
 * How a start or end of day is asked: on a past day, as a time of day only
 * (minutes before now mean nothing there), opening on `pastDayMarkDefault`;
 * `endingDay` for End day.
 */
type MarkPrompt = {
	past: boolean
	endingDay?: boolean
	/** Asked unprompted about a day left without it: set apart, in its own words. */
	question?: { title: string; description: string }
	/** Say which clock the time opens on (`dayMarkReminder`). */
	remind?: boolean
}

async function markPrompt(
	plugin: TaskTimeTracker,
	target: DailyTarget,
	endingDay = false
): Promise<MarkPrompt> {
	return { past: await isDayPast(plugin, target.date), endingDay }
}

/** Ask for the time and write it; the time written, or null when dismissed. */
export async function runTimeCommand(
	plugin: TaskTimeTracker,
	command: TimeCommand
): Promise<Date | null> {
	const target = await currentTarget(plugin)
	if (!target) return null
	return promptDayMark(
		plugin,
		target,
		command.mark,
		await markPrompt(plugin, target)
	)
}

/** Ask for the end of day as End day does. */
export async function promptEndOfDay(
	plugin: TaskTimeTracker
): Promise<Date | null> {
	const target = await currentTarget(plugin)
	if (!target) return null
	return promptDayMark(
		plugin,
		target,
		'end',
		await markPrompt(plugin, target, true)
	)
}

const DAY_MARK_ICON: Record<DayMark, IconName> = {
	start: 'sunrise',
	end: 'sunset',
}

/**
 * Once the first clock of `target` starts its day, ask the latest earlier
 * note with clocks for the end of day it lacks, if it does
 * (`previousDayToEnd`). Not for a day that is over: its clocks are added
 * after the fact, when the evening before is no fresher.
 */
export async function askPreviousDayEnd(
	plugin: TaskTimeTracker,
	target: DailyTarget
): Promise<void> {
	if ((await markPrompt(plugin, target)).past) return
	await plugin.vaultTasks.ensureBuilt()
	const note = previousDayToEnd(plugin.vaultTasks.notes(), target.date)
	const file = note && plugin.app.vault.getFileByPath(note.path)
	if (!note || !file) return
	await promptDayMark(
		plugin,
		{ date: note.date, path: note.path, file },
		'end',
		{
			past: true,
			question: previousDayEndQuestion(note.date, new Date()),
			remind: true,
		}
	)
}

/**
 * Ask a note for the start and end of day it lacks, start first, as the
 * daily view's controls do, saying which clock each opens on; dismissing
 * one still asks the next. `showing` is told each one before it is asked.
 */
export async function promptMissingDayMarks(
	plugin: TaskTimeTracker,
	target: DailyTarget,
	missing: DayMark[],
	showing: (mark: DayMark) => void
): Promise<void> {
	for (const mark of missing) {
		showing(mark)
		await promptDayMark(plugin, target, mark, {
			...(await markPrompt(plugin, target)),
			remind: true,
		})
	}
}

/**
 * After the first clock of a past day without a start of day, ask when the
 * day started, as the tracking commands do on the first task; opens on the
 * clock's start, never later. The time written, or null when dismissed.
 */
export async function promptFirstDayStart(
	plugin: TaskTimeTracker,
	target: DailyTarget,
	firstClock: Date
): Promise<Date | null> {
	const time = await promptTime(plugin.app, {
		...firstDayStartRequest(firstClock, target.date),
		timeOnly: firstClock,
	})
	if (time === null) return null
	await writeDayTime(plugin, target, 'start', time)
	return time
}

/**
 * Ask for a note's start or end of day and write it; the time written, or
 * null when dismissed.
 */
export async function promptDayMark(
	plugin: TaskTimeTracker,
	target: DailyTarget,
	mark: DayMark,
	how: MarkPrompt = { past: false }
): Promise<Date | null> {
	const { app } = plugin
	const frontmatter =
		target.file && app.metadataCache.getFileCache(target.file)?.frontmatter
	const dayStart = readFrontmatterTime(frontmatter?.[DAY_START_PROPERTY])
	const dayEnd = readFrontmatterTime(frontmatter?.[DAY_END_PROPERTY])
	const tasks = target.file
		? (await readTaskNote(plugin, target.file)).tasks
		: []
	const floor = mark === 'end' ? dayEndFloor(tasks, dayStart) : null
	const time = await promptTime(app, {
		timeOnly: how.past
			? pastDayMarkDefault(
					mark,
					tasks,
					target.date,
					{ dayStart, dayEnd },
					how.endingDay
				)
			: undefined,
		title:
			how.question?.title ?? dayMarkQuestion(mark, target.date, new Date()),
		description:
			how.question?.description ??
			(mark === 'start' && dayEnd
				? `No later than the end of day, ${formatTimeOfDay(dayEnd)}.`
				: undefined),
		warning: how.question ? DAY_MARK_ICON[mark] : undefined,
		reminder: how.remind
			? (dayMarkReminder(tasks, mark, target.date) ?? undefined)
			: undefined,
		verb: 'Set',
		parse: (text, now) =>
			mark === 'end'
				? parseDayEnd(text, target.date, floor, now)
				: parseDayStart(text, target.date, dayEnd, now),
	})
	if (time === null) return null
	await writeDayTime(plugin, target, mark, time)
	return time
}

/**
 * Write a start or end of day to the note's frontmatter, with a notice
 * offering Change and Undo. True when the note holds it.
 */
export async function writeDayTime(
	plugin: TaskTimeTracker,
	target: DailyTarget,
	mark: DayMark,
	time: Date
): Promise<boolean> {
	const edit = plugin.history.begin()
	const outcome = await rewriteNote(targetIo(plugin, target, edit), (content) =>
		setFrontmatterValue(
			content,
			DAY_MARK_PROPERTY[mark],
			formatLocalDateTime(time)
		)
	)
	if (outcome === 'busy') showNotice(BUSY_NOTICE)
	if (outcome !== 'written') return outcome === 'unchanged'
	showUndoNotice(plugin, edit, describeMarkSet(mark, time, new Date()), [
		{
			label: 'Change',
			run: () =>
				void markPrompt(plugin, target).then((how) =>
					promptDayMark(plugin, target, mark, how)
				),
		},
	])
	return true
}
