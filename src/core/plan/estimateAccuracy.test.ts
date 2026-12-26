import { describe, expect, it } from 'vitest'
import { plainNoticeText } from 'core/model/noticeText'
import { parseTasks } from 'core/model/parser'
import { describeAccuracy } from './estimateAccuracy'

const date = new Date(2026, 11, 26)
const now = new Date(2026, 11, 26, 12, 0)

function accuracy(before: string[], after: string[]): string | null {
	const text = describeAccuracy(
		parseTasks(before, date),
		parseTasks(after, date),
		now
	)
	return text && plainNoticeText(text)
}

const report = (box: string, clock: string, estimate = '1h30m') => [
	`- [${box}] Write report`,
	`      estimate: ${estimate}`,
	`      clock: ${clock}`,
]

describe('describeAccuracy', () => {
	it('tells how far over or under its estimate a completed task ended', () => {
		expect(
			accuracy(report(' ', '09:00 - now'), report('x', '09:00 - 11:00'))
		).toBe('ℹ️ "Write report" took 33% longer than estimated: 2h of 1h30m.')
		expect(
			accuracy(report(' ', '09:00 - 10:00'), report('x', '09:00 - 10:00'))
		).toBe('ℹ️ "Write report" took 33% less than estimated: 1h of 1h30m.')
	})

	it('says so when the estimate was right', () => {
		expect(
			accuracy(report(' ', '09:00 - 10:30'), report('x', '09:00 - 10:30'))
		).toBe('ℹ️ "Write report" took as long as estimated: 1h30m of 1h30m.')
	})

	it('has a line for each task completed at once', () => {
		const note = (box: string) => [
			...report(box, '09:00 - 10:30'),
			`- [${box}] Email`,
			'      estimate: 20m',
			'      clock: 10:30 - 11:00',
		]
		expect(accuracy(note(' '), note('x'))).toBe(
			[
				'ℹ️ "Write report" took as long as estimated: 1h30m of 1h30m.',
				'ℹ️ "Email" took 50% longer than estimated: 30m of 20m.',
			].join('\n')
		)
	})

	it('waits for every line of the task to be ticked', () => {
		const second = ['- [ ] Write report', '      clock: 10:30 - 11:00']
		expect(
			accuracy(
				[...report(' ', '09:00 - 10:30'), ...second],
				[...report('x', '09:00 - 10:30'), ...second]
			)
		).toBeNull()
	})

	it('says nothing without an estimate, without time or without completion', () => {
		const bare = (box: string) => [
			`- [${box}] Write report`,
			'      clock: 09:00 - 10:00',
		]
		const untracked = (box: string) => report(box, '').slice(0, 2)
		const done = report('x', '09:00 - 10:00')
		expect(accuracy(bare(' '), bare('x'))).toBeNull()
		expect(accuracy(untracked(' '), untracked('x'))).toBeNull()
		expect(accuracy(done, report('x', '09:00 - 10:10'))).toBeNull()
		expect(accuracy(done, report(' ', '09:00 - 10:00'))).toBeNull()
	})

	it('says nothing of a task done already that was renamed', () => {
		const old = ['- [x] Draft', ...report('x', '09:00 - 10:00').slice(1)]
		expect(accuracy(old, report('x', '09:00 - 10:00'))).toBeNull()
	})
})
