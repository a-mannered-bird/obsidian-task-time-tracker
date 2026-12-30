import { sumEstimates } from 'core/model/estimate'
import {
	clockToInterval,
	tasksToIntervals,
	uncoveredMinutes,
} from 'core/model/intervals'
import { getMinutesBetween, toEpochMinute } from 'core/model/time'
import type { MinutesByKey, Task } from 'core/model/types/tasks'
import type { DailyLog } from 'core/notes/dailyLogs'
import { isPastNote, startOfDay } from 'core/notes/dailyNotes'
import { goalCards, isDayOver, tagGoalCards } from 'core/goals/goalCards'
import type { GoalCard } from 'core/goals/goalCards'
import { isTag, type Subject } from './subjects'
import { DEFAULT_WEEK_START } from 'core/notes/periods'
import { defaultAggregationRuleOf } from 'core/model/goals'

type RunningTask = { name: string; tags: string[] }

/** Minutes of a day during which the same tasks ran. */
type Stretch = { minutes: number; running: RunningTask[] }

/** One task of a day, all of its lines in the note together. */
export type DayTask = {
	name: string
	tags: string[]
	done: boolean
	estimate: number | null
	/** Its overlapping clocks count once. */
	minutes: number
}

/** All that a day tells the statistics, worked out once from its note. */
export type DayFacts = {
	log: DailyLog
	stretches: Stretch[]
	tasks: DayTask[]
	byTask: MinutesByKey
	byTag: MinutesByKey
	/** Minutes during which at least one task ran. */
	covered: number
	/** The goals judged that day alone, each once. */
	goals: GoalCard[]
	/** Minutes since midnight; a day ending past it exceeds 1440. */
	dayStart: number | null
	dayEnd: number | null
	dayOver: boolean
}

type Boundary = { at: number; delta: 1 | -1; line: Task }

/**
 * The day cut where a clock starts or ends: between two such points the
 * running tasks are the same, so every figure on time is a sum of stretches.
 */
function stretchesOf(tasks: Task[], now: Date): Stretch[] {
	const boundaries: Boundary[] = []
	for (const line of tasks) {
		for (const clock of line.clocks) {
			const interval = clockToInterval(clock, now)
			const start = toEpochMinute(interval.start)
			const end = toEpochMinute(interval.end)
			if (end <= start) continue
			boundaries.push(
				{ at: start, delta: 1, line },
				{ at: end, delta: -1, line }
			)
		}
	}
	boundaries.sort((a, b) => a.at - b.at)

	const lines = new Map<Task, number>()
	const stretches: Stretch[] = []
	for (const [i, { at, delta, line }] of boundaries.entries()) {
		const count = (lines.get(line) ?? 0) + delta
		if (count > 0) lines.set(line, count)
		else lines.delete(line)
		const next = boundaries[i + 1]
		if (!next || next.at === at || lines.size === 0) continue
		stretches.push({
			minutes: next.at - at,
			running: runningTasks([...lines.keys()]),
		})
	}
	return stretches
}

/** A task running on two of its lines is one task, with the tags of both. */
function runningTasks(lines: Task[]): RunningTask[] {
	const byName = new Map<string, RunningTask>()
	for (const { name, tags } of lines) {
		const known = byName.get(name)
		byName.set(name, {
			name,
			tags: known ? [...new Set([...known.tags, ...tags])] : tags,
		})
	}
	return [...byName.values()]
}

function dayTasks(tasks: Task[], byTask: MinutesByKey): DayTask[] {
	const names = [...new Set(tasks.map((task) => task.name))]
	return names.map((name) => {
		const lines = tasks.filter((task) => task.name === name)
		return {
			name,
			tags: [...new Set(lines.flatMap((line) => line.tags))],
			done: lines.every((line) => line.ticked),
			estimate: sumEstimates(lines.flatMap((line) => line.estimates)),
			minutes: byTask[name] ?? 0,
		}
	})
}

/** The cards of the goals judged on the day alone, the first of each kept. */
function dayGoals(log: DailyLog, now: Date, dayOver: boolean): GoalCard[] {
	const ofDay = log.tasks.map((task) => ({
		...task,
		goals: task.goals.filter((goal) => goal.period === 'day'),
	}))
	// Only a period's goal reads the other notes and rules.
	const context = {
		date: log.date,
		notes: [],
		weekStart: DEFAULT_WEEK_START,
		ruleOf: defaultAggregationRuleOf,
	}
	const cards = [
		...goalCards(ofDay, now, dayOver, context),
		...tagGoalCards(
			log.tagGoals.filter((goal) => goal.period === 'day'),
			log.tasks,
			now,
			dayOver,
			context
		),
	]
	const byId = new Map<string, GoalCard>()
	for (const card of cards) if (!byId.has(card.id)) byId.set(card.id, card)
	return [...byId.values()]
}

function computeDayFacts(log: DailyLog, now: Date): DayFacts {
	const stretches = stretchesOf(log.tasks, now)
	const byTask: MinutesByKey = {}
	const byTag: MinutesByKey = {}
	let covered = 0
	for (const { minutes, running } of stretches) {
		covered += minutes
		for (const { name } of running) byTask[name] = (byTask[name] ?? 0) + minutes
		for (const tag of new Set(running.flatMap(({ tags }) => tags)))
			byTag[tag] = (byTag[tag] ?? 0) + minutes
	}
	const midnight = startOfDay(log.date)
	const dayOver = isDayOver(log, now)
	return {
		log,
		stretches,
		tasks: dayTasks(log.tasks, byTask),
		byTask,
		byTag,
		covered,
		goals: dayGoals(log, now, dayOver),
		dayStart: log.dayStart && getMinutesBetween(midnight, log.dayStart),
		dayEnd: log.dayEnd && getMinutesBetween(midnight, log.dayEnd),
		dayOver,
	}
}

const settled = new WeakMap<DailyLog, DayFacts>()

/**
 * The facts of a day, kept with its note: the note's log is a new object once
 * it changes. A day still going on is worked out again each time, as its
 * running clocks and open goals move with `now`.
 */
export function dayFacts(log: DailyLog, now: Date): DayFacts {
	const known = settled.get(log)
	if (known) return known
	const facts = computeDayFacts(log, now)
	const running = log.tasks.some((task) =>
		task.clocks.some((clock) => clock.end === null)
	)
	if (facts.dayOver && !running) settled.set(log, facts)
	return facts
}

/** Which part of a subject's time counts, as `when` says it. */
export type When =
	| { kind: 'alone' }
	| { kind: 'shared' }
	| { kind: 'with'; name: string }

function matches(task: RunningTask, subject: Subject): boolean {
	switch (subject.kind) {
		case 'all':
			return true
		case 'task':
			return task.name === subject.name
		case 'tag':
			return task.tags.includes(subject.tag)
		default:
			return false
	}
}

function counts({ running }: Stretch, subject: Subject, when: When): boolean {
	const own = running.filter((task) => matches(task, subject))
	if (own.length === 0) return false
	// Everything is alone while a single task runs; a tag or a task while
	// nothing else than its own does.
	const others =
		subject.kind === 'all' ? running.length - 1 : running.length - own.length
	switch (when.kind) {
		case 'alone':
			return others === 0
		case 'shared':
			return others > 0
		case 'with': {
			const named: Subject = isTag(when.name)
				? { kind: 'tag', tag: when.name }
				: { kind: 'task', name: when.name }
			const partners = running.filter((task) => matches(task, named))
			return partners.some((partner) => own.some((task) => task !== partner))
		}
	}
}

/** The subject's minutes that day, its tasks running at once counting once. */
export function subjectMinutes(
	facts: DayFacts,
	subject: Subject,
	when: When | null
): number {
	if (when === null) {
		if (subject.kind === 'all') return facts.covered
		if (subject.kind === 'task') return facts.byTask[subject.name] ?? 0
		if (subject.kind === 'tag') return facts.byTag[subject.tag] ?? 0
		return 0
	}
	return facts.stretches.reduce(
		(sum, stretch) =>
			counts(stretch, subject, when) ? sum + stretch.minutes : sum,
		0
	)
}

/** Minutes during which any of the subjects ran, each counted once. */
export function coveredMinutes(facts: DayFacts, subjects: Subject[]): number {
	return facts.stretches.reduce(
		(sum, { minutes, running }) =>
			running.some((task) => subjects.some((s) => matches(task, s)))
				? sum + minutes
				: sum,
		0
	)
}

/** The task's minutes shared with each other task, the partners overlapping. */
export function partnerMinutes(facts: DayFacts, name: string): MinutesByKey {
	const partners: MinutesByKey = {}
	for (const { minutes, running } of facts.stretches) {
		if (!running.some((task) => task.name === name)) continue
		for (const task of running) {
			if (task.name !== name)
				partners[task.name] = (partners[task.name] ?? 0) + minutes
		}
	}
	return partners
}

/** The tasks of the day the subject stands for. */
export function subjectTasks(facts: DayFacts, subject: Subject): DayTask[] {
	return facts.tasks.filter((task) => matches(task, subject))
}

/**
 * Minutes inside the day with no clock running, up to `now` while it goes on;
 * null without a start of day, or once over without an end: counting a
 * forgotten end up to now would pass for data.
 */
export function unloggedMinutes(
	{ log }: DayFacts,
	latestNote: Date | null,
	now: Date
): number | null {
	const bounds = dayBounds(log, latestNote, now)
	return bounds && uncoveredMinutes(tasksToIntervals(log.tasks, now), bounds)
}

/** From the start to the end of the day, or to `now` while it goes on. */
export function dayLengthMinutes(
	{ log }: DayFacts,
	latestNote: Date | null,
	now: Date
): number | null {
	const bounds = dayBounds(log, latestNote, now)
	return bounds && getMinutesBetween(bounds.start, bounds.end)
}

function dayBounds(
	{ date, dayStart, dayEnd }: DailyLog,
	latestNote: Date | null,
	now: Date
): { start: Date; end: Date } | null {
	if (!dayStart || (!dayEnd && isPastNote(date, latestNote, now))) return null
	const end = dayEnd && dayEnd < now ? dayEnd : now
	return end > dayStart ? { start: dayStart, end } : null
}
