import { describe, expect, it } from 'vitest'
import { NO_OTHER_NOTES } from 'test/periods'
import { parseTasks } from 'core/model/parser'
import { readTagGoals } from 'core/model/tagGoals'
import { goalCards, goalSuggestions, tagGoalCards } from './goalCards'
import { filterGoals } from './goalFilter'

const NOTE_DAY = new Date(2026, 7, 16)

describe('filterGoals', () => {
	const now = new Date(2026, 7, 16, 12, 0, 0)
	const tasks = parseTasks(
		[
			'- [ ] Run #sport #outdoor',
			'      goal: distance 8/10 km',
			'      goal: distance /30 km @week',
			'- [ ] Deep work #work',
			'      goal: 3h',
			'- [ ] Gym #workout',
			'      goal: sets /12',
			'- [ ] Learn guitar',
			'      goal: songs /20 @year',
			'- [ ] Swim #sport',
		],
		NOTE_DAY
	)
	const laps = parseTasks(['- [ ] Swim', '      goal: laps /20'], NOTE_DAY)[0]!
		.goals
	const context = { ...NO_OTHER_NOTES, date: now }
	const goals = {
		cards: goalCards(tasks, now, false, context),
		tagCards: tagGoalCards(
			readTagGoals(['#sport 5h @week', '#work 6h']),
			tasks,
			now,
			false,
			context
		),
		suggestions: goalSuggestions(tasks, (name) =>
			name === 'Swim' ? laps : []
		),
	}
	const labels = {
		day: 'today',
		week: 'week of Aug 10',
		month: 'August',
		year: '2026',
	}
	const shown = (query: string) => {
		const kept = filterGoals(goals, query, tasks, (period) => labels[period])
		return [...kept.cards, ...kept.tagCards, ...kept.suggestions].map(
			({ title, goal }) => `${title} (${goal.period})`
		)
	}

	it('keeps every goal without a query', () => {
		expect(filterGoals(goals, '  ', tasks, String)).toEqual(goals)
	})

	it('matches a task name, whatever the case', () => {
		expect(shown('DEEP')).toEqual(['Deep work · time (day)'])
	})

	it("matches any of a task's tags, its suggestions and the tag's own goal", () => {
		expect(shown('#outdoor')).toEqual([
			'Run · distance (day)',
			'Run · distance (week)',
		])
		expect(shown('sport')).toEqual([
			'Run · distance (day)',
			'Run · distance (week)',
			'#sport (week)',
			'Swim · laps (day)',
		])
	})

	it('matches a whole tag exactly, a partial one as it is typed', () => {
		expect(shown('#work')).toEqual(['Deep work · time (day)', '#work (day)'])
		expect(shown('#wor')).toEqual([
			'Deep work · time (day)',
			'Gym · sets (day)',
			'#work (day)',
		])
	})

	it('matches a metric, time goals as "time"', () => {
		expect(shown('laps')).toEqual(['Swim · laps (day)'])
		expect(shown('time')).toEqual([
			'Deep work · time (day)',
			'#sport (week)',
			'#work (day)',
		])
	})

	it('matches a period by its name, its adverb or its label', () => {
		const weekly = ['Run · distance (week)', '#sport (week)']
		expect(shown('week')).toEqual(weekly)
		expect(shown('weekly')).toEqual(weekly)
		expect(shown('week of aug')).toEqual(weekly)
		expect(shown('2026')).toEqual(['Learn guitar · songs (year)'])
	})

	it('matches a period from the start of a word only', () => {
		expect(shown('wee')).toEqual(['Run · distance (week)', '#sport (week)'])
		expect(shown('eek')).toEqual([])
	})

	it('keeps the goals matching every word', () => {
		expect(shown('run week')).toEqual(['Run · distance (week)'])
		expect(shown('run laps')).toEqual([])
	})
})
