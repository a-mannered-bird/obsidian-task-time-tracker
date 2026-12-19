import { formatHoursMinutes } from 'core/model/time'
import { NOTICE_ICON, noticeTask } from 'core/model/noticeText'
import type { Suggestion } from './suggestions'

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

/** The end of day line of the Plan tab's header. */
export function describeEndSource(
	source: 'note' | 'usual' | 'override',
	weekday: string
): string {
	switch (source) {
		case 'note':
			return 'end of day'
		case 'usual':
			return `usual end on ${weekday}s`
		case 'override':
			return 'adjusted for today'
	}
}

const PERIOD_GOAL = {
	day: 'daily goal',
	week: 'weekly goal',
	month: 'monthly goal',
	year: 'yearly goal',
}

/** Why a task is suggested, and where its estimate comes from. */
export function describeSuggestion(
	suggestion: Suggestion,
	weekday: string
): string {
	const { source, estimate } = suggestion
	const why =
		source.kind === 'note'
			? source.reached
				? 'In the note, daily goals reached'
				: 'In the note'
			: source.kind === 'period'
				? `${capitalize(PERIOD_GOAL[source.goal.period])} behind pace`
				: `Usual on ${weekday}s (${source.tracked} of the last ${source.notes})`
	const usual = estimate.usual
	const from = {
		daily: 'its daily goal',
		period: 'its share of the period goal',
		metric: 'its goal at your usual speed',
		usual: usual
			? `usually ${formatHoursMinutes(usual.median)} (${formatHoursMinutes(usual.low)} to ${formatHoursMinutes(usual.high)})`
			: 'the time it took',
		new: 'a new task',
	}[estimate.rule]
	return `${why} · ${from}${estimate.capped ? ', capped by its limit' : ''}`
}

function capitalize(text: string): string {
	return text.charAt(0).toUpperCase() + text.slice(1)
}
