import { describe, expect, it } from 'vitest'
import { parseTasks } from './parser'
import {
	formatTagGoal,
	noteTagGoals,
	parseTagGoal,
	readTagGoals,
	removeTagGoals,
	sameTagGoal,
	setTagGoals,
	tagCoveredMinutes,
	updateTagGoal,
	type TagGoalKey,
} from './tagGoals'

describe('parseTagGoal', () => {
	it('reads a tag and a time, < for at most', () => {
		expect(parseTagGoal('#work 6h')).toEqual({
			tag: '#work',
			minutes: 360,
			atMost: false,
			period: 'day',
		})
		expect(parseTagGoal('#leisure <1h30m')).toEqual({
			tag: '#leisure',
			minutes: 90,
			atMost: true,
			period: 'day',
		})
	})

	it('reads a period after the time', () => {
		expect(parseTagGoal('#work 30h @week')).toMatchObject({
			minutes: 1800,
			period: 'week',
		})
		expect(parseTagGoal('#leisure <10h ＠Month')).toMatchObject({
			atMost: true,
			period: 'month',
		})
	})

	it.each([
		'work 6h',
		'#work',
		'#work 6',
		'#work #play 6h',
		'#work six hours',
		'#work 6h @fortnight',
		'#work 6h 3x @week',
	])('refuses %j', (entry) => {
		expect(parseTagGoal(entry)).toBeNull()
	})
})

describe('readTagGoals', () => {
	it('reads a list, skipping malformed entries and non-strings', () => {
		expect(readTagGoals(['#work 6h', 'oops', 42, '#leisure <2h'])).toEqual([
			{ tag: '#work', minutes: 360, atMost: false, period: 'day' },
			{ tag: '#leisure', minutes: 120, atMost: true, period: 'day' },
		])
	})

	it('takes a single string as a list of one, and nothing as none', () => {
		expect(readTagGoals('#work 6h')).toHaveLength(1)
		expect(readTagGoals(undefined)).toEqual([])
	})
})

describe('formatTagGoal', () => {
	it.each(['#leisure <1h30m', '#work 30h @week'])(
		'writes %j back as read',
		(entry) => {
			const goal = parseTagGoal(entry)
			expect(goal && formatTagGoal(goal)).toBe(entry)
		}
	)
})

const note = [
	'---',
	'tag_goals:',
	'  - "#work 6h"',
	'  - "#leisure <2h"',
	'  - "oops"',
	'  - "#work 30h @week"',
	'---',
	'- [ ] Write #work',
	'      [clock::2026-08-16T09:00:00--2026-08-16T11:00:00]',
	'- [ ] Email #work #admin',
	'      [clock::2026-08-16T10:30:00--2026-08-16T11:30:00]',
	'- [ ] Guitar #leisure',
	'      [clock::2026-08-16T20:00:00]',
].join('\n')

describe('tag goal edits', () => {
	it('replaces the goal of a tag and period in place, keeping the other entries as written', () => {
		const next = setTagGoals(note, [
			{ tag: '#leisure', minutes: 90, atMost: true, period: 'day' },
			{ tag: '#work', minutes: 2100, atMost: false, period: 'week' },
			{ tag: '#admin', minutes: 30, atMost: false, period: 'day' },
		])
		expect(next.split('\n').slice(0, 9)).toEqual([
			'---',
			'tag_goals:',
			'  - "#work 6h"',
			'  - "#leisure <1h30m"',
			'  - "oops"',
			'  - "#work 35h @week"',
			'  - "#admin 30m"',
			'---',
			'- [ ] Write #work',
		])
	})

	it('updates one period of a tag; null once gone', () => {
		const week: TagGoalKey = { tag: '#work', period: 'week' }
		const updated = updateTagGoal(note, week, (goal) => ({
			...goal,
			minutes: 1200,
		}))
		expect(updated).toContain('  - "#work 6h"')
		expect(updated).toContain('  - "#work 20h @week"')
		const removed = removeTagGoals(note, (goal) => sameTagGoal(goal, week))!
		expect(updateTagGoal(removed, week, (goal) => goal)).toBeNull()
	})

	it('removes the goals picked, every period of a tag at once; null without any', () => {
		const removed = removeTagGoals(note, (goal) => goal.tag === '#work')!
		expect(noteTagGoals(removed).map((goal) => goal.tag)).toEqual(['#leisure'])
		expect(removeTagGoals(removed, (goal) => goal.tag === '#work')).toBeNull()
	})
})

describe('tagCoveredMinutes', () => {
	it("unions the tag's tasks' clocks, a running one up to now", () => {
		const tasks = parseTasks(note.split('\n'))
		const now = new Date(2026, 7, 16, 20, 45)
		// 09:00–11:00 and 10:30–11:30 overlap: 2h30m covered, not 3h.
		expect(tagCoveredMinutes(tasks, '#work', now)).toBe(150)
		expect(tagCoveredMinutes(tasks, '#leisure', now)).toBe(45)
		expect(tagCoveredMinutes(tasks, '#none', now)).toBe(0)
	})
})
