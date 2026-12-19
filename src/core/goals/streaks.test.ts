import { describe, expect, it } from 'vitest'
import { describeGoalStreak, isNewRecord, isRecord, streakOf } from './streaks'

describe('streakOf', () => {
	it('counts the current streak and the longest one before it', () => {
		// Newest first: 2 met, a miss, 3 met, a miss, 1 met.
		const verdicts = [true, true, false, true, true, true, false, true]
		expect(streakOf(verdicts)).toEqual({ count: 2, previousBest: 3 })
	})

	it('has no best before a streak that was never broken', () => {
		expect(streakOf([true, true])).toEqual({ count: 2, previousBest: 0 })
	})

	it('keeps the oldest streak, which nothing ends', () => {
		expect(streakOf([false, true, true, true, true])).toEqual({
			count: 0,
			previousBest: 4,
		})
	})
})

describe('isRecord', () => {
	it('needs a streak strictly longer than the best before it', () => {
		expect(isRecord({ count: 13, previousBest: 12 })).toBe(true)
		expect(isRecord({ count: 12, previousBest: 12 })).toBe(false)
	})

	it('needs a best of 3 or more to beat', () => {
		expect(isRecord({ count: 3, previousBest: 2 })).toBe(false)
		expect(isRecord({ count: 4, previousBest: 3 })).toBe(true)
		expect(isRecord({ count: 9, previousBest: 0 })).toBe(false)
	})
})

describe('isNewRecord', () => {
	it('holds on the day the best is beaten only', () => {
		expect(isNewRecord({ count: 13, previousBest: 12 })).toBe(true)
		expect(isNewRecord({ count: 14, previousBest: 12 })).toBe(false)
	})
})

describe('describeGoalStreak', () => {
	it('names the old best of a record', () => {
		expect(describeGoalStreak({ count: 15, previousBest: 12 }, 'day')).toBe(
			'Met 15 days in a row, your longest streak (was 12)'
		)
		expect(describeGoalStreak({ count: 1, previousBest: 1 }, 'week')).toBe(
			'Met 1 week in a row'
		)
	})
})
