import { GOAL_PERIODS } from 'core/model/goals'
import type { GoalPeriod } from 'core/model/types/goals'
import type { MeasuredOn } from './measures'

/** What a series follows, as `of` names it. */
export type Subject =
	| { kind: 'all' }
	| { kind: 'task'; name: string }
	| { kind: 'tag'; tag: string }
	| GoalSubject
	| { kind: 'perfect-days' }
	| { kind: 'day' }

/**
 * A goal as a block names it, `Run / distance` or `#work / time @week`: the
 * task or tag, the metric (null for time) and, when written, its period.
 */
export type GoalSubject = {
	kind: 'goal'
	owner: string
	metric: string | null
	period: GoalPeriod | null
}

/** `each task`, `each tag in Run`, `each goal in #sport`. */
export type Each = { each: 'task' | 'tag' | 'goal'; in: string | null }

export const PERFECT_DAYS = 'perfect days'
const TIME_METRIC = 'time'
const EACH = /^each (task|tag|goal)(?: in (.+))?$/
const GOAL_SEPARATOR = ' / '
const PERIOD_SUFFIX = / @(day|week|month|year)$/

export function isTag(name: string): boolean {
	return name.startsWith('#')
}

export function parseEach(text: string): Each | null {
	const match = EACH.exec(text.trim())
	if (!match) return null
	const [, each, within] = match
	return each === 'task' || each === 'tag' || each === 'goal'
		? { each, in: within?.trim() ?? null }
		: null
}

/**
 * One entry of `of`, read for what its measure is measured on, so that no
 * name is ambiguous: a task may be called `perfect days` or hold a ` / `,
 * since only measures of goals read those. The metric comes after the last
 * ` / `, which a metric's name cannot hold. Null when a goal is expected and
 * the text names none.
 */
export function parseSubject(text: string, on: MeasuredOn): Subject | null {
	const trimmed = text.trim()
	if (on === 'day') return { kind: 'day' }
	if (on === 'work') {
		return isTag(trimmed)
			? { kind: 'tag', tag: trimmed }
			: { kind: 'task', name: trimmed }
	}
	if (trimmed === PERFECT_DAYS) return { kind: 'perfect-days' }
	const at = trimmed.lastIndexOf(GOAL_SEPARATOR)
	if (at <= 0) return null
	const rest = trimmed.slice(at + GOAL_SEPARATOR.length)
	const suffix = PERIOD_SUFFIX.exec(rest)
	const metric = (suffix ? rest.slice(0, suffix.index) : rest).trim()
	if (!metric) return null
	return {
		kind: 'goal',
		owner: trimmed.slice(0, at).trim(),
		metric: metric === TIME_METRIC ? null : metric,
		period: GOAL_PERIODS.find((period) => period === suffix?.[1]) ?? null,
	}
}

/** The subject as `of` writes it; empty for everything and for the day. */
export function formatSubject(subject: Subject): string {
	switch (subject.kind) {
		case 'all':
		case 'day':
			return ''
		case 'task':
			return subject.name
		case 'tag':
			return subject.tag
		case 'perfect-days':
			return PERFECT_DAYS
		case 'goal': {
			const goal = `${subject.owner}${GOAL_SEPARATOR}${subject.metric ?? TIME_METRIC}`
			return subject.period === null ? goal : `${goal} @${subject.period}`
		}
	}
}

/** The subject as a legend or a row names it. */
export function subjectLabel(subject: Subject): string {
	switch (subject.kind) {
		case 'all':
			return 'Everything'
		case 'day':
			return ''
		case 'perfect-days':
			return 'Perfect days'
		case 'goal': {
			const goal = `${subject.owner} · ${subject.metric ?? TIME_METRIC}`
			return subject.period === null || subject.period === 'day'
				? goal
				: `${goal} per ${subject.period}`
		}
		default:
			return formatSubject(subject)
	}
}
