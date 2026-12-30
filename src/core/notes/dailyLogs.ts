import type { TFile } from 'obsidian'
import type { TagGoal } from 'core/model/types/goals'
import type { Task } from 'core/model/types/tasks'
import { parseTasks } from 'core/model/parser'
import { isPastNote } from './dailyNotes'
import { readTagGoals, TAG_GOALS_PROPERTY } from 'core/model/tagGoals'
import {
	DAY_END_PROPERTY,
	DAY_START_PROPERTY,
	readFrontmatterTime,
} from 'core/model/time'

export type DailyLog = {
	date: Date
	file: TFile
	tasks: Task[]
	dayStart: Date | null
	dayEnd: Date | null
	tagGoals: TagGoal[]
}

/**
 * One note changed (`log`) or went away (`log: null`). Listeners receive
 * `undefined` instead when the whole cache was invalidated (see clear).
 */
export type DailyLogChange = {
	path: string
	log: DailyLog | null
	/**
	 * The note as it was cached before the change, with the file's mtime back
	 * then; null when it was not cached.
	 */
	previous: { log: DailyLog; mtime: number } | null
	/**
	 * Made on this device, by the plugin or the user typing in an editor;
	 * false for a write from outside (a sync, another app).
	 */
	local: boolean
}

/** Where the stats read the daily logs from (the vault's DailyLogStore). */
export interface DailyLogSource {
	/** Existing daily notes between the two dates, inclusive, oldest first. */
	loadRange(from: Date, to: Date): Promise<DailyLog[]>
	/** Date of the oldest daily note, or null when there is none. */
	earliestDate(): Date | null
	/**
	 * Date of the latest daily note up to `now` whose day began (see
	 * isOnlyPlanned), or null when there is none.
	 */
	latestDate(now: Date): Promise<Date | null>
}

/**
 * Whether the day may still go on in the note: it holds a clock or a goal,
 * and no end of day closed it.
 */
export function isDayGoingOn(
	log: Pick<DailyLog, 'tasks' | 'tagGoals' | 'dayEnd'>
): boolean {
	if (log.dayEnd) return false
	return (
		log.tagGoals.length > 0 ||
		log.tasks.some((task) => task.clocks.length > 0 || task.goals.length > 0)
	)
}

/**
 * Whether the note was only prepared for its day: it holds an estimate, and
 * nothing that happened yet, that is no clock nor start or end of day whose
 * time has come, no ticked task and no goal result. Its tasks, goals and other
 * text tell nothing, as a template brings them. Such a note does not end the
 * day before; one without an estimate does, being how a day is started by hand.
 */
export function isOnlyPlanned(
	note: Pick<DailyLog, 'tasks' | 'dayStart' | 'dayEnd'>,
	now: Date
): boolean {
	if (
		!note.tasks.some((task) =>
			task.estimates.some(({ minutes }) => minutes !== null)
		)
	)
		return false
	const came = (at: Date | null) => at !== null && at <= now
	return (
		!came(note.dayStart) &&
		!came(note.dayEnd) &&
		!note.tasks.some(
			(task) =>
				task.ticked ||
				task.clocks.some((clock) => came(clock.start)) ||
				task.goals.some(
					(goal) => goal.kind !== 'time' && goal.achieved !== null
				)
		)
	)
}

/**
 * Whether the day of `date` is over, so the tracker no longer starts or stops
 * clocks there, only sets them after the fact (see isPastNote). `nextDay` is
 * the note of the day after it, when there is one.
 */
export function isPastDay(
	date: Date,
	nextDay: DailyLog | null,
	now: Date
): boolean {
	const ends = nextDay && nextDay.date <= now && !isOnlyPlanned(nextDay, now)
	return isPastNote(date, ends ? nextDay.date : null, now)
}

/**
 * Whether yesterday stays the current day past midnight: its day began and
 * goes on, and today's note does not exist or is only planned.
 */
export function isDayCarriedOver(
	yesterday: Omit<DailyLog, 'date' | 'file'>,
	today: Omit<DailyLog, 'date' | 'file'> | null,
	now: Date
): boolean {
	return (
		isDayGoingOn(yesterday) &&
		!isOnlyPlanned(yesterday, now) &&
		(today === null || isOnlyPlanned(today, now))
	)
}

/** The daily log of a note from its content and frontmatter. */
export function buildDailyLog(
	file: TFile,
	date: Date,
	content: string,
	frontmatter: Record<string, unknown>
): DailyLog {
	return {
		date,
		file,
		tasks: parseTasks(content.split('\n'), date),
		dayStart: readFrontmatterTime(frontmatter[DAY_START_PROPERTY]),
		dayEnd: readFrontmatterTime(frontmatter[DAY_END_PROPERTY]),
		tagGoals: readTagGoals(frontmatter[TAG_GOALS_PROPERTY]),
	}
}
