import { addDays, startOfDay } from 'core/notes/dailyNotes'
import {
	allGoalsStatus,
	countedInAllGoals,
	countGoals,
	type AllGoalsCount,
} from './allGoals'
import type { GoalCard, GoalDayStatus, PeriodRules } from './goalCards'
import type { GoalKey } from './goalEdits'
import { noteGoalCards } from './goalCrossings'
import type { DatedNote } from './goalStyle'

type DayVerdict = AllGoalsCount & { status: GoalDayStatus }

export type StreakDay = DayVerdict & {
	date: Date
	/** The day the streak is looked at from. */
	current: boolean
}

export type AllGoalsStreak = {
	/** The days in a row with all goals reached, the current one included. */
	count: number
	/** The last seven days, oldest first. */
	week: StreakDay[]
}

const WEEK_DAYS = 7

function judgeDay(cards: GoalCard[], dayOver: boolean): DayVerdict {
	return { ...countGoals(cards), status: allGoalsStatus(cards, dayOver) }
}

/**
 * The streak as of a day whose goals are all reached, if only with limits
 * still to hold. Days without goals are skipped: they have nothing to judge.
 * The notes before that day are judged as over. The goals left out of "All
 * goals reached" (see countedInAllGoals) are left out of every day.
 */
export function allGoalsStreak(
	notes: DatedNote[],
	day: { date: Date; cards: GoalCard[]; dayOver: boolean },
	now: Date,
	periods: PeriodRules,
	leftOut: GoalKey[] = []
): AllGoalsStreak {
	const today = startOfDay(day.date)
	const verdicts = new Map([
		[
			today.valueOf(),
			judgeDay(countedInAllGoals(day.cards, leftOut), day.dayOver),
		],
	])
	for (const note of notes) {
		const date = startOfDay(note.date)
		if (date >= today) continue
		const cards = countedInAllGoals(
			noteGoalCards({ ...note, dayEnd: date }, now, { ...periods, notes }),
			leftOut
		)
		verdicts.set(date.valueOf(), judgeDay(cards, true))
	}
	const before = [...verdicts]
		.filter(([date, { status }]) => date < today.valueOf() && status !== 'none')
		.sort(([a], [b]) => b - a)
	const missed = before.findIndex(([, { status }]) => status !== 'met')
	return {
		count: 1 + (missed === -1 ? before.length : missed),
		week: Array.from({ length: WEEK_DAYS }, (_, i) => {
			const date = addDays(today, i - (WEEK_DAYS - 1))
			const verdict = verdicts.get(date.valueOf()) ?? judgeDay([], true)
			return { ...verdict, date, current: i === WEEK_DAYS - 1 }
		}),
	}
}

function describeVerdict({ status, reached, total }: DayVerdict): string {
	const goals = total === 1 ? 'goal' : 'goals'
	switch (status) {
		case 'met':
			return `${total} ${goals} reached`
		case 'missed':
			return `${reached} of ${total} ${goals} reached`
		case 'pending':
			return 'limits still to hold'
		case 'none':
			return 'no goals'
	}
}

/** A day's tooltip: `Dec 3 · 2 of 3 goals reached`. */
export function describeStreakDay(streakDay: StreakDay): string {
	const { date } = streakDay
	const day = date.toLocaleDateString(undefined, {
		day: 'numeric',
		month: 'short',
	})
	return `${day} · ${describeVerdict(streakDay)}`
}
