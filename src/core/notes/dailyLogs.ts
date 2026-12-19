import type { TFile } from 'obsidian'
import type { TagGoal } from 'core/model/types/goals'
import type { Task } from 'core/model/types/tasks'
import { parseTasks } from 'core/model/parser'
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
	/** Date of the latest daily note up to `now`, or null when there is none. */
	latestDate(now: Date): Date | null
}

/**
 * Whether the day may still go on in the note: it holds a clock or a goal,
 * and no end of day closed it.
 */
export function isDayGoingOn(log: DailyLog): boolean {
	if (log.dayEnd) return false
	return (
		log.tagGoals.length > 0 ||
		log.tasks.some((task) => task.clocks.length > 0 || task.goals.length > 0)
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
