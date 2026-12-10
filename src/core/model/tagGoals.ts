import type { TagGoal } from 'core/model/types/goals'
import type { Task } from 'core/model/types/tasks'
import { readFrontmatterList, setFrontmatterList } from './frontmatter'
import {
	formatGoalMinutes,
	formatPeriod,
	parseGoalDuration,
	splitPeriod,
} from './goals'
import { intervalMinutes, mergeIntervals, tasksToIntervals } from './intervals'
import { parseTaskInput } from './parser'

export const TAG_GOALS_PROPERTY = 'tag_goals'

/**
 * One `tag_goals` entry, `#work 6h`, `#leisure <2h` or `#work 30h @week`;
 * null when malformed.
 */
export function parseTagGoal(entry: string): TagGoal | null {
	const match = /^\s*(\S+)\s+(.+)$/.exec(entry)
	if (!match) return null
	const { name, tags } = parseTaskInput(match[1]!)
	const split = splitPeriod(match[2]!.trim())
	if ('problem' in split) return null
	const duration = parseGoalDuration(split.body)
	if (name !== '' || tags.length !== 1 || !duration) return null
	return { tag: tags[0]!, ...duration, period: split.period }
}

/** What tells a note's tag goals apart: one per tag and period. */
export type TagGoalKey = Pick<TagGoal, 'tag' | 'period'>

export function sameTagGoal(goal: TagGoal | null, key: TagGoalKey): boolean {
	return goal?.tag === key.tag && goal.period === key.period
}

/**
 * The tag goals of a note's `tag_goals` property, as Obsidian reads it: a
 * list of strings (a single string is taken as a list of one). Malformed
 * entries are skipped.
 */
export function readTagGoals(value: unknown): TagGoal[] {
	const entries: unknown[] = Array.isArray(value) ? value : [value]
	return entries.flatMap((entry) => {
		const goal = typeof entry === 'string' ? parseTagGoal(entry) : null
		return goal ? [goal] : []
	})
}

/** A `tag_goals` entry as the plugin writes it. */
export function formatTagGoal(goal: TagGoal): string {
	const period = formatPeriod(goal.period)
	const target = `${goal.atMost ? '<' : ''}${formatGoalMinutes(goal.minutes)}`
	return `${goal.tag} ${target}${period ? ` ${period}` : ''}`
}

/** The note's `tag_goals` entries as written, read from its text. */
function noteEntries(content: string): string[] {
	return readFrontmatterList(content, TAG_GOALS_PROPERTY) ?? []
}

/** The note's tag goals, read from its text (what the edits below see). */
export function noteTagGoals(content: string): TagGoal[] {
	return readTagGoals(noteEntries(content))
}

/**
 * The note with these tag goals set: each replaces the entry of its tag and
 * period, or is added after the others, which stay as written.
 */
export function setTagGoals(content: string, goals: TagGoal[]): string {
	const entries = noteEntries(content)
	for (const goal of goals) {
		const index = entries.findIndex((entry) =>
			sameTagGoal(parseTagGoal(entry), goal)
		)
		if (index === -1) entries.push(formatTagGoal(goal))
		else entries[index] = formatTagGoal(goal)
	}
	return setFrontmatterList(content, TAG_GOALS_PROPERTY, entries)
}

/** The note with the tag goal changed by `update`; null when it is gone. */
export function updateTagGoal(
	content: string,
	key: TagGoalKey,
	update: (goal: TagGoal) => TagGoal
): string | null {
	const goal = noteTagGoals(content).find((g) => sameTagGoal(g, key))
	return goal ? setTagGoals(content, [update(goal)]) : null
}

/**
 * The note without the tag goals `matches` picks, and without the property
 * once empty; null when there is nothing to remove.
 */
export function removeTagGoals(
	content: string,
	matches: (goal: TagGoal) => boolean
): string | null {
	const entries = noteEntries(content)
	const kept = entries.filter((entry) => {
		const goal = parseTagGoal(entry)
		return !goal || !matches(goal)
	})
	if (kept.length === entries.length) return null
	return setFrontmatterList(content, TAG_GOALS_PROPERTY, kept)
}

/**
 * The time covered by the tasks carrying the tag: their clocks unioned, so
 * two of them running together count once. Running clocks count up to now.
 */
export function tagCoveredMinutes(
	tasks: Task[],
	tag: string,
	now: Date
): number {
	const tagged = tasks.filter((task) => task.tags.includes(tag))
	return mergeIntervals(tasksToIntervals(tagged, now)).reduce(
		(sum, interval) => sum + intervalMinutes(interval),
		0
	)
}
