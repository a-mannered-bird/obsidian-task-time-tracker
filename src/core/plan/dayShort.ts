import { NOTICE_ICON } from 'core/model/noticeText'
import { getFirstStartOf } from 'core/model/note'
import { formatHoursMinutes } from 'core/model/time'
import { dayCapacity, hasDayEnded, sameWeekdayBefore } from './capacity'
import type { DayPlanInput } from './dayPlan'
import { dayFixes, type DayFix } from './dayFixes'
import { planFit, planTasks } from './planTasks'

/** Whether what is left of the estimates fits in what is left of the day. */
export type DayRoom = {
	/** Minutes left of the estimates. */
	need: number
	/** Minutes left in the day. */
	left: number
	/** Minutes missing; zero or less when the estimates fit. */
	over: number
	ended: boolean
	fixes: DayFix[]
}

type DayRoomInput = Pick<
	DayPlanInput,
	| 'day'
	| 'now'
	| 'tasks'
	| 'dayStart'
	| 'dayEnd'
	| 'notes'
	| 'startOverride'
	| 'endOverride'
	| 'extendedEnd'
>

/** The same figures as the Plan tab's, without its suggestions and goals. */
export function dayRoom(input: DayRoomInput): DayRoom {
	const { day, now } = input
	const history = sameWeekdayBefore(input.notes, day)
	const capacity = dayCapacity({
		...input,
		history,
		firstClock: getFirstStartOf(input.tasks),
	})
	const tasks = planTasks(input.tasks, now)
	const { need, over } = planFit(tasks, capacity)
	return {
		need,
		left: capacity.left,
		over,
		ended: hasDayEnded(capacity, day, now),
		fixes: dayFixes(tasks, capacity),
	}
}

/**
 * Whether the other notes must be read to tell: something is left to do,
 * and the day's start or end is only known from its weekday's habits.
 */
export function needsHistory({
	tasks,
	now,
	dayStart,
	dayEnd,
	startOverride,
	endOverride,
}: Omit<DayRoomInput, 'day' | 'notes' | 'extendedEnd'>): boolean {
	const startKnown = dayStart !== null || startOverride !== null
	const endKnown = dayEnd !== null || endOverride !== null
	return (
		!(startKnown && endKnown) &&
		planTasks(tasks, now).some(({ remaining }) => remaining > 0)
	)
}

function isShort({ over, ended }: DayRoom): boolean {
	return over > 0 && !ended
}

/** How many days told of are kept: a night's two, and one to spare. */
const TOLD_DAYS = 3

/**
 * The days (`YYYY-MM-DD`) already known to be too short. Kept across
 * restarts through `save`: a phone starts Obsidian anew at every look.
 */
export class DayShortWatch {
	constructor(
		private told: readonly string[],
		private save: (told: readonly string[]) => void
	) {}

	/**
	 * Whether to warn now: the estimates no longer fit, and nobody knows yet.
	 * As for a goal, only the time passing warns. A change of the note
	 * (`before`: the day as it was before it, at the same time) or one from
	 * outside (`quiet`) is taken as known, the Plan tab showing it. Once the
	 * estimates fit again, the day can warn again. With no time left at all,
	 * there is nothing left to arrange.
	 */
	observe(
		day: string,
		room: DayRoom,
		before: DayRoom | null,
		quiet: boolean
	): boolean {
		const known = this.told.includes(day)
		if (!isShort(room)) {
			if (known) this.keep(this.told.filter((other) => other !== day))
			return false
		}
		if (known) return false
		const byChange = quiet || (before !== null && !isShort(before))
		if (!byChange && room.left <= 0) return false
		this.keep([...this.told, day].slice(-TOLD_DAYS))
		return !byChange
	}

	private keep(told: readonly string[]) {
		this.told = told
		this.save(told)
	}
}

export function readToldDays(saved: unknown): string[] {
	return Array.isArray(saved)
		? saved.filter((day): day is string => typeof day === 'string')
		: []
}

/**
 * Whether a warning given still holds. Out of time, it stays for the rest
 * of the calendar day, for whoever was away; the next one it is history.
 */
export function isStillShort(room: DayRoom, isToday: boolean): boolean {
	return isShort(room) && (room.left > 0 || isToday)
}

/** The notice of a day too short for its estimates. */
export function describeDayShort({ need, left, over }: DayRoom): string {
	const time = formatHoursMinutes
	return `${NOTICE_ICON.timeLeft} Your day is ${time(over)} too short: ${time(need)} left to do, ${time(left)} left in the day.`
}
