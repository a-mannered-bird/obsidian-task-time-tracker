import { describe, expect, it } from 'vitest'
import { fakeVault } from 'test/fakeVault'
import { VaultTaskIndex } from './vaultTaskIndex'

const NOTES: Record<string, string> = {
	'Journal/2026-08-01.md': [
		'- [ ] Deep work #project',
		'      clock: 09:00 - 10:00',
		'- [ ] Email',
		'      clock: 10:00 - 10:30',
	].join('\n'),
	'Journal/2026-08-02.md': [
		'- [ ] Deep work #focus',
		'      goal: 4h',
		'      clock: 09:00 - 09:45',
		'- [ ] Workout #routine',
		'      goal: push-ups 30/50',
	].join('\n'),
	'Journal/2026-08-03.md': [
		'- [ ] Deep work #focus',
		'      goal: 3h',
		'- [ ] Deep work #dup',
		'      goal: 5h',
		'      clock: 09:00 - 09:10',
		'- [ ] Workout #routine',
	].join('\n'),
}

async function makeBuiltIndex(notes: Record<string, string>) {
	const fake = fakeVault(notes)
	const index = new VaultTaskIndex(fake.source)
	await index.ensureBuilt()
	return { ...fake, index }
}

describe('VaultTaskIndex.snapshot', () => {
	it('aggregates note count, minutes, last-used date, tags and goals', async () => {
		const { index } = await makeBuiltIndex(NOTES)
		const byName = new Map(index.snapshot().map((info) => [info.name, info]))

		const deepWork = byName.get('Deep work')!
		// Two lines in the same note count as one note.
		expect(deepWork.noteCount).toBe(3)
		expect(deepWork.totalMinutes).toBe(60 + 45 + 10)
		expect(deepWork.lastUsed).toEqual(new Date('2026-08-03T00:00:00'))
		// Tags and goals come from the first matching line of the most
		// recent note, even when it has no goal any more.
		expect(deepWork.tags).toEqual(['#focus'])
		expect(deepWork.lineTags).toEqual(['#dup', '#focus', '#project'])
		expect(deepWork.goalLabels).toEqual(['time'])
		// A goal on an older line still counts: push-ups is only on the 2nd.
		expect(byName.get('Workout')?.goalLabels).toEqual(['push-ups'])
		expect(deepWork.goals).toMatchObject([{ kind: 'time', minutes: 180 }])

		expect(byName.get('Workout')).toMatchObject({
			noteCount: 2,
			totalMinutes: 0,
			tags: ['#routine'],
			goals: [],
		})
	})

	it('orders by note count, then last used, then name', async () => {
		const { index } = await makeBuiltIndex({
			'Journal/2026-08-01.md': [
				'- [ ] Most used',
				'- [ ] Recent pair',
				'- [ ] Stale pair',
			].join('\n'),
			'Journal/2026-08-02.md': ['- [ ] Most used', '- [ ] Stale pair'].join(
				'\n'
			),
			'Journal/2026-08-03.md': [
				'- [ ] Most used',
				'- [ ] Recent pair',
				'- [ ] Zeta',
				'- [ ] Alpha',
			].join('\n'),
		})
		expect(index.snapshot().map((info) => info.name)).toEqual([
			'Most used',
			'Recent pair',
			'Stale pair',
			'Alpha',
			'Zeta',
		])
	})

	it('counts a running clock up to now', async () => {
		const { index } = await makeBuiltIndex({
			'Journal/2026-08-01.md': [
				'- [ ] Running',
				'      clock: 09:00 - now',
			].join('\n'),
		})
		const [info] = index.snapshot(new Date('2026-08-01T09:30:00'))
		expect(info?.totalMinutes).toBe(30)
	})
})

describe('VaultTaskIndex change handling', () => {
	it('updates aggregates when a note changes', async () => {
		const { index, setNote } = await makeBuiltIndex(NOTES)
		setNote('Journal/2026-08-03.md', '- [ ] Email #late')

		const byName = new Map(index.snapshot().map((info) => [info.name, info]))
		expect(byName.get('Deep work')?.noteCount).toBe(2)
		expect(byName.get('Deep work')?.tags).toEqual(['#focus'])
		expect(byName.get('Email')).toMatchObject({
			noteCount: 2,
			tags: ['#late'],
		})
	})

	it('forgets tasks whose only note is dropped', async () => {
		const { index, dropNote } = await makeBuiltIndex(NOTES)
		dropNote('Journal/2026-08-01.md')
		const names = index.snapshot().map((info) => info.name)
		expect(names).not.toContain('Email')
	})

	it('rescans on next use after a bulk invalidation', async () => {
		const built = await makeBuiltIndex(NOTES)
		built.setNote('Journal/2026-08-04.md', '- [ ] New task')
		built.invalidate()
		expect(built.index.isReady).toBe(false)

		await built.index.ensureBuilt()
		const names = built.index.snapshot().map((info) => info.name)
		expect(names).toContain('New task')
		expect(names).toContain('Deep work')
	})
})

describe('VaultTaskIndex.ensureBuilt', () => {
	it('scans each file once across concurrent and repeated calls', async () => {
		const fake = fakeVault(NOTES)
		const index = new VaultTaskIndex(fake.source)
		await Promise.all([index.ensureBuilt(), index.ensureBuilt()])
		await index.ensureBuilt()
		expect(fake.getLoadCount()).toBe(3)
		expect(index.isReady).toBe(true)
	})

	it('tells the progress of a scan already under way', async () => {
		const index = new VaultTaskIndex(fakeVault(NOTES).source)
		const steps: [number, number][] = []
		const scan = index.ensureBuilt()
		await index.ensureBuilt((done, total) => steps.push([done, total]))
		await scan
		expect(steps).toEqual([
			[1, 3],
			[2, 3],
			[3, 3],
		])
	})
})

describe('VaultTaskIndex.allTags', () => {
	it('lists every tag once, sorted', async () => {
		const { index } = await makeBuiltIndex(NOTES)
		expect(index.allTags()).toEqual(['#dup', '#focus', '#project', '#routine'])
	})
})

describe('VaultTaskIndex.occurrences', () => {
	it('carries the note start and end of day', async () => {
		const { index } = await makeBuiltIndex({
			'Journal/2026-08-01.md': [
				'---',
				'day_start: 2026-08-01T07:00:00',
				'---',
				'- [ ] Deep work',
			].join('\n'),
		})
		expect(index.occurrences('Deep work')[0]).toMatchObject({
			dayStart: new Date(2026, 7, 1, 7, 0, 0),
			dayEnd: null,
		})
	})

	it('lists every line of the name, oldest note first', async () => {
		const { index } = await makeBuiltIndex(NOTES)
		const occurrences = index.occurrences('Deep work')
		expect(
			occurrences.map(({ path, task }) => [path, task.tags.join(',')])
		).toEqual([
			['Journal/2026-08-01.md', '#project'],
			['Journal/2026-08-02.md', '#focus'],
			['Journal/2026-08-03.md', '#focus'],
			['Journal/2026-08-03.md', '#dup'],
		])
	})
})

describe('VaultTaskIndex goals', () => {
	const notes = {
		'Journal/2026-08-01.md': ['- [ ] Run', '      goal: distance 5/10 km'].join(
			'\n'
		),
		'Journal/2026-08-02.md': [
			'- [ ] Run',
			'      goal: distance 3/6 mi',
			'      goal: 1h',
		].join('\n'),
		'Journal/2026-08-03.md': ['- [ ] Run', '- [ ] Anki'].join('\n'),
	}

	it("lists a task's days with goals before a day, skipping lines without", async () => {
		const { index } = await makeBuiltIndex(notes)
		const days = index
			.goalDays('Run', new Date(2026, 7, 4))
			.sort((a, b) => a.date.valueOf() - b.date.valueOf())
		expect(days.map((day) => day.date)).toEqual([
			new Date('2026-08-01T00:00:00'),
			new Date('2026-08-02T00:00:00'),
		])
		expect(days[1]?.goals).toMatchObject([
			{ metric: 'distance', unit: 'mi' },
			{ kind: 'time', minutes: 60 },
		])
		expect(index.goalDays('Run', new Date(2026, 7, 2))).toHaveLength(1)
		expect(index.goalDays('Anki', new Date(2026, 7, 4))).toEqual([])
	})

	it('lists the metrics with their latest unit', async () => {
		const { index } = await makeBuiltIndex(notes)
		expect(index.metrics()).toEqual([
			{ metric: 'distance', unit: 'mi', check: null },
		])
	})

	it('lists a yes/no metric with the target of its latest line', async () => {
		const { index } = await makeBuiltIndex({
			'Journal/2026-08-01.md': '- [ ] Evening\n      goal: snacks /yes',
			'Journal/2026-08-02.md': '- [ ] Evening\n      goal: snacks yes/no',
		})
		expect(index.metrics()).toEqual([
			{ metric: 'snacks', unit: '', check: { target: false } },
		])
	})
})

describe('VaultTaskIndex tag goals', () => {
	it('lists the days with tag goals before a day, and the tags by recency', async () => {
		const { index } = await makeBuiltIndex({
			'Journal/2026-08-01.md': [
				'---',
				'tag_goals:',
				'  - "#work 6h"',
				'---',
				'- [ ] Write #work #focus',
			].join('\n'),
			'Journal/2026-08-02.md': '- [ ] Guitar #leisure',
			'Journal/2026-08-03.md': [
				'---',
				'tag_goals:',
				'  - "#leisure <2h"',
				'---',
				'- [ ] Write #work',
			].join('\n'),
		})
		expect(index.tagGoalDays(new Date(2026, 7, 3))).toEqual([
			{
				date: new Date('2026-08-01T00:00:00'),
				goals: [{ tag: '#work', minutes: 360, atMost: false, period: 'day' }],
			},
		])
		expect(index.tagGoalDays(new Date(2026, 7, 4))).toHaveLength(2)
		expect(index.tagsByRecency()).toEqual(['#work', '#leisure', '#focus'])
	})
})
