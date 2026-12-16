import { describe, expect, it } from 'vitest'
import { NO_OTHER_NOTES } from 'test/periods'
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
	isUnderWay,
	groupGoalCards,
	missingResults,
	newlyTicked,
	placeTagGoals,
	readGoalGroupings,
	pruneDismissals,
	restoreDismissals,
	unmetMetricGoals,
	tagGoalCards,
	tagGoalSuggestions,
	type GoalGrouping,
} from './goalCards'
import { goalKeyId } from './goalEdits'
import { parseTasks } from 'core/model/parser'
import { readTagGoals } from 'core/model/tagGoals'

const NOTE_DAY = new Date(2026, 7, 16)

const now = new Date(2026, 7, 16, 12, 0, 0)

const tasks = parseTasks(
	[
		'- [ ] Run #sport',
		'      goal: 1h',
		'      goal: distance 8/10 km',
		'      goal: speed /12 km/h',
		'      clock: 07:00 - 07:50',
		'- [ ] Anki',
		'      goal: cards 210/200',
		'- [ ] Social media',
		'      goal: <30m',
		'      clock: 09:00 - 09:20',
		'- [ ] Snacks',
		'      goal: cookies 3/<2',
		'- [ ] Email',
	],
	NOTE_DAY
)

describe('goalCards', () => {
	const cards = goalCards(tasks, now, false, { ...NO_OTHER_NOTES, date: now })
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
		const ended = goalCards(tasks, now, true, { ...NO_OTHER_NOTES, date: now })
		expect(ended.find((c) => c.title === 'Social media · time')?.state).toBe(
			'done'
		)
	})
})

describe('yes/no goal cards', () => {
	const checks = parseTasks(
		[
			'- [ ] Run',
			'      goal: stretched /yes',
			'      goal: warmed up yes/yes',
			'      goal: iced no/yes',
			'- [ ] Evening',
			'      goal: snacks /no',
			'      goal: wine no/no',
			'      goal: screens yes/no',
			'      goal: journal yes',
		],
		NOTE_DAY
	)
	const state = (dayOver: boolean) =>
		goalCards(checks, now, dayOver, { ...NO_OTHER_NOTES, date: now }).map(
			(card) => [goalLabel(card.goal), card.state, describeAnswer(card)]
		)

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
		expect(
			goalCards(checks, now, false, { ...NO_OTHER_NOTES, date: now }).map(
				(card) => card.progress
			)
		).toEqual([0, 1, 1, 0, 1, 1, 0])
	})

	it('says the answer for screen readers', () => {
		const [stretched] = goalCards(checks, now, false, {
			...NO_OTHER_NOTES,
			date: now,
		})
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
			goalCards(tasks, now, dayOver, { ...NO_OTHER_NOTES, date: now }).map(
				(card) => [card.title, describeRing(card)]
			)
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
	const note = parseTasks(
		[
			'- [ ] Run #sport',
			'      goal: distance 8/10 km',
			'- [ ] Anki #study #daily',
			'      goal: cards 210/200',
			'- [ ] Snacks',
			'      goal: cookies 3/<2',
			'- [ ] Swim #sport',
			'      goal: laps 10/20',
			'- [ ] Email',
		],
		NOTE_DAY
	)
	const cards = goalCards(note, now, false, { ...NO_OTHER_NOTES, date: now })
	const suggestions = goalSuggestions(note, (name) =>
		name === 'Email' ? note[0]!.goals : []
	)
	const shape = (grouping: GoalGrouping) =>
		groupGoalCards(note, cards, suggestions, grouping, String).map((g) => [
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
	const note = parseTasks(
		['- [ ] Run #sport', '      goal: distance 8/10 km', '- [ ] Email #work'],
		NOTE_DAY
	)
	const tagCards = tagGoalCards(
		[
			{ tag: '#sport', minutes: 60, atMost: false, period: 'day' },
			{ tag: '#work', minutes: 120, atMost: false, period: 'day' },
		],
		note,
		now,
		false,
		{ ...NO_OTHER_NOTES, date: now }
	)
	const shape = (grouping: GoalGrouping) => {
		const groups = groupGoalCards(
			note,
			goalCards(note, now, false, { ...NO_OTHER_NOTES, date: now }),
			[],
			grouping,
			String
		)
		const placed = placeTagGoals(groups, tagCards, [], grouping, String)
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
	const note = parseTasks(
		[
			'- [ ] Run',
			'      goal: 1h',
			'      goal: distance 3 mi',
			'- [ ] Anki',
			'- [ ] Email',
		],
		NOTE_DAY
	)
	const recent = (name: string) =>
		name === 'Anki'
			? parseTasks(
					['- [ ] Anki', '  goal: cards 140/200', '  goal: reviews 20/50'],
					NOTE_DAY
				)[0]!.goals
			: name === 'Run'
				? parseTasks(
						[
							'- [ ] Run',
							'  goal: 45m',
							'  goal: distance 5/10 km',
							'  goal: speed /12 km/h',
						],
						NOTE_DAY
					)[0]!.goals
				: []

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
		const [anki] = parseTasks(['- [ ] Anki', '  goal: cards 120'], NOTE_DAY)
		const suggestions = goalSuggestions(note, (name) =>
			name === 'Anki' ? anki!.goals : []
		)
		expect(suggestions.map((s) => describeSuggestedTarget(s.goal))).toEqual([
			'No target',
		])
	})

	it('offers a period goal of a metric the note sets for another period', () => {
		const [work] = parseTasks(
			['- [ ] Work', '  goal: 4h', '  goal: 20h @week'],
			NOTE_DAY
		)
		const suggestions = goalSuggestions(
			parseTasks(['- [ ] Work', '  goal: 5h'], NOTE_DAY),
			(name) => (name === 'Work' ? work!.goals : [])
		)
		expect(suggestions.map((s) => describeSuggestedTarget(s.goal))).toEqual([
			'20h',
		])
	})

	// Monday 14 December 2026; the weeks start on Monday.
	const monday = '2026-12-14'
	const bedtime = (lines: string[]) =>
		parseTasks(['- [ ] Getting to bed', ...lines], NOTE_DAY)[0]!.goals

	it('offers a period goal the latest day lacks, from the period before', () => {
		const days = [
			{
				date: new Date(2026, 11, 10),
				goals: bedtime(['  goal: consistency no/yes 5x @week']),
			},
			{ date: new Date(2026, 11, 11), goals: bedtime(['  goal: mood /']) },
		]
		const { offered } = daySuggestions(
			parseTasks(['- [ ] Getting to bed'], NOTE_DAY),
			() => days,
			[],
			monday
		)
		expect(offered.map((s) => s.title)).toEqual([
			'Getting to bed · mood',
			'Getting to bed · consistency',
		])
		// Targets only: the last answer is left behind.
		expect(offered[1]!.goal).toMatchObject({
			achieved: null,
			target: true,
			times: 5,
			period: 'week',
		})
	})

	it('leaves out a period goal last written before the period before', () => {
		const days = [
			{
				date: new Date(2026, 11, 4),
				goals: bedtime(['  goal: consistency /yes 5x @week']),
			},
			{ date: new Date(2026, 11, 11), goals: bedtime(['  goal: mood /']) },
		]
		const { offered } = daySuggestions(
			parseTasks(['- [ ] Getting to bed'], NOTE_DAY),
			() => days,
			[],
			monday
		)
		expect(offered.map((s) => s.title)).toEqual(['Getting to bed · mood'])
	})

	it("offers a weekly tag goal the latest day's tag goals lack", () => {
		const { offered } = daySuggestions([], () => [], [], monday, {
			note: [],
			days: [
				{
					date: new Date(2026, 11, 10),
					goals: [
						{ tag: '#work', minutes: 2100, atMost: false, period: 'week' },
					],
				},
				{
					date: new Date(2026, 11, 11),
					goals: [
						{ tag: '#games', minutes: 600, atMost: true, period: 'week' },
					],
				},
			],
		})
		expect(offered.map((s) => s.title)).toEqual(['#games', '#work'])
	})

	it("sets apart the ones rejected for the note's day", () => {
		const dismissals = [
			{ day: '2026-08-16', taskName: 'Anki', metric: 'cards', unit: '' },
			{ day: '2026-08-15', taskName: 'Run', metric: 'speed', unit: 'km/h' },
		]
		const { offered, rejected } = daySuggestions(
			note,
			(name) => [{ date: new Date(2026, 7, 15), goals: recent(name) }],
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
		const [task] = parseTasks(
			[
				'- [ ] Run',
				'      goal: 1h',
				'      goal: distance 8/10 km',
				'      goal: speed 13/12 km/h',
				'      goal: pace /6 min/km',
				'      goal: heart rate 160/<150 bpm',
				'      goal: snacks 1/<2',
			],
			NOTE_DAY
		)
		expect(unmetMetricGoals(task!).map((goal) => goal.metric)).toEqual([
			'distance',
			'pace',
			'heart rate',
		])
	})

	it('asks every yes/no goal not answered yet, avoidances included', () => {
		const [task] = parseTasks(
			[
				'- [ ] Evening',
				'      goal: stretched /yes',
				'      goal: snacks /no',
				'      goal: wine yes/no',
				'      goal: journal',
			],
			NOTE_DAY
		)
		expect(unmetMetricGoals(task!).map((goal) => goal.metric)).toEqual([
			'stretched',
			'snacks',
			'journal',
		])
	})

	it('asks a goal without a target once, until any result is recorded', () => {
		const [task] = parseTasks(
			[
				'- [ ] Run',
				'      goal: steps 9000',
				'      goal: calories 0 kcal',
				'      goal: distance / km',
			],
			NOTE_DAY
		)
		expect(unmetMetricGoals(task!).map((goal) => goal.metric)).toEqual([
			'distance',
		])
	})
	it("asks a period goal once for the day's result, the week reached or not", () => {
		const [task] = parseTasks(
			[
				'- [x] Run',
				'      goal: distance /30 km @week',
				'      goal: stretched yes/yes 3x @week',
				'      goal: laps /5',
				'      goal: laps /20 @week',
			],
			NOTE_DAY
		)
		const unmet = unmetMetricGoals(task!)
		// The weekly laps are asked through the daily line holding the result.
		expect(unmet.map((goal) => [goal.metric, goal.period])).toEqual([
			['distance', 'week'],
			['laps', 'day'],
		])
	})
})

describe('missingResults', () => {
	it("lists each metric once, naming a period goal's period", () => {
		const tasks = parseTasks(
			[
				'- [ ] Run',
				'      goal: distance /5 km',
				'      goal: distance /30 km @week',
				'      goal: stretched /yes 3x @week',
				'- [ ] Evening',
				'      goal: snacks /no',
			],
			NOTE_DAY
		)
		expect(missingResults(tasks)).toEqual([
			'Run · distance',
			'Run · stretched (this week)',
			'Evening · snacks (counts as kept if left)',
		])
	})
})

describe('newlyTicked', () => {
	it('names the tasks the write ticked', () => {
		const before = parseTasks(
			['- [x] Read', '- [ ] Run', '- [ ] Swim'],
			NOTE_DAY
		)
		const after = parseTasks(
			['- [x] Read', '- [x] Run', '- [ ] Swim'],
			NOTE_DAY
		)
		expect(newlyTicked(before, after)).toEqual(['Run'])
	})
})

describe('missingResults', () => {
	it('lists the metric goals without a result, with a target or not', () => {
		const missing = missingResults([
			...tasks,
			...parseTasks(['- [ ] Read', '      goal: pages'], NOTE_DAY),
		])
		expect(missing).toEqual(['Run · speed', 'Read · pages'])
	})

	it('says an avoidance left unanswered counts as kept', () => {
		const missing = missingResults(
			parseTasks(
				[
					'- [ ] Evening',
					'      goal: stretched /yes',
					'      goal: snacks /no',
					'      goal: wine no/no',
				],
				NOTE_DAY
			)
		)
		expect(missing).toEqual([
			'Evening · stretched',
			'Evening · snacks (counts as kept if left)',
		])
	})
})

describe('tag goals', () => {
	const dayTasks = parseTasks(
		[
			'- [ ] Write #work',
			'      clock: 08:00 - 11:00',
			'- [ ] Email #work',
			'      clock: 10:00 - 12:00',
			'- [ ] Guitar #leisure',
			'      clock: 20:00 - 22:30',
		],
		NOTE_DAY
	)
	const tagGoals: TagGoal[] = [
		{ tag: '#work', minutes: 240, atMost: false, period: 'day' },
		{ tag: '#leisure', minutes: 120, atMost: true, period: 'day' },
	]

	it("makes a card per tag goal, measured by its tasks' covered time", () => {
		const cards = tagGoalCards(tagGoals, dayTasks, now, false, {
			...NO_OTHER_NOTES,
			date: now,
		})
		// 08:00–11:00 and 10:00–12:00 cover 4h: the 6h of clocks overlap.
		expect(
			cards.map((card) => [card.title, card.tag, card.achieved, card.state])
		).toEqual([
			['#work', '#work', 240, 'done'],
			['#leisure', '#leisure', 150, 'over'],
		])
	})

	it("suggests the latest day's tag goals the note lacks", () => {
		const { offered } = daySuggestions([], () => [], [], '2026-08-16', {
			note: [tagGoals[0]!],
			days: [
				{
					date: new Date(2026, 7, 15),
					goals: [
						...tagGoals,
						{ tag: '#admin', minutes: 30, atMost: false, period: 'day' },
					],
				},
			],
		})
		expect(offered.map((s) => [s.title, s.tag])).toEqual([
			['#leisure', '#leisure'],
			['#admin', '#admin'],
		])
		expect(describeSuggestedTarget(offered[0]!.goal)).toBe('<2h')
	})
})

describe('period goal cards', () => {
	// The week of Monday 17 August 2026; the note shown is Wednesday's.
	const wednesday = new Date(2026, 7, 19)
	const noon = new Date(2026, 7, 19, 12, 0)
	const notes = [
		{
			date: new Date(2026, 7, 17),
			tasks: parseTasks(
				[
					'- [x] Run #sport',
					'  goal: distance 12/30 km @week',
					'  goal: stretched yes/yes 3x @week',
					'  goal: <2h @week',
					'  clock: 07:00 - 08:00',
				],
				new Date(2026, 7, 17)
			),
			tagGoals: [],
		},
		// After the note shown: never part of its card.
		{
			date: new Date(2026, 7, 21),
			tasks: parseTasks(
				['- [x] Run', '  goal: distance 40/30 km @week'],
				new Date(2026, 7, 21)
			),
			tagGoals: [],
		},
	]
	const context = { ...NO_OTHER_NOTES, notes, date: wednesday }
	const shown = parseTasks(
		[
			'- [x] Run #sport',
			'  goal: distance 10/5 km',
			'  goal: distance /35 km @week',
			'  goal: stretched yes/yes 3x @week',
			'  goal: <2h @week',
			'  clock: 18:00 - 18:45',
		],
		NOTE_DAY
	)
	const byTitle = (dayOver: boolean) =>
		new Map(
			goalCards(shown, noon, dayOver, context).map((card) => [
				`${card.title} ${card.goal.period}`,
				card,
			])
		)

	it('shows the period through the note day against the note own target', () => {
		const distance = byTitle(false).get('Run · distance week')!
		// 12 on Monday and 10 today: Friday's 40 comes after the note.
		expect(distance).toMatchObject({
			achieved: 22,
			target: 35,
			dayValue: 10,
			state: 'open',
		})
		// Wednesday is the third day of seven.
		expect(distance.pace).toBeCloseTo(3 / 7)
	})

	it("keeps the day's goal judged on the day alone", () => {
		expect(byTitle(false).get('Run · distance day')).toMatchObject({
			achieved: 10,
			target: 5,
			state: 'done',
			pace: null,
		})
	})

	it('counts the days answered yes against the count', () => {
		expect(byTitle(false).get('Run · stretched week')).toMatchObject({
			achieved: 2,
			target: 3,
			dayValue: 1,
			state: 'open',
		})
	})

	it('holds a weekly limit open until the last day of the week', () => {
		// 1h on Monday and 45m today, under the 2h.
		const time = byTitle(true).get('Run · time week')!
		expect(time).toMatchObject({ achieved: 105, target: 120, state: 'open' })
		const sunday = new Date(2026, 7, 23)
		const [last] = goalCards(
			parseTasks(['- [ ] Run', '  goal: <2h @week'], NOTE_DAY),
			new Date(2026, 7, 23, 23, 0),
			true,
			{
				...context,
				date: sunday,
				notes: [...notes, { date: wednesday, tasks: shown, tagGoals: [] }],
			}
		)
		expect(last).toMatchObject({ achieved: 105, state: 'done' })
	})

	it('has no pace for an average', () => {
		const [pace] = goalCards(
			parseTasks(['- [ ] Run', '  goal: pace 5.4/<5.5 min/km @week'], NOTE_DAY),
			noon,
			false,
			context
		)
		expect(pace).toMatchObject({ achieved: 5.4, pace: null })
	})

	it("adds up a tag's covered time over its period", () => {
		const [work] = tagGoalCards(
			readTagGoals(['#sport 3h @week']),
			shown,
			noon,
			false,
			{
				...context,
				notes: [
					{
						date: new Date(2026, 7, 18),
						tasks: parseTasks(
							['- [x] Swim #sport', '  clock: 07:00 - 09:00'],
							new Date(2026, 7, 18)
						),
						tagGoals: [],
					},
				],
			}
		)
		// 2h of swimming on Tuesday, 45m of running today.
		expect(work).toMatchObject({ achieved: 165, target: 180, state: 'open' })
		expect(work!.key).toEqual({
			taskName: '#sport',
			metric: null,
			unit: '',
			period: 'week',
		})
	})
})

describe('isUnderWay', () => {
	const sunday = new Date(2026, 7, 16)
	const saturday = new Date(2026, 7, 15)
	const clock = 'clock: 09:00 - 09:20'

	/** The one goal of a task, with its clock if any, on a day of the week. */
	const underWay = (
		lines: string[],
		{ dayOver = false, date = saturday, tagGoals = [] as string[] } = {}
	) => {
		const read = parseTasks(['- [ ] Task #tag', ...lines], NOTE_DAY)
		const context = { ...NO_OTHER_NOTES, date }
		const cards = [
			...goalCards(read, now, dayOver, context),
			...tagGoalCards(readTagGoals(tagGoals), read, now, dayOver, context),
		]
		expect(cards).toHaveLength(1)
		return cards.every(isUnderWay)
	}

	it('holds for a goal without a target once it has an entry', () => {
		expect(underWay(['      goal: pages 0'])).toBe(true)
		expect(underWay(['      goal: stretched yes'])).toBe(true)
		expect(underWay(['      goal: pages / pages'])).toBe(false)
	})

	it("holds for a period's goal not reached with an entry of the day", () => {
		expect(underWay(['      goal: distance 5/30 km @week'])).toBe(true)
		expect(underWay(['      goal: stretched no/yes 3x @week'])).toBe(true)
		expect(underWay(['      goal: 5h @week', `      ${clock}`])).toBe(true)
		expect(underWay([`      ${clock}`], { tagGoals: ['#tag 5h @week'] })).toBe(
			true
		)
		expect(underWay(['      goal: distance /30 km @week'])).toBe(false)
		expect(underWay(['      goal: 5h @week'])).toBe(false)
		expect(underWay(['      goal: distance 30/30 km @week'])).toBe(false)
	})

	it('holds for a limit until it is gone over or its day ends', () => {
		expect(underWay(['      goal: cookies /<2'])).toBe(true)
		expect(underWay(['      goal: snacks /no'])).toBe(true)
		expect(underWay(['      goal: cookies 3/<2'])).toBe(false)
		expect(underWay(['      goal: cookies 1/<2'], { dayOver: true })).toBe(
			false
		)
	})

	it("holds for a period's limit until its last day ends", () => {
		const weekly = ['      goal: cookies 1/<5 @week']
		expect(underWay(weekly, { dayOver: true })).toBe(true)
		expect(underWay(weekly, { dayOver: true, date: sunday })).toBe(false)
	})

	it("leaves a day's target not reached yet as it is", () => {
		expect(underWay(['      goal: pages 18/30'])).toBe(false)
	})
})

describe('grouping by period', () => {
	const tasks = parseTasks(
		[
			'- [ ] Run',
			'      goal: distance 8/5 km',
			'      goal: distance /30 km @week',
			'- [ ] Read',
			'      goal: books /20 @year',
			'      goal: pages 30/30',
		],
		NOTE_DAY
	)
	const context = { ...NO_OTHER_NOTES, date: now }
	const cards = goalCards(tasks, now, false, context)
	const tagCards = tagGoalCards(
		readTagGoals(['#work 30h @week', '#home 1h']),
		tasks,
		now,
		false,
		context
	)
	const label = (period: string) => `${period}!`

	it('puts the goals under their period, shortest first, tag goals after the tasks of theirs', () => {
		const groups = groupGoalCards(tasks, cards, [], 'period', label)
		const placed = placeTagGoals(groups, tagCards, [], 'period', label)
		expect(
			placed.groups.map((group) => [
				group.label,
				group.cards.map((card) => card.title),
			])
		).toEqual([
			['day!', ['Run · distance', 'Read · pages', '#home']],
			['week!', ['Run · distance', '#work']],
			['year!', ['Read · books']],
		])
		expect(placed.tagGroup.cards).toEqual([])
	})

	it('shows each suggestion once, tag goals after the tasks of their period', () => {
		const note = parseTasks(['- [ ] Run'], NOTE_DAY)
		const suggestions = [
			...goalSuggestions(note, () => [
				{ kind: 'time', minutes: 60, atMost: false, period: 'day' },
			]),
			...tagGoalSuggestions(
				[],
				[
					{ tag: '#home', minutes: 90, atMost: true, period: 'day' },
					{ tag: '#work', minutes: 420, atMost: false, period: 'week' },
				]
			),
		]
		const placed = placeTagGoals(
			groupGoalCards(note, [], suggestions, 'period', label),
			[],
			suggestions.filter((s) => s.tag !== null),
			'period',
			label
		)
		expect(
			placed.groups.map((group) => [
				group.label,
				group.suggestions.map((s) => s.title),
			])
		).toEqual([
			['day!', ['Run · time', '#home']],
			['week!', ['#work']],
		])
	})
})
