import { describe, expect, it } from 'vitest'
import { parseTasks } from 'core/model/parser'
import {
	createEntryFromQuery,
	entryLabel,
	pickerLabel,
	resurfacedEntry,
	selectionAfter,
	sortForPicker,
	suggestionChoice,
	suggestionMeta,
	suggestionTags,
	taskQueryMatch,
	taskSuggestions,
	type TaskSuggestion,
	type VaultRows,
	withoutNoteTasks,
	groupBreaks,
} from './taskPicker'
import type { VaultTaskInfo } from 'core/index/vaultTaskIndex'

const NOTE_DAY = new Date(2026, 7, 16)

const tasks = parseTasks(
	[
		'- [x] Done early #routine',
		'      clock: 08:00 - 08:30',
		'- [ ] Never started #project',
		'- [ ] Worked on last #chores',
		'      clock: 10:00 - 11:00',
		'- [ ] Running now',
		'      clock: 11:00 - now',
		'- [ ] Worked on first',
		'      clock: 09:00 - 09:30',
	],
	NOTE_DAY
)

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
		{ tag: '#project', icon: 'lucide-star' },
		{ tag: '#routine', icon: 'lucide-repeat' },
		{ tag: '#chores', color: 'var(--color-red)' },
	]
	const byName = (name: string) => tasks.find((t) => t.name === name)!
	const available = () => true

	it('ticks ticked tasks before looking at tags, and marks running ones not at all', () => {
		expect(pickerLabel(byName('Done early'), mappings, available)).toEqual({
			icon: { id: 'lucide-circle-check', color: 'var(--color-green)' },
			text: 'Done early',
		})
		expect(pickerLabel(byName('Running now'), mappings, available)).toEqual({
			icon: null,
			text: 'Running now',
		})
	})

	it('shows the icon of the first tag having one, or none', () => {
		expect(pickerLabel(byName('Never started'), mappings, available)).toEqual({
			icon: { id: 'lucide-star' },
			text: 'Never started',
		})
		expect(
			pickerLabel(byName('Worked on last'), mappings, available).icon
		).toBeNull()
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
			prepareMatch: containing,
			otherLimit: options.otherLimit ?? 10,
			offersCreate: options.offersCreate ?? true,
		}).map(rowText)
	const rowText = (row: TaskSuggestion<{ score: number }>) =>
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

	describe('by tag', () => {
		const sport = {
			visible: [
				info('Sport drills'),
				// Tagged on an older line only: every line's tags count.
				{ ...info('Gym'), lineTags: ['#sport'] },
				info('Running', ['#health', '#sport']),
			],
			hidden: [],
		}
		const tagsOf = (query: string) =>
			taskSuggestions({
				query,
				tasks,
				noteNames,
				vault: sport,
				prepareMatch: containing,
				otherLimit: 10,
				offersCreate: true,
			}).map(suggestionTags)

		it('lists the tasks a word begins a tag of, below those it names', () => {
			expect(suggest('sport', { vault: sport })).toEqual([
				'vault:Sport drills',
				'vault:Gym',
				'vault:Running',
				'create:sport',
			])
			expect(suggest('pro')).toEqual(['note:Never started', 'create:pro'])
		})

		it('shows the tags a task matched by, and none on a name match', () => {
			expect(tagsOf('sport')).toEqual([null, '#sport', '#sport', null])
		})

		it('keeps to the tagged tasks for a word typed with #', () => {
			expect(suggest('#sport', { vault: sport })).toEqual([
				'vault:Gym',
				'vault:Running',
			])
			// "run" names no task: the create row offers it, tagged #sport.
			expect(suggest('#sport run', { vault: sport })).toEqual([
				'vault:Running',
				'create:run',
			])
			expect(tagsOf('#sport run')).toEqual(['#sport', null])
		})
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

describe('taskQueryMatch', () => {
	const exact = (query: string) => (text: string) =>
		text === query ? { score: 1 } : null
	const match = (query: string, name: string, tags: string[]) =>
		taskQueryMatch(query, exact(query), name, tags)

	it('prefers the name, and falls back on every word beginning a tag', () => {
		expect(match('Gym', 'Gym', ['#gymnastics'])).toEqual({
			match: { score: 1 },
			matchedTags: [],
		})
		expect(match('gym', 'Gym', ['#gymnastics'])).toEqual({
			match: null,
			matchedTags: ['#gymnastics'],
		})
		expect(match('gym fit', 'Gym', ['#gymnastics'])).toBeNull()
	})

	it('requires every word typed with # to begin a tag', () => {
		expect(
			taskQueryMatch('#sport Gym', exact('Gym'), 'Gym', ['#sport'])
		).toEqual({ match: { score: 1 }, matchedTags: ['#sport'] })
		expect(
			taskQueryMatch('#health Gym', exact('Gym'), 'Gym', ['#sport'])
		).toBeNull()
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
	const mappings = [{ tag: '#project', icon: 'lucide-star' }]
	const available = () => true

	it("labels vault entries with their tag's icon, or none", () => {
		expect(
			entryLabel(
				{ kind: 'vault', info: info('Plan', ['#project']) },
				mappings,
				available
			)
		).toEqual({ icon: { id: 'lucide-star' }, text: 'Plan' })
		expect(
			entryLabel({ kind: 'vault', info: info('Plan') }, mappings, available)
		).toEqual({ icon: null, text: 'Plan' })
	})

	it('delegates note entries to pickerLabel', () => {
		const task = tasks.find((t) => t.name === 'Done early')!
		expect(
			entryLabel({ kind: 'note', task }, mappings, available).icon?.id
		).toBe('lucide-circle-check')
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
		matchedTags: [],
	}))
	const loading: TaskSuggestion<unknown> = { kind: 'loading' }
	const deepWork: TaskSuggestion<unknown> = {
		kind: 'vault',
		info: info('Deep work'),
		match: null,
		matchedTags: [],
	}

	it('follows the highlighted task to its new place', () => {
		expect(selectionAfter([...rows, loading], 1, [deepWork, ...rows])).toBe(2)
	})

	it('gives null once the highlighted row is gone', () => {
		expect(selectionAfter([...rows, loading], rows.length, rows)).toBe(null)
	})
})

describe('suggestionMeta', () => {
	const found = { match: null, matchedTags: [] }
	const running = tasks.find((task) => task.name === 'Running now')!
	const usualTimes = (name: string) =>
		name === 'Never tracked' ? null : 'usually 45m'

	it('puts the usual time before what the row says already, when asked for', () => {
		const row = { kind: 'note' as const, task: running, ...found }
		expect(suggestionMeta(row)).toBe('running')
		expect(suggestionMeta(row, usualTimes)).toBe('usually 45m · running')
	})

	it('says nothing of a time unknown', () => {
		const task = { ...tasks[1]!, name: 'Never tracked' }
		expect(suggestionMeta({ kind: 'note', task, ...found }, usualTimes)).toBe(
			null
		)
	})
})

describe('suggestionChoice', () => {
	it("gives another note's task the tags and goals of its latest occurrence", () => {
		const [latest] = parseTasks(['- [ ] Run #sport', '  goal: 1h'], NOTE_DAY)
		const choice = suggestionChoice({
			kind: 'vault',
			info: { ...info('Run', latest!.tags), goals: latest!.goals },
			match: null,
			matchedTags: [],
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
