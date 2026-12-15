import { describe, expect, it } from 'vitest'
import type { GoalKey } from './goalEdits'
import { MONDAY_WEEKS, NO_OTHER_NOTES } from 'test/periods'
import type { TimeGoal } from 'core/model/types/goals'
import { defaultMetricColor, goalCards } from './goalCards'
import {
	cardColor,
	cardIcon,
	describeGoalBar,
	doneBadgeOf,
	goalColor,
	goalIcon,
	goalStreak,
	latestTarget,
	metricColorOrigin,
	metricRuleOf,
	ownGoalBadge,
	parseStampTexts,
	readMetricSettings,
	readTagMappings,
	stampText,
	tagGoalStreak,
	trackerGoals,
	toggleGoalBarChoice,
	type GoalBarChoice,
	canChangeCardIcon,
	metricIcon,
	usedIcons,
	withMetricSetting,
	withTagStyle,
} from './goalStyle'
import { parseTasks } from 'core/model/parser'
import { readTagGoals } from 'core/model/tagGoals'

const NOTE_DAY = new Date(2026, 7, 16)

const now = new Date(2026, 7, 16, 12, 0, 0)

const [run] = parseTasks(
	[
		'- [ ] Run',
		'      goal: 1h',
		'      goal: distance 8/10 km',
		'      goal: speed /12 km/h',
		'      goal: weight 81,4/<80 kg',
		'      clock: 07:00 - 07:50',
	],
	NOTE_DAY
)
const cards = goalCards([run!], now, false, { ...NO_OTHER_NOTES, date: now })

describe('metric settings', () => {
	const settings = {
		distance: { color: '#ff0000', icon: 'lucide-footprints' },
		weight: { icon: 'lucide-removed-icon' },
	}
	const available = (id: string) => id !== 'lucide-removed-icon'

	it('uses the color and icon set for a metric, else the defaults', () => {
		const [time, distance, speed] = cards.map((card) => card.goal)
		expect(goalColor(distance!, settings)).toBe('#ff0000')
		expect(goalIcon(distance!, settings, available)).toBe('lucide-footprints')
		expect(goalColor(speed!, settings)).toBe(defaultMetricColor('speed'))
		expect(goalIcon(speed!, settings, available)).toBe('lucide-target')
		expect(goalIcon(time!, settings, available)).toBe('lucide-timer')
	})

	it('falls back to the default icon when this device lacks the one set', () => {
		const weight = cards[3]!.goal
		expect(goalIcon(weight, settings, available)).toBe('lucide-target')
	})

	it("tells a metric's own color from its default", () => {
		const fallback = { color: defaultMetricColor('distance') }
		expect(metricColorOrigin('distance', settings)).toEqual({
			own: '#ff0000',
			fallback,
		})
		expect(metricColorOrigin('distance', {})).toEqual({ fallback })
	})

	it('adds up with the rule set, else by unit', () => {
		const ruleOf = metricRuleOf({ weight: { rule: 'last' } })
		expect(ruleOf('weight', 'kg')).toBe('last')
		expect(ruleOf('speed', 'km/h')).toBe('average')
		expect(ruleOf('distance', 'km')).toBe('sum')
	})
})

describe('icon edits', () => {
	it("changes one metric's setting, dropping the metric once empty", () => {
		const settings = { pages: { icon: 'lucide-book', color: '#00ff00' } }
		expect(
			withMetricSetting(settings, 'pages', { icon: 'lucide-library' })
		).toEqual({ pages: { icon: 'lucide-library', color: '#00ff00' } })
		const cleared = withMetricSetting(
			{ pages: { icon: 'lucide-book' } },
			'pages',
			{ icon: undefined }
		)
		expect(cleared).toEqual({})
	})

	it("sets a tag's icon or color, adding a mapping for a tag without one", () => {
		const mappings = [
			{ tag: '#work', icon: 'lucide-briefcase', color: '#123456' },
		]
		expect(
			withTagStyle(mappings, '#work', { icon: 'lucide-building' })
		).toEqual([{ tag: '#work', icon: 'lucide-building', color: '#123456' }])
		expect(withTagStyle(mappings, '#sport', { color: '#00ff00' })).toEqual([
			...mappings,
			{ tag: '#sport', color: '#00ff00' },
		])
		expect(withTagStyle(mappings, '#sport', { icon: null })).toEqual(mappings)
	})

	it('drops a mapping left with neither icon nor color', () => {
		const mappings = [
			{ tag: '#work', icon: 'lucide-briefcase', color: '#123456' },
		]
		const noColor = withTagStyle(mappings, '#work', { color: null })
		expect(noColor).toEqual([{ tag: '#work', icon: 'lucide-briefcase' }])
		expect(withTagStyle(noColor, '#work', { icon: null })).toEqual([])
	})
})

describe('reading saved styles', () => {
	it('keeps tag icons and colors, dropping emojis and older flags', () => {
		const saved = [
			{ tag: '#work', emoji: '💼', color: 'blue', bold: true },
			{ tag: '#sport', icon: 'lucide-footprints' },
			{ tag: '#later', emoji: '⏳' },
			{ tag: '#gone', icon: 'lucide-renamed-since' },
			{ icon: 'lucide-star' },
		]
		expect(readTagMappings(saved)).toEqual([
			{ tag: '#work', color: 'blue' },
			{ tag: '#sport', icon: 'lucide-footprints' },
			{ tag: '#gone', icon: 'lucide-renamed-since' },
		])
		expect(readTagMappings(undefined)).toEqual([])
	})

	it('keeps metric icons, colors and rules, dropping emojis', () => {
		const saved = {
			pages: { emoji: '📖', color: 'red', rule: 'max' },
			km: { icon: 'lucide-footprints', rule: 'loudest' },
			mood: { emoji: '🙂' },
		}
		expect(readMetricSettings(saved)).toEqual({
			pages: { color: 'red', rule: 'max' },
			km: { icon: 'lucide-footprints' },
		})
	})
})

describe('usedIcons', () => {
	it("lists the tags' icons, the metrics' and the defaults, in their colors", () => {
		const mappings = [
			{ tag: '#work', icon: 'lucide-briefcase', color: 'blue' },
			{ tag: '#home', color: 'green' },
			{ tag: '#later', icon: 'lucide-clock' },
		]
		const settings = {
			pages: { icon: 'lucide-book', color: 'red' },
			time: { icon: 'lucide-hourglass', color: 'purple' },
		}
		expect(usedIcons(mappings, settings)).toEqual([
			{ id: 'lucide-briefcase', color: 'blue' },
			{ id: 'lucide-clock' },
			{ id: 'lucide-book', color: 'red' },
			{ id: 'lucide-timer', color: 'purple' },
			{ id: 'lucide-target' },
		])
	})
})

describe('the time icon', () => {
	it('is the default one, whatever the settings hold', () => {
		const settings = { time: { icon: 'lucide-hourglass' } }
		expect(metricIcon('time', settings, () => true)).toBe('lucide-timer')
	})

	it("can be changed on every card but a task's time goal", () => {
		const [time, distance] = run!.goals
		expect(canChangeCardIcon({ goal: time!, tag: null })).toBe(false)
		expect(canChangeCardIcon({ goal: time!, tag: '#work' })).toBe(true)
		expect(canChangeCardIcon({ goal: distance!, tag: null })).toBe(true)
	})
})

describe('stamp texts', () => {
	it('reads one text per line, blank lines ignored', () => {
		expect(parseStampTexts(' Done\n\nNailed it \n')).toEqual([
			'Done',
			'Nailed it',
		])
	})

	it('keeps the same text for a card all day', () => {
		const texts = ['A', 'B', 'C', 'D', 'E']
		const picked = stampText(texts, '2026-08-16', 'run')
		expect(stampText(texts, '2026-08-16', 'run')).toBe(picked)
		expect(texts).toContain(picked)
		expect(stampText([], '2026-08-16', 'run')).toBeNull()
	})
})

describe('done badges', () => {
	const pages = { taskName: 'Read', metric: 'pages', unit: '' }
	const time = { taskName: 'Read', metric: null, unit: '' }

	it("finds a goal's own badge, by task and metric", () => {
		const goalBadges = [{ key: pages, badge: 'trophy' as const }]
		expect(ownGoalBadge(goalBadges, pages)).toBe('trophy')
		expect(ownGoalBadge(goalBadges, time)).toBeNull()
	})

	it('picks a random badge, the same all day for a goal', () => {
		const picked = doneBadgeOf('random', '2026-08-16', 'run', ['Done'])
		expect(doneBadgeOf('random', '2026-08-16', 'run', ['Done'])).toBe(picked)
		expect(picked).not.toBe('none')
		const days = ['2026-08-16', '2026-08-17', '2026-08-18', '2026-08-19']
		const goals = ['run', 'read', 'swim', 'anki', 'walk']
		const all = new Set(
			days.flatMap((day) =>
				goals.map((goal) => doneBadgeOf('random', day, goal, ['Done']))
			)
		)
		expect(all.size).toBeGreaterThan(2)
	})

	it('never picks the rubber stamp at random without texts', () => {
		const days = Array.from({ length: 30 }, (_, i) => `2026-08-${i + 1}`)
		const picks = days.map((day) => doneBadgeOf('random', day, 'run', []))
		expect(picks.includes('stamp')).toBe(false)
	})

	it('shows a chosen badge as is', () => {
		expect(doneBadgeOf('none', '2026-08-16', 'run', [])).toBe('none')
		expect(doneBadgeOf('flame', '2026-08-16', 'run', [])).toBe('flame')
	})
})

describe('goalStreak', () => {
	const day = (date: number, lines: string[]) => ({
		date: new Date(2026, 7, date),
		task: parseTasks(['- [ ] Anki', ...lines], new Date(2026, 7, date))[0]!,
	})
	const key = { taskName: 'Anki', metric: 'cards', unit: '' }

	it('counts the days in a row the goal was met, back from the day', () => {
		const occurrences = [
			day(12, ['  goal: cards 200/200']),
			day(13, ['  goal: cards 100/200']),
			day(14, ['  goal: cards 210/200']),
			day(15, ['  goal: cards 200/200']),
			day(16, ['  goal: cards 250/200']),
		]
		expect(
			goalStreak(occurrences, key, new Date(2026, 7, 16), MONDAY_WEEKS)
		).toBe(3)
		expect(
			goalStreak(occurrences, key, new Date(2026, 7, 13), MONDAY_WEEKS)
		).toBe(0)
	})

	it('stops at a day without the task or without the goal', () => {
		const occurrences = [
			day(13, ['  goal: cards 200/200']),
			day(15, ['  goal: cards 200/200']),
			day(16, ['  goal: cards 200/200']),
		]
		expect(
			goalStreak(occurrences, key, new Date(2026, 7, 16), MONDAY_WEEKS)
		).toBe(2)
		expect(
			goalStreak(
				[day(16, ['  goal: 1h'])],
				key,
				new Date(2026, 7, 16),
				MONDAY_WEEKS
			)
		).toBe(0)
	})

	it("skips the days without the goal when it is the goal's setting", () => {
		const occurrences = [
			day(10, ['  goal: cards 100/200']),
			day(12, ['  goal: cards 200/200']),
			day(13, ['  goal: 1h']),
			day(15, ['  goal: cards 200/200']),
			day(16, ['  goal: cards 200/200']),
		]
		const at = new Date(2026, 7, 16)
		expect(goalStreak(occurrences, key, at, MONDAY_WEEKS, true)).toBe(3)
		expect(goalStreak(occurrences, key, at, MONDAY_WEEKS, false)).toBe(2)
	})

	it('skips the days holding the goal without a target, whatever the setting', () => {
		const occurrences = [
			day(12, ['  goal: cards 100/200']),
			day(13, ['  goal: cards 200/200']),
			day(14, ['  goal: cards 50']),
			day(15, ['  goal: cards 200/200']),
			day(16, ['  goal: cards 30']),
		]
		const at = new Date(2026, 7, 16)
		expect(goalStreak(occurrences, key, at, MONDAY_WEEKS, false)).toBe(2)
		expect(goalStreak(occurrences, key, at, MONDAY_WEEKS, true)).toBe(2)
	})
})

describe('latestTarget', () => {
	const day = (date: number, lines: string[]) => ({
		date: new Date(2026, 7, date),
		task: parseTasks(['- [ ] Run', ...lines], new Date(2026, 7, date))[0]!,
	})
	const key = { taskName: 'Run', metric: 'distance', unit: 'km' }

	it('finds the most recent target before the day, skipping days without', () => {
		const occurrences = [
			day(14, ['  goal: distance 8/<12 km']),
			day(12, ['  goal: distance 5/10 km']),
			day(15, ['  goal: distance 6 km']),
			day(16, ['  goal: distance 3/4 km']),
		]
		expect(latestTarget(occurrences, key, new Date(2026, 7, 16))).toEqual({
			target: 12,
			atMost: true,
		})
	})

	it('is null when the goal never had a target', () => {
		const occurrences = [
			day(14, ['  goal: distance 8 km']),
			day(15, ['  goal: distance 5/10 mi']),
		]
		expect(latestTarget(occurrences, key, new Date(2026, 7, 16))).toBeNull()
	})
})

describe('tracker bars', () => {
	const hide = (key: GoalKey) => ({ key, hidden: true })

	it('shows a bar for every goal but those hidden from the tracker', () => {
		const hidden = [
			{ taskName: 'Run', metric: 'speed', unit: 'km/h' },
			// Another unit is another goal: the distance bar stays.
			{ taskName: 'Run', metric: 'distance', unit: 'mi' },
		]
		expect(
			trackerGoals(cards, hidden.map(hide), {}).map(({ card }) => card.title)
		).toEqual(['Run · time', 'Run · distance', 'Run · weight'])
	})

	it('keeps yes/no goals out of the tracker', () => {
		const cards = goalCards(
			parseTasks(
				['- [ ] Evening', '      goal: pages 10/30', '      goal: snacks /no'],
				NOTE_DAY
			),
			now,
			false,
			{ ...NO_OTHER_NOTES, date: now }
		)
		expect(trackerGoals(cards, [], {}).map(({ card }) => card.title)).toEqual([
			'Evening · pages',
		])
	})

	it('hides by default the bars of totals that are one result, until shown', () => {
		const cards = goalCards(
			parseTasks(
				[
					'- [ ] Gym',
					'      goal: pages 10/30',
					'      goal: weight 80/<78 kg',
					'      goal: sprint 12/10 s',
					'      goal: lift 90/100 kg',
				],
				NOTE_DAY
			),
			now,
			false,
			{ ...NO_OTHER_NOTES, date: now }
		)
		const metricSettings = {
			weight: { rule: 'last' as const },
			sprint: { rule: 'min' as const },
			lift: { rule: 'max' as const },
		}
		const shown = (choices: GoalBarChoice[]) =>
			trackerGoals(cards, choices, metricSettings).map(({ card }) => card.title)
		expect(shown([])).toEqual(['Gym · pages'])

		const weight = cards[1]!
		const choices = toggleGoalBarChoice(weight, [], metricSettings)
		expect(shown(choices)).toEqual(['Gym · pages', 'Gym · weight'])
		// Back to the default, nothing is left to remember.
		expect(toggleGoalBarChoice(weight, choices, metricSettings)).toEqual([])
	})

	it('describes each bar with its numbers', () => {
		expect(
			trackerGoals(cards, [], {}).map(({ card }) => describeGoalBar(card, []))
		).toEqual([
			'time · 50m / 1h · 83%',
			'distance · 8 / 10 km · 80%',
			'speed · 0 / 12 km/h · 0%',
			'weight · 81,4 / <80 kg · over the limit',
		])
	})

	it('gives a goal without a target no bar', () => {
		const cards = goalCards(
			parseTasks(['- [ ] Run', '      goal: distance 8 km'], NOTE_DAY),
			now,
			false,
			{ ...NO_OTHER_NOTES, date: now }
		)
		expect(trackerGoals(cards, [], {})).toEqual([])
	})
	describe('of period goals', () => {
		// Wednesday 19 August; Monday's run of 12 km is in the week.
		const wednesday = new Date(2026, 7, 19, 12)
		const monday = {
			date: new Date(2026, 7, 17),
			tasks: parseTasks(
				['- [x] Run', '  goal: distance 12/30 km @week'],
				new Date(2026, 7, 17)
			),
			tagGoals: [],
		}
		const runCards = (lines: string[]) =>
			goalCards(
				parseTasks(['- [x] Run', ...lines], NOTE_DAY),
				wednesday,
				false,
				{
					...NO_OTHER_NOTES,
					notes: [monday],
					date: wednesday,
				}
			)

		it("shows one bar per metric, the shortest period's, the next one when it is hidden", () => {
			const cards = runCards([
				'  goal: distance 10/5 km',
				'  goal: distance /30 km @week',
				'  goal: distance /100 km @month',
				'  goal: 30m',
				'  goal: 5h @week',
			])
			const shown = (hidden: GoalKey[]) =>
				trackerGoals(cards, hidden.map(hide), {}).map(({ card, longer }) => [
					card.title,
					card.goal.period,
					longer.map((other) => other.goal.period),
				])
			expect(shown([])).toEqual([
				['Run · distance', 'day', ['week', 'month']],
				['Run · time', 'day', ['week']],
			])
			expect(
				shown([{ taskName: 'Run', metric: 'distance', unit: 'km' }])
			).toEqual([
				['Run · distance', 'week', ['month']],
				['Run · time', 'day', ['week']],
			])
		})

		it('tells the longer periods in the tooltip', () => {
			const cards = runCards([
				'  goal: distance 10/5 km',
				'  goal: distance /30 km @week',
			])
			const { card, longer } = trackerGoals(cards, [], {})[0]!
			expect(describeGoalBar(card, longer)).toBe(
				'distance · 10 / 5 km · 100% · this week 22 / 30 km'
			)
		})

		it("starts a period's bar with the day", () => {
			const cards = runCards(['  goal: distance 10/30 km @week'])
			const { card } = trackerGoals(cards, [], {})[0]!
			expect(describeGoalBar(card, [])).toBe(
				'distance · today 10 km · this week 22 / 30 km · 73%'
			)
		})
	})
})

describe('goalStreak of a period goal', () => {
	const day = (month: number, date: number, lines: string[]) => ({
		date: new Date(2026, month - 1, date),
		task: parseTasks(
			['- [ ] Run', ...lines],
			new Date(2026, month - 1, date)
		)[0]!,
	})
	const key: GoalKey = {
		taskName: 'Run',
		metric: 'distance',
		unit: 'km',
		period: 'week',
	}
	// Weeks of 3, 10 and 17 August 2026 met; the week of 27 July missed.
	const occurrences = [
		day(7, 27, ['  goal: distance 5/30 km @week']),
		day(8, 3, ['  goal: distance 30/30 km @week']),
		day(8, 4, ['  goal: distance 2/30 km @week']),
		day(8, 10, ['  goal: distance 18/30 km @week']),
		day(8, 13, ['  goal: distance 12/30 km @week']),
		day(8, 17, ['  goal: distance 31/30 km @week']),
	]

	it('counts the weeks in a row met, each judged on all its days', () => {
		// 18 + 12 meets the week of the 10th; 30 + 2 the week of the 3rd.
		expect(
			goalStreak(occurrences, key, new Date(2026, 7, 19), MONDAY_WEEKS)
		).toBe(3)
	})

	it('lets the running week count once met, and never end the streak', () => {
		const running = [
			...occurrences.slice(0, -1),
			day(8, 17, ['  goal: distance 4/30 km @week']),
		]
		expect(goalStreak(running, key, new Date(2026, 7, 19), MONDAY_WEEKS)).toBe(
			2
		)
	})

	it('ends at a week without the goal, unless its setting skips them', () => {
		const gap = occurrences.filter(
			({ date }) => date.getDate() !== 10 && date.getDate() !== 13
		)
		const at = new Date(2026, 7, 19)
		expect(goalStreak(gap, key, at, MONDAY_WEEKS)).toBe(1)
		expect(goalStreak(gap, key, at, MONDAY_WEEKS, true)).toBe(2)
	})

	it('judges a week by its latest target', () => {
		const raised = [
			...occurrences,
			day(8, 14, ['  goal: distance /40 km @week']),
		]
		// 30 km in the week of the 10th falls short of the 40 set on Friday.
		expect(goalStreak(raised, key, new Date(2026, 7, 19), MONDAY_WEEKS)).toBe(1)
	})
})

describe('tagGoalStreak', () => {
	const note = (date: number, minutes: number, goal = '#work 2h') => ({
		date: new Date(2026, 7, date),
		tasks: parseTasks(
			[
				'- [ ] Write #work',
				`      clock: 08:00 - ${String(8 + Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`,
			],
			new Date(2026, 7, date)
		),
		tagGoals: readTagGoals([goal]),
	})

	it("counts a tag's weeks in a row, covered time adding up over each", () => {
		// Two days a week against 3h a week: 2h30m, then 4h and 4h.
		const notes = [
			note(10, 120, '#work 3h @week'),
			note(11, 30, '#work 3h @week'),
			note(17, 120, '#work 3h @week'),
			note(18, 120, '#work 3h @week'),
			note(24, 120, '#work 3h @week'),
			note(25, 120, '#work 3h @week'),
		]
		const at = new Date(2026, 7, 25)
		expect(tagGoalStreak(notes, '#work', 'week', at, MONDAY_WEEKS)).toBe(2)
		expect(tagGoalStreak(notes, '#work', 'day', at, MONDAY_WEEKS)).toBe(0)
	})

	it("counts the days in a row the tag's covered time met its goal", () => {
		const notes = [note(13, 60), note(14, 120), note(15, 180), note(16, 120)]
		expect(
			tagGoalStreak(notes, '#work', 'day', new Date(2026, 7, 16), MONDAY_WEEKS)
		).toBe(3)
		expect(
			tagGoalStreak(notes, '#admin', 'day', new Date(2026, 7, 16), MONDAY_WEEKS)
		).toBe(0)
	})

	it('skips the days without the tag goal when asked', () => {
		const notes = [note(13, 120), note(14, 120, '#admin 1h'), note(15, 120)]
		const day = new Date(2026, 7, 15)
		expect(tagGoalStreak(notes, '#work', 'day', day, MONDAY_WEEKS)).toBe(1)
		expect(tagGoalStreak(notes, '#work', 'day', day, MONDAY_WEEKS, true)).toBe(
			2
		)
	})
})

describe('tag goal cards', () => {
	const mappings = [
		{ tag: '#work', icon: 'lucide-briefcase', color: '#123456' },
		{ tag: '#old', icon: 'lucide-removed-icon' },
	]
	const time: TimeGoal = {
		kind: 'time',
		minutes: 60,
		atMost: false,
		period: 'day',
	}
	const available = (id: string) => id !== 'lucide-removed-icon'

	it("take their tag's color and icon, else the time goal's", () => {
		expect(cardColor({ goal: time, tag: '#work' }, {}, mappings)).toBe(
			'#123456'
		)
		expect(
			cardIcon({ goal: time, tag: '#work' }, {}, mappings, available)
		).toBe('lucide-briefcase')
		expect(cardColor({ goal: time, tag: '#home' }, {}, mappings)).toBe(
			defaultMetricColor('time')
		)
		expect(
			cardIcon({ goal: time, tag: '#home' }, {}, mappings, available)
		).toBe('lucide-timer')
		expect(cardIcon({ goal: time, tag: '#old' }, {}, mappings, available)).toBe(
			'lucide-timer'
		)
	})

	it("leave a task's goals to their metric settings", () => {
		expect(
			cardColor({ goal: time, tag: null }, { time: { color: 'red' } }, mappings)
		).toBe('red')
	})
})

describe('defaultMetricColor', () => {
	it('never picks red, which reads as over the limit', () => {
		const names = Array.from({ length: 100 }, (_, i) => `metric ${i}`)
		expect(names.map(defaultMetricColor)).not.toContain('var(--color-red)')
	})
})
