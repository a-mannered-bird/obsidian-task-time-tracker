import { describe, expect, it } from 'vitest'
import { suggestEstimate, type EstimateFloors } from './estimates'

const NONE: EstimateFloors = {
	daily: null,
	period: null,
	metric: null,
	cap: null,
}
const USUAL = { median: 80, low: 50, high: 130, days: 6 }

describe('suggestEstimate', () => {
	it('takes the usual time, to the minute', () => {
		expect(suggestEstimate({ ...USUAL, median: 77 }, NONE)).toEqual({
			minutes: 77,
			rule: 'usual',
			usual: { ...USUAL, median: 77 },
			capped: false,
		})
	})

	it('takes the largest of the usual time and what the goals ask', () => {
		expect(suggestEstimate(USUAL, { ...NONE, daily: 120 })).toMatchObject({
			minutes: 120,
			rule: 'daily',
		})
		expect(
			suggestEstimate(USUAL, {
				...NONE,
				daily: 60,
				metric: {
					goal: {
						kind: 'metric',
						metric: 'cards',
						achieved: 50,
						target: 120,
						atMost: false,
						unit: '',
						decimalComma: false,
						period: 'day',
					},
					share: { target: 120, left: 70 },
					speed: 90,
					minutes: 87,
				},
			})
		).toMatchObject({ minutes: 87, rule: 'metric' })
	})

	it('lets a goal win a tie with the usual time', () => {
		expect(suggestEstimate(USUAL, { ...NONE, daily: 80 }).rule).toBe('daily')
	})

	it('never goes over an "at most" limit', () => {
		expect(
			suggestEstimate(USUAL, { ...NONE, daily: 120, cap: 45 })
		).toMatchObject({
			minutes: 45,
			capped: true,
		})
	})

	it('offers 30 minutes for a task without history or goal', () => {
		expect(suggestEstimate(null, NONE)).toMatchObject({
			minutes: 30,
			rule: 'new',
		})
	})
})
