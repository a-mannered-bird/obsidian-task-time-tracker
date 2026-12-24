import type {
	Goal,
	GoalLine,
	GoalPeriod,
	MetricGoal,
	NamedGoal,
	TimeGoal,
} from 'core/model/types/goals'
import type { Task } from 'core/model/types/tasks'
import {
	formatAnswer,
	formatGoalMinutes,
	GOAL_PERIODS,
	goalUnit,
	metricTarget,
	parseGoalDuration,
	splitPeriod,
} from 'core/model/goals'
import { TaskNote } from 'core/model/note'

/**
 * A goal found again by content rather than by line index: the task, the
 * metric with its unit (null metric for the time goal) and the period. Two
 * lines with the same key are a unit-drift or duplicate case; the first one
 * is meant.
 */
export type GoalKey = {
	taskName: string
	metric: string | null
	unit: string
	/**
	 * Absent for a day: keys are saved in the plugin data, and those saved
	 * before period goals keep naming their goal.
	 */
	period?: Exclude<GoalPeriod, 'day'>
}

export function isGoalKey(value: unknown): value is GoalKey {
	return (
		typeof value === 'object' &&
		value !== null &&
		'taskName' in value &&
		typeof value.taskName === 'string' &&
		'metric' in value &&
		(value.metric === null || typeof value.metric === 'string') &&
		'unit' in value &&
		typeof value.unit === 'string' &&
		(!('period' in value) ||
			GOAL_PERIODS.some((p) => p !== 'day' && p === value.period))
	)
}

export function keyPeriod(key: GoalKey): GoalPeriod {
	return key.period ?? 'day'
}

export function goalKey(taskName: string, goal: Goal): GoalKey {
	const metric =
		goal.kind === 'time'
			? { metric: null, unit: '' }
			: { metric: goal.metric, unit: goalUnit(goal) }
	return goal.period === 'day'
		? { taskName, ...metric }
		: { taskName, ...metric, period: goal.period }
}

/**
 * A stable string for a key, e.g. for keyed lists and dismissals. A day's
 * is the one used before period goals, so what was saved keeps its goal.
 */
export function goalKeyId(key: GoalKey): string {
	const parts = [key.taskName, key.metric, key.unit]
	return JSON.stringify(key.period ? [...parts, key.period] : parts)
}

export function hasGoalKey(keys: GoalKey[], key: GoalKey): boolean {
	const id = goalKeyId(key)
	return keys.some((entry) => goalKeyId(entry) === id)
}

/** The keys with this one added, or removed when it was there. */
export function toggleGoalKey(keys: GoalKey[], key: GoalKey): GoalKey[] {
	const id = goalKeyId(key)
	return hasGoalKey(keys, key)
		? keys.filter((entry) => goalKeyId(entry) !== id)
		: [...keys, key]
}

function sameMetric(goal: Goal, key: Omit<GoalKey, 'taskName'>): boolean {
	return goal.kind === 'time'
		? key.metric === null
		: goal.metric === key.metric && goalUnit(goal) === key.unit
}

/** The goal line of the task with this key, if any. */
export function findGoal(task: Task, key: GoalKey): GoalLine | undefined {
	return task.goals.find(
		(goal) => sameMetric(goal, key) && goal.period === keyPeriod(key)
	)
}

/**
 * The task's lines of the goal's metric, of its kind, shortest period
 * first: the first one holds the day's result, the others their targets.
 */
function metricLines(
	task: Task,
	goal: GoalLine & NamedGoal
): (GoalLine & NamedGoal)[] {
	return task.goals
		.filter(
			(line): line is GoalLine & NamedGoal =>
				line.kind === goal.kind && sameMetric(line, goalKey(task.name, goal))
		)
		.sort(
			(a, b) => GOAL_PERIODS.indexOf(a.period) - GOAL_PERIODS.indexOf(b.period)
		)
}

function withAchievedOf<T extends NamedGoal>(goal: T, from: NamedGoal): T {
	if (goal.kind === 'metric' && from.kind === 'metric') {
		return { ...goal, achieved: from.achieved }
	}
	if (goal.kind === 'check' && from.kind === 'check') {
		return { ...goal, achieved: from.achieved }
	}
	return goal
}

/**
 * The note with the goal changed by `update`; null when it is gone. The
 * update sees the goal with the day's result, wherever it is written: its
 * target goes to the goal's own line, the result to the line holding it,
 * the one of the shortest period.
 */
export function updateGoal(
	content: string,
	day: Date,
	key: GoalKey,
	update: (goal: Goal) => Goal
): string | null {
	const note = new TaskNote(content, day)
	const task = note.findTask(key.taskName)
	const line = task ? findGoal(task, key) : undefined
	if (!task || !line) return null
	if (line.kind === 'time') {
		note.setGoal(line.lineIndex, update(line))
		return note.toString()
	}
	const holder = metricLines(task, line)[0]!
	const seen = update(withAchievedOf(line, holder))
	if (holder.lineIndex === line.lineIndex || seen.kind !== line.kind) {
		note.setGoal(line.lineIndex, seen)
		return note.toString()
	}
	note.setGoal(line.lineIndex, withAchievedOf(seen, line))
	// A line written after the clocks moves up on a write: find it again.
	const moved = findGoal(
		note.findTask(key.taskName)!,
		goalKey(key.taskName, holder)
	)
	if (moved && moved.kind !== 'time') {
		note.setGoal(moved.lineIndex, withAchievedOf(moved, seen))
	}
	return note.toString()
}

/**
 * The note without the goal line; null when it is gone. A day's result on
 * it moves to the next period's line of the metric, which holds none.
 */
export function removeGoal(
	content: string,
	day: Date,
	key: GoalKey
): string | null {
	const note = new TaskNote(content, day)
	const task = note.findTask(key.taskName)
	const line = task ? findGoal(task, key) : undefined
	if (!task || !line) return null
	if (line.kind !== 'time' && line.achieved !== null) {
		const [holder, next] = metricLines(task, line)
		if (holder?.lineIndex === line.lineIndex && next?.achieved === null) {
			note.setGoal(next.lineIndex, withAchievedOf(next, line))
		}
	}
	note.removeGoal(line.lineIndex)
	return note.toString()
}

/**
 * The task's day's result moved onto the line of the shortest period of
 * its metric, when that one holds none and a single longer one does (a
 * daily goal added beside a weekly one that held the result).
 */
function settleResult(note: TaskNote, taskName: string, goal: Goal): void {
	const task = note.findTask(taskName)
	const line = task ? findGoal(task, goalKey(taskName, goal)) : undefined
	if (!task || !line || line.kind === 'time') return
	const [holder, ...longer] = metricLines(task, line)
	const held = longer.filter((other) => other.achieved !== null)
	if (!holder || holder.achieved !== null || held.length !== 1) return
	note.setGoal(holder.lineIndex, withAchievedOf(holder, held[0]!))
	const after = note.findTask(taskName)
	const from = after && findGoal(after, goalKey(taskName, held[0]!))
	if (from && from.kind !== 'time') {
		note.setGoal(from.lineIndex, { ...from, achieved: null })
	}
}

/** A task to give goals: found by name, or added like a picked one. */
export type GoalTarget = { name: string; tags: string[]; goals: Goal[] }

/**
 * The note with the goals set on the task: a goal with the key of one the
 * task has replaces its target and keeps what was achieved; others are
 * added below its goal lines. A missing task line is added first, with the
 * targets carried over from its latest day.
 */
export function setGoals(
	content: string,
	day: Date,
	target: GoalTarget,
	goals: Goal[]
): string {
	const note = new TaskNote(content, day)
	if (!note.findTask(target.name)) {
		note.insertTask(target.name, target.tags, target.goals)
	}
	for (const goal of goals) {
		const task = note.findTask(target.name)!
		const existing = findGoal(task, goalKey(task.name, goal))
		if (existing) note.setGoal(existing.lineIndex, withTargetOf(existing, goal))
		else note.addGoal(task, goal)
		settleResult(note, target.name, goal)
	}
	return note.toString()
}

function withTargetOf(existing: Goal, goal: Goal): Goal {
	if (existing.kind === 'metric' && goal.kind === 'metric') {
		return { ...goal, achieved: existing.achieved }
	}
	if (existing.kind === 'check' && goal.kind === 'check') {
		return { ...goal, achieved: existing.achieved }
	}
	return goal
}

const NUMBER = /^\d+(?:[.,]\d+)?$/

/** A typed number (`.` or `,` decimal), null for an empty field. */
export type TypedNumber = { value: number | null } | { error: string }

export function parseTypedNumber(text: string): TypedNumber {
	const trimmed = text.trim()
	if (trimmed === '') return { value: null }
	if (!NUMBER.test(trimmed)) return { error: 'Type a number, like 8 or 5.2' }
	return { value: Number(trimmed.replace(',', '.')) }
}

/**
 * A value typed over a goal's: a number to set (null clears it), or a
 * `+n` / `-n` to add to the value the note holds when it is written.
 */
export type TypedChange = { set: number | null } | { add: number }

const RELATIVE = /^([+-])\s*(.*)$/

/** A typed number, or `+n` / `-n` added to the current one. */
export function parseTypedChange(
	text: string
): TypedChange | { error: string } {
	const relative = RELATIVE.exec(text.trim())
	if (!relative) {
		const number = parseTypedNumber(text)
		return 'error' in number ? number : { set: number.value }
	}
	const number = parseTypedNumber(relative[2]!)
	if ('error' in number || number.value === null) {
		return { error: 'Type a number after + or -, like +2' }
	}
	return { add: relative[1] === '-' ? -number.value : number.value }
}

/**
 * The value after the change, never below `floor`; a sum keeps the finest
 * decimal of its terms (no 0.30000000000000004).
 */
export function applyChange(
	current: number | null,
	change: TypedChange,
	floor = 0
): number | null {
	if ('set' in change) return change.set
	const decimals = Math.max(
		...[current ?? 0, change.add].map(
			(value) => String(value).split('.')[1]?.length ?? 0
		)
	)
	const sum = Math.max(floor, (current ?? 0) + change.add)
	return Number(sum.toFixed(decimals))
}

/** A typed target: `<` in front for at most; empty or `0` clears it. */
export type TypedTarget =
	| { target: number | null; atMost: boolean }
	| { error: string }

export function parseTypedTarget(text: string): TypedTarget {
	const edit = parseTypedTargetEdit(text)
	if ('error' in edit) return edit
	if ('add' in edit.change) return { error: 'Type a target, like 10 or <80' }
	return metricTarget(edit.change.set, edit.atMost)
}

/** A metric goal's target and direction once a typed edit applies to it. */
export function metricTargetAfter(
	goal: MetricGoal,
	edit: { change: TypedChange; atMost: boolean }
): Pick<MetricGoal, 'target' | 'atMost'> {
	return metricTarget(applyChange(goal.target, edit.change), edit.atMost)
}

/** A target typed over a goal's: `<` in front for at most, then a change. */
export type TypedTargetEdit =
	| { change: TypedChange; atMost: boolean }
	| { error: string }

export function parseTypedTargetEdit(text: string): TypedTargetEdit {
	const trimmed = text.trim()
	const atMost = trimmed.startsWith('<')
	const body = atMost ? trimmed.slice(1).trim() : trimmed
	const change = parseTypedChange(body)
	if ('error' in change) {
		return RELATIVE.test(body)
			? change
			: { error: 'Type a target, like 10 or <80' }
	}
	if (atMost && 'set' in change && change.set === null) {
		return { error: 'Type a target after <, like <80' }
	}
	return { change, atMost }
}

const TIME_TARGET_PROBLEM = 'Type a time, like 1h30m, 45m or <30m'

/** `1h30`, short for `1h30m`. */
const MINUTES_WITHOUT_UNIT = /h\s*\d+$/i

/**
 * A typed time target: a duration (`1h30m`, `1h30`, `<30m`), or a bare
 * number of minutes as every time prompt takes it. `problem` is what an
 * unreadable one says.
 */
export type TypedTimeTarget =
	| { minutes: number; atMost: boolean }
	| { error: string }

export function parseTypedTimeTarget(
	text: string,
	problem = TIME_TARGET_PROBLEM
): TypedTimeTarget {
	const trimmed = text.trim()
	const duration = parseGoalDuration(
		MINUTES_WITHOUT_UNIT.test(trimmed) ? `${trimmed}m` : trimmed
	)
	if (duration && duration.minutes > 0) return duration
	const atMost = trimmed.startsWith('<')
	const minutes = parseTypedNumber(atMost ? trimmed.slice(1) : trimmed)
	if ('value' in minutes && minutes.value) {
		return { minutes: Math.round(minutes.value), atMost }
	}
	return { error: problem }
}

/**
 * A time target typed over a goal's: a target as parseTypedTimeTarget
 * reads it, or `+30m` / `-1h` (minutes when bare) added to it. A change
 * typed without `<` keeps the goal's at most (null): the `<` the field
 * showed was typed over.
 */
export type TypedTimeTargetEdit =
	| { change: TypedChange; atMost: boolean | null }
	| { error: string }

export function parseTypedTimeTargetEdit(
	text: string,
	problem = TIME_TARGET_PROBLEM
): TypedTimeTargetEdit {
	const trimmed = text.trim()
	const atMost = trimmed.startsWith('<')
	const relative = RELATIVE.exec(atMost ? trimmed.slice(1).trim() : trimmed)
	if (!relative) {
		const time = parseTypedTimeTarget(trimmed, problem)
		if ('error' in time) return time
		return { change: { set: time.minutes }, atMost: time.atMost }
	}
	const time = parseTypedTimeTarget(relative[2]!)
	if ('error' in time || time.atMost) {
		return { error: 'Type a time after + or -, like +30m' }
	}
	const add = relative[1] === '-' ? -time.minutes : time.minutes
	return { change: { add }, atMost: atMost || null }
}

/** A time goal's or tag goal's target after the edit: never under a minute. */
export function timeTargetAfter(
	current: { minutes: number; atMost: boolean },
	edit: { change: TypedChange; atMost: boolean | null }
): { minutes: number; atMost: boolean } {
	return {
		minutes: applyChange(current.minutes, edit.change, 1) ?? current.minutes,
		atMost: edit.atMost ?? current.atMost,
	}
}

const TIME_STEP = 5

/**
 * A typed time target 5 minutes up or down, landing on a multiple of 5 and
 * never under 5 minutes (a shorter one only goes up); `+n` / `-n` is
 * applied to the goal's target first, and an unreadable value steps from it.
 */
export function stepTypedTimeTarget(
	goal: TimeGoal,
	typed: string,
	direction: 1 | -1
): string {
	const edit = parseTypedTimeTargetEdit(typed)
	const { minutes, atMost } =
		'error' in edit ? goal : timeTargetAfter(goal, edit)
	const snapped =
		direction === 1
			? Math.floor(minutes / TIME_STEP + 1) * TIME_STEP
			: Math.ceil(minutes / TIME_STEP - 1) * TIME_STEP
	const next =
		minutes < TIME_STEP
			? Math.max(minutes, snapped)
			: Math.max(TIME_STEP, snapped)
	return formatTargetField({ ...goal, minutes: next, atMost })
}

/** A new metric's target and unit typed together: `10 km`, `<3 cups`. */
export type TypedTargetUnit =
	| { target: number | null; atMost: boolean; unit: string }
	| { error: string }

/**
 * A new metric's target and unit (`10 km`, `<3 cups`), or its unit alone
 * (`km`) or nothing for a goal without a target.
 */
export function parseTypedTargetUnit(text: string): TypedTargetUnit {
	const match = /^(<)?\s*(\d+(?:[.,]\d+)?)?\s*(.*)$/.exec(text.trim())
	const [, atMost, number, unit = ''] = match ?? []
	if (!match || (atMost && !number) || /^[\d/<]/.test(unit)) {
		return { error: 'Type a target and a unit, like 10 km or <3 cups' }
	}
	return {
		...metricTarget(
			number === undefined ? null : Number(number.replace(',', '.')),
			Boolean(atMost)
		),
		unit: unit.trim(),
	}
}

/** Why a typed metric name cannot be written in a goal line; null when fine. */
export function metricNameProblem(name: string): string | null {
	const trimmed = name.trim()
	if (trimmed === '') return 'Type a name, like distance'
	if (/[:[\]/<]/.test(trimmed)) return 'A name cannot hold :, /, < or brackets'
	// A yes/no goal's answer would be read from the name: `say no /yes`.
	if (/(^|\s)(yes|no)$/i.test(trimmed)) {
		return 'A name cannot end with yes or no'
	}
	return null
}

/** `yes` or `no` typed as a target or an answer; null for anything else. */
export function parseTypedAnswer(text: string): boolean | null {
	const word = text.trim().toLowerCase()
	return word === 'yes' ? true : word === 'no' ? false : null
}

/**
 * A target typed with a period after it (`30 km @week`), understood though
 * not advertised: the text without it, and the period it names, else
 * `chosen` (the prompt's own choice).
 */
export function typedPeriod(
	text: string,
	chosen: GoalPeriod
): { text: string; period: GoalPeriod } {
	const split = splitPeriod(text.trim())
	return 'problem' in split || split.period === 'day'
		? { text, period: chosen }
		: { text: split.body, period: split.period }
}

/**
 * How many days a yes/no period goal counts (`3` for `3x`): at least one
 * for a goal to do; for an avoidance the slips allowed, 0 for none, which
 * is the goal without a count.
 */
export function parseTypedCount(
	text: string,
	avoid: boolean
): { times: number | null } | { error: string } {
	const trimmed = text.trim()
	if (!/^\d+$/.test(trimmed)) return { error: 'Type a whole number' }
	const count = Number(trimmed)
	if (avoid) return { times: count === 0 ? null : count }
	if (count === 0) return { error: 'Type 1 or more' }
	return { times: count === 1 ? null : count }
}

/** The step of the − / + buttons: 1, or the finest decimal the goal shows. */
export function goalStep(goal: MetricGoal): number {
	const decimals = Math.max(
		...[goal.achieved, goal.target].map(
			(value) => String(value ?? 0).split('.')[1]?.length ?? 0
		)
	)
	return Number((10 ** -decimals).toFixed(decimals))
}

/** The achieved value one step up or down, never below zero. */
export function stepAchieved(goal: MetricGoal, direction: 1 | -1): number {
	const step = goalStep(goal)
	const decimals = String(step).split('.')[1]?.length ?? 0
	const next = Math.max(0, (goal.achieved ?? 0) + direction * step)
	return Number(next.toFixed(decimals))
}

/**
 * A typed result or target one step up or down, the goal's step following
 * the decimals typed, never below zero; `+n` / `-n` is applied to the
 * recorded value first, and an unreadable value steps from the recorded
 * one. A decimal comma typed stays a comma. An "at least" target stops one
 * step above zero, as 0 would remove it: removing a target is never a side
 * effect of stepping down.
 */
export function stepTypedValue(
	goal: MetricGoal,
	field: 'achieved' | 'target',
	typed: string,
	direction: 1 | -1
): string {
	const parsed = parseTypedChange(typed)
	const value =
		'error' in parsed ? goal[field] : applyChange(goal[field], parsed)
	const step = goalStep({ ...goal, [field]: value })
	const decimals = String(step).split('.')[1]?.length ?? 0
	const keepsTarget = field === 'target' && !goal.atMost
	if (keepsTarget && direction === -1 && !value) return typed
	const floor = keepsTarget ? step : 0
	const next = Math.max(floor, (value ?? 0) + direction * step)
	return formatGoalNumber(Number(next.toFixed(decimals)), typed.includes(','))
}

/** A typed target one step up or down, keeping the `<` of an at most. */
export function stepTypedTarget(
	goal: MetricGoal,
	typed: string,
	direction: 1 | -1
): string {
	const trimmed = typed.trim()
	const atMost = trimmed.startsWith('<')
	const body = atMost ? trimmed.slice(1) : trimmed
	const stepped = stepTypedValue({ ...goal, atMost }, 'target', body, direction)
	return atMost ? `<${stepped}` : stepped
}

/** A number as a goal's field shows it, with its decimal separator. */
export function formatGoalNumber(
	value: number | null,
	decimalComma: boolean
): string {
	if (value === null) return ''
	const text = String(value)
	return decimalComma ? text.replace('.', ',') : text
}

/**
 * A card field: a number input for a metric's result or target, with the
 * at-most `<` shown in front of it rather than typed (number inputs only
 * take digits and `.`); a text input for a time target (`1h30m`, `<30m`).
 */
export type GoalField =
	| { type: 'number'; value: string; atMost: boolean }
	| { type: 'text'; value: string }

/** A result field: 0 until a result is recorded. */
export function achievedField(goal: MetricGoal): GoalField {
	return { type: 'number', value: String(goal.achieved ?? 0), atMost: false }
}

export function targetField(goal: Goal): GoalField {
	if (goal.kind === 'time' || goal.kind === 'check') {
		return { type: 'text', value: formatTargetField(goal) }
	}
	return {
		type: 'number',
		value: goal.target === null ? '' : String(goal.target),
		atMost: goal.atMost,
	}
}

/** What a field's value means when typed, `<` put back for at most. */
export function typedFieldValue(field: GoalField, value: string): string {
	const trimmed = value.trim()
	return field.type === 'number' && field.atMost && trimmed !== ''
		? `<${trimmed}`
		: trimmed
}

/** A target as its field shows it: `10`, `<80`, `1h30m`, `<30m`. */
/**
 * What "+ Target" puts in the field of a goal without a target: its most
 * recent target, or nothing when it never had one.
 */
export function offeredTarget(
	goal: MetricGoal,
	latest: Pick<MetricGoal, 'target' | 'atMost'> | null
): string {
	return latest ? formatTargetField({ ...goal, ...latest }) : ''
}

export function formatTargetField(goal: Goal): string {
	if (goal.kind === 'time') {
		return `${goal.atMost ? '<' : ''}${formatGoalMinutes(goal.minutes)}`
	}
	if (goal.target === null) return ''
	if (goal.kind === 'check') return formatAnswer(goal.target)
	return `${goal.atMost ? '<' : ''}${formatGoalNumber(goal.target, goal.decimalComma)}`
}
