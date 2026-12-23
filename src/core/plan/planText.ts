import { formatHoursMinutes } from 'core/model/time'
import { NOTICE_ICON, noticeTask } from 'core/model/noticeText'
import type { SuggestedEstimate } from './estimates'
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

const PERIOD_GOAL = {
	day: 'daily goal',
	week: 'weekly goal',
	month: 'monthly goal',
	year: 'yearly goal',
}

/** Why a task is suggested and the time offered for it, each with its icon. */
export type SuggestionText = {
	why: { icon: string; text: string }
	/** `note` stands beside the time, `hint` on its icon. */
	time: { icon: string; note: string | null; hint: string }
}

/** `typed` is the estimate the user gave instead of the suggested one. */
export function describeSuggestion(
	suggestion: Suggestion,
	weekday: string,
	typed: number | null = null
): SuggestionText {
	return {
		why: describeSource(suggestion.source, weekday),
		time:
			typed !== null && typed !== suggestion.estimate.minutes
				? describeTypedTime(suggestion)
				: describeOfferedTime(suggestion),
	}
}

function describeSource(
	source: SuggestionSource,
	weekday: string
): SuggestionText['why'] {
	switch (source.kind) {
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
function describeTypedTime(suggestion: Suggestion): SuggestionText['time'] {
	const { rule, usual } = suggestion.estimate
	const fromUsual = rule === 'usual' && !isTimeItTook(suggestion)
	return {
		icon: 'pencil',
		note: fromUsual ? describeRange(usual) : null,
		hint: 'Your estimate',
	}
}

function describeOfferedTime(suggestion: Suggestion): SuggestionText['time'] {
	const { estimate } = suggestion
	const time = isTimeItTook(suggestion)
		? { icon: 'history', note: 'the time it took', hint: 'Time spent' }
		: describeRule(estimate)
	if (!estimate.capped) return time
	const capped = 'capped by its limit'
	return { ...time, note: time.note ? `${time.note}, ${capped}` : capped }
}

/** The shortest and longest usual times; null when they are the same. */
function describeRange(usual: UsualTime | null): string | null {
	if (!usual || usual.low === usual.high) return null
	return `${formatHoursMinutes(usual.low)} to ${formatHoursMinutes(usual.high)}`
}

function describeRule({
	rule,
	usual,
}: SuggestedEstimate): SuggestionText['time'] {
	const goal = { icon: 'target', hint: 'From a goal' }
	switch (rule) {
		case 'daily':
			return { ...goal, note: 'its daily goal' }
		case 'period':
			return { ...goal, note: 'its share of the period goal' }
		case 'metric':
			return { ...goal, note: 'its goal at your usual speed' }
		case 'usual':
			return {
				icon: 'history',
				note: describeRange(usual),
				hint: 'Usual time',
			}
		case 'new':
			return { icon: 'timer', note: null, hint: 'No usual time yet' }
	}
}

function capitalize(text: string): string {
	return text.charAt(0).toUpperCase() + text.slice(1)
}
