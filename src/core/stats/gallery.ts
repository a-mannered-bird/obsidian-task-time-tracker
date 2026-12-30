import { goalLabel } from 'core/goals/goalCards'
import { hasSpeed } from 'core/goals/goalSpeed'
import type { AggregationRuleOf } from 'core/model/goals'
import type { GoalPeriod } from 'core/model/types/goals'
import type { DailyLog } from 'core/notes/dailyLogs'
import { defaultBlock, defaultSeries, type BlockOptions } from './blockOptions'
import { formatSubject } from './subjects'

/** What the notes hold, the most used first, for the editor to offer. */
export type KnownData = {
	tasks: string[]
	tags: string[]
	/** As a block names them: `Run / distance @week`. */
	goals: string[]
	/** Goals with a target and a number, and those with a speed. */
	numberGoals: string[]
	speedGoals: string[]
	/** Those whose task sometimes ran alongside another. */
	sharedSpeedGoals: string[]
	hasEstimates: boolean
	hasDayBounds: boolean
}

type KnownNote = Pick<DailyLog, 'tasks' | 'tagGoals' | 'dayStart' | 'dayEnd'>

/** By how many notes name each, then by name. */
class Counts {
	private readonly counts = new Map<string, number>()

	add(names: Iterable<string>): void {
		for (const name of new Set(names))
			this.counts.set(name, (this.counts.get(name) ?? 0) + 1)
	}

	names(): string[] {
		return [...this.counts]
			.sort(([a, m], [b, n]) => n - m || a.localeCompare(b))
			.map(([name]) => name)
	}
}

const goalName = (owner: string, metric: string | null, period: GoalPeriod) =>
	formatSubject({
		kind: 'goal',
		owner,
		metric,
		// A day is what a goal without a period means first.
		period: period === 'day' ? null : period,
	})

/** Whether another task's clock ran during one of the task's, that day. */
function ranAlongside({ tasks }: KnownNote, name: string): boolean {
	const clocksOf = (own: boolean) =>
		tasks
			.filter((task) => (task.name === name) === own)
			.flatMap((task) => task.clocks)
	return clocksOf(true).some((clock) =>
		clocksOf(false).some(
			(other) =>
				(clock.end === null || other.start < clock.end) &&
				(other.end === null || clock.start < other.end)
		)
	)
}

export function knownData(
	notes: Iterable<KnownNote>,
	ruleOf: AggregationRuleOf
): KnownData {
	const tasks = new Counts()
	const tags = new Counts()
	const goals = new Counts()
	const numberGoals = new Counts()
	const speedGoals = new Counts()
	const sharedSpeedGoals = new Counts()
	let hasEstimates = false
	let hasDayBounds = false
	for (const note of notes) {
		tasks.add(note.tasks.map(({ name }) => name))
		tags.add(note.tasks.flatMap((task) => task.tags))
		const lines = note.tasks.flatMap(({ name, goals: ofTask }) =>
			ofTask.map((goal) => ({
				goal,
				task: name,
				name: goalName(
					name,
					goal.kind === 'time' ? null : goalLabel(goal),
					goal.period
				),
			}))
		)
		goals.add([
			...lines.map(({ name }) => name),
			...note.tagGoals.map(({ tag, period }) => goalName(tag, null, period)),
		])
		const named = (keep: (line: (typeof lines)[number]) => boolean) =>
			lines.filter(keep).map(({ name }) => name)
		numberGoals.add(
			named(({ goal }) => goal.kind === 'metric' && goal.target !== null)
		)
		speedGoals.add(named(({ goal }) => hasSpeed(goal, ruleOf)))
		sharedSpeedGoals.add(
			named(
				({ goal, task }) => hasSpeed(goal, ruleOf) && ranAlongside(note, task)
			)
		)
		hasEstimates ||= note.tasks.some((task) => task.estimates.length > 0)
		hasDayBounds ||= note.dayStart !== null && note.dayEnd !== null
	}
	return {
		tasks: tasks.names(),
		tags: tags.names(),
		goals: goals.names(),
		numberGoals: numberGoals.names(),
		speedGoals: speedGoals.names(),
		sharedSpeedGoals: sharedSpeedGoals.names(),
		hasEstimates,
		hasDayBounds,
	}
}

export type StartingPoint = {
	id: string
	title: string
	description: string
	block: BlockOptions
}

const week = { count: 1, unit: 'week' } as const

/**
 * The blocks the gallery offers to start from, filled in with what the notes
 * hold; those needing what they do not hold are left out.
 */
export function startingPoints(known: KnownData): StartingPoint[] {
	const { tags, numberGoals, sharedSpeedGoals } = known
	const goal = numberGoals[0]
	const speed = sharedSpeedGoals[0]
	const points: (StartingPoint | false)[] = [
		{
			id: 'time-per-task',
			title: 'Time per task',
			description: 'Your days, cut into the tasks you worked on.',
			block: { ...defaultBlock('column'), range: 'last-7-days' },
		},
		tags.length > 0 && {
			id: 'time-per-tag',
			title: 'Time per tag, week by week',
			description: 'How your time moves between the areas of your life.',
			block: {
				...defaultBlock('column'),
				range: 'last-8-weeks',
				series: [{ ...defaultSeries('time'), of: ['each tag'] }],
			},
		},
		{
			id: 'total-time',
			title: 'Time tracked this week',
			description: 'One figure, held against your usual week.',
			block: { ...defaultBlock('number'), series: [defaultSeries('time')] },
		},
		{
			id: 'tasks-table',
			title: 'Tasks in detail',
			description: 'Time, share, overlap and trend of each task.',
			block: {
				...defaultBlock('table'),
				series: (['time', 'share', 'overlap'] as const).map((measure) => ({
					...defaultSeries(measure),
					of: ['each task'],
				})),
			},
		},
		known.goals.length > 0 && {
			id: 'goals-table',
			title: 'Goals in detail',
			description: 'Results, targets, speed and streak of each goal.',
			block: {
				...defaultBlock('table'),
				series: (
					['result', 'target', 'progress', 'speed', 'met', 'streak'] as const
				).map((measure) => ({ ...defaultSeries(measure), of: ['each goal'] })),
			},
		},
		goal !== undefined && {
			id: 'goal-progress',
			title: 'A goal over time',
			description: 'Your results against their target.',
			block: {
				...defaultBlock('line'),
				range: 'last-30-days',
				series: [{ ...defaultSeries('result'), of: [goal] }],
				levels: ['target'],
			},
		},
		known.hasEstimates && {
			id: 'estimates',
			title: 'Tracked against estimated',
			description: 'Whether you plan the time you need.',
			block: {
				...defaultBlock('column'),
				range: 'last-7-days',
				series: [defaultSeries('time'), defaultSeries('estimate')],
			},
		},
		speed !== undefined && {
			id: 'speed-overlap',
			title: 'Speed alone or not',
			description: 'Whether doing two things at once slows you down.',
			block: {
				...defaultBlock('line'),
				range: 'last-8-weeks',
				by: week,
				series: (['alone', 'shared'] as const).map((kind) => ({
					...defaultSeries('speed'),
					of: [speed],
					when: { kind },
				})),
			},
		},
		known.hasDayBounds && {
			id: 'day-bounds',
			title: 'Start and end of day',
			description: 'How regular your days are.',
			block: {
				...defaultBlock('line'),
				range: 'last-30-days',
				series: [defaultSeries('day start'), defaultSeries('day end')],
				// On one scale, both would be flat lines far apart.
				panels: true,
			},
		},
		known.hasDayBounds && {
			id: 'logged',
			title: 'Logged and unlogged time',
			description: 'How much of your day your clocks cover.',
			block: {
				...defaultBlock('column'),
				range: 'last-7-days',
				style: 'stacked',
				series: [defaultSeries('time'), defaultSeries('unlogged')],
			},
		},
		tags.length > 0 && {
			id: 'time-sheet',
			title: 'Time sheet',
			description: 'A row per week, a column per tag.',
			block: {
				...defaultBlock('table'),
				range: 'last-8-weeks',
				timeSheet: true,
				by: week,
				series: [{ ...defaultSeries('time'), of: tags.slice(0, 3) }],
			},
		},
	]
	return points.filter((point) => point !== false)
}
