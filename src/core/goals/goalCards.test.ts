import { describe, expect, it } from 'vitest'
import type { TagGoal } from 'core/model/types/goals'
import {
	answerFor,
	answerLabels,
	describeAnswer,
	describeRing,
	describeSuggestedTarget,
	daySuggestions,
	dismissedOn,
	goalCards,
	goalSuggestions,
	goalLabel,
	groupGoalCards,
	missingResults,
	newlyTicked,
	placeTagGoals,
	readGoalGroupings,
	pruneDismissals,
	restoreDismissals,
	unmetMetricGoals,
	tagGoalCards,
	type GoalGrouping,
} from './goalCards'
import { goalKeyId } from './goalEdits'
import { parseTasks } from 'core/model/parser'

const now = new Date(2026, 7, 16, 12, 0, 0)

const tasks = parseTasks([
	'- [ ] Run #sport',
	'      [goal::1h]',
	'      [goal::distance 8/10 km]',
	'      [goal::speed /12 km/h]',
	'      [clock::2026-08-16T07:00:00--2026-08-16T07:50:00]',
	'- [ ] Anki',
	'      [goal::cards 210/200]',
	'- [ ] Social media',
	'      [goal::<30m]',
	'      [clock::2026-08-16T09:00:00--2026-08-16T09:20:00]',
	'- [ ] Snacks',
	'      [goal::cookies 3/<2]',
	'- [ ] Email',
])

describe('goalCards', () => {
	const cards = goalCards(tasks, now, false)
	const byTitle = new Map(cards.map((card) => [card.title, card]))

	it('makes one card per goal, a time goal measured by the clocks', () => {
		expect(cards.map((card) => card.title)).toEqual([
			'Run · time',
			'Run · distance',
			'Run · speed',
			'Anki · cards',
			'Social media · time',
			'Snacks · cookies',
		])
		expect(byTitle.get('Run · time')).toMatchObject({
			achieved: 50,
			target: 60,
			state: 'open',
		})
		expect(byTitle.get('Run · distance')?.progress).toBe(0.8)
		expect(byTitle.get('Run · speed')?.progress).toBe(0)
	})

	it('is done once reached, the ring capped at full', () => {
		expect(byTitle.get('Anki · cards')).toMatchObject({
			state: 'done',
			progress: 1,
		})
	})

	it('empties the ring of an "at most" goal as its limit is used', () => {
		// 20 of 30 minutes used: a third of the limit is left.
		expect(byTitle.get('Social media · time')?.progress).toBeCloseTo(1 / 3)
		expect(byTitle.get('Snacks · cookies')?.progress).toBe(0)
	})

	it('judges an "at most" goal over at once, done only once the day is over', () => {
		expect(byTitle.get('Snacks · cookies')?.state).toBe('over')
		expect(byTitle.get('Social media · time')?.state).toBe('open')
		const ended = goalCards(tasks, now, true)
		expect(ended.find((c) => c.title === 'Social media · time')?.state).toBe(
			'done'
		)
	})
})

describe('yes/no goal cards', () => {
	const checks = parseTasks([
		'- [ ] Run',
		'      [goal::stretched /yes]',
		'      [goal::warmed up yes/yes]',
		'      [goal::iced no/yes]',
		'- [ ] Evening',
		'      [goal::snacks /no]',
		'      [goal::wine no/no]',
		'      [goal::screens yes/no]',
		'      [goal::journal yes]',
	])
	const state = (dayOver: boolean) =>
		goalCards(checks, now, dayOver).map((card) => [
			goalLabel(card.goal),
			card.state,
			describeAnswer(card),
		])

	it('judges each answer by its target while the day is open', () => {
		expect(state(false)).toEqual([
			['stretched', 'open', 'Not yet'],
			['warmed up', 'done', 'Done'],
			['iced', 'over', 'Not done'],
			['snacks', 'open', 'On track'],
			['wine', 'done', 'Kept'],
			['screens', 'over', 'Slipped'],
			['journal', 'open', 'Yes'],
		])
	})

	it('keeps an avoidance left unanswered once the day is over, never a goal to do', () => {
		expect(state(true)).toEqual([
			['stretched', 'open', 'Not yet'],
			['warmed up', 'done', 'Done'],
			['iced', 'over', 'Not done'],
			['snacks', 'done', 'Kept'],
			['wine', 'done', 'Kept'],
			['screens', 'over', 'Slipped'],
			['journal', 'open', 'Yes'],
		])
	})

	it('fills the ring once judged, empty while open', () => {
		expect(goalCards(checks, now, false).map((card) => card.progress)).toEqual([
			0, 1, 1, 0, 1, 1, 0,
		])
	})

	it('says the answer for screen readers', () => {
		const [stretched] = goalCards(checks, now, false)
		expect(describeRing(stretched!)).toBe('Not yet')
	})

	it('words the buttons by outcome', () => {
		expect(answerLabels({ target: true })).toEqual({
			met: 'Done',
			missed: 'Not done',
		})
		expect(answerLabels({ target: false })).toEqual({
			met: 'Kept',
			missed: 'Slipped',
		})
	})

	it('writes the answer an outcome stands for, clearing the one already there', () => {
		const goal = (achieved: boolean | null, target: boolean | null) =>
			({
				kind: 'check',
				metric: 'snacks',
				achieved,
				target,
				period: 'day',
				times: null,
			}) as const
		// Kept on "snacks" writes no; Slipped writes yes.
		expect(answerFor(goal(null, false), true)).toBe(false)
		expect(answerFor(goal(null, false), false)).toBe(true)
		expect(answerFor(goal(null, true), true)).toBe(true)
		expect(answerFor(goal(true, true), true)).toBeNull()
		expect(answerFor(goal(true, false), false)).toBeNull()
		expect(answerFor(goal(null, null), true)).toBe(true)
	})
})

describe('describeRing', () => {
	const ringLabels = (dayOver: boolean) =>
		new Map(
			goalCards(tasks, now, dayOver).map((card) => [
				card.title,
				describeRing(card),
			])
		)

	it('tells the share reached, or the share of the limit left', () => {
		const open = ringLabels(false)
		expect(open.get('Run · distance')).toBe('80% of the target')
		expect(open.get('Anki · cards')).toBe('100% of the target, done')
		expect(open.get('Social media · time')).toBe('33% of the limit left')
		expect(open.get('Snacks · cookies')).toBe('Over the limit')
		expect(ringLabels(true).get('Social media · time')).toBe(
			'Stayed within the limit, done'
		)
	})
})

describe('groupGoalCards', () => {
	const note = parseTasks([
		'- [ ] Run #sport',
		'      [goal::distance 8/10 km]',
		'- [ ] Anki #study #daily',
		'      [goal::cards 210/200]',
		'- [ ] Snacks',
		'      [goal::cookies 3/<2]',
		'- [ ] Swim #sport',
		'      [goal::laps 10/20]',
		'- [ ] Email',
	])
	const cards = goalCards(note, now, false)
	const suggestions = goalSuggestions(note, (name) =>
		name === 'Email' ? { date: now, goals: note[0]!.goals } : null
	)
	const shape = (grouping: GoalGrouping) =>
		groupGoalCards(note, cards, suggestions, grouping).map((g) => [
			g.label,
			g.cards.map((card) => card.key.taskName),
			g.suggestions.map((s) => s.key.taskName),
		])

	it('groups cards and suggestions by task, in note order', () => {
		expect(shape('task')).toEqual([
			['Run', ['Run'], []],
			['Anki', ['Anki'], []],
			['Snacks', ['Snacks'], []],
			['Swim', ['Swim'], []],
			['Email', [], ['Email']],
		])
	})

	it("groups them under each task's first tag, untagged ones apart", () => {
		expect(shape('tag')).toEqual([
			['#sport', ['Run', 'Swim'], []],
			['#study', ['Anki'], []],
			['No tag', ['Snacks'], ['Email']],
		])
	})

	it('puts them all in one group, in task order', () => {
		expect(shape('none')).toEqual([
			[null, ['Run', 'Anki', 'Snacks', 'Swim'], ['Email']],
		])
	})
})

describe('readGoalGroupings', () => {
	it('keeps each device its own grouping, a bad one back to the default', () => {
		expect(readGoalGroupings({ desktop: 'tag', mobile: 'none' })).toEqual({
			desktop: 'tag',
			mobile: 'none',
		})
		expect(readGoalGroupings({ desktop: 'tag', mobile: 'rows' })).toEqual({
			desktop: 'tag',
			mobile: 'task',
		})
		expect(readGoalGroupings(undefined)).toEqual({
			desktop: 'task',
			mobile: 'task',
		})
	})

	it('gives a grouping saved before devices had their own to both', () => {
		expect(readGoalGroupings('tag')).toEqual({ desktop: 'tag', mobile: 'tag' })
	})
})

describe('placeTagGoals', () => {
	const note = parseTasks([
		'- [ ] Run #sport',
		'      [goal::distance 8/10 km]',
		'- [ ] Email #work',
	])
	const tagCards = tagGoalCards(
		[
			{ tag: '#sport', minutes: 60, atMost: false, period: 'day' },
			{ tag: '#work', minutes: 120, atMost: false, period: 'day' },
		],
		note,
		now,
		false
	)
	const shape = (grouping: GoalGrouping) => {
		const groups = groupGoalCards(
			note,
			goalCards(note, now, false),
			[],
			grouping
		)
		const placed = placeTagGoals(groups, tagCards, [], grouping)
		return [...placed.groups, placed.tagGroup].map((g) => [
			g.label,
			g.cards.map((card) => card.key.taskName),
		])
	}

	it("leads each tag's group with its tag goal, the others left apart", () => {
		expect(shape('tag')).toEqual([
			['#sport', ['#sport', 'Run']],
			['Other tags', ['#work']],
		])
	})

	it('keeps every tag goal in the Tags group otherwise', () => {
		expect(shape('task')).toEqual([
			['Run', ['Run']],
			['Tags', ['#sport', '#work']],
		])
	})
})

describe('goalSuggestions', () => {
	const note = parseTasks([
		'- [ ] Run',
		'      [goal::1h]',
		'      [goal::distance 3 mi]',
		'- [ ] Anki',
		'- [ ] Email',
	])
	const recent = (name: string) =>
		name === 'Anki'
			? {
					date: new Date(2026, 7, 14),
					goals: parseTasks([
						'- [ ] Anki',
						'  [goal::cards 140/200]',
						'  [goal::reviews 20/50]',
					])[0]!.goals,
				}
			: name === 'Run'
				? {
						date: new Date(2026, 7, 15),
						goals: parseTasks([
							'- [ ] Run',
							'  [goal::45m]',
							'  [goal::distance 5/10 km]',
							'  [goal::speed /12 km/h]',
						])[0]!.goals,
					}
				: null

	it("offers each task's latest goals the note lacks, targets only", () => {
		const suggestions = goalSuggestions(note, recent)
		// Run already has a time goal and a distance (in another unit).
		expect(suggestions.map((s) => s.title)).toEqual([
			'Run · speed',
			'Anki · cards',
			'Anki · reviews',
		])
		expect(suggestions.map((s) => describeSuggestedTarget(s.goal))).toEqual([
			'/ 12 km/h',
			'/ 200',
			'/ 50',
		])
	})

	it('says when a suggested goal comes without a target', () => {
		const [anki] = parseTasks(['- [ ] Anki', '  [goal::cards 120]'])
		const suggestions = goalSuggestions(note, (name) =>
			name === 'Anki'
				? { date: new Date(2026, 7, 15), goals: anki!.goals }
				: null
		)
		expect(suggestions.map((s) => describeSuggestedTarget(s.goal))).toEqual([
			'No target',
		])
	})

	it("sets apart the ones rejected for the note's day", () => {
		const dismissals = [
			{ day: '2026-08-16', taskName: 'Anki', metric: 'cards', unit: '' },
			{ day: '2026-08-15', taskName: 'Run', metric: 'speed', unit: 'km/h' },
		]
		const { offered, rejected } = daySuggestions(
			note,
			recent,
			dismissals,
			'2026-08-16'
		)
		expect(offered.map((s) => s.title)).toEqual([
			'Run · speed',
			'Anki · reviews',
		])
		expect(rejected.map((s) => s.title)).toEqual(['Anki · cards'])
	})
})

describe('dismissals', () => {
	const dismissals = [
		{ day: '2026-08-16', taskName: 'Anki', metric: 'cards', unit: '' },
		{ day: '2026-08-08', taskName: 'Anki', metric: 'reviews', unit: '' },
		{ day: '2026-08-09', taskName: 'Run', metric: null, unit: '' },
	]

	it("lists the note's day only", () => {
		expect([...dismissedOn(dismissals, '2026-08-16')]).toEqual([
			goalKeyId({ taskName: 'Anki', metric: 'cards', unit: '' }),
		])
	})

	it("brings back the day's rejections only", () => {
		expect(
			restoreDismissals(dismissals, '2026-08-16').map((d) => d.day)
		).toEqual(['2026-08-08', '2026-08-09'])
	})

	it('keeps them a week', () => {
		expect(pruneDismissals(dismissals, '2026-08-16').map((d) => d.day)).toEqual(
			['2026-08-16', '2026-08-09']
		)
	})
})

describe('unmetMetricGoals', () => {
	it('lists the metric targets not reached, never time goals', () => {
		const [task] = parseTasks([
			'- [ ] Run',
			'      [goal::1h]',
			'      [goal::distance 8/10 km]',
			'      [goal::speed 13/12 km/h]',
			'      [goal::pace /6 min/km]',
			'      [goal::heart rate 160/<150 bpm]',
			'      [goal::snacks 1/<2]',
		])
		expect(unmetMetricGoals(task!).map((goal) => goal.metric)).toEqual([
			'distance',
			'pace',
			'heart rate',
		])
	})

	it('asks every yes/no goal not answered yet, avoidances included', () => {
		const [task] = parseTasks([
			'- [ ] Evening',
			'      [goal::stretched /yes]',
			'      [goal::snacks /no]',
			'      [goal::wine yes/no]',
			'      [goal::journal]',
		])
		expect(unmetMetricGoals(task!).map((goal) => goal.metric)).toEqual([
			'stretched',
			'snacks',
			'journal',
		])
	})

	it('asks a goal without a target once, until any result is recorded', () => {
		const [task] = parseTasks([
			'- [ ] Run',
			'      [goal::steps 9000]',
			'      [goal::calories 0 kcal]',
			'      [goal::distance / km]',
		])
		expect(unmetMetricGoals(task!).map((goal) => goal.metric)).toEqual([
			'distance',
		])
	})
})

describe('newlyTicked', () => {
	it('names the tasks the write ticked', () => {
		const before = parseTasks(['- [x] Read', '- [ ] Run', '- [ ] Swim'])
		const after = parseTasks(['- [x] Read', '- [x] Run', '- [ ] Swim'])
		expect(newlyTicked(before, after)).toEqual(['Run'])
	})
})

describe('missingResults', () => {
	it('lists the metric goals without a result, with a target or not', () => {
		const missing = missingResults([
			...tasks,
			...parseTasks(['- [ ] Read', '      [goal::pages]']),
		])
		expect(missing).toEqual(['Run · speed', 'Read · pages'])
	})

	it('says an avoidance left unanswered counts as kept', () => {
		const missing = missingResults(
			parseTasks([
				'- [ ] Evening',
				'      [goal::stretched /yes]',
				'      [goal::snacks /no]',
				'      [goal::wine no/no]',
			])
		)
		expect(missing).toEqual([
			'Evening · stretched',
			'Evening · snacks (counts as kept if left)',
		])
	})
})

describe('tag goals', () => {
	const dayTasks = parseTasks([
		'- [ ] Write #work',
		'      [clock::2026-08-16T08:00:00--2026-08-16T11:00:00]',
		'- [ ] Email #work',
		'      [clock::2026-08-16T10:00:00--2026-08-16T12:00:00]',
		'- [ ] Guitar #leisure',
		'      [clock::2026-08-16T20:00:00--2026-08-16T22:30:00]',
	])
	const tagGoals: TagGoal[] = [
		{ tag: '#work', minutes: 240, atMost: false, period: 'day' },
		{ tag: '#leisure', minutes: 120, atMost: true, period: 'day' },
	]

	it("makes a card per tag goal, measured by its tasks' covered time", () => {
		const cards = tagGoalCards(tagGoals, dayTasks, now, false)
		// 08:00–11:00 and 10:00–12:00 cover 4h: the 6h of clocks overlap.
		expect(
			cards.map((card) => [card.title, card.tag, card.achieved, card.state])
		).toEqual([
			['#work', '#work', 240, 'done'],
			['#leisure', '#leisure', 150, 'over'],
		])
	})

	it("suggests the latest day's tag goals the note lacks", () => {
		const { offered } = daySuggestions([], () => null, [], '2026-08-16', {
			note: [tagGoals[0]!],
			recent: [
				...tagGoals,
				{ tag: '#admin', minutes: 30, atMost: false, period: 'day' },
			],
		})
		expect(offered.map((s) => [s.title, s.tag])).toEqual([
			['#leisure', '#leisure'],
			['#admin', '#admin'],
		])
		expect(describeSuggestedTarget(offered[0]!.goal)).toBe('<2h')
	})
})
