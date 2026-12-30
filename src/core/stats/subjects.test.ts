import { describe, expect, it } from 'vitest'
import { showLabel, showName } from './measures'
import {
	formatSubject,
	parseEach,
	parseSubject,
	subjectLabel,
} from './subjects'

describe('parseSubject', () => {
	it('reads a task or a tag as written for a measure of time', () => {
		expect(parseSubject('Read / write', 'work')).toEqual({
			kind: 'task',
			name: 'Read / write',
		})
		expect(parseSubject('perfect days', 'work')).toEqual({
			kind: 'task',
			name: 'perfect days',
		})
		expect(parseSubject('#work', 'work')).toEqual({ kind: 'tag', tag: '#work' })
	})

	it('splits a goal at its last slash, as a task may hold one', () => {
		expect(parseSubject('Read / write / pages @month', 'goal')).toEqual({
			kind: 'goal',
			owner: 'Read / write',
			metric: 'pages',
			period: 'month',
		})
		expect(parseSubject('#work / time', 'goal')).toEqual({
			kind: 'goal',
			owner: '#work',
			metric: null,
			period: null,
		})
	})

	it('refuses what names no goal', () => {
		expect(parseSubject('Run', 'goal')).toBeNull()
		expect(parseSubject('Run / @week', 'goal')).not.toBeNull()
		expect(parseSubject(' / distance', 'goal')).toBeNull()
	})

	it('writes back what it read', () => {
		for (const text of ['Run / distance @week', '#work / time', 'perfect days'])
			expect(formatSubject(parseSubject(text, 'goal')!)).toBe(text)
		expect(formatSubject({ kind: 'all' })).toBe('')
	})

	it('names what it follows', () => {
		const label = (text: string) => subjectLabel(parseSubject(text, 'goal')!)
		expect(label('Run / distance @week')).toBe('Run · distance per week')
		expect(label('Run / distance')).toBe('Run · distance')
		expect(label('perfect days')).toBe('Perfect days')
		expect(subjectLabel({ kind: 'all' })).toBe('Everything')
		expect(subjectLabel({ kind: 'day' })).toBe('')
	})
})

describe('parseEach', () => {
	it('reads what it stands for, and where', () => {
		expect(parseEach('each task')).toEqual({ each: 'task', in: null })
		expect(parseEach('each goal in #sport')).toEqual({
			each: 'goal',
			in: '#sport',
		})
		expect(parseEach('each morning')).toBeNull()
	})
})

describe('the names of figures', () => {
	it('fits them to their measure', () => {
		expect(showLabel('day start', 'lowest')).toBe('earliest')
		expect(showLabel('day end', 'highest')).toBe('latest')
		expect(showLabel('streak', 'highest')).toBe('longest')
		expect(showLabel('time', 'highest')).toBe('highest day')
		expect(showName('time', 'median')).toBe('Median')
	})
})
