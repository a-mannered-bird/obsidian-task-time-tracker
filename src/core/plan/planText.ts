import { formatHoursMinutes } from 'core/model/time'
import { formatGoalMinutes } from 'core/model/goals'
import { NOTICE_ICON, noticeTask } from 'core/model/noticeText'
import { onDay, shortDayName } from 'core/notes/dayNames'
import type { SuggestedEstimate } from './estimates'
import type { PlanTask } from './planTasks'
import type { Suggestion, SuggestionSource } from './suggestions'
import type { UsualTime } from './usual'

export function describeEstimateSet(
	name: string,
	minutes: number | null
): string {
	return minutes === null
		? `${NOTICE_ICON.remove} Estimate removed from ${noticeTask(name)}.`
		: `${NOTICE_ICON.edit} Estimated ${noticeTask(name)} at ${formatHoursMinutes(minutes)}.`
}

/** `total` is the target's estimate afterwards, told when it had one already. */
export function describeEstimateMoved(
	source: string,
	target: string,
	{ minutes, total }: { minutes: number; total: number }
): string {
	const moved = `${NOTICE_ICON.move} Moved the ${formatHoursMinutes(minutes)} estimate of ${noticeTask(source)} to ${noticeTask(target)}`
	return total === minutes
		? `${moved}.`
		: `${moved}, now ${formatHoursMinutes(total)}.`
}

/** The button planning a day: `Plan tomorrow`, `Plan Thursday`. */
export function planDayLabel(day: Date, currentDay: Date): string {
	return `Plan ${shortDayName(day, currentDay)}`
}

/** The entry of a layer's menu moving what is left of its estimate there. */
export function moveToDayLabel(day: Date, currentDay: Date): string {
	return `Move to ${shortDayName(day, currentDay)}`
}

/** `total` as for describeEstimateMoved. */
export function describeMovedToDay(
	name: string,
	day: Date,
	currentDay: Date,
	{ minutes, total }: { minutes: number; total: number }
): string {
	const moved = `${NOTICE_ICON.move} Moved ${formatHoursMinutes(minutes)} of ${noticeTask(name)} to ${shortDayName(day, currentDay)}`
	return total === minutes
		? `${moved}.`
		: `${moved}, now ${formatHoursMinutes(total)}.`
}

/** After adding suggestions to the plan, one or several. */
export function describeSuggestionsAdded(
	added: readonly { name: string; minutes: number }[]
): string {
	const [only] = added
	if (added.length === 1 && only) {
		return `${NOTICE_ICON.add} Planned ${noticeTask(only.name)} for ${formatHoursMinutes(only.minutes)}.`
	}
	const total = added.reduce((sum, { minutes }) => sum + minutes, 0)
	return `${NOTICE_ICON.add} Planned ${added.length} tasks for ${formatHoursMinutes(total)}.`
}

/** A task's usual time on the day's weekday, beside it in the search. */
export function describeUsualTime(usual: UsualTime | null): string | null {
	return usual && `usually ${formatHoursMinutes(usual.median)}`
}

/** The same with its spread, under the field asking for an estimate. */
export function describeUsualSpread(
	usual: UsualTime | null,
	weekday: string
): string {
	if (!usual) return `No usual time on ${weekday}s yet`
	const text = `Usually ${formatHoursMinutes(usual.median)} on ${weekday}s`
	const range = describeRange(usual)
	return range ? `${text} (${range})` : text
}

export const SUGGESTIONS_HELP =
	'Suggestions are based on your goals, your tracking habits and the day of the week.'
export const WARNINGS_HELP =
	'Warnings tell you when your plan does not fit your day or your goals.'

/** In place of the suggestions when none shows; `suggestions` has the ignored ones. */
export function describeNoSuggestions(
	suggestions: readonly Suggestion[],
	tasks: readonly PlanTask[]
): string {
	if (suggestions.length > 0) return 'No other suggestions.'
	return tasks.length > 0 ? 'Nothing left to plan.' : 'Nothing to suggest yet.'
}

/** In place of the warnings when none shows. */
export function describeNoWarnings({
	anyIgnored,
	tasks,
	suggestions,
	hasGoals,
}: {
	anyIgnored: boolean
	tasks: readonly PlanTask[]
	suggestions: readonly Suggestion[]
	hasGoals: boolean
}): string {
	if (anyIgnored) return 'No other warnings.'
	if (tasks.every(({ estimate }) => estimate === null))
		return 'Nothing planned yet.'
	// A goal of a task still to plan is not warned of, only suggested.
	const unplanned = suggestions.some(
		({ source, ignored }) =>
			(source.kind === 'note' || source.kind === 'left') && !ignored
	)
	if (unplanned) return 'The plan fits your day so far.'
	return hasGoals
		? 'The plan fits your day and your goals.'
		: 'The plan fits your day.'
}

const PERIOD_GOAL = {
	day: 'daily goal',
	week: 'weekly goal',
	month: 'monthly goal',
	year: 'yearly goal',
}

/** Why a task is suggested, with its icon, and what its time comes from. */
export type SuggestionText = {
	why: { icon: string; text: string }
	note: string | null
}

/** `typed` is the estimate the user gave instead of the suggested one. */
export function describeSuggestion(
	suggestion: Suggestion,
	weekday: string,
	currentDay: Date,
	typed: number | null = null
): SuggestionText {
	return {
		why: describeSource(suggestion.source, weekday, currentDay),
		note:
			typed !== null && typed !== suggestion.estimate.minutes
				? noteTypedTime(suggestion)
				: noteOfferedTime(suggestion),
	}
}

function describeSource(
	source: SuggestionSource,
	weekday: string,
	currentDay: Date
): SuggestionText['why'] {
	switch (source.kind) {
		case 'left': {
			// Planning two days ahead, the day before is itself still to come.
			const verb = source.day > currentDay ? 'Planned' : 'Not done'
			return {
				icon: 'calendar-clock',
				text: `${verb} ${onDay(source.day, currentDay)}`,
			}
		}
		case 'note':
			return {
				icon: 'list-todo',
				text: source.reached
					? 'In the note, daily goals reached'
					: 'In the note',
			}
		case 'period':
			return {
				icon: 'trending-down',
				text: `${capitalize(PERIOD_GOAL[source.goal.period])} behind pace`,
			}
		case 'usual':
			return {
				icon: 'lightbulb',
				text: `Usual on ${weekday}s`,
			}
	}
}

function isTimeItTook({ source }: Suggestion): boolean {
	return source.kind === 'note' && source.reached
}

/** The usual range still helps to judge a typed time; a goal no longer set it. */
function noteTypedTime(suggestion: Suggestion): string | null {
	const { rule, usual } = suggestion.estimate
	return rule === 'usual' && !isTimeItTook(suggestion)
		? describeRange(usual)
		: null
}

function noteOfferedTime(suggestion: Suggestion): string | null {
	const { estimate, source } = suggestion
	if (source.kind === 'left')
		return estimate.minutes < source.estimate
			? `left of ${formatGoalMinutes(source.estimate)}`
			: null
	const note = isTimeItTook(suggestion)
		? 'the time it took'
		: noteRule(estimate)
	if (!estimate.capped) return note
	const capped = 'capped by its limit'
	return note ? `${note}, ${capped}` : capped
}

/** The shortest and longest usual times; null when they are the same. */
function describeRange(usual: UsualTime | null): string | null {
	if (!usual || usual.low === usual.high) return null
	return `${formatHoursMinutes(usual.low)} to ${formatHoursMinutes(usual.high)}`
}

function noteRule({ rule, usual }: SuggestedEstimate): string | null {
	switch (rule) {
		case 'daily':
			return 'its daily goal'
		case 'period':
			return 'its share of the period goal'
		case 'metric':
			return 'its goal at your usual speed'
		case 'usual':
			return describeRange(usual)
		case 'left':
		case 'new':
			return null
	}
}

function capitalize(text: string): string {
	return text.charAt(0).toUpperCase() + text.slice(1)
}
