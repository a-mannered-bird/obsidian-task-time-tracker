import { median, taskMinutes } from 'core/model/aggregate'
import { INTERRUPTION_TASK, isRunning } from 'core/model/note'
import { formatHoursMinutes } from 'core/model/time'
import type { Task } from 'core/model/types/tasks'
import { isSameDay } from 'core/notes/dailyNotes'
import { trackerLayout } from './tracker'

/** How many of the latest tracked days tell how long a task takes. */
const HISTORY_DAYS = 10
/** Below this many days, the history is no habit yet. */
const USUAL_DAYS = 3
const NEW_TASK_MINUTES = 30

/**
 * Daily totals of each task over the last days it was tracked, in minutes,
 * the latest first.
 */
export type TaskHistories = Map<string, number[]>

/**
 * What the vault's notes tell of each task's length, for planning `day`,
 * which is left out. So is a day whose clock still runs: its total is not
 * known, and a clock forgotten days ago would count them all.
 */
export function taskHistories(
	notes: readonly { date: Date; tasks: readonly Task[] }[],
	day: Date
): TaskHistories {
	const histories: TaskHistories = new Map()
	const latestFirst = notes
		.filter(({ date }) => !isSameDay(date, day))
		.sort((a, b) => b.date.valueOf() - a.date.valueOf())
	for (const { date, tasks } of latestFirst) {
		for (const [name, lines] of linesByName(tasks)) {
			const history = histories.get(name) ?? []
			if (history.length === HISTORY_DAYS || lines.some(isRunning)) continue
			// No clock runs here, so the time they count up to has no effect.
			const minutes = totalMinutes(lines, date)
			if (minutes > 0) histories.set(name, [...history, minutes])
		}
	}
	return histories
}

export type SuggestedLength = {
	minutes: number
	/** The length is what is left of the day's "at least" time goal. */
	fromGoal: boolean
	history: number[]
}

/**
 * How long to plan a task of the day for: what is left of its "at least"
 * time goal, else what it usually takes. A goal already reached leaves
 * nothing to plan, so the history tells then too.
 */
export function suggestedLength(
	name: string,
	tasks: readonly Task[],
	histories: TaskHistories,
	now: Date
): SuggestedLength {
	const lines = tasks.filter((task) => task.name === name)
	const history = histories.get(name) ?? []
	const goal = lines
		.flatMap((task) => task.goals)
		.find((g) => g.kind === 'time' && !g.atMost && g.period === 'day')
	const left =
		goal?.kind === 'time' ? goal.minutes - totalMinutes(lines, now) : 0
	if (left > 0) return { minutes: Math.ceil(left), fromGoal: true, history }
	const minutes =
		history.length >= USUAL_DAYS
			? Math.round(median(history))
			: (history[0] ?? NEW_TASK_MINUTES)
	return { minutes, fromGoal: false, history }
}

/**
 * `usually 45m (30m to 1h 10m)`, `last time 50m` or `new`, after what is
 * left of the goal when that is the length: `1h 15m left of its goal · new`.
 */
export function describeSuggestedLength({
	minutes,
	fromGoal,
	history,
}: SuggestedLength): string {
	const usual = describeUsualTime(history) ?? 'new'
	const shortest = formatHoursMinutes(Math.min(...history))
	const longest = formatHoursMinutes(Math.max(...history))
	const ranged =
		history.length >= USUAL_DAYS && shortest !== longest
			? `${usual} (${shortest} to ${longest})`
			: usual
	return fromGoal
		? `${formatHoursMinutes(minutes)} left of its goal · ${ranged}`
		: ranged
}

/** `usually 45m` or `last time 50m`; null for a task never tracked. */
export function describeUsualTime(history: number[]): string | null {
	const [last] = history
	if (last === undefined) return null
	return history.length >= USUAL_DAYS
		? `usually ${formatHoursMinutes(median(history))}`
		: `last time ${formatHoursMinutes(last)}`
}

/**
 * The day's unticked tasks without a planned slot, in the tracker's order.
 * The interruption task is never planned. A name heading several lines is
 * one task, as in `dayPlan`.
 */
export function unscheduledTasks(tasks: Task[], day: Date): Task[] {
	const { running, ongoing, open } = trackerLayout(tasks, false, day)
	const listed = linesByName([...running, ...ongoing, ...open])
	return [...listed].flatMap(([name, [first]]) => {
		const settled = tasks.some(
			(task) => task.name === name && (task.ticked || task.slots.length > 0)
		)
		return first && !settled && name !== INTERRUPTION_TASK ? [first] : []
	})
}

function linesByName(tasks: readonly Task[]): Map<string, Task[]> {
	const byName = new Map<string, Task[]>()
	for (const task of tasks) {
		const lines = byName.get(task.name)
		if (lines) lines.push(task)
		else byName.set(task.name, [task])
	}
	return byName
}

function totalMinutes(lines: readonly Task[], now: Date): number {
	return lines.reduce((sum, task) => sum + taskMinutes(task, now), 0)
}
