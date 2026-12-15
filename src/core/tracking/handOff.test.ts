import { describe, expect, it } from 'vitest'
import {
	clockChanges,
	describeHandOff,
	describeHandOffChange,
	describeRetime,
	moveHandOff,
	type HandOff,
	describeFinish,
} from './handOff'
import { plainNoticeText } from 'core/model/noticeText'
import { parseTasks } from 'core/model/parser'

const NOTE_DAY = new Date(2026, 10, 12)

const at = (h: number, m: number) => new Date(2026, 10, 12, h, m)

const running = [
	'- [ ] Chores',
	'      clock: 09:00 - 09:30',
	'      clock: 10:00 - now',
	'- [ ] Email',
]

const switched = [
	'- [ ] Chores',
	'      clock: 09:00 - 09:30',
	'      clock: 10:00 - 10:42',
	'- [ ] Email',
	'      clock: 10:42 - now',
]

describe('clockChanges', () => {
	it('finds the clock a switch stopped and the one it started', () => {
		expect(
			clockChanges(
				parseTasks(running, NOTE_DAY),
				parseTasks(switched, NOTE_DAY)
			)
		).toEqual({
			stopped: [{ taskName: 'Chores', start: at(10, 0), end: at(10, 42) }],
			started: [{ taskName: 'Email', start: at(10, 42), end: null }],
		})
	})

	it('takes a running clock moved to another task for no new start', () => {
		const migrated = [
			'- [ ] Chores',
			'      clock: 09:00 - 09:30',
			'- [ ] Email',
			'      clock: 10:00 - now',
		]
		expect(
			clockChanges(
				parseTasks(running, NOTE_DAY),
				parseTasks(migrated, NOTE_DAY)
			)
		).toEqual({
			stopped: [],
			started: [],
		})
	})

	it('finds nothing when no clock changed state', () => {
		expect(
			clockChanges(parseTasks(running, NOTE_DAY), parseTasks(running, NOTE_DAY))
		).toEqual({
			stopped: [],
			started: [],
		})
	})
})

describe('describeHandOff', () => {
	const handOff = clockChanges(
		parseTasks(running, NOTE_DAY),
		parseTasks(switched, NOTE_DAY)
	)
	const today = {
		tasks: parseTasks(switched, NOTE_DAY),
		day: at(0, 0),
		now: at(10, 42),
	}
	const say = (change: HandOff, context = today) => {
		const text = describeHandOff(change, context)
		return text === null ? null : plainNoticeText(text)
	}

	it('names a switch and a stop with how long the stopped clock ran', () => {
		// Chores ran 10:00–10:42, after 09:00–09:30 earlier: 42m of 1h 12m.
		expect(say(handOff)).toBe(
			'⏹️ Stopped "Chores" (42m / 1h 12m) at 10:42\n▶️ Started "Email" at 10:42'
		)
		expect(say({ ...handOff, started: [] })).toBe(
			'⏹️ Stopped "Chores" (42m / 1h 12m) at 10:42'
		)
	})

	it('names the day of a stop in an earlier note', () => {
		const nextDay = new Date(2026, 10, 13, 8, 0)
		expect(say({ ...handOff, started: [] }, { ...today, now: nextDay })).toBe(
			'⏹️ Stopped "Chores" (42m / 1h 12m yesterday) at 10:42'
		)
	})

	it('names the stop of a task it ticked as finished', () => {
		const ticked = switched.map((line) =>
			line === '- [ ] Chores' ? '- [x] Chores' : line
		)
		expect(
			say(
				{ ...handOff, started: [] },
				{ ...today, tasks: parseTasks(ticked, NOTE_DAY) }
			)
		).toBe('✅ Finished "Chores" (42m / 1h 12m) at 10:42')
	})

	it('names a start', () => {
		expect(say({ ...handOff, stopped: [] })).toBe('▶️ Started "Email" at 10:42')
	})

	it('has nothing to say when nothing started or stopped', () => {
		expect(say({ stopped: [], started: [] })).toBeNull()
	})
})

describe('describeHandOffChange', () => {
	const now = at(11, 0)

	it('names both sides of a switch, and when the stopped clock started', () => {
		expect(
			describeHandOffChange(
				{
					stopped: [{ taskName: 'Chores', start: at(10, 0), end: at(10, 42) }],
					started: [{ taskName: 'Email', start: at(10, 42), end: null }],
				},
				now
			)
		).toBe(
			'Switched from "Chores" to "Email" at 10:42. "Chores" started at 10:00.'
		)
	})

	it('leaves out when the clocks started when several stopped', () => {
		expect(
			describeHandOffChange(
				{
					stopped: [
						{ taskName: 'Getting up', start: at(10, 12), end: at(10, 39) },
						{ taskName: 'Brief me', start: at(10, 39), end: at(10, 39) },
					],
					started: [
						{ taskName: 'Walking Bonnie', start: at(10, 39), end: null },
					],
				},
				now
			)
		).toBe(
			'Switched from "Getting up" and "Brief me" to "Walking Bonnie" at 10:39.'
		)
	})

	it('says a mere stop or start as such', () => {
		expect(
			describeHandOffChange(
				{
					stopped: [{ taskName: 'Chores', start: at(10, 0), end: at(10, 42) }],
					started: [],
				},
				now
			)
		).toBe('Stopped "Chores" at 10:42. "Chores" started at 10:00.')
		expect(
			describeHandOffChange(
				{
					stopped: [],
					started: [{ taskName: 'Email', start: at(10, 42), end: null }],
				},
				now
			)
		).toBe('Started "Email" at 10:42.')
	})
})

describe('describeRetime', () => {
	const context = {
		tasks: parseTasks(switched, NOTE_DAY),
		day: at(0, 0),
		now: at(11, 0),
	}

	it('tells a running clock given an end as a stop', () => {
		expect(
			plainNoticeText(
				describeRetime(
					{ taskName: 'Chores', start: at(10, 0), end: null },
					{ start: at(10, 0), end: at(10, 42) },
					context
				)
			)
		).toBe('⏹️ Stopped "Chores" (42m / 1h 12m) at 10:42')
	})

	it('shows both ranges for any other edit', () => {
		expect(
			plainNoticeText(
				describeRetime(
					{ taskName: 'Chores', start: at(9, 0), end: at(9, 30) },
					{ start: at(9, 15), end: at(9, 30) },
					context
				)
			)
		).toBe('✏️ "Chores" 09:00–09:30 → 09:15–09:30')
	})
})

describe('describeFinish', () => {
	it('tells the stop of a ticked task as finished', () => {
		const context = {
			tasks: parseTasks(switched, NOTE_DAY),
			day: at(0, 0),
			now: at(11, 0),
		}
		expect(
			plainNoticeText(
				describeFinish(
					{ taskName: 'Chores', start: at(10, 0), end: at(10, 42) },
					context
				)
			)
		).toBe('✅ Finished "Chores" (42m / 1h 12m) at 10:42')
	})
})

describe('moveHandOff', () => {
	it('moves the end of the stopped clock and the start of the started one', () => {
		const handOff = clockChanges(
			parseTasks(running, NOTE_DAY),
			parseTasks(switched, NOTE_DAY)
		)
		expect(
			moveHandOff(switched.join('\n'), NOTE_DAY, handOff, at(10, 30))?.content
		).toBe(
			[
				'- [ ] Chores',
				'      clock: 09:00 - 09:30',
				'      clock: 10:00 - 10:30',
				'- [ ] Email',
				'      clock: 10:30 - now',
			].join('\n')
		)
	})

	it('keeps the goal lines first, a hand-written one moving up', () => {
		const withGoals = [
			'- [ ] Chores',
			'      goal: <1h',
			'      clock: 09:00 - 09:30',
			'      clock: 10:00 - 10:42',
			'- [ ] Email',
			'      clock: 10:42 - now',
			'      goal: inbox 12/0',
		]
		const handOff = clockChanges(
			parseTasks(running, NOTE_DAY),
			parseTasks(switched, NOTE_DAY)
		)
		expect(
			moveHandOff(
				withGoals.join('\n'),
				NOTE_DAY,
				handOff,
				at(10, 30)
			)?.content.split('\n')
		).toEqual([
			'- [ ] Chores',
			'      goal: <1h',
			'      clock: 09:00 - 09:30',
			'      clock: 10:00 - 10:30',
			'- [ ] Email',
			'      goal: inbox 12/0',
			'      clock: 10:30 - now',
		])
	})

	it('tells the hand-off as written, so that it can move again', () => {
		const handOff = clockChanges(
			parseTasks(running, NOTE_DAY),
			parseTasks(switched, NOTE_DAY)
		)
		const typed = new Date(at(10, 30).valueOf() + 25_000)
		const first = moveHandOff(switched.join('\n'), NOTE_DAY, handOff, typed)!
		expect(
			moveHandOff(first.content, NOTE_DAY, first.moved, at(10, 35))
		).not.toBeNull()
	})

	it('refuses when the note no longer holds the clocks as left', () => {
		const handOff = clockChanges(
			parseTasks(running, NOTE_DAY),
			parseTasks(switched, NOTE_DAY)
		)
		expect(
			moveHandOff(running.join('\n'), NOTE_DAY, handOff, at(10, 30))
		).toBeNull()
	})
})
