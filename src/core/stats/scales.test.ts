import { describe, expect, it } from 'vitest'
import { linePath, runsOf } from './linePath'
import { positionOn, scaleOf } from './scales'
import type { Unit } from './units'

const KM: Unit = { kind: 'number', name: 'km', decimalComma: false }

describe('scaleOf', () => {
	it('goes from zero to a round value over the highest', () => {
		expect(scaleOf({ kind: 'duration' }, [95, 400], null)).toEqual({
			from: 0,
			to: 480,
			ticks: [0, 120, 240, 360, 480],
		})
		expect(scaleOf(KM, [3, 8.2], null)).toEqual({
			from: 0,
			to: 10,
			ticks: [0, 5, 10],
		})
	})

	it('starts times of day near the earliest one', () => {
		expect(scaleOf({ kind: 'clock' }, [430, 505], null)).toEqual({
			from: 420,
			to: 510,
			ticks: [420, 450, 480, 510],
		})
	})

	it('counts whole days', () => {
		const { ticks } = scaleOf({ kind: 'count', noun: 'day' }, [2], null)
		expect(ticks.every(Number.isInteger)).toBe(true)
	})

	it('has a height without any value, and goes below zero', () => {
		expect(scaleOf(KM, [], null).to).toBeGreaterThan(0)
		expect(scaleOf(KM, [-4, 4], null).from).toBeLessThanOrEqual(-4)
	})

	it('keeps the ends chosen, a value past them held at the edge', () => {
		const scale = scaleOf({ kind: 'duration' }, [600], { from: 0, to: 180 })
		expect(scale).toEqual({ from: 0, to: 180, ticks: [0, 60, 120, 180] })
		expect(positionOn(scale, 90)).toBe(0.5)
		expect(positionOn(scale, 600)).toBe(1)
	})
})

describe('linePath', () => {
	const points = [
		{ x: 0, y: 0 },
		{ x: 10, y: 10 },
		{ x: 20, y: 10 },
		{ x: 30, y: 0 },
	]

	it('joins the points with straight lines', () => {
		expect(linePath(points, false)).toBe('M0,0L10,10L20,10L30,0')
	})

	it('smooths without passing above or below two points in a row', () => {
		const path = linePath(points, true)
		const controls = [...path.matchAll(/,(-?[\d.]+)/g)].map((m) => Number(m[1]))
		expect(path).toContain('C')
		// On a plateau the curve stays flat instead of bulging over it.
		expect(Math.max(...controls)).toBe(10)
		expect(Math.min(...controls)).toBe(0)
	})

	it('cuts a line where a value is missing', () => {
		expect(runsOf([1, 2, null, 3])).toEqual([
			[
				{ index: 0, value: 1 },
				{ index: 1, value: 2 },
			],
			[{ index: 3, value: 3 }],
		])
	})
})
