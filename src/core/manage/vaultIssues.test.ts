import { describe, expect, it } from 'vitest'
import { fakeVault } from 'test/fakeVault'
import { VaultTaskIndex } from 'core/index/vaultTaskIndex'
import type { DayIssue } from 'core/index/issues'
import {
	clockIssues,
	describeDayIssue,
	describeDayIssues,
	describeVaultIssues,
	issueLines,
	managerTitle,
	NO_VAULT_ISSUES,
	taskIssuesInNote,
	vaultIssues,
} from './vaultIssues'

const now = new Date(2026, 7, 5, 12, 0, 0)

const NOTHING_SET = {
	ignoredIssueKinds: [],
	dismissedIssues: [],
	tagMappings: [],
	metricSettings: {},
}

type Settings = Parameters<typeof vaultIssues>[1]

async function issuesOf(
	notes: Record<string, string>,
	settings: Partial<Settings> = {}
) {
	const index = new VaultTaskIndex(fakeVault(notes).source)
	await index.ensureBuilt()
	return vaultIssues(index, { ...NOTHING_SET, ...settings }, now)
}

const kinds = (issues: { kind: string }[]) => issues.map((issue) => issue.kind)

const MESSY = {
	'2026-08-03.md': `- [ ] Running #sport
      [goal::distance 3/5 km]
- [ ] Reading #home`,
	'2026-08-04.md': `- [ ] Running #sport
      [goal::distance 3/5 mi]
- [ ] Reading #homes`,
}

describe('vaultIssues', () => {
	it('gathers the issues of tasks, tags and goals', async () => {
		const issues = await issuesOf(MESSY)

		expect([...issues.tasks.keys()].sort()).toEqual(['Reading', 'Running'])
		expect([...issues.tags.keys()].sort()).toEqual(['#home', '#homes'])
		expect([...issues.metrics.keys()]).toEqual(['distance'])
	})

	it('leaves out the kinds switched off', async () => {
		const issues = await issuesOf(MESSY, {
			ignoredIssueKinds: ['similar-tag', 'metric-units', 'unit-drift'],
		})

		expect([...issues.tasks.keys()]).toEqual(['Reading'])
		expect(issues.tags.size).toBe(0)
		expect(issues.metrics.size).toBe(0)
	})

	it('gathers the days without a start or end, unless switched off', async () => {
		const notes = {
			'2026-08-03.md': `- [ ] Email
      [clock::2026-08-03T09:00:00--2026-08-03T10:00:00]`,
		}

		expect((await issuesOf(notes)).days).toEqual([
			{
				kind: 'day-marks',
				path: '2026-08-03.md',
				date: new Date(2026, 7, 3),
				missing: ['start', 'end'],
			},
		])
		expect(
			(await issuesOf(notes, { ignoredIssueKinds: ['day-marks'] })).days
		).toEqual([])
	})

	it('compares the tags only the settings know', async () => {
		const issues = await issuesOf(
			{ '2026-08-04.md': '- [ ] Reading #home' },
			{ tagMappings: [{ tag: '#Home', icon: 'lucide-house' }] }
		)

		expect([...issues.tags.keys()].sort()).toEqual(['#Home', '#home'])
	})
})

describe('describeVaultIssues', () => {
	it('counts the tasks, tags and goals with issues, not the issues', async () => {
		expect(describeVaultIssues(await issuesOf(MESSY))).toBe(
			'2 tasks, 2 tags, 1 goal with issues'
		)
	})

	it('says nothing when all is well', () => {
		expect(describeVaultIssues(NO_VAULT_ISSUES)).toBeNull()
	})

	it('counts the days too', () => {
		expect(
			describeVaultIssues({
				...NO_VAULT_ISSUES,
				days: [dayIssue(3, ['end']), dayIssue(2, ['end'])],
			})
		).toBe('2 days with issues')
	})
})

function dayIssue(day: number, missing: DayIssue['missing']): DayIssue {
	return {
		kind: 'day-marks',
		path: `2026-08-0${day}.md`,
		date: new Date(2026, 7, day),
		missing,
	}
}

describe('describeDayIssues', () => {
	it('names only what all the days lack', () => {
		expect(
			describeDayIssues([dayIssue(3, ['end']), dayIssue(2, ['end'])])
		).toBe('Issues: 2 days without an end of day')
		expect(describeDayIssues([dayIssue(3, ['start'])])).toBe(
			'Issues: 1 day without a start of day'
		)
		expect(
			describeDayIssues([dayIssue(3, ['end']), dayIssue(2, ['start'])])
		).toBe('Issues: 2 days without a start or end of day')
		expect(describeDayIssues([])).toBeNull()
	})

	it("names each day's own lack", () => {
		expect(
			describeDayIssue(dayIssue(3, ['start', 'end']), 'Monday, August 3')
		).toBe('Monday, August 3: no start or end of day')
		expect(describeDayIssue(dayIssue(3, ['end']), 'Monday, August 3')).toBe(
			'Monday, August 3: no end of day'
		)
	})
})

describe('managerTitle', () => {
	it('adds the number of rows with issues, if any', async () => {
		const issues = await issuesOf(MESSY)

		expect(managerTitle('Manage tags', issues.tags)).toBe(
			'Manage tags · 2 with issues'
		)
		expect(managerTitle('Manage tags', new Map())).toBe('Manage tags')
	})
})

describe('taskIssuesInNote', () => {
	it('keeps the issues of the note and those of the task itself', async () => {
		const { tasks } = await issuesOf({
			'2026-08-03.md': `- [ ] Email #work
      [clock::2026-08-03T09:00:00--2026-08-03T10:00:00]
      [clock::2026-08-03T09:30:00--2026-08-03T10:30:00]`,
			'2026-08-04.md': '- [ ] Email #admin',
		})

		expect(kinds(taskIssuesInNote(tasks, 'Email', '2026-08-03.md'))).toEqual([
			'tag-drift',
			'clock-overlap',
		])
		expect(kinds(taskIssuesInNote(tasks, 'Email', '2026-08-04.md'))).toEqual([
			'tag-drift',
		])
	})

	it('leaves the units of a goal to its card', async () => {
		const { tasks } = await issuesOf(MESSY)

		expect(kinds(tasks.get('Running') ?? [])).toEqual(['unit-drift'])
		expect(taskIssuesInNote(tasks, 'Running', '2026-08-04.md')).toEqual([])
	})
})

describe('clockIssues', () => {
	it('finds the issues of one clock', async () => {
		const path = '2026-08-03.md'
		const { tasks } = await issuesOf({
			[path]: `- [ ] Email
      [clock::2026-08-03T09:00:00--2026-08-03T10:00:00]
      [clock::2026-08-03T09:30:00--2026-08-03T10:30:00]`,
			'2026-08-04.md': '- [ ] Email #admin',
		})
		const clockAt = (hours: number, minutes: number) => ({
			taskName: 'Email',
			start: new Date(2026, 7, 3, hours, minutes),
		})

		expect(kinds(clockIssues(tasks, clockAt(9, 30), path))).toEqual([
			'clock-overlap',
		])
		expect(clockIssues(tasks, clockAt(9, 0), path)).toEqual([])
	})

	it('finds a clock ending before it starts, on its row too', async () => {
		const path = '2026-08-03.md'
		const { tasks } = await issuesOf({
			[path]: `- [ ] Email
      [clock::2026-08-03T10:31:32--2026-08-03T10:27:22]`,
		})
		const clock = {
			taskName: 'Email',
			start: new Date(2026, 7, 3, 10, 31, 32),
		}

		expect(kinds(clockIssues(tasks, clock, path))).toEqual(['reversed-clock'])
		expect(kinds(taskIssuesInNote(tasks, 'Email', path))).toEqual([
			'reversed-clock',
		])
	})
})

describe('issueLines', () => {
	it('says the same thing once', async () => {
		const { tasks } = await issuesOf({
			'2026-08-03.md': `- [ ] Email
      [clock::2026-08-03T09:00:00--2026-08-03T10:00:00]
      [clock::2026-08-03T09:20:00--2026-08-03T10:10:00]
      [clock::2026-08-03T09:30:00--2026-08-03T10:30:00]`,
		})

		expect(tasks.get('Email')).toHaveLength(2)
		expect(issueLines(tasks.get('Email') ?? [])).toEqual([
			'Overlapping clocks in 2026-08-03',
		])
	})
})
