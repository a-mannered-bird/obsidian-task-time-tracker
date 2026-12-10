import { describe, expect, it } from 'vitest'
import type { CoreDailyNotes } from './coreDailyNotes'
import { plainNoticeText } from 'core/model/noticeText'
import {
	choiceMessage,
	DEFAULT_TRACKING_NOTES,
	describeMovePreview,
	describeMoveResult,
	describeTrackingNotesPick,
	locationsWithNotes,
	oldLocationLine,
	planNoteMoves,
	readOldTrackingNotes,
	readTrackingNotes,
	resolveNoteSource,
	switchWarning,
	trackingNotesError,
	unavailableStatsText,
} from './noteLocation'

const journal = { folder: 'Journal', format: 'YYYY-MM-DD', template: '' }
const dailyOn: CoreDailyNotes = { enabled: true, config: journal }
const dailyOff: CoreDailyNotes = { enabled: false }
const tracking = {
	folder: 'Time tracking',
	format: 'YYYY-MM-DD',
	template: 'Templates/Tracking',
}
const day = new Date(2026, 10, 30)

describe('resolveNoteSource', () => {
	/** A vault holding that many notes of each kind. */
	const vault =
		(notes: { daily: number; tracking: number }) =>
		(config: { folder: string }, upTo: number) =>
			Math.min(
				upTo,
				config.folder === journal.folder ? notes.daily : notes.tracking
			)
	// A chosen location never scans the vault for notes.
	const notAsked = () => {
		throw new Error('looked for notes')
	}
	const silentTracking = {
		status: 'ready',
		location: 'tracker',
		chosen: false,
		config: tracking,
	}

	it('uses the daily notes once chosen, while the core plugin is on', () => {
		expect(resolveNoteSource('daily', dailyOn, tracking, notAsked)).toEqual({
			status: 'ready',
			location: 'daily',
			chosen: true,
			config: journal,
		})
	})

	it('blocks the daily notes choice while the core plugin is off', () => {
		expect(resolveNoteSource('daily', dailyOff, tracking, notAsked)).toEqual({
			status: 'blocked',
		})
	})

	it('keeps the tracking notes once chosen, even with daily notes on', () => {
		expect(resolveNoteSource('tracker', dailyOn, tracking, notAsked)).toEqual({
			status: 'ready',
			location: 'tracker',
			chosen: true,
			config: tracking,
		})
	})

	it('asks when nothing is chosen and a note matches the daily notes settings', () => {
		expect(
			resolveNoteSource(
				null,
				dailyOn,
				tracking,
				vault({ daily: 1, tracking: 1 })
			)
		).toEqual({ status: 'unchosen' })
	})

	it('keeps to the tracking notes, without asking, once two of them exist', () => {
		expect(
			resolveNoteSource(
				null,
				dailyOn,
				tracking,
				vault({ daily: 5, tracking: 2 })
			)
		).toEqual(silentTracking)
	})

	it('falls to the tracking notes when the core plugin is on but no daily note exists', () => {
		// Obsidian turns Daily notes on in every new vault.
		expect(
			resolveNoteSource(
				null,
				dailyOn,
				tracking,
				vault({ daily: 0, tracking: 0 })
			)
		).toEqual(silentTracking)
	})

	it('falls to the tracking notes, not yet saved, with the core plugin off', () => {
		expect(
			resolveNoteSource(
				null,
				dailyOff,
				tracking,
				vault({ daily: 5, tracking: 0 })
			)
		).toEqual(silentTracking)
	})
})

describe('readTrackingNotes', () => {
	it('keeps the saved fields and fills the missing ones', () => {
		expect(readTrackingNotes({ folder: 'Logs', format: 42 })).toEqual({
			folder: 'Logs',
			format: DEFAULT_TRACKING_NOTES.format,
			template: DEFAULT_TRACKING_NOTES.template,
		})
	})

	it('falls back to the defaults when nothing was saved', () => {
		expect(readTrackingNotes(undefined)).toEqual(DEFAULT_TRACKING_NOTES)
	})
})

describe('readOldTrackingNotes', () => {
	it('drops what is not a location', () => {
		expect(readOldTrackingNotes([tracking, null, 'Logs'])).toEqual([tracking])
	})

	it('is empty when nothing was saved', () => {
		expect(readOldTrackingNotes(undefined)).toEqual([])
	})
})

describe('trackingNotesError', () => {
	it('accepts a folder of their own next to the daily notes', () => {
		expect(trackingNotesError(tracking, dailyOn, day)).toBeNull()
	})

	it('accepts daily notes in the root with tracking notes in a folder', () => {
		const rootDaily: CoreDailyNotes = {
			enabled: true,
			config: { folder: '', format: 'YYYY-MM-DD', template: '' },
		}
		expect(trackingNotesError(tracking, rootDaily, day)).toBeNull()
	})

	it('refuses the vault root', () => {
		expect(
			trackingNotesError({ ...tracking, folder: ' / ' }, dailyOff, day)
		).toBe('Choose a folder: tracking notes cannot go in the vault root.')
	})

	it('refuses an empty date format', () => {
		expect(trackingNotesError({ ...tracking, format: '' }, dailyOff, day)).toBe(
			'Enter a date format.'
		)
	})

	it('refuses the daily notes own folder and format', () => {
		expect(
			trackingNotesError({ ...tracking, folder: '/Journal/' }, dailyOn, day)
		).toBe('These are your daily notes: choose another folder or date format.')
	})

	it('refuses a folder whose notes the daily notes format would claim', () => {
		// Daily notes `Journal/YYYY/MM-DD` read `Journal/2026/11-30.md` as theirs.
		const nested: CoreDailyNotes = {
			enabled: true,
			config: { folder: 'Journal', format: 'YYYY/MM-DD', template: '' },
		}
		expect(
			trackingNotesError(
				{ ...tracking, folder: 'Journal/2026', format: 'MM-DD' },
				nested,
				day
			)
		).toBe('These are your daily notes: choose another folder or date format.')
	})

	it('does not compare with the daily notes while the core plugin is off', () => {
		expect(
			trackingNotesError({ ...tracking, folder: 'Journal' }, dailyOff, day)
		).toBeNull()
	})
})

describe('planNoteMoves', () => {
	const from = { folder: 'Time tracking', format: 'YYYY-MM-DD', template: '' }
	const to = { folder: 'Tracking', format: 'YYYY/MM-DD', template: '' }

	it('renames each tracking note to the new folder and format', () => {
		expect(
			planNoteMoves(
				['Time tracking/2026-11-29.md', 'Time tracking/2026-11-30.md'],
				[from],
				to,
				() => false
			)
		).toEqual({
			moves: [
				{ from: 'Time tracking/2026-11-29.md', to: 'Tracking/2026/11-29.md' },
				{ from: 'Time tracking/2026-11-30.md', to: 'Tracking/2026/11-30.md' },
			],
			conflicts: [],
		})
	})

	it('leaves out files that are not tracking notes of the old location', () => {
		expect(
			planNoteMoves(
				['Time tracking/Ideas.md', 'Journal/2026-11-30.md'],
				[from],
				to,
				() => false
			)
		).toEqual({ moves: [], conflicts: [] })
	})

	it('reports a taken target instead of overwriting it', () => {
		expect(
			planNoteMoves(
				['Time tracking/2026-11-29.md', 'Time tracking/2026-11-30.md'],
				[from],
				to,
				(path) => path === 'Tracking/2026/11-30.md'
			)
		).toEqual({
			moves: [
				{ from: 'Time tracking/2026-11-29.md', to: 'Tracking/2026/11-29.md' },
			],
			conflicts: [
				{ from: 'Time tracking/2026-11-30.md', to: 'Tracking/2026/11-30.md' },
			],
		})
	})

	it('reports notes a coarser format would put on the same path', () => {
		const monthly = { folder: 'Tracking', format: 'YYYY-MM', template: '' }
		expect(
			planNoteMoves(
				['Time tracking/2026-11-29.md', 'Time tracking/2026-11-30.md'],
				[from],
				monthly,
				() => false
			)
		).toEqual({
			moves: [
				{ from: 'Time tracking/2026-11-29.md', to: 'Tracking/2026-11.md' },
			],
			conflicts: [
				{ from: 'Time tracking/2026-11-30.md', to: 'Tracking/2026-11.md' },
			],
		})
	})

	it('gathers the notes left in several old locations', () => {
		const between = { folder: 'Logs', format: 'YYYY-MM-DD', template: '' }
		expect(
			planNoteMoves(
				['Time tracking/2026-11-29.md', 'Logs/2026-11-30.md'],
				[from, between],
				to,
				() => false
			)
		).toEqual({
			moves: [
				{ from: 'Time tracking/2026-11-29.md', to: 'Tracking/2026/11-29.md' },
				{ from: 'Logs/2026-11-30.md', to: 'Tracking/2026/11-30.md' },
			],
			conflicts: [],
		})
	})
})

describe('locationsWithNotes', () => {
	const at = (folder: string) => ({ ...tracking, folder })

	it('keeps the old locations that still hold notes', () => {
		expect(
			locationsWithNotes(
				['Time tracking/2026-11-29.md', 'Logs/Ideas.md'],
				[at('Time tracking'), at('Logs')],
				at('Tracking')
			)
		).toEqual([at('Time tracking')])
	})

	it('drops a location that is the current one again', () => {
		expect(
			locationsWithNotes(
				['Time tracking/2026-11-29.md'],
				[at('Time tracking'), at('Logs')],
				at('Time tracking')
			)
		).toEqual([])
	})
})

describe('location texts', () => {
	it('names the tracking notes folder as a plain name in the choice', () => {
		expect(choiceMessage({ ...tracking, folder: '/Logs/Time/' })).toContain(
			'"Logs/Time" folder'
		)
	})

	it('says where the first tracking note went and how to change it', () => {
		expect(
			plainNoticeText(describeTrackingNotesPick('Time tracking/2026-11-30.md'))
		).toBe(
			'📁 Your tracking is saved in Time tracking/2026-11-30.md. You can change where tracking notes go in the plugin settings.'
		)
	})

	it('warns about the notes the switch leaves behind', () => {
		expect(switchWarning('daily')).toContain('stays in your daily notes')
		expect(switchWarning('tracker')).toContain('stays in your tracking notes')
	})

	it('tells a stats block why it has nothing to show', () => {
		expect(unavailableStatsText('blocked')).toContain('core plugin is off')
		expect(unavailableStatsText('unchosen')).toContain(
			'Choose where your tracking goes'
		)
	})
})

describe('describeMovePreview', () => {
	const move = (day: number) => ({
		from: `Time tracking/2026-11-${day}.md`,
		to: `Tracking/2026-11-${day}.md`,
	})

	it('lists the first renames and counts the rest', () => {
		const preview = describeMovePreview({
			moves: [20, 21, 22, 23, 24, 25, 26].map(move),
			conflicts: [],
		})
		expect(preview.items).toEqual([
			'Time tracking/2026-11-20.md → Tracking/2026-11-20.md',
			'Time tracking/2026-11-21.md → Tracking/2026-11-21.md',
			'Time tracking/2026-11-22.md → Tracking/2026-11-22.md',
			'Time tracking/2026-11-23.md → Tracking/2026-11-23.md',
			'Time tracking/2026-11-24.md → Tracking/2026-11-24.md',
			'…and 2 more',
		])
		expect(preview.warning).toBeNull()
	})

	it('warns about every note that stays in place', () => {
		const preview = describeMovePreview({
			moves: [move(20)],
			conflicts: [move(21)],
		})
		expect(preview.warning).toEqual({
			message:
				'1 tracking note will stay where it is: a note already exists at the new path.',
			items: ['Time tracking/2026-11-21.md → Tracking/2026-11-21.md'],
		})
	})
})

describe('move texts', () => {
	it('counts the notes at the old location', () => {
		expect(oldLocationLine(1)).toBe(
			'1 tracking note uses the old location: stats and task suggestions leave it out until moved.'
		)
		expect(oldLocationLine(12)).toBe(
			'12 tracking notes use the old location: stats and task suggestions leave them out until moved.'
		)
	})

	it('names the notes left in place after the move', () => {
		expect(plainNoticeText(describeMoveResult(3, []))).toBe(
			'⤴️ Moved 3 tracking notes.'
		)
		expect(
			plainNoticeText(describeMoveResult(1, ['Time tracking/2026-11-21.md']))
		).toBe(
			'⤴️ Moved 1 tracking note. Left in place: Time tracking/2026-11-21.md.'
		)
	})
})
