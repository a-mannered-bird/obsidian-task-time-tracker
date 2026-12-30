import { describe, expect, it } from 'vitest'
import {
	axisName,
	formatTick,
	formatValue,
	parseScale,
	unitKey,
	type Unit,
} from './units'

const DURATION: Unit = { kind: 'duration' }
const CLOCK: Unit = { kind: 'clock' }
const KM: Unit = { kind: 'number', name: 'km', decimalComma: false }
const CARDS: Unit = { kind: 'speed', name: 'cards', decimalComma: true }
const WEEKS: Unit = { kind: 'count', noun: 'week' }

describe('formatValue', () => {
	it('writes each kind of value its way', () => {
		expect(formatValue(DURATION, 200)).toBe('3h 20m')
		expect(formatValue(CLOCK, 430)).toBe('07:10')
		expect(formatValue({ kind: 'percent' }, 81.6)).toBe('82%')
		expect(formatValue(WEEKS, 1)).toBe('1 week')
		expect(formatValue(KM, 5.4321)).toBe('5.43 km')
		expect(formatValue(KM, 154.3)).toBe('154 km')
		expect(formatValue(CARDS, 48.571)).toBe('48,6 cards/h')
		expect(formatValue(DURATION, null)).toBe('–')
	})

	it('shortens the ticks of an axis, which names its unit apart', () => {
		expect(formatTick(DURATION, 90)).toBe('1.5h')
		expect(formatTick(DURATION, 45)).toBe('45m')
		expect(formatTick(KM, 20)).toBe('20')
		expect([DURATION, KM, CARDS, WEEKS].map(axisName)).toEqual([
			null,
			'km',
			'cards/h',
			'weeks',
		])
	})

	it('shares a scale between equal units only', () => {
		expect(unitKey(KM)).toBe(unitKey({ ...KM, decimalComma: true }))
		expect(unitKey(KM)).not.toBe(unitKey({ ...CARDS, name: 'km' }))
	})
})

describe('parseScale', () => {
	it('reads both ends in the unit of the series', () => {
		expect(parseScale(DURATION, '0..3h')).toEqual({ from: 0, to: 180 })
		expect(parseScale(CLOCK, '06:00..10:30')).toEqual({ from: 360, to: 630 })
		expect(parseScale(KM, '-2..10,5')).toEqual({ from: -2, to: 10.5 })
		expect(parseScale({ kind: 'percent' }, '0..150%')).toEqual({
			from: 0,
			to: 150,
		})
	})

	it('refuses the ends of another unit, reversed or missing', () => {
		expect(parseScale(DURATION, '0..10')).toBeNull()
		expect(parseScale(KM, '0..3h')).toBeNull()
		expect(parseScale(KM, '10..0')).toBeNull()
		expect(parseScale(KM, '10')).toBeNull()
	})
})
