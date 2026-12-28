import { describe, expect, it } from 'vitest'
import { plainNoticeText } from 'core/model/noticeText'
import { moveEstimate, writeEstimates } from './planEdits'
import { describeEstimateMoved } from './planText'

const DAY = new Date(2026, 11, 17)

describe('writeEstimates', () => {
	it('writes a task’s estimate once, on its first line', () => {
		const content = [
			'- [ ] Report',
			'      estimate: 1h',
			'      clock: 09:00 - 10:00',
			'- [ ] Email',
			'- [ ] Report',
			'      estimate: 30m',
		].join('\n')
		expect(
			writeEstimates(content, DAY, [
				{ name: 'Report', minutes: 150, tags: [], goals: [] },
			]).split('\n')
		).toEqual([
			'- [ ] Report',
			'      estimate: 2h30m',
			'      clock: 09:00 - 10:00',
			'- [ ] Email',
			'- [ ] Report',
		])
	})

	it('adds a task from another day with its tags and goal targets', () => {
		expect(
			writeEstimates('- [ ] Email', DAY, [
				{
					name: 'Plan week',
					minutes: 60,
					tags: ['#work'],
					goals: [
						{ kind: 'time', minutes: 120, atMost: false, period: 'week' },
					],
				},
			]).split('\n')
		).toEqual([
			'- [ ] Email',
			'- [ ] Plan week #work',
			'      goal: 2h @week',
			'      estimate: 1h',
		])
	})

	it('removes an estimate with null, adding nothing for a missing task', () => {
		expect(
			writeEstimates('- [ ] Email\n      estimate: 30m', DAY, [
				{ name: 'Email', minutes: null, tags: [], goals: [] },
				{ name: 'Gym', minutes: null, tags: [], goals: [] },
			])
		).toBe('- [ ] Email')
	})
})

describe('moveEstimate', () => {
	const to = (name: string) => ({ name, tags: [], goals: [] })

	it('moves the estimate alone to a task without one', () => {
		const content = [
			'- [ ] Report',
			'      goal: 3h',
			'      estimate: 1h',
			'      clock: 09:00 - 10:00',
			'- [ ] Email',
			'      clock: 10:00 - 10:15',
		].join('\n')
		const move = moveEstimate(content, DAY, 'Report', to('Email'))
		expect(move?.content.split('\n')).toEqual([
			'- [ ] Report',
			'      goal: 3h',
			'      clock: 09:00 - 10:00',
			'- [ ] Email',
			'      estimate: 1h',
			'      clock: 10:00 - 10:15',
		])
		expect(move).toMatchObject({ minutes: 60, total: 60 })
	})

	it('adds up the estimates of every line of both tasks', () => {
		const content = [
			'- [ ] Report',
			'      estimate: 1h',
			'- [ ] Email',
			'      estimate: 15m',
			'- [ ] Report',
			'      estimate: 30m',
		].join('\n')
		const move = moveEstimate(content, DAY, 'Report', to('Email'))
		expect(move?.content.split('\n')).toEqual([
			'- [ ] Report',
			'- [ ] Email',
			'      estimate: 1h45m',
			'- [ ] Report',
		])
		expect(move).toMatchObject({ minutes: 90, total: 105 })
	})

	it('adds a target missing from the note, with its tags', () => {
		const move = moveEstimate(
			'- [ ] Report\n      estimate: 1h',
			DAY,
			'Report',
			{ name: 'Gym', tags: ['#sport'], goals: [] }
		)
		expect(move?.content.split('\n')).toEqual([
			'- [ ] Report',
			'- [ ] Gym #sport',
			'      estimate: 1h',
		])
	})

	it('moves nothing without an estimate, or to the task itself', () => {
		const content = '- [ ] Report\n      estimate: 1h\n- [ ] Email'
		expect(moveEstimate(content, DAY, 'Email', to('Report'))).toBeNull()
		expect(moveEstimate(content, DAY, 'Gym', to('Report'))).toBeNull()
		expect(moveEstimate(content, DAY, 'Report', to('Report'))).toBeNull()
	})
})

describe('describeEstimateMoved', () => {
	it('tells the new estimate only when the target had one', () => {
		expect(
			plainNoticeText(
				describeEstimateMoved('Report', 'Email', { minutes: 60, total: 60 })
			)
		).toBe('⤴️ Moved the 1h 00m estimate of "Report" to "Email".')
		expect(
			plainNoticeText(
				describeEstimateMoved('Report', 'Email', { minutes: 60, total: 75 })
			)
		).toBe('⤴️ Moved the 1h 00m estimate of "Report" to "Email", now 1h 15m.')
	})
})
