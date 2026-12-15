import type { GoalPeriod } from 'core/model/types/goals'
import type { Task } from 'core/model/types/tasks'
import { goalLabel, type GoalCard, type GoalSuggestion } from './goalCards'

/** What the Goals tab lists: a day's goals and the ones suggested for it. */
export type ListedGoals = {
	cards: GoalCard[]
	tagCards: GoalCard[]
	suggestions: GoalSuggestion[]
}

const PERIOD_ADVERBS: Record<GoalPeriod, string> = {
	day: 'daily',
	week: 'weekly',
	month: 'monthly',
	year: 'yearly',
}

/**
 * The goals matching every word of the query, case folded, each word on any
 * of: the task's name, a tag on one of its lines (or the tag goal's own), the
 * metric (`time` for time goals), the period. So `run week` keeps Run's
 * weekly goals.
 *
 * A period matches from the start of a word only, else the "ear" of a task
 * would bring every yearly goal. As in the task manager, a tag some goal
 * has matches exactly (`#work` not `#workout`), a partial one as it is typed.
 */
export function filterGoals(
	goals: ListedGoals,
	query: string,
	tasks: Task[],
	periodLabel: (period: GoalPeriod) => string
): ListedGoals {
	const words = query.toLowerCase().split(/\s+/).filter(Boolean)
	if (words.length === 0) return goals

	const tagsOf = ({ tag, key }: GoalCard | GoalSuggestion): string[] =>
		(tag === null
			? tasks
					.filter((task) => task.name === key.taskName)
					.flatMap((task) => task.tags)
			: [tag]
		).map((name) => name.toLowerCase())
	const knownTags = new Set(
		[...goals.cards, ...goals.tagCards, ...goals.suggestions].flatMap(tagsOf)
	)

	const matches = (item: GoalCard | GoalSuggestion): boolean => {
		const { period } = item.goal
		const tags = tagsOf(item)
		const names = [item.key.taskName, goalLabel(item.goal)].map((name) =>
			name.toLowerCase()
		)
		const periodWords =
			` ${period} ${PERIOD_ADVERBS[period]} ${periodLabel(period)}`.toLowerCase()
		return words.every(
			(word) =>
				names.some((name) => name.includes(word)) ||
				(knownTags.has(word)
					? tags.includes(word)
					: tags.some((tag) => tag.includes(word))) ||
				periodWords.includes(` ${word}`)
		)
	}
	return {
		cards: goals.cards.filter(matches),
		tagCards: goals.tagCards.filter(matches),
		suggestions: goals.suggestions.filter(matches),
	}
}
