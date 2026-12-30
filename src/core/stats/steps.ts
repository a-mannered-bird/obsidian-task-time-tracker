import { addDays, startOfDay } from 'core/notes/dailyNotes'
import { startOfWeek, type WeekStart } from 'core/notes/periods'

export type StepUnit = 'day' | 'week' | 'month' | 'year'

/** How long each step of a chart over time is: `2 days`, `1 week`. */
export type StepSize = { count: number; unit: StepUnit }

export type Step = {
	start: Date
	end: Date
	/** Still running: its last days are yet to come. */
	unfinished: boolean
}

const STEP = /^(?:(\d+)\s+)?(day|week|month|year)s?$/i

/** `week`, `2 days`, `3 weeks`; null for anything else. */
export function parseStepSize(text: string): StepSize | null {
	const match = STEP.exec(text.trim())
	if (!match) return null
	const count = match[1] === undefined ? 1 : Number(match[1])
	const unit = match[2]!.toLowerCase()
	if (count < 1) return null
	return unit === 'day' ||
		unit === 'week' ||
		unit === 'month' ||
		unit === 'year'
		? { count, unit }
		: null
}

export function formatStepSize({ count, unit }: StepSize): string {
	return count === 1 ? unit : `${count} ${unit}s`
}

/** The step of a chart that names none, keeping it to some forty steps. */
export function automaticStep(days: number): StepSize {
	if (days <= 31) return { count: 1, unit: 'day' }
	if (days <= 184) return { count: 1, unit: 'week' }
	if (days <= 3 * 366) return { count: 1, unit: 'month' }
	if (days <= 10 * 366) return { count: 3, unit: 'month' }
	return { count: 1, unit: 'year' }
}

/**
 * The first day of the step holding the range's first day. Weeks, months and
 * years start on the calendar's; several months do too when they divide a
 * year, so quarters are the calendar's.
 */
function firstStepStart(
	start: Date,
	{ count, unit }: StepSize,
	weekStart: WeekStart
): Date {
	switch (unit) {
		case 'day':
			return startOfDay(start)
		case 'week':
			return startOfWeek(start, weekStart)
		case 'month': {
			const month = start.getMonth()
			const aligned = 12 % count === 0 ? month - (month % count) : month
			return new Date(start.getFullYear(), aligned, 1)
		}
		case 'year':
			return new Date(start.getFullYear(), 0, 1)
	}
}

function nextStepStart(start: Date, { count, unit }: StepSize): Date {
	switch (unit) {
		case 'day':
			return addDays(start, count)
		case 'week':
			return addDays(start, count * 7)
		case 'month':
			return new Date(start.getFullYear(), start.getMonth() + count, 1)
		case 'year':
			return new Date(start.getFullYear() + count, 0, 1)
	}
}

/** The range cut into steps, the first and last cut to its bounds. */
export function stepsOf(
	range: { start: Date; end: Date },
	size: StepSize,
	weekStart: WeekStart,
	today: Date
): Step[] {
	const steps: Step[] = []
	let start = firstStepStart(range.start, size, weekStart)
	while (start <= range.end) {
		const next = nextStepStart(start, size)
		const last = addDays(next, -1)
		steps.push({
			start: start < range.start ? startOfDay(range.start) : start,
			end: last > range.end ? startOfDay(range.end) : last,
			unfinished: startOfDay(today) >= start && startOfDay(today) <= last,
		})
		start = next
	}
	return steps
}

function day(date: Date, withYear = false): string {
	return date.toLocaleDateString(undefined, {
		day: 'numeric',
		month: 'short',
		...(withYear ? { year: 'numeric' } : {}),
	})
}

/** What the axis writes under a step: its first day, its month or its year. */
export function stepLabel(
	step: Step,
	{ unit }: StepSize,
	steps: Step[]
): string {
	const first = steps[0]!.start.getFullYear()
	const last = steps[steps.length - 1]!.end.getFullYear()
	switch (unit) {
		case 'day':
		case 'week':
			return day(step.start)
		case 'month':
			return step.start.toLocaleDateString(undefined, {
				month: 'short',
				...(first === last ? {} : { year: '2-digit' }),
			})
		case 'year':
			return String(step.start.getFullYear())
	}
}

/**
 * The step in full, for tooltips and time sheets: `14 Dec – 20 Dec`, with
 * the year where the chart spans several.
 */
export function stepTitle(
	step: Step,
	{ count, unit }: StepSize,
	withYear: boolean
): string {
	if (step.start.valueOf() === step.end.valueOf()) {
		return step.start.toLocaleDateString(undefined, {
			weekday: 'short',
			day: 'numeric',
			month: 'short',
			...(withYear ? { year: 'numeric' } : {}),
		})
	}
	if (count === 1 && unit === 'month') {
		return step.start.toLocaleDateString(undefined, {
			month: 'long',
			year: 'numeric',
		})
	}
	if (count === 1 && unit === 'year') return String(step.start.getFullYear())
	const sameYear = step.start.getFullYear() === step.end.getFullYear()
	return `${day(step.start, !sameYear)} – ${day(step.end, withYear)}`
}
