import { describe, expect, it } from 'vitest'
import { NO_OTHER_NOTES } from 'test/periods'
import type { GoalCard } from './goalCards'
import {
	cardsReached,
	crossingSound,
	describeCrossing,
	GoalCrossingWatch,
	goalCrossings,
	goalStates,
	noteGoalCards,
	noticedCrossings,
	soundedCrossings,
} from './goalCrossings'
import { plainNoticeText } from 'core/model/noticeText'
import { parseTasks } from 'core/model/parser'
import { readTagGoals } from 'core/model/tagGoals'

const date = new Date(2026, 7, 16)
const at = (hours: number, minutes = 0) =>
	new Date(2026, 7, 16, hours, minutes, 0)

function note(
	lines: string[],
	tagGoals: string[] = [],
	dayEnd: Date | null = null
) {
	return {
		date,
		dayEnd,
		tasks: parseTasks(lines),
		tagGoals: readTagGoals(tagGoals),
	}
}

function soundOf(before: GoalCard[], after: GoalCard[]) {
	return crossingSound(
		soundedCrossings(goalCrossings(goalStates(before), after))
	)
}

function noticesOf(before: GoalCard[], after: GoalCard[]) {
	return noticedCrossings(goalCrossings(goalStates(before), after)).map(
		(crossing) => plainNoticeText(describeCrossing(crossing))
	)
}

const running = note(
	[
		'- [ ] Write #work',
		'      [goal::1h]',
		'      [clock::2026-08-16T09:00:00]',
		'- [ ] Social media',
		'      [goal::<30m]',
		'      [clock::2026-08-16T09:30:00]',
	],
	['#work 1h30m']
)

describe('period goal crossings', () => {
	// Monday's 22 km and today's result toward a weekly 30 km.
	const monday = {
		date: new Date(2026, 7, 10),
		tasks: parseTasks(['- [x] Run', '      [goal::distance 22/30 km @week]']),
		tagGoals: [],
	}
	const periods = { ...NO_OTHER_NOTES, notes: [monday] }
	const today = (result: number) =>
		noteGoalCards(
			note(['- [x] Run', `      [goal::distance ${result}/30 km @week]`]),
			at(12),
			periods
		)

	it('reaches the goal with the result that takes the week past its target, naming the week', () => {
		const crossings = goalCrossings(goalStates(today(7)), today(9))
		expect(crossings.map(({ sound }) => sound)).toEqual(['reached'])
		expect(plainNoticeText(describeCrossing(crossings[0]!))).toBe(
			'🎯 Goal reached this week: "Run" · distance 31/30 km.'
		)
	})

	it('names the week a limit went over in', () => {
		const limit = (minutes: string) =>
			noteGoalCards(
				note([
					'- [ ] Social media',
					'      [goal::<3h @week]',
					`      [clock::2026-08-16T09:00:00--2026-08-16T09:${minutes}:00]`,
				]),
				at(12),
				{
					...NO_OTHER_NOTES,
					notes: [
						{
							date: new Date(2026, 7, 10),
							tasks: parseTasks([
								'- [ ] Social media',
								'      [clock::2026-08-10T20:00:00--2026-08-10T23:00:00]',
							]),
							tagGoals: [],
						},
					],
				}
			)
		const [over] = goalCrossings(goalStates(limit('00')), limit('10'))
		expect(plainNoticeText(describeCrossing(over!))).toBe(
			'⚠️ Over this week\'s limit: "Social media" · 3h10m for at most 3h.'
		)
	})
})

describe('goalCrossings', () => {
	it('plays the success sound when a running clock reaches a time goal', () => {
		const before = noteGoalCards(running, at(9, 59), NO_OTHER_NOTES)
		const after = noteGoalCards(running, at(10, 0), NO_OTHER_NOTES)
		expect(soundOf(before, after)).toBe('reached')
		expect(noticesOf(before, after)).toEqual(['🎯 Goal reached: "Write" · 1h.'])
	})

	it('plays nothing on the next tick once goals are done or over', () => {
		expect(
			soundOf(
				noteGoalCards(running, at(10, 5), NO_OTHER_NOTES),
				noteGoalCards(running, at(10, 6), NO_OTHER_NOTES)
			)
		).toBe(null)
	})

	it('reaches a tag goal through the covered time of its tasks', () => {
		const tagOnly = note(
			['- [ ] Write #work', '      [clock::2026-08-16T09:00:00]'],
			['#work 1h30m']
		)
		const before = noteGoalCards(tagOnly, at(10, 29), NO_OTHER_NOTES)
		const after = noteGoalCards(tagOnly, at(10, 30), NO_OTHER_NOTES)
		expect(soundOf(before, after)).toBe('reached')
		expect(noticesOf(before, after)).toEqual([
			'🎯 Goal reached: #work · 1h30m.',
		])
	})

	it('warns the moment an "at most" goal goes over its limit', () => {
		// Social media's clock started at 09:30: 30 minutes at 10:00, over at 10:01.
		const before = noteGoalCards(running, at(10, 0), NO_OTHER_NOTES)
		const after = noteGoalCards(running, at(10, 1), NO_OTHER_NOTES)
		expect(soundOf(before, after)).toBe('over')
		expect(noticesOf(before, after)).toEqual([
			'⚠️ Over the limit: "Social media" · 31m for at most 30m.',
		])
	})

	it('lets the warning win when a goal is reached in the same change, naming both', () => {
		const before = noteGoalCards(running, at(9, 59), NO_OTHER_NOTES)
		const after = noteGoalCards(running, at(10, 1), NO_OTHER_NOTES)
		expect(soundOf(before, after)).toBe('over')
		expect(noticesOf(before, after)).toEqual([
			'⚠️ Over the limit: "Social media" · 31m for at most 30m.',
			'🎯 Goal reached: "Write" · 1h.',
		])
	})

	it('plays the success sound without a notice when a metric result reaches its target', () => {
		const before = noteGoalCards(
			note(['- [ ] Run', '      [goal::distance 8/10 km]']),
			at(12),
			NO_OTHER_NOTES
		)
		const after = noteGoalCards(
			note(['- [ ] Run', '      [goal::distance 10/10 km]']),
			at(12),
			NO_OTHER_NOTES
		)
		expect(soundOf(before, after)).toBe('reached')
		expect(noticesOf(before, after)).toEqual([])
	})

	it('warns without a notice when a metric result goes over an "at most" target', () => {
		const before = noteGoalCards(
			note(['- [ ] Snacks', '      [goal::cookies 2/<2]']),
			at(12),
			NO_OTHER_NOTES
		)
		const after = noteGoalCards(
			note(['- [ ] Snacks', '      [goal::cookies 3/<2]']),
			at(12),
			NO_OTHER_NOTES
		)
		expect(soundOf(before, after)).toBe('over')
		expect(noticesOf(before, after)).toEqual([])
	})

	it('stays silent when ending the day under an "at most" limit', () => {
		const lines = [
			'- [x] Social media',
			'      [goal::<30m]',
			'      [clock::2026-08-16T09:30:00--2026-08-16T09:50:00]',
		]
		const before = noteGoalCards(note(lines), at(20), NO_OTHER_NOTES)
		const after = noteGoalCards(note(lines, [], at(22)), at(22), NO_OTHER_NOTES)
		expect(cardsReached(goalStates(before), after)).toEqual([after[0]?.id])
		expect(soundOf(before, after)).toBe(null)
	})

	it('plays nothing when an "at most" limit is raised above the result', () => {
		const ended = at(22)
		const before = noteGoalCards(
			note(['- [x] Snacks', '      [goal::cookies 3/<2]'], [], ended),
			ended,
			NO_OTHER_NOTES
		)
		const after = noteGoalCards(
			note(['- [x] Snacks', '      [goal::cookies 3/<4]'], [], ended),
			ended,
			NO_OTHER_NOTES
		)
		expect(soundOf(before, after)).toBe(null)
	})

	it('plays again after a goal fell back under its target and crossed anew', () => {
		const lines = ['- [ ] Write', '      [goal::1h]']
		const reached = noteGoalCards(
			note([
				...lines,
				'      [clock::2026-08-16T09:00:00--2026-08-16T10:00:00]',
			]),
			at(12),
			NO_OTHER_NOTES
		)
		const lowered = noteGoalCards(
			note([
				...lines,
				'      [clock::2026-08-16T09:00:00--2026-08-16T09:50:00]',
			]),
			at(12),
			NO_OTHER_NOTES
		)
		expect(soundOf(lowered, reached)).toBe('reached')
	})
})

describe('cardsReached', () => {
	it('counts a goal added already reached, but not one already done before', () => {
		const before = noteGoalCards(
			note(['- [ ] Anki', '      [goal::cards 210/200]']),
			at(12),
			NO_OTHER_NOTES
		)
		const after = noteGoalCards(
			note([
				'- [ ] Anki',
				'      [goal::cards 210/200]',
				'      [goal::reviews 50/40]',
			]),
			at(12),
			NO_OTHER_NOTES
		)
		expect(cardsReached(goalStates(before), after)).toEqual([after[1]?.id])
	})
})

describe('GoalCrossingWatch', () => {
	const path = 'Daily/2026-08-16.md'
	const sounds = (crossings: { sound: string }[]) =>
		crossings.map((crossing) => crossing.sound)

	it('only sets the baseline the first time it sees a note', () => {
		const watch = new GoalCrossingWatch()
		expect(
			watch.observe(path, noteGoalCards(running, at(10, 5), NO_OTHER_NOTES))
		).toEqual([])
		expect(
			watch.observe(path, noteGoalCards(running, at(10, 6), NO_OTHER_NOTES))
		).toEqual([])
	})

	it('reports what crossed since the note was last seen', () => {
		const watch = new GoalCrossingWatch()
		watch.observe(path, noteGoalCards(running, at(9, 59), NO_OTHER_NOTES))
		expect(
			sounds(
				watch.observe(path, noteGoalCards(running, at(10, 1), NO_OTHER_NOTES))
			)
		).toEqual(['over', 'reached'])
	})

	it('compares a note not seen yet with its earlier read', () => {
		const watch = new GoalCrossingWatch()
		const crossings = watch.observe(
			path,
			noteGoalCards(running, at(10, 0), NO_OTHER_NOTES),
			noteGoalCards(running, at(9, 59), NO_OTHER_NOTES)
		)
		expect(sounds(crossings)).toEqual(['reached'])
	})

	it('reports the goals not reached that lost their target', () => {
		const watch = new GoalCrossingWatch()
		const read = (lines: string[]) =>
			noteGoalCards(note(lines), at(12), NO_OTHER_NOTES)
		watch.observe(
			path,
			read([
				'- [ ] Run',
				'      [goal::distance 10/10 km]',
				'- [ ] Read',
				'      [goal::pages 5/30]',
			])
		)
		const change = watch.observeChange(
			path,
			read([
				'- [ ] Run',
				'      [goal::distance 10 km]',
				'- [ ] Read',
				'      [goal::pages 5]',
			])
		)
		// Run was reached already: only Read lost a target it still missed.
		expect(change.released.map((card) => card.title)).toEqual(['Read · pages'])
		expect(change.crossings).toEqual([])
	})

	describe('with a target typed in a card', () => {
		const clock = '      [clock::2026-08-16T09:00:00--2026-08-16T09:50:00]'
		const cards = (target: string) =>
			noteGoalCards(
				note(['- [ ] Games', `      [goal::${target}]`, clock]),
				at(12),
				NO_OTHER_NOTES
			)
		const before = cards('<1h')
		const after = cards('<30m')
		const id = after[0]!.id
		const limit = {
			kind: 'time',
			minutes: 30,
			atMost: true,
			period: 'day',
		} as const

		it('sounds without a notice, even when the old target is read first', () => {
			const watch = new GoalCrossingWatch()
			watch.observe(path, before)
			watch.expectCardTarget(path, id, limit)
			expect(watch.observe(path, before)).toEqual([])
			const crossings = watch.observe(path, after)
			expect(crossingSound(soundedCrossings(crossings))).toBe('over')
			expect(noticedCrossings(crossings)).toEqual([])
		})

		it('notices the same target crossed again later', () => {
			const watch = new GoalCrossingWatch()
			watch.observe(path, before)
			watch.expectCardTarget(path, id, limit)
			watch.observe(path, after)
			watch.observe(path, before)
			expect(noticedCrossings(watch.observe(path, after))).toHaveLength(1)
		})

		it('notices a target set elsewhere, or after the typed one was not written', () => {
			const watch = new GoalCrossingWatch()
			watch.observe(path, before)
			watch.expectCardTarget(path, id, limit)
			watch.dropCardTarget(path, id)
			expect(noticedCrossings(watch.observe(path, after))).toHaveLength(1)
		})
	})

	it("settles a week's goal moved by another note, the day's still crossing", () => {
		const read = (yesterday: number, now: Date) =>
			noteGoalCards(
				note([
					'- [ ] Write',
					'      [goal::1h]',
					'      [goal::5h @week]',
					'      [clock::2026-08-16T09:00:00]',
				]),
				now,
				{
					...NO_OTHER_NOTES,
					notes: [
						{
							date: new Date(2026, 7, 15),
							tasks: parseTasks([
								'- [x] Write',
								`      [clock::2026-08-15T09:00:00--2026-08-15T${9 + yesterday}:00:00]`,
							]),
							tagGoals: [],
						},
					],
				}
			)
		const watch = new GoalCrossingWatch()
		watch.observe(path, read(1, at(9, 59)))
		watch.settlePeriods(path, read(5, at(10)))
		const crossings = watch.observe(path, read(5, at(10)))
		expect(crossings.map(({ card }) => card.goal.period)).toEqual(['day'])
	})

	it('starts over from a baseline once a note is forgotten', () => {
		const watch = new GoalCrossingWatch()
		watch.observe(path, noteGoalCards(running, at(9, 59), NO_OTHER_NOTES))
		watch.forget(path)
		expect(
			watch.observe(path, noteGoalCards(running, at(10, 1), NO_OTHER_NOTES))
		).toEqual([])
	})
})
