import { describe, expect, it } from 'vitest'
import { plainNoticeText } from 'core/model/noticeText'
import {
	moveEstimate,
	raiseEstimate,
	takeRemaining,
	writeEstimates,
} from './planEdits'
import {
	describeEstimateMoved,
	describeMovedToDay,
	moveToDayLabel,
	planDayLabel,
} from './planText'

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

describe('takeRemaining', () => {
	const now = new Date(DAY.getFullYear(), DAY.getMonth(), DAY.getDate(), 12, 0)

	it('leaves the time spent as the estimate, and takes the rest', () => {
		const content = [
			'- [ ] Report #work',
			'      goal: 3h',
			'      estimate: 2h30m',
			'      clock: 09:00 - 10:00',
			'      clock: 11:30 - now',
			'      a line of mine',
		].join('\n')
		const taken = takeRemaining(content, DAY, 'Report', now)
		expect(taken?.content.split('\n')).toEqual([
			'- [ ] Report #work',
			'      goal: 3h',
			'      estimate: 1h30m',
			'      clock: 09:00 - 10:00',
			'      clock: 11:30 - now',
			'      a line of mine',
		])
		expect(taken).toMatchObject({
			minutes: 60,
			estimate: 150,
			task: { name: 'Report', tags: ['#work'] },
		})
	})

	it('takes the whole estimate of a task without time', () => {
		const taken = takeRemaining(
			'- [ ] Report\n      estimate: 1h',
			DAY,
			'Report',
			now
		)
		expect(taken).toMatchObject({ content: '- [ ] Report', minutes: 60 })
	})

	it('takes nothing once used up, ticked or without an estimate', () => {
		for (const lines of [
			['- [ ] Report', '      estimate: 1h', '      clock: 09:00 - 10:30'],
			['- [x] Report', '      estimate: 1h'],
			['- [ ] Report'],
			[],
		])
			expect(takeRemaining(lines.join('\n'), DAY, 'Report', now)).toBeNull()
	})
})

describe('raiseEstimate', () => {
	const report = { name: 'Report', tags: ['#work'], goals: [] }

	it('adds the task with its tags when the note lacks it', () => {
		const { content, total } = raiseEstimate('- [ ] Email', DAY, report, 60)
		expect(content.split('\n')).toEqual([
			'- [ ] Email',
			'- [ ] Report #work',
			'      estimate: 1h',
		])
		expect(total).toBe(60)
	})

	it('adds to the estimate already there', () => {
		const planned = '- [ ] Report\n      estimate: 45m'
		expect(raiseEstimate(planned, DAY, report, 60)).toEqual({
			content: '- [ ] Report\n      estimate: 1h45m',
			total: 105,
		})
	})
})

describe('the texts of planning another day', () => {
	const after = (days: number) =>
		new Date(DAY.getFullYear(), DAY.getMonth(), DAY.getDate() + days)

	it('names the day from the one going on', () => {
		expect(planDayLabel(after(1), DAY)).toBe('Plan tomorrow')
		expect(planDayLabel(DAY, DAY)).toBe('Plan today')
		expect(moveToDayLabel(after(1), DAY)).toBe('Move to tomorrow')
	})

	it('tells the new estimate only when the day had one', () => {
		const moved = (total: number) =>
			plainNoticeText(
				describeMovedToDay('Report', after(1), DAY, { minutes: 60, total })
			)
		expect(moved(60)).toBe('⤴️ Moved 1h 00m of "Report" to tomorrow.')
		expect(moved(75)).toBe(
			'⤴️ Moved 1h 00m of "Report" to tomorrow, now 1h 15m.'
		)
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
