import type { CoreDailyNotes } from './coreDailyNotes'
import {
	getDailyNoteDate,
	getDailyNotePath,
	type DailyNotesConfig,
} from './dailyNotes'

/** Where tracking goes: the core plugin's daily notes or the plugin's own. */
export type NoteLocation = 'daily' | 'tracker'

export function isNoteLocation(value: unknown): value is NoteLocation {
	return value === 'daily' || value === 'tracker'
}

export const DEFAULT_TRACKING_NOTES: DailyNotesConfig = {
	folder: 'Time tracking',
	format: 'YYYY-MM-DD',
	template: '',
}

/** Tracking notes settings from data.json, defaults for what is missing. */
export function readTrackingNotes(value: unknown): DailyNotesConfig {
	if (typeof value !== 'object' || value === null) return DEFAULT_TRACKING_NOTES
	const read = (key: keyof DailyNotesConfig): string => {
		const field: unknown = Reflect.get(value, key)
		return typeof field === 'string' ? field : DEFAULT_TRACKING_NOTES[key]
	}
	return {
		folder: read('folder'),
		format: read('format'),
		template: read('template'),
	}
}

/**
 * The notes tracking reads and writes, or why there are none yet:
 * - `unchosen`: the user keeps daily notes and has not picked a location;
 * - `blocked`: daily notes were picked but the core plugin is off.
 * Without a choice and without daily notes it is the tracking notes, with
 * `chosen: false` until the first tracking note saves that pick.
 *
 * Obsidian turns the core plugin on by default in every new vault, so it
 * being on says nothing; only an existing note matching its settings shows
 * the user keeps daily notes. `hasDailyNote` is only called while no
 * location is chosen.
 */
export type NoteSource =
	| {
			status: 'ready'
			location: NoteLocation
			chosen: boolean
			config: DailyNotesConfig
	  }
	| { status: 'unchosen' }
	| { status: 'blocked' }

export function resolveNoteSource(
	location: NoteLocation | null,
	core: CoreDailyNotes,
	trackingNotes: DailyNotesConfig,
	hasDailyNote: (daily: DailyNotesConfig) => boolean
): NoteSource {
	if (location === 'daily') {
		return core.enabled
			? { status: 'ready', location, chosen: true, config: core.config }
			: { status: 'blocked' }
	}
	if (location === 'tracker') {
		return { status: 'ready', location, chosen: true, config: trackingNotes }
	}
	if (core.enabled && hasDailyNote(core.config)) return { status: 'unchosen' }
	return {
		status: 'ready',
		location: 'tracker',
		chosen: false,
		config: trackingNotes,
	}
}

/**
 * Why the tracking notes settings cannot be saved, or null. Notes claimed
 * by both the daily notes and the tracking notes would be read twice and
 * written by both, so the overlap is checked both ways on a sample day.
 */
export function trackingNotesError(
	trackingNotes: DailyNotesConfig,
	core: CoreDailyNotes,
	day: Date
): string | null {
	if (!trackingNotes.folder.replace(/\//g, '').trim())
		return 'Choose a folder: tracking notes cannot go in the vault root.'
	if (!trackingNotes.format.trim()) return 'Enter a date format.'
	if (!core.enabled) return null
	const daily = core.config
	if (
		getDailyNoteDate(daily, getDailyNotePath(trackingNotes, day)) ||
		getDailyNoteDate(trackingNotes, getDailyNotePath(daily, day))
	)
		return 'These are your daily notes: choose another folder or date format.'
	return null
}

export type NoteMove = { from: string; to: string }

/**
 * The renames that bring the tracking notes from an old folder and format
 * to new ones. A target already taken, by an existing file or an earlier
 * move, is a conflict: it is reported and never overwritten.
 */
export function planNoteMoves(
	paths: readonly string[],
	from: DailyNotesConfig,
	to: DailyNotesConfig,
	exists: (path: string) => boolean
): { moves: NoteMove[]; conflicts: NoteMove[] } {
	const moves: NoteMove[] = []
	const conflicts: NoteMove[] = []
	const taken = new Set<string>()
	for (const path of paths) {
		const date = getDailyNoteDate(from, path)
		if (!date) continue
		const target = getDailyNotePath(to, date)
		if (target === path) continue
		const move = { from: path, to: target }
		if (taken.has(target) || exists(target)) conflicts.push(move)
		else {
			taken.add(target)
			moves.push(move)
		}
	}
	return { moves, conflicts }
}
