import { describe, expect, it } from 'vitest'
import { parseEstimate, sumEstimates } from './estimate'
import { linesWithoutTask, parseTaskBlocks } from './parser'

describe('parseEstimate', () => {
	it('reads a duration written like a time goal', () => {
		expect(parseEstimate('1h30m')).toBe(90)
		expect(parseEstimate('45m')).toBe(45)
		expect(parseEstimate('2h')).toBe(120)
		expect(parseEstimate('1,5h')).toBe(90)
	})

	it('refuses limits, bare numbers and zero', () => {
		expect(parseEstimate('<2h')).toBeNull()
		expect(parseEstimate('>2h')).toBeNull()
		expect(parseEstimate('90')).toBeNull()
		expect(parseEstimate('0m')).toBeNull()
		expect(parseEstimate('2h @week')).toBeNull()
	})
})

describe('estimate lines in a note', () => {
	const lines = [
		'- [ ] Report #work',
		'      goal: 3h',
		'      estimate: 2h30m',
		'      estimate: soon',
		'      clock: 09:00 - 10:00',
		'      my own line',
		'- [ ] Report',
		'      estimate: 30m',
	]

	it('belong to the task above them, an unreadable one kept as written', () => {
		const [first] = parseTaskBlocks(lines)
		expect(first!.estimates).toEqual([
			{ lineIndex: 2, text: '2h30m', minutes: 150 },
			{ lineIndex: 3, text: 'soon', minutes: null },
		])
		expect(first!.userLines).toEqual([5])
	})

	it('add up over every line of a task', () => {
		const estimates = parseTaskBlocks(lines)
			.filter((block) => block.name === 'Report')
			.flatMap((block) => block.estimates)
		expect(sumEstimates(estimates)).toBe(180)
		expect(sumEstimates([])).toBeNull()
	})

	it('go with a deleted task, the user’s lines staying', () => {
		const [first] = parseTaskBlocks(lines)
		expect(linesWithoutTask(lines, first!)).toEqual([
			'- Report #work',
			'      my own line',
		])
	})
})
