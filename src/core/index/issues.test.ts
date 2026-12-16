import { describe, expect, it } from 'vitest'
import { fakeVault } from 'test/fakeVault'
import {
	describeIssue,
	detectDayIssues,
	detectIssues,
	editDistance,
	explainOutsideDay,
	ignoreKindLabel,
	issueKey,
	issueKeyNames,
	metricIssueKeyNames,
	moveIssueKeyMetric,
	issuesByTask,
	detectMetricIssues,
	detectTagIssues,
	similarNames,
	visibleIssues,
	type TaskIssue,
} from './issues'
import { plainNoticeText } from 'core/model/noticeText'
import { VaultTaskIndex } from './vaultTaskIndex'

const now = new Date(2026, 7, 5, 12, 0, 0)

async function issuesOf(notes: Record<string, string>): Promise<TaskIssue[]> {
	const { source } = fakeVault(notes)
	const index = new VaultTaskIndex(source)
	await index.ensureBuilt()
	return detectIssues(index, now)
}

const ofKind = (issues: TaskIssue[], kind: TaskIssue['kind']) =>
	issues.filter((issue) => issue.kind === kind)

describe('editDistance', () => {
	it('counts insertions, deletions, substitutions and transpositions', () => {
		expect(editDistance('deep work', 'deep wok')).toBe(1)
		expect(editDistance('deep work', 'deep wrok')).toBe(1)
		expect(editDistance('deep work', 'deep sleep')).toBeGreaterThan(2)
		expect(editDistance('same', 'same')).toBe(0)
	})

	it('stops early past the limit', () => {
		expect(editDistance('abcdefgh', 'zzzzzzzz', 2)).toBeGreaterThan(2)
	})
})

describe('detectTagIssues', () => {
	it('flags tags a case or a typo apart, the hash aside', () => {
		expect(detectTagIssues(['#work', '#Work', '#sport', '#jobs'])).toEqual([
			{ kind: 'similar-tag', name: '#work', other: '#Work' },
			{ kind: 'similar-tag', name: '#Work', other: '#work' },
		])
		expect(detectTagIssues(['#job', '#jobs'])).toHaveLength(2)
	})
})

describe('detectMetricIssues', () => {
	it('flags metrics a typo apart and metrics with several units', () => {
		const issues = detectMetricIssues([
			{ metric: 'distance', units: [{ unit: 'km', count: 3 }] },
			{ metric: 'Distnace', units: [] },
			{
				metric: 'pace',
				units: [
					{ unit: 'min/km', count: 12 },
					{ unit: '', count: 1 },
				],
			},
		])
		expect(issues).toEqual([
			{ kind: 'similar-metric', name: 'distance', other: 'Distnace' },
			{ kind: 'similar-metric', name: 'Distnace', other: 'distance' },
			{
				kind: 'metric-units',
				name: 'pace',
				units: [
					{ unit: 'min/km', count: 12 },
					{ unit: '', count: 1 },
				],
			},
		])
		expect(describeIssue(issues[2]!)).toBe(
			'"pace" is written in different units: min/km (12 goal lines), no unit (1 goal line). Its total only counts the latest one.'
		)
	})

	it('flags a metric with both yes/no and number lines', () => {
		const issues = detectMetricIssues([
			{ metric: 'snacks', units: [{ unit: '', count: 2 }], checkLines: 5 },
			{ metric: 'stretched', units: [], checkLines: 4 },
		])
		expect(issues).toEqual([
			{ kind: 'metric-kinds', name: 'snacks', checkLines: 5, numberLines: 2 },
		])
		expect(describeIssue(issues[0]!)).toBe(
			'"snacks" has yes/no goals (5 goal lines) and number goals (2 goal lines). Fix the lines of one kind in their notes, or rename them.'
		)
	})

	it('keys the units warning by its units, not their counts', () => {
		const units = (count: number): TaskIssue => ({
			kind: 'metric-units',
			name: 'pace',
			units: [
				{ unit: 'min/km', count },
				{ unit: 'min/mi', count: 1 },
			],
		})
		expect(issueKey(units(3))).toBe(issueKey(units(4)))
	})

	it('names metrics apart from task names in dismissal keys', () => {
		const key = issueKey({ kind: 'similar-metric', name: 'km', other: 'kms' })
		expect(metricIssueKeyNames(key)).toEqual(['km', 'kms'])
		expect(issueKeyNames(key)).toEqual([])
	})
})

describe('similarNames', () => {
	it('flags typo-distance pairs on both names, ignoring case and spacing', () => {
		const issues = similarNames(['Deep work', 'Deep  wok', 'Email'])
		expect(issues).toEqual([
			{ kind: 'similar-name', name: 'Deep work', other: 'Deep  wok' },
			{ kind: 'similar-name', name: 'Deep  wok', other: 'Deep work' },
		])
	})

	it('allows one edit for short names and two for longer ones', () => {
		expect(similarNames(['Run', 'Ran'])).toHaveLength(2)
		expect(similarNames(['Runs', 'Rant'])).toHaveLength(0)
		expect(similarNames(['Deep work', 'Deep wrk'])).toHaveLength(2)
		expect(similarNames(['Deep working', 'Deep work'])).toHaveLength(0)
	})

	it('skips pairs whose lengths differ by more than two', () => {
		expect(similarNames(['Email', 'Email to the boss'])).toHaveLength(0)
	})
})

describe('detectIssues: long sessions', () => {
	const clock = (day: string, from: string, to: string) =>
		`      clock: ${from} - ${to}`

	it('flags a session over five times the median and six hours once there are five sessions', async () => {
		const usual = ['01', '02', '03', '04', '05'].map((day) =>
			['- [ ] Deep work', clock(day, '09:00', '09:30')].join('\n')
		)
		const notes = Object.fromEntries(
			usual.map((content, i) => [`2026-08-0${i + 1}.md`, content])
		)
		notes['2026-08-06.md'] = [
			'- [ ] Deep work',
			clock('06', '09:00', '20:00'),
		].join('\n')
		const issues = ofKind(await issuesOf(notes), 'long-session')
		expect(issues).toEqual([
			{
				kind: 'long-session',
				name: 'Deep work',
				path: '2026-08-06.md',
				lineIndex: 1,
				start: new Date(2026, 7, 6, 9, 0, 0),
				minutes: 660,
			},
		])
	})

	it('lets a five-hour day on a task that usually takes minutes pass', async () => {
		const notes = Object.fromEntries(
			['01', '02', '03', '04', '05'].map((day) => [
				`2026-08-${day}.md`,
				['- [ ] Deep work', clock(day, '09:00', '09:30')].join('\n'),
			])
		)
		notes['2026-08-06.md'] = [
			'- [ ] Deep work',
			clock('06', '09:00', '14:00'),
		].join('\n')
		expect(ofKind(await issuesOf(notes), 'long-session')).toEqual([])
	})

	it('stays silent on the relative rule below five sessions', async () => {
		const issues = await issuesOf({
			'2026-08-01.md': ['- [ ] Deep work', clock('01', '09:00', '09:30')].join(
				'\n'
			),
			'2026-08-02.md': ['- [ ] Deep work', clock('02', '09:00', '12:00')].join(
				'\n'
			),
		})
		expect(ofKind(issues, 'long-session')).toEqual([])
	})

	it('always flags a session of sixteen hours or more', async () => {
		const issues = await issuesOf({
			'2026-08-01.md': ['- [ ] Deep work', '      clock: 06:00 - 22:00'].join(
				'\n'
			),
		})
		expect(ofKind(issues, 'long-session')).toHaveLength(1)
	})
})

describe('detectIssues: tag drift', () => {
	it('flags a task whose lines carry different tag sets, order aside', async () => {
		const issues = await issuesOf({
			'2026-08-01.md': '- [ ] Deep work #project #focus',
			'2026-08-02.md': '- [ ] Deep work #focus #project',
			'2026-08-03.md': '- [ ] Deep work #focus',
			'2026-08-04.md': '- [ ] Email',
		})
		expect(ofKind(issues, 'tag-drift')).toEqual([
			{
				kind: 'tag-drift',
				name: 'Deep work',
				tagSets: [['#focus', '#project'], ['#focus']],
			},
		])
	})
})

describe('detectIssues: clock overlap', () => {
	it('flags overlapping clocks of a task within a note, not touching ones', async () => {
		const issues = await issuesOf({
			'2026-08-01.md': [
				'- [ ] Deep work',
				'      clock: 09:00 - 10:00',
				'      clock: 10:00 - 11:00',
				'- [ ] Deep work',
				'      clock: 10:30 - 11:30',
			].join('\n'),
		})
		expect(ofKind(issues, 'clock-overlap')).toEqual([
			{
				kind: 'clock-overlap',
				name: 'Deep work',
				path: '2026-08-01.md',
				lineIndex: 4,
				start: new Date(2026, 7, 1, 10, 30, 0),
			},
		])
	})

	it('does not compare clocks across notes', async () => {
		const issues = await issuesOf({
			'2026-08-01.md': ['- [ ] Deep work', '      clock: 09:00 - 10:00'].join(
				'\n'
			),
			'2026-08-02.md': ['- [ ] Deep work', '      clock: 09:30 - 10:30'].join(
				'\n'
			),
		})
		expect(ofKind(issues, 'clock-overlap')).toEqual([])
	})
})

describe('detectIssues: reversed clocks', () => {
	it('flags a clock ending before it starts, and only as that', async () => {
		const issues = await issuesOf({
			'2026-08-01.md': [
				'---',
				'day_start: 2026-08-01T09:00:00',
				'---',
				'- [ ] Chores',
				'      clock: 09:00 - 10:00',
				'      clock: 09:30 - 2026-08-01 08:30',
				'      clock: 11:00 - 11:00',
			].join('\n'),
		})
		expect(issues).toEqual([
			{
				kind: 'reversed-clock',
				name: 'Chores',
				path: '2026-08-01.md',
				lineIndex: 5,
				start: new Date(2026, 7, 1, 9, 30, 0),
			},
		])
	})
})

describe('detectIssues: clock lines that cannot be read', () => {
	it('flags each one with the fix, and still reads the clocks below it', async () => {
		const path = '2026-08-04.md'
		const issues = await issuesOf({
			[path]: [
				'- [ ] Chores',
				'      clock: 9h00 - 10:15',
				'      clock: 11:00 -',
				'      clock: 12:00 - 2026-08-04 11:30',
			].join('\n'),
		})
		expect(ofKind(issues, 'clock-syntax')).toMatchObject([
			{ path, lineIndex: 1, text: '9h00 - 10:15' },
			{ path, lineIndex: 2, text: '11:00 -' },
		])
		expect(ofKind(issues, 'reversed-clock')).toMatchObject([{ lineIndex: 3 }])
	})
})

describe('detectIssues: plan lines that cannot be read', () => {
	it('flags each one with the fix, the others left alone', async () => {
		const path = '2026-08-04.md'
		const issues = await issuesOf({
			[path]: [
				'- [ ] Report',
				'      plan: 09:00 - 10:30',
				'      plan: 09:15 - 10:00',
				'      plan: 14:00 - now',
			].join('\n'),
		})
		// Two slots of a task may overlap: a plan is no record to clean up.
		expect(issues).toMatchObject([
			{
				kind: 'plan-syntax',
				name: 'Report',
				path,
				lineIndex: 3,
				text: '14:00 - now',
			},
		])
	})
})

describe('detectIssues: stale running clocks', () => {
	it('flags a running clock in a past note only', async () => {
		const issues = await issuesOf({
			'2026-08-04.md': ['- [ ] Deep work', '      clock: 09:00 - now'].join(
				'\n'
			),
			'2026-08-05.md': ['- [ ] Email', '      clock: 09:00 - now'].join('\n'),
		})
		expect(ofKind(issues, 'stale-clock')).toEqual([
			{
				kind: 'stale-clock',
				name: 'Deep work',
				path: '2026-08-04.md',
				lineIndex: 1,
				start: new Date(2026, 7, 4, 9, 0, 0),
			},
		])
	})

	it('leaves the latest note alone until a whole day has passed since its own', async () => {
		const notes = {
			'2026-08-04.md': ['- [ ] Deep work', '      clock: 23:00 - now'].join(
				'\n'
			),
		}
		const { source } = fakeVault(notes)
		const index = new VaultTaskIndex(source)
		await index.ensureBuilt()
		expect(ofKind(detectIssues(index, now), 'stale-clock')).toEqual([])
		expect(
			ofKind(detectIssues(index, new Date(2026, 7, 6)), 'stale-clock')
		).toHaveLength(1)
	})

	it('does not count a note made ahead for a later day', async () => {
		const issues = await issuesOf({
			'2026-08-04.md': ['- [ ] Deep work', '      clock: 23:00 - now'].join(
				'\n'
			),
			'2026-08-07.md': '- [ ] Email',
		})
		expect(ofKind(issues, 'stale-clock')).toEqual([])
	})

	it("ends the day once today's note exists, not when it holds only a plan", async () => {
		const yesterday = ['- [ ] Deep work', '      clock: 23:00 - now'].join('\n')
		const fromTemplate = ['- [ ] Email', '      goal: 30m']
		const created = await issuesOf({
			'2026-08-04.md': yesterday,
			'2026-08-05.md': fromTemplate.join('\n'),
		})
		expect(ofKind(created, 'stale-clock')).toHaveLength(1)

		const planned = await issuesOf({
			'2026-08-04.md': yesterday,
			'2026-08-05.md': [...fromTemplate, '      plan: 14:00 - 14:30'].join(
				'\n'
			),
		})
		expect(ofKind(planned, 'stale-clock')).toEqual([])
	})
})

describe('detectDayIssues', () => {
	async function dayIssuesOf(notes: Record<string, string>, at = now) {
		const { source } = fakeVault(notes)
		const index = new VaultTaskIndex(source)
		await index.ensureBuilt()
		return detectDayIssues(index, at)
	}

	it('flags past notes with clocks missing their start or end, most recent first', async () => {
		const issues = await dayIssuesOf({
			'2026-08-01.md': ['- [ ] Deep work', '      clock: 09:00 - 10:00'].join(
				'\n'
			),
			'2026-08-02.md': [
				'---',
				'day_start: 2026-08-02T08:00:00',
				'---',
				'- [ ] Deep work',
				'      clock: 09:00 - 10:00',
			].join('\n'),
			'2026-08-03.md': [
				'---',
				'day_start: 2026-08-03T08:00:00',
				'day_end: 2026-08-03T22:00:00',
				'---',
				'- [ ] Deep work',
				'      clock: 09:00 - 10:00',
			].join('\n'),
			// No clock: nothing to bound.
			'2026-08-04.md': '- [ ] Deep work',
			// Today's day is not over.
			'2026-08-05.md': ['- [ ] Deep work', '      clock: 09:00 - 10:00'].join(
				'\n'
			),
		})
		expect(issues).toEqual([
			{
				kind: 'day-marks',
				path: '2026-08-02.md',
				date: new Date(2026, 7, 2),
				missing: ['end'],
			},
			{
				kind: 'day-marks',
				path: '2026-08-01.md',
				date: new Date(2026, 7, 1),
				missing: ['start', 'end'],
			},
		])
	})

	it('leaves the end of a note with a clock still running to the stale clock warning', async () => {
		const issues = await dayIssuesOf({
			'2026-08-03.md': [
				'---',
				'day_start: 2026-08-03T08:00:00',
				'---',
				'- [ ] Deep work',
				'      clock: 09:00 - now',
			].join('\n'),
			'2026-08-05.md': '- [ ] Email',
		})
		expect(issues).toEqual([])
	})

	it('waits for a later note, or a whole day, before flagging the latest note', async () => {
		const notes = {
			'2026-08-04.md': ['- [ ] Deep work', '      clock: 22:00 - 23:00'].join(
				'\n'
			),
		}
		expect(await dayIssuesOf(notes)).toEqual([])
		expect(await dayIssuesOf(notes, new Date(2026, 7, 6))).toHaveLength(1)
	})
})

describe('issuesByTask', () => {
	it('groups issues under their task name', () => {
		const grouped = issuesByTask([
			{ kind: 'similar-name', name: 'A', other: 'B' },
			{ kind: 'tag-drift', name: 'A', tagSets: [] },
			{ kind: 'similar-name', name: 'B', other: 'A' },
		])
		expect([...grouped.keys()]).toEqual(['A', 'B'])
		expect(grouped.get('A')).toHaveLength(2)
	})
})

describe('detectIssues: clocks outside the day window', () => {
	const note = (body: string[], start?: string, end?: string) =>
		[
			'---',
			...(start ? [`day_start: ${start}`] : []),
			...(end ? [`day_end: ${end}`] : []),
			'---',
			...body,
		].join('\n')

	it('flags clocks starting before the start of day or ending after its end, touching ones included in the day', async () => {
		const issues = await issuesOf({
			'2026-08-01.md': note(
				[
					'- [ ] Night feed',
					'      clock: 03:00 - 03:20',
					'- [ ] Deep work',
					'      clock: 06:30 - 07:00',
					'      clock: 09:00 - 10:00',
					'      clock: 22:30 - 23:00',
					'- [ ] Late call',
					'      clock: 22:50 - 23:15',
				],
				'2026-08-01T07:00:00',
				'2026-08-01T23:00:00'
			),
		})
		// Issues come in task order (alphabetical here: equal usage). Deep
		// work's 06:30–07:00 ends on the start of day but starts before it;
		// Late call's 22:50–23:15 starts in the day but ends after it.
		expect(ofKind(issues, 'outside-day')).toEqual([
			{
				kind: 'outside-day',
				name: 'Deep work',
				path: '2026-08-01.md',
				lineIndex: 7,
				start: new Date(2026, 7, 1, 6, 30, 0),
				end: new Date(2026, 7, 1, 7, 0, 0),
				boundary: new Date(2026, 7, 1, 7, 0, 0),
				side: 'before-start',
			},
			{
				kind: 'outside-day',
				name: 'Late call',
				path: '2026-08-01.md',
				lineIndex: 11,
				start: new Date(2026, 7, 1, 22, 50, 0),
				end: new Date(2026, 7, 1, 23, 15, 0),
				boundary: new Date(2026, 7, 1, 23, 0, 0),
				side: 'after-end',
			},
			{
				kind: 'outside-day',
				name: 'Night feed',
				path: '2026-08-01.md',
				lineIndex: 5,
				start: new Date(2026, 7, 1, 3, 0, 0),
				end: new Date(2026, 7, 1, 3, 20, 0),
				boundary: new Date(2026, 7, 1, 7, 0, 0),
				side: 'before-start',
			},
		])
	})

	it('ignores seconds: a clock within the minute of a boundary is inside', async () => {
		const issues = await issuesOf({
			'2026-08-01.md': note(
				[
					'- [ ] Deep work',
					'      clock: 07:00:10 - 08:00',
					'      clock: 22:00 - 23:00:50',
				],
				'2026-08-01T07:00:40',
				'2026-08-01T23:00:20'
			),
		})
		expect(ofKind(issues, 'outside-day')).toEqual([])
	})

	it('accepts clocks past midnight when the end of day is too', async () => {
		const issues = await issuesOf({
			'2026-08-01.md': note(
				[
					'- [ ] Deep work',
					'      clock: 2026-08-02 00:30 - 00:50',
					'      clock: 2026-08-02 01:30 - now',
				],
				'2026-08-01T07:00:00',
				'2026-08-02T01:00:00'
			),
		})
		expect(ofKind(issues, 'outside-day')).toEqual([
			{
				kind: 'outside-day',
				name: 'Deep work',
				path: '2026-08-01.md',
				lineIndex: 6,
				start: new Date(2026, 7, 2, 1, 30, 0),
				end: null,
				boundary: new Date(2026, 7, 2, 1, 0, 0),
				side: 'after-end',
			},
		])
	})

	it('checks nothing without the corresponding start or end of day', async () => {
		const body = [
			'- [ ] Deep work',
			'      clock: 03:00 - 03:20',
			'      clock: 23:30 - 23:45',
		]
		const noTimes = await issuesOf({ '2026-08-01.md': note(body) })
		expect(ofKind(noTimes, 'outside-day')).toEqual([])
		const startOnly = await issuesOf({
			'2026-08-01.md': note(body, '2026-08-01T07:00:00'),
		})
		expect(
			ofKind(startOnly, 'outside-day').map(
				(i) => i.kind === 'outside-day' && i.side
			)
		).toEqual(['before-start'])
	})
})

describe('detectIssues: goals', () => {
	const notes = {
		'2026-08-01.md': [
			'- [ ] Run #sport',
			'      goal: 90',
			'      goal: distance 5/10 km',
			'- [ ] Walk',
			'      goal: distance 2 km',
		].join('\n'),
		'2026-08-02.md': [
			'- [ ] Run #sport',
			'      goal: distance 3/6 mi',
			'      goal: speed /12 km/h',
			'      goal: 1h',
		].join('\n'),
	}

	it('flags goal lines that do not read as goals, with the fix', async () => {
		expect(ofKind(await issuesOf(notes), 'goal-syntax')).toEqual([
			{
				kind: 'goal-syntax',
				name: 'Run',
				path: '2026-08-01.md',
				lineIndex: 1,
				text: '90',
				problem: 'Add h or m, or a metric name',
			},
		])
	})

	it("flags every task using a metric written in several units, at the task's latest line of it", async () => {
		expect(ofKind(await issuesOf(notes), 'unit-drift')).toEqual([
			{
				kind: 'unit-drift',
				name: 'Run',
				metric: 'distance',
				units: ['km', 'mi'],
				path: '2026-08-02.md',
				lineIndex: 1,
			},
			{
				kind: 'unit-drift',
				name: 'Walk',
				metric: 'distance',
				units: ['km', 'mi'],
				path: '2026-08-01.md',
				lineIndex: 4,
			},
		])
	})
	it('flags a result written on both a daily and a weekly line of a metric', async () => {
		const periods = {
			'2026-08-03.md': [
				'- [ ] Run',
				'      goal: distance 5/5 km',
				'      goal: distance 5/30 km @week',
				'      goal: stretched yes/yes',
				'      goal: stretched /yes 3x @week',
				'- [ ] Swim',
				'      goal: laps 4/20 @week',
			].join('\n'),
		}
		expect(ofKind(await issuesOf(periods), 'goal-results')).toEqual([
			{
				kind: 'goal-results',
				name: 'Run',
				metric: 'distance',
				path: '2026-08-03.md',
				lineIndex: 2,
			},
		])
	})

	it('flags a period it cannot read as a goal line not understood', async () => {
		const issues = await issuesOf({
			'2026-08-03.md': ['- [ ] Run', '      goal: 10h @fortnight'].join('\n'),
		})
		expect(ofKind(issues, 'goal-syntax')).toMatchObject([
			{
				text: '10h @fortnight',
				problem: 'Write the period as @week, @month or @year',
			},
		])
	})
})

describe('describeIssue', () => {
	it('phrases the note-free kinds and both sides of the day window', () => {
		expect(
			describeIssue({
				kind: 'similar-name',
				name: 'Deep wok',
				other: 'Deep work',
			})
		).toBe('Name close to "Deep work"')
		expect(
			describeIssue({
				kind: 'clock-overlap',
				name: 'Deep work',
				path: 'Journal/2026-08-01.md',
				lineIndex: 2,
				start: new Date(2026, 7, 1, 9, 0, 0),
			})
		).toBe('Overlapping clocks in 2026-08-01')
		const outside = (side: 'before-start' | 'after-end') =>
			describeIssue({
				kind: 'outside-day',
				name: 'Deep work',
				path: '2026-08-01.md',
				lineIndex: 2,
				start: new Date(2026, 7, 1, 9, 0, 0),
				end: new Date(2026, 7, 1, 9, 30, 0),
				boundary: new Date(2026, 7, 1, 9, 15, 0),
				side,
			})
		expect(outside('before-start')).toBe(
			'Before the start of day in 2026-08-01'
		)
		expect(outside('after-end')).toBe('After the end of day in 2026-08-01')
	})

	it('names the note by its path and formats the specifics', () => {
		expect(
			describeIssue({
				kind: 'long-session',
				name: 'Deep work',
				path: 'Journal/2026-08-06.md',
				lineIndex: 1,
				start: new Date(2026, 7, 6, 9, 0, 0),
				minutes: 180,
			})
		).toBe('3h 00m session in 2026-08-06')
		expect(
			describeIssue({
				kind: 'tag-drift',
				name: 'Deep work',
				tagSets: [['#focus', '#project'], []],
			})
		).toBe('Tags differ across notes: #focus #project | no tag')
		expect(
			describeIssue({
				kind: 'stale-clock',
				name: 'Deep work',
				path: '2026-08-04.md',
				lineIndex: 1,
				start: new Date(2026, 7, 4, 9, 0, 0),
			})
		).toBe('Still running since 2026-08-04 09:00:00 in 2026-08-04')
	})

	it('quotes a goal line not understood and lists the units of a drifting metric', () => {
		expect(
			describeIssue({
				kind: 'goal-syntax',
				name: 'Run',
				path: 'Journal/2026-08-01.md',
				lineIndex: 1,
				text: '90',
				problem: 'Add h or m, or a metric name',
			})
		).toBe('Goal "90" in 2026-08-01: Add h or m, or a metric name')
		expect(
			describeIssue({
				kind: 'unit-drift',
				name: 'Run',
				metric: 'distance',
				units: ['', 'km'],
				path: '2026-08-02.md',
				lineIndex: 1,
			})
		).toBe('"distance" is written in different units: no unit, km')
	})
})

describe('ignoreKindLabel', () => {
	it.each([
		['tag-drift', 'tasks'],
		['unit-drift', 'tasks'],
		['similar-tag', 'tags'],
		['similar-metric', 'goals'],
		['metric-units', 'goals'],
		['day-marks', 'days'],
	] as const)('says %s is ignored across %s', (kind, subjects) => {
		expect(ignoreKindLabel(kind)).toMatch(new RegExp(` across ${subjects}$`))
	})
})

describe('moveIssueKeyMetric', () => {
	it('keeps a dismissed result written twice dismissed when its metric is renamed', () => {
		const twice: TaskIssue = {
			kind: 'goal-results',
			name: 'Run',
			metric: 'distance',
			path: '2026-08-03.md',
			lineIndex: 2,
		}
		const moved = moveIssueKeyMetric(
			issueKey(twice),
			(metric) => metric === 'distance',
			'run distance'
		)
		expect(moved).toBe(issueKey({ ...twice, metric: 'run distance' }))
	})
})

describe('issueKey / visibleIssues', () => {
	const overlap: TaskIssue = {
		kind: 'clock-overlap',
		name: 'Deep work',
		path: '2026-08-01.md',
		lineIndex: 4,
		start: new Date(2026, 7, 1, 10, 30, 0),
	}
	const similar: TaskIssue = {
		kind: 'similar-name',
		name: 'Deep wok',
		other: 'Deep work',
	}
	const drift: TaskIssue = {
		kind: 'tag-drift',
		name: 'Deep work',
		tagSets: [['#focus'], ['#focus', '#project']],
	}

	it('keys clock issues by their start, not their line', () => {
		expect(issueKey({ ...overlap, lineIndex: 9 })).toBe(issueKey(overlap))
		expect(issueKey(overlap)).toBe(
			'["clock-overlap","Deep work","2026-08-01.md","2026-08-01T10:30:00"]'
		)
	})

	it('keys a similar pair the same from either side', () => {
		expect(issueKey(similar)).toBe(
			issueKey({ kind: 'similar-name', name: 'Deep work', other: 'Deep wok' })
		)
	})

	it('names the tasks a key refers to', () => {
		expect(issueKeyNames(issueKey(similar))).toEqual(['Deep wok', 'Deep work'])
		expect(issueKeyNames(issueKey(drift))).toEqual(['Deep work'])
		expect(issueKeyNames('not json')).toEqual([])
	})

	it('hides switched-off kinds and dismissed warnings', () => {
		const shown = visibleIssues([overlap, similar, drift], {
			ignoredIssueKinds: ['tag-drift'],
			dismissedIssues: [issueKey(similar)],
		})
		expect(shown).toEqual([overlap])
	})
})

describe('explainOutsideDay', () => {
	it('spells out the clock and the boundary it falls outside of', () => {
		expect(
			plainNoticeText(
				explainOutsideDay({
					kind: 'outside-day',
					name: 'Night feed',
					path: 'Journal/2026-08-01.md',
					lineIndex: 5,
					start: new Date(2026, 7, 1, 3, 0, 0),
					end: new Date(2026, 7, 1, 3, 20, 0),
					boundary: new Date(2026, 7, 1, 7, 0, 0),
					side: 'before-start',
				})
			)
		).toBe(
			'⚠️ "Night feed" clocked 2026-08-01 03:00–03:20 starts before the start of day recorded in 2026-08-01, 2026-08-01 07:00. Either the clock belongs to another note, or the start of day is wrong.'
		)
		expect(
			plainNoticeText(
				explainOutsideDay({
					kind: 'outside-day',
					name: 'Deep work',
					path: '2026-08-01.md',
					lineIndex: 6,
					start: new Date(2026, 7, 2, 1, 30, 0),
					end: null,
					boundary: new Date(2026, 7, 2, 1, 0, 0),
					side: 'after-end',
				})
			)
		).toBe(
			'⚠️ "Deep work" clocked 2026-08-02 01:30, still running starts after the end of day recorded in 2026-08-01, 2026-08-02 01:00. Either the clock belongs to another note, or the end of day is wrong.'
		)
	})
})
