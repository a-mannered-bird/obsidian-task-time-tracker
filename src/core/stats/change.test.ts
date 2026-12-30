import { describe, expect, it } from 'vitest'
import { describeChange } from './change'
import type { Unit } from './units'

const DURATION: Unit = { kind: 'duration' }
const CLOCK: Unit = { kind: 'clock' }
const KM: Unit = { kind: 'number', name: 'km', decimalComma: false }

const text = (unit: Unit, current: number, before: number) =>
	describeChange(unit, current, before, null).text

describe('describeChange', () => {
	it('gives the change and its share of the figure before', () => {
		expect(text(DURATION, 260, 200)).toBe('▲ 1h 00m · +30%')
		expect(text(KM, 8, 10)).toBe('▼ 2 km · −20%')
	})

	it('has no share of nothing', () => {
		expect(text(DURATION, 60, 0)).toBe('▲ 1h 00m')
	})

	it('says when nothing changed, a difference too small to show included', () => {
		expect(text(DURATION, 60, 60.2)).toBe('No change')
		expect(text(CLOCK, 430, 430.3)).toBe('Same time')
	})

	it('moves times of day earlier or later', () => {
		expect(text(CLOCK, 430, 448)).toBe('18m earlier')
		expect(text(CLOCK, 520, 430)).toBe('1h 30m later')
	})

	it('moves percentages by points', () => {
		expect(text({ kind: 'percent' }, 80, 60)).toBe('▲ 20 pts')
	})

	it('is good only in the direction a goal asks for', () => {
		const tone = (current: number, better: 'more' | 'less' | null) =>
			describeChange(KM, current, 10, better).tone
		expect(tone(12, 'more')).toBe('good')
		expect(tone(8, 'more')).toBe('neutral')
		expect(tone(8, 'less')).toBe('good')
		expect(tone(12, null)).toBe('neutral')
	})
})
