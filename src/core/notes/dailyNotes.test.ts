import { describe, expect, it } from 'vitest'
import type { App, TFile } from 'obsidian'
import {
	addDays,
	createDailyNote,
	getAdjacentDailyNoteFile,
	isPastDay,
	getDailyNoteDate,
	getDailyNoteName,
	getDailyNotePath,
	renderDailyNoteTemplate,
	resolveTarget,
	carryOverCandidate,
	countNotesBefore,
} from './dailyNotes'

const date = new Date(2026, 7, 16, 13, 0, 0)
const config = { folder: 'Journal', format: 'YYYY-MM-DD', template: '' }

describe('getDailyNotePath', () => {
	it('joins folder, formatted date and extension', () => {
		expect(
			getDailyNotePath(
				{ folder: 'Journal', format: 'YYYY-MM-DD', template: '' },
				date
			)
		).toBe('Journal/2026-08-16.md')
	})

	it('supports the vault root and formats containing sub folders', () => {
		expect(
			getDailyNotePath({ folder: '', format: 'YYYY-MM-DD', template: '' }, date)
		).toBe('2026-08-16.md')
		expect(
			getDailyNotePath(
				{ folder: '/Journal/', format: 'YYYY/MM/DD', template: '' },
				date
			)
		).toBe('Journal/2026/08/16.md')
	})
})

describe('getDailyNoteName', () => {
	it('formats the date with the note format, sub folders included', () => {
		expect(
			getDailyNoteName(
				{ folder: 'Journal', format: 'YYYY/MM/DD', template: '' },
				date
			)
		).toBe('2026/08/16')
	})
})

describe('renderDailyNoteTemplate', () => {
	const now = new Date(2026, 10, 18, 9, 5)

	it("fills the title, the note's date and the current time", () => {
		const template = [
			'# {{title}}',
			'Created {{date}} at {{time}}',
			'{{ date:dddd D MMMM }} · {{time:HH[h]mm}}',
		].join('\n')
		expect(
			renderDailyNoteTemplate(
				template,
				{ folder: 'Journal', format: 'YYYY/MM/YYYY-MM-DD', template: '' },
				date,
				now
			)
		).toBe(
			[
				'# 2026-08-16',
				'Created 2026-08-16 at 09:05',
				'Sunday 16 August · 09h05',
			].join('\n')
		)
	})

	it('leaves other double-brace text alone', () => {
		expect(renderDailyNoteTemplate('{{weather}}', config, date, now)).toBe(
			'{{weather}}'
		)
	})
})

describe('countNotesBefore', () => {
	const paths = [
		'Journal/2026-12-12.md',
		'Journal/2026-12-14.md',
		'Journal/2026-12-15.md',
		'Journal/Ideas.md',
		'Elsewhere/2026-12-10.md',
	]

	it('counts the daily notes of earlier days only', () => {
		expect(countNotesBefore(config, paths, new Date(2026, 11, 14, 9), 5)).toBe(
			1
		)
		expect(countNotesBefore(config, paths, new Date(2026, 11, 16), 5)).toBe(3)
	})

	it('stops counting at upTo', () => {
		expect(countNotesBefore(config, paths, new Date(2026, 11, 16), 2)).toBe(2)
	})
})

describe('getDailyNoteDate', () => {
	it('parses the date of a note inside the folder', () => {
		expect(getDailyNoteDate(config, 'Journal/2026-08-16.md')).toEqual(
			new Date(2026, 7, 16)
		)
	})

	it('rejects notes outside the folder or not matching the format', () => {
		expect(getDailyNoteDate(config, '2026-08-16.md')).toBeNull()
		expect(getDailyNoteDate(config, 'Journal/tasks-dictionary.md')).toBeNull()
		expect(getDailyNoteDate(config, 'Journal/2026-8-16.md')).toBeNull()
		expect(getDailyNoteDate(config, 'Journal/2026-08-16.txt')).toBeNull()
	})

	it('round-trips with getDailyNotePath', () => {
		const path = getDailyNotePath(config, date)
		expect(getDailyNoteDate(config, path)).toEqual(new Date(2026, 7, 16))
	})
})

describe('addDays', () => {
	it('crosses month boundaries', () => {
		expect(addDays(new Date(2026, 7, 31), 1)).toEqual(new Date(2026, 8, 1))
		expect(addDays(new Date(2026, 8, 1), -1)).toEqual(new Date(2026, 7, 31))
	})
})

function file(path: string): TFile {
	return { path } as TFile
}

/** Only the vault and workspace calls the functions under test make. */
function appStub(activeFile: TFile | null, vaultFiles: string[]): App {
	return {
		workspace: { getActiveFile: () => activeFile },
		vault: {
			getMarkdownFiles: () => vaultFiles.map(file),
			getFileByPath: (path: string) =>
				vaultFiles.includes(path) ? file(path) : null,
		},
	} as unknown as App
}
describe('resolveTarget', () => {
	it('returns the active file when it is a daily note, even a past one', () => {
		const active = file('Journal/2026-08-10.md')
		const app = appStub(active, [
			'Journal/2026-08-10.md',
			'Journal/2026-08-16.md',
		])
		expect(resolveTarget(app, config, date)).toEqual({
			date: new Date(2026, 7, 10),
			path: 'Journal/2026-08-10.md',
			file: active,
		})
	})

	it("targets today's note when the active file is not a daily note", () => {
		const app = appStub(file('Projects/plugin.md'), [
			'Journal/2026-08-15.md',
			'Journal/2026-08-16.md',
		])
		expect(resolveTarget(app, config, date).file?.path).toBe(
			'Journal/2026-08-16.md'
		)
	})

	it("targets today's note before it exists, never an earlier one", () => {
		const app = appStub(null, ['Journal/2026-08-15.md'])
		expect(resolveTarget(app, config, date)).toEqual({
			date: new Date(2026, 7, 16),
			path: 'Journal/2026-08-16.md',
			file: null,
		})
	})

	it('targets the note carried over instead of today, unless a daily note is active', () => {
		const carried = {
			date: new Date(2026, 7, 15),
			path: 'Journal/2026-08-15.md',
			file: file('Journal/2026-08-15.md'),
		}
		const elsewhere = appStub(file('Projects/plugin.md'), [carried.path])
		expect(resolveTarget(elsewhere, config, date, carried)).toBe(carried)
		const active = file('Journal/2026-08-10.md')
		const inNote = appStub(active, ['Journal/2026-08-10.md', carried.path])
		expect(resolveTarget(inNote, config, date, carried).file).toBe(active)
	})
})

describe('carryOverCandidate', () => {
	it("offers yesterday's note while today's is not created", () => {
		const app = appStub(null, ['Journal/2026-08-15.md'])
		expect(carryOverCandidate(app, config, date)?.path).toBe(
			'Journal/2026-08-15.md'
		)
	})

	it("offers none once today's note exists, or without yesterday's", () => {
		const both = ['Journal/2026-08-15.md', 'Journal/2026-08-16.md']
		expect(carryOverCandidate(appStub(null, both), config, date)).toBeNull()
		const older = appStub(null, ['Journal/2026-08-14.md'])
		expect(carryOverCandidate(older, config, date)).toBeNull()
	})
})

describe('getAdjacentDailyNoteFile', () => {
	const app = appStub(null, [
		'Journal/2026-08-10.md',
		'Journal/2026-08-13.md',
		'Journal/2026-08-16.md',
		'Journal/tasks-dictionary.md',
	])
	const noteDate = new Date(2026, 7, 13)

	it('finds the closest note in each direction, skipping gaps', () => {
		expect(getAdjacentDailyNoteFile(app, config, noteDate, -1)?.path).toBe(
			'Journal/2026-08-10.md'
		)
		expect(getAdjacentDailyNoteFile(app, config, noteDate, 1)?.path).toBe(
			'Journal/2026-08-16.md'
		)
	})

	it('finds the closest note whatever order the vault lists them in', () => {
		const shuffled = appStub(null, [
			'Journal/2026-08-16.md',
			'Journal/2026-08-10.md',
			'Journal/2026-08-20.md',
			'Journal/2026-08-13.md',
		])
		expect(
			getAdjacentDailyNoteFile(shuffled, config, new Date(2026, 7, 14), -1)
				?.path
		).toBe('Journal/2026-08-13.md')
		expect(
			getAdjacentDailyNoteFile(shuffled, config, new Date(2026, 7, 11), 1)?.path
		).toBe('Journal/2026-08-13.md')
	})

	it('returns null at the edges', () => {
		expect(
			getAdjacentDailyNoteFile(app, config, new Date(2026, 7, 10), -1)
		).toBeNull()
		expect(
			getAdjacentDailyNoteFile(app, config, new Date(2026, 7, 16), 1)
		).toBeNull()
	})
})

describe('isPastDay', () => {
	const target = (day: number) => {
		const path = `Journal/2026-08-${day}.md`
		return { date: new Date(2026, 7, day), path, file: file(path) }
	}

	it('is past when a later note follows, even yesterday', () => {
		const app = appStub(null, [
			'Journal/2026-08-15.md',
			'Journal/2026-08-16.md',
		])
		expect(isPastDay(app, config, target(15), date)).toBe(true)
	})

	it('keeps yesterday live while it is the latest note, for work past midnight', () => {
		const app = appStub(null, ['Journal/2026-08-15.md'])
		expect(isPastDay(app, config, target(15), date)).toBe(false)
	})

	it('is past for the latest note from the day before yesterday on', () => {
		const app = appStub(null, ['Journal/2026-08-14.md'])
		expect(isPastDay(app, config, target(14), date)).toBe(true)
	})

	it('is never past for today', () => {
		const app = appStub(null, [
			'Journal/2026-08-16.md',
			'Journal/2026-08-17.md',
		])
		expect(isPastDay(app, config, target(16), date)).toBe(false)
	})
})

describe('createDailyNote', () => {
	const now = new Date(2026, 7, 16, 9, 5)

	/** A vault holding `folders` and `notes`; records what gets created. */
	function creatingApp(folders: string[], notes: Record<string, string>) {
		const created: { folders: string[]; notes: Record<string, string> } = {
			folders: [],
			notes: {},
		}
		const app = {
			vault: {
				getFolderByPath: (path: string) =>
					folders.includes(path) ? { path } : null,
				createFolder: (path: string) => {
					folders.push(path)
					created.folders.push(path)
					return Promise.resolve()
				},
				create: (path: string, content: string) => {
					created.notes[path] = content
					return Promise.resolve(file(path))
				},
				cachedRead: (note: TFile) => Promise.resolve(notes[note.path] ?? ''),
			},
			metadataCache: {
				// Resolves a link the way Obsidian does: the extension is optional.
				getFirstLinkpathDest: (link: string) => {
					const path = link.endsWith('.md') ? link : `${link}.md`
					return path in notes ? file(path) : null
				},
			},
		} as unknown as App
		return { app, created }
	}

	it('fills the template, linked without its extension', async () => {
		const { app, created } = creatingApp(['Journal'], {
			'Templates/Daily.md': '# {{title}}\nStarted {{time}}',
		})
		await createDailyNote(
			app,
			{ ...config, template: 'Templates/Daily' },
			date,
			now
		)
		expect(created.notes).toEqual({
			'Journal/2026-08-16.md': '# 2026-08-16\nStarted 09:05',
		})
	})

	it('creates an empty note when the template note is missing', async () => {
		const { app, created } = creatingApp(['Journal'], {})
		await createDailyNote(
			app,
			{ ...config, template: 'Templates/Gone' },
			date,
			now
		)
		expect(created.notes).toEqual({ 'Journal/2026-08-16.md': '' })
	})

	it('creates only the missing folders above the note', async () => {
		const { app, created } = creatingApp(['Journal'], {})
		await createDailyNote(
			app,
			{ folder: 'Journal', format: 'YYYY/MM/YYYY-MM-DD', template: '' },
			date,
			now
		)
		expect(created.folders).toEqual(['Journal/2026', 'Journal/2026/08'])
		expect(Object.keys(created.notes)).toEqual([
			'Journal/2026/08/2026-08-16.md',
		])
	})
})
