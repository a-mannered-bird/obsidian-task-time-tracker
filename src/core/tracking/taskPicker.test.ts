import { describe, expect, it } from 'vitest'
import { parseTasks } from 'core/model/parser'
import {
	createEntryFromQuery,
	entryLabel,
	pickerLabel,
	prepareWordSearch,
	resurfacedEntry,
	selectionAfter,
	sortForPicker,
	suggestionChoice,
	tagEmoji,
	taskSuggestions,
	type TaskSuggestion,
	type VaultRows,
	withoutNoteTasks,
	groupBreaks,
} from './taskPicker'
import type { VaultTaskInfo } from 'core/index/vaultTaskIndex'

const tasks = parseTasks([
	'- [x] Done early #routine',
	'      [clock::2026-08-16T08:00:00--2026-08-16T08:30:00]',
	'- [ ] Never started #project',
	'- [ ] Worked on last #chores',
	'      [clock::2026-08-16T10:00:00--2026-08-16T11:00:00]',
	'- [ ] Running now',
	'      [clock::2026-08-16T11:00:00]',
	'- [ ] Worked on first',
	'      [clock::2026-08-16T09:00:00--2026-08-16T09:30:00]',
])

describe('sortForPicker', () => {
	it('orders running, then unticked by last end, then ticked', () => {
		expect(sortForPicker(tasks).map((t) => t.name)).toEqual([
			'Running now',
			'Worked on last',
			'Worked on first',
			'Never started',
			'Done early',
		])
	})

	it('does not mutate the input', () => {
		const names = tasks.map((t) => t.name)
		sortForPicker(tasks)
		expect(tasks.map((t) => t.name)).toEqual(names)
	})
})

describe('pickerLabel', () => {
	const mappings = [
		{
			tag: '#project',
			emoji: '⭐️',
		},
		{
			tag: '#routine',
			emoji: '🔂',
		},
		{ tag: '#chores', emoji: '' },
	]
	const byName = (name: string) => tasks.find((t) => t.name === name)!

	it('marks ticked tasks before looking at tags, and running ones not at all', () => {
		expect(pickerLabel(byName('Done early'), mappings)).toBe('✅ Done early')
		expect(pickerLabel(byName('Running now'), mappings)).toBe('Running now')
	})

	it('uses the emoji of the first mapped tag, or none', () => {
		expect(pickerLabel(byName('Never started'), mappings)).toBe(
			'⭐️ Never started'
		)
		expect(pickerLabel(byName('Worked on last'), mappings)).toBe(
			'Worked on last'
		)
		expect(pickerLabel(byName('Worked on first'), mappings)).toBe(
			'Worked on first'
		)
	})
})

describe('tagEmoji', () => {
	const mappings = [
		{ tag: '#project', emoji: '⭐️' },
		{ tag: '#routine', emoji: '🔂' },
		{ tag: '#chores', emoji: '' },
	]

	it("follows the line's tag order, skipping tags without an emoji", () => {
		expect(tagEmoji(['#chores', '#routine', '#project'], mappings)).toBe('🔂')
	})

	it('gives null when no tag has an emoji', () => {
		expect(tagEmoji(['#chores', '#admin'], mappings)).toBeNull()
	})
})

const info = (name: string, tags: string[] = []): VaultTaskInfo => ({
	name,
	tags,
	lineTags: tags,
	goalLabels: [],
	goals: [],
	noteCount: 1,
	lastUsed: new Date(2026, 7, 15),
	totalMinutes: 0,
})

describe('taskSuggestions', () => {
	const vault = {
		visible: [info('Deep work'), info('Running now'), info('Deep dive')],
		hidden: [info('Old project')],
	}
	const noteNames = tasks.map((task) => task.name)
	// Case-insensitive substring, scoring shorter names higher.
	const containing = (query: string) => (text: string) =>
		text.toLowerCase().includes(query.toLowerCase())
			? { score: -text.length }
			: null
	const suggest = (
		query: string,
		options: Partial<{
			otherLimit: number
			offersCreate: boolean
			vault: VaultRows
			first: string
		}> = {}
	) =>
		taskSuggestions({
			query,
			tasks,
			first: options.first,
			noteNames,
			vault: options.vault === undefined ? vault : options.vault,
			match: containing(query),
			otherLimit: options.otherLimit ?? 10,
			offersCreate: options.offersCreate ?? true,
		}).map(rowText)
	const rowText = (row: TaskSuggestion<unknown>) =>
		row.kind === 'note'
			? `note:${row.task.name}`
			: row.kind === 'vault'
				? `vault:${row.info.name}`
				: row.kind === 'create'
					? `create:${row.name}`
					: 'loading'

	it("lists the note's tasks in picker order, then the other notes' without twins", () => {
		expect(suggest('')).toEqual([
			'note:Running now',
			'note:Worked on last',
			'note:Worked on first',
			'note:Never started',
			'note:Done early',
			'vault:Deep work',
			'vault:Deep dive',
		])
	})

	it('lists the task asked first on top until something is typed', () => {
		expect(suggest('', { first: 'Done early' }).slice(0, 3)).toEqual([
			'note:Done early',
			'note:Running now',
			'note:Worked on last',
		])
		// Typed, the matches rank by score alone.
		expect(suggest('ed', { first: 'Worked on first' }).slice(0, 2)).toEqual([
			'note:Never started',
			'note:Worked on last',
		])
	})

	it("ranks matches within each group, the note's first, then offers to create the typed task", () => {
		// The vault names (9 letters) outscore "Done early" (10) but stay
		// below it, and keep their usage order on a tie.
		expect(suggest('e')).toEqual([
			'note:Done early',
			'note:Never started',
			'note:Worked on last',
			'note:Worked on first',
			'vault:Deep work',
			'vault:Deep dive',
			'create:e',
		])
	})

	it('offers no creation for a task that exists, whatever its case, nor when not asked', () => {
		expect(suggest('deep WORK')).toEqual(['vault:Deep work'])
		expect(suggest('Deep', { offersCreate: false })).toEqual([
			'vault:Deep work',
			'vault:Deep dive',
		])
	})

	it('resurfaces a hidden task named exactly instead of creating a twin', () => {
		expect(suggest('old project')).toEqual(['vault:Old project'])
	})

	it("holds the other notes' place while the vault scans, offering no creation", () => {
		expect(suggest('', { vault: 'loading' })).toEqual([
			'note:Running now',
			'note:Worked on last',
			'note:Worked on first',
			'note:Never started',
			'note:Done early',
			'loading',
		])
		// "Deep work" may well be another note's task, not known yet.
		expect(suggest('deep work', { vault: 'loading' })).toEqual(['loading'])
	})

	it("caps the other notes' tasks", () => {
		expect(suggest('', { otherLimit: 1 })).toEqual([
			'note:Running now',
			'note:Worked on last',
			'note:Worked on first',
			'note:Never started',
			'note:Done early',
			'vault:Deep work',
		])
	})
})

describe('withoutNoteTasks', () => {
	it('drops the vault entries the note has, offered or not, visible or hidden', () => {
		const entries = withoutNoteTasks(
			{
				visible: [info('Deep work'), info('Running now')],
				hidden: [info('Old chore'), info('Emails')],
			},
			['Running now', 'Emails']
		)
		expect(entries.visible.map((entry) => entry.name)).toEqual(['Deep work'])
		expect(entries.hidden.map((entry) => entry.name)).toEqual(['Old chore'])
	})
})

describe('entryLabel', () => {
	const mappings = [
		{
			tag: '#project',
			emoji: '⭐️',
		},
	]

	it('labels vault entries with the mapped tag emoji, or none', () => {
		expect(
			entryLabel({ kind: 'vault', info: info('Plan', ['#project']) }, mappings)
		).toBe('⭐️ Plan')
		expect(entryLabel({ kind: 'vault', info: info('Plan') }, mappings)).toBe(
			'Plan'
		)
	})

	it('delegates note entries to pickerLabel', () => {
		const task = tasks.find((t) => t.name === 'Done early')!
		expect(entryLabel({ kind: 'note', task }, mappings)).toBe('✅ Done early')
	})
})

describe('createEntryFromQuery', () => {
	const existing = ['Deep work', 'Email']

	it('offers the trimmed name with the typed tags', () => {
		expect(
			createEntryFromQuery('  Write   blog post #project #writing ', existing)
		).toEqual({
			name: 'Write blog post',
			tags: ['#project', '#writing'],
		})
	})

	it('offers nothing when the name matches an existing task, whatever the casing or tags', () => {
		expect(createEntryFromQuery('Deep work', existing)).toBeNull()
		expect(createEntryFromQuery('deep WORK', existing)).toBeNull()
		expect(createEntryFromQuery('Deep work #new', existing)).toBeNull()
	})

	it('offers nothing for an empty or tags-only query', () => {
		expect(createEntryFromQuery('', existing)).toBeNull()
		expect(createEntryFromQuery('   ', existing)).toBeNull()
		expect(createEntryFromQuery('#project', existing)).toBeNull()
	})

	it('still offers a near-miss so existing tasks never block new ones', () => {
		expect(createEntryFromQuery('Deep working', existing)).toEqual({
			name: 'Deep working',
			tags: [],
		})
	})
})

describe('resurfacedEntry', () => {
	const hidden = [info('Old project', ['#archive'])]

	it('returns the hidden task named exactly, whatever the casing', () => {
		expect(resurfacedEntry('old PROJECT', hidden)).toBe(hidden[0])
		expect(resurfacedEntry('  Old   project ', hidden)).toBe(hidden[0])
	})

	it('ignores partial matches and empty queries', () => {
		expect(resurfacedEntry('Old proj', hidden)).toBeNull()
		expect(resurfacedEntry('', hidden)).toBeNull()
	})
})

describe('prepareWordSearch', () => {
	// Stand-in for the fuzzy matcher: a case-insensitive substring search
	// scoring the negated match position.
	const prepareWord = (word: string) => (text: string) => {
		const start = text.toLowerCase().indexOf(word.toLowerCase())
		if (start < 0) return null
		return {
			score: -start,
			matches: [[start, start + word.length] as [number, number]],
		}
	}

	it('matches words typed in another order than the text has them', () => {
		const search = prepareWordSearch('report weekly', prepareWord)
		expect(search('Weekly report')).toEqual({
			score: -7,
			matches: [
				[0, 6],
				[7, 13],
			],
		})
	})

	it('rejects a text missing one of the words', () => {
		const search = prepareWordSearch('weekly budget', prepareWord)
		expect(search('Weekly report')).toBeNull()
	})

	it('merges the highlights of words matching overlapping ranges', () => {
		const search = prepareWordSearch('port report repo', prepareWord)
		expect(search('Weekly report')?.matches).toEqual([[7, 13]])
	})

	it('matches every text when the query has no word', () => {
		const search = prepareWordSearch('  ', prepareWord)
		expect(search('Weekly report')).toEqual({ score: 0, matches: [] })
	})
})

describe('groupBreaks', () => {
	it('heads each group and separates the create row', () => {
		expect(groupBreaks(['note', 'note', 'vault', 'create'], 'Today')).toEqual(
			new Map([
				[0, { heading: 'Today' }],
				[2, { heading: 'Other notes' }],
				[3, { separator: true }],
			])
		)
	})

	it('leaves a lone create row without a separator', () => {
		expect(groupBreaks(['create'], 'Today')).toEqual(new Map())
	})
})

describe('selectionAfter', () => {
	const rows: TaskSuggestion<unknown>[] = tasks.map((task) => ({
		kind: 'note',
		task,
		match: null,
	}))
	const loading: TaskSuggestion<unknown> = { kind: 'loading' }
	const deepWork: TaskSuggestion<unknown> = {
		kind: 'vault',
		info: info('Deep work'),
		match: null,
	}

	it('follows the highlighted task to its new place', () => {
		expect(selectionAfter([...rows, loading], 1, [deepWork, ...rows])).toBe(2)
	})

	it('gives null once the highlighted row is gone', () => {
		expect(selectionAfter([...rows, loading], rows.length, rows)).toBe(null)
	})
})

describe('suggestionChoice', () => {
	it("gives another note's task the tags and goals of its latest occurrence", () => {
		const [latest] = parseTasks(['- [ ] Run #sport', '  [goal::1h]'])
		const choice = suggestionChoice({
			kind: 'vault',
			info: { ...info('Run', latest!.tags), goals: latest!.goals },
			match: null,
		})
		expect(choice).toMatchObject({
			name: 'Run',
			tags: ['#sport'],
			goals: [{ kind: 'time', minutes: 60 }],
		})
	})

	it('gives a new task no goal', () => {
		expect(
			suggestionChoice({ kind: 'create', name: 'Swim', tags: [] })
		).toMatchObject({ goals: [] })
	})

	it('gives nothing for the loading row', () => {
		expect(suggestionChoice({ kind: 'loading' })).toBe(null)
	})
})
