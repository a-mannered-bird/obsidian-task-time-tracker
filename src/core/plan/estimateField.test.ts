import { describe, expect, it } from 'vitest'
import {
	offeredEstimate,
	stepTypedEstimate,
	typedEstimate,
} from './estimateField'

describe('typedEstimate', () => {
	it('reads a time, bare minutes, or a change to the current one', () => {
		expect(typedEstimate('1h30m', 60)).toEqual({ minutes: 90 })
		expect(typedEstimate('1h30', 60)).toEqual({ minutes: 90 })
		expect(typedEstimate('90', 60)).toEqual({ minutes: 90 })
		expect(typedEstimate('+15m', 60)).toEqual({ minutes: 75 })
	})

	it('refuses a limit and what is not a time', () => {
		expect(typedEstimate('<1h', 60)).toHaveProperty('error')
		expect(typedEstimate('soon', 60)).toHaveProperty('error')
		expect(typedEstimate('', 60)).toHaveProperty('error')
		expect(typedEstimate('0m', 60)).toHaveProperty('error')
	})

	it('never offers a limit as a valid estimate', () => {
		const typed = typedEstimate('soon', 60)
		expect('error' in typed && typed.error).not.toContain('<')
	})
})

describe('stepTypedEstimate', () => {
	it('lands on the next multiple of 5 minutes', () => {
		expect(stepTypedEstimate('47m', 60, 1)).toBe('50m')
		expect(stepTypedEstimate('soon', 60, -1)).toBe('55m')
	})
})

describe('offeredEstimate', () => {
	const usual = { median: 47, low: 30, high: 90, days: 4 }

	it('keeps the current estimate, else offers the usual time', () => {
		expect(offeredEstimate(90, usual)).toBe('1h30m')
		expect(offeredEstimate(null, usual)).toBe('47m')
		expect(offeredEstimate(null, null)).toBe('30m')
	})
})
