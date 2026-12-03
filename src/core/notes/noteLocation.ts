import type { CoreDailyNotes } from './coreDailyNotes'
import {
	getDailyNoteDate,
	getDailyNotePath,
	type DailyNotesConfig,
} from './dailyNotes'
import { NOTICE_ICON } from 'core/model/noticeText'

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

/** The old tracking notes locations from data.json, without broken entries. */
export function readOldTrackingNotes(value: unknown): DailyNotesConfig[] {
	if (!Array.isArray(value)) return []
	return value
		.filter((entry) => typeof entry === 'object' && entry !== null)
		.map(readTrackingNotes)
}

/**
 * The notes tracking reads and writes, or why there are none yet:
 * - `unchosen`: the user keeps daily notes and has not picked a location;
 * - `blocked`: daily notes were picked but the core plugin is off.
 * Without a choice and without daily notes it is the tracking notes, with
 * `chosen: false` until the first tracking note saves that pick.
 *
 * Obsidian turns the core plugin on by default in every new vault, so it
 * being on says nothing; only a note matching its settings shows the user
 * keeps daily notes. Tracking notes already there win over daily notes:
 * the user tracked in them before, and a setting lost since (a reinstall,
 * a device whose plugin data did not sync) must not ask again. `countNotes`
 * is only called while no location is chosen, and may stop counting at
 * `upTo`.
 */
const DAILY_NOTES_IN_USE = 1
const TRACKING_NOTES_IN_USE = 2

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
	countNotes: (notes: DailyNotesConfig, upTo: number) => number
): NoteSource {
	if (location === 'daily') {
		return core.enabled
			? { status: 'ready', location, chosen: true, config: core.config }
			: { status: 'blocked' }
	}
	if (location === 'tracker') {
		return { status: 'ready', location, chosen: true, config: trackingNotes }
	}
	const inUse = (notes: DailyNotesConfig, atLeast: number) =>
		countNotes(notes, atLeast) >= atLeast
	if (
		core.enabled &&
		!inUse(trackingNotes, TRACKING_NOTES_IN_USE) &&
		inUse(core.config, DAILY_NOTES_IN_USE)
	)
		return { status: 'unchosen' }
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
 * The renames that bring the tracking notes from their old folders and
 * formats to the current ones. A path several old locations could have
 * named is read as the earliest one's. A target already taken, by an
 * existing file or an earlier move, is a conflict: it is reported and never
 * overwritten.
 */
export function planNoteMoves(
	paths: readonly string[],
	oldLocations: readonly DailyNotesConfig[],
	to: DailyNotesConfig,
	exists: (path: string) => boolean
): { moves: NoteMove[]; conflicts: NoteMove[] } {
	const moves: NoteMove[] = []
	const conflicts: NoteMove[] = []
	const taken = new Set<string>()
	for (const path of paths) {
		const date = oldLocations
			.map((location) => getDailyNoteDate(location, path))
			.find((parsed) => parsed !== null)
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

/**
 * The locations that still hold notes to bring to the current one. The
 * others are not worth remembering: a half-typed folder, or one emptied since.
 */
export function locationsWithNotes(
	paths: readonly string[],
	locations: readonly DailyNotesConfig[],
	current: DailyNotesConfig
): DailyNotesConfig[] {
	return locations.filter((location) =>
		paths.some((path) => {
			const date = getDailyNoteDate(location, path)
			return date !== null && getDailyNotePath(current, date) !== path
		})
	)
}

/** The tracking notes folder as the user typed it, without the slashes. */
function folderName(trackingNotes: DailyNotesConfig): string {
	return trackingNotes.folder.replace(/^\/+|\/+$/g, '')
}

export const CHOICE_TITLE = 'Where should your tracking go?'
export const CHOOSE_DAILY = 'In my daily notes'
export const CHOOSE_TRACKER = 'In separate notes'

export function choiceMessage(trackingNotes: DailyNotesConfig): string {
	return `Your tasks and clocks can be written into your daily notes, or kept in notes of their own in the "${folderName(trackingNotes)}" folder. You can change this later in the plugin settings.`
}

const BLOCKED_REASON =
	'The Daily notes core plugin is off, so tracking has nowhere to go.'
export const BLOCKED_TITLE = 'Daily notes are off'
export const BLOCKED_MESSAGE = `${BLOCKED_REASON} Turn it back on, or keep your tracking in separate notes instead.`
export const OPEN_CORE_PLUGINS = 'Open core plugins'
export const USE_TRACKER_INSTEAD = 'Use separate notes instead'
export const USE_DAILY_INSTEAD = 'Use daily notes instead'

/** Shown by the commands, which cannot show the view's buttons. */
export const BLOCKED_NOTICE = `${NOTICE_ICON.warning} ${BLOCKED_REASON} Turn it back on in Settings → Core plugins, or choose separate notes in the plugin settings.`

export const NO_PREVIOUS_NOTE = `${NOTICE_ICON.info} There is no earlier note.`
export const NO_NEXT_NOTE = `${NOTICE_ICON.info} There is no later note.`

/** What a stats block shows while no notes can be read. */
export function unavailableStatsText(
	status: Exclude<NoteSource['status'], 'ready'>
): string {
	return status === 'blocked'
		? BLOCKED_REASON
		: 'Choose where your tracking goes in the daily view to see statistics here.'
}

/** Told once, when the first tracking note settles a location never chosen. */
export function describeTrackingNotesPick(path: string): string {
	return `${NOTICE_ICON.location} Your tracking is saved in ${path}. You can change where tracking notes go in the plugin settings.`
}

/** The warning before a switch leaves the tracking so far behind. */
export function switchWarning(from: NoteLocation): string {
	const where = from === 'daily' ? 'your daily notes' : 'your tracking notes'
	return `Your existing tracking stays in ${where} and won't appear in stats or task suggestions anymore.`
}

export const DAILY_NOTES_LINE =
	'Uses the folder, date format and template set in the Daily notes core plugin.'
export const CORE_OFF_LINE =
	'Turn on the Daily notes core plugin first: until then, tracking has nowhere to go.'

/** The live preview under the date format field. */
export function trackingNotePreview(
	trackingNotes: DailyNotesConfig,
	day: Date
): string {
	return `Today's note: ${getDailyNotePath(trackingNotes, day)}`
}

function notes(count: number): string {
	return count === 1 ? '1 tracking note' : `${count} tracking notes`
}

export function oldLocationLine(count: number): string {
	const one = count === 1
	return `${notes(count)} ${one ? 'uses' : 'use'} the old location: stats and task suggestions leave ${one ? 'it' : 'them'} out until moved.`
}

/** How many renames the preview lists before summing up the rest. */
const PREVIEW_MOVES = 5

export function describeMovePreview(plan: {
	moves: NoteMove[]
	conflicts: NoteMove[]
}): {
	message: string[]
	items: string[]
	warning: { message: string; items: string[] } | null
} {
	const { moves, conflicts } = plan
	const shown = moves.slice(0, PREVIEW_MOVES)
	const items = shown.map((move) => `${move.from} → ${move.to}`)
	if (moves.length > shown.length)
		items.push(`…and ${moves.length - shown.length} more`)
	return {
		message: [
			`${notes(moves.length)} will be renamed to the new folder and date format. Links to them are updated.`,
		],
		items,
		warning:
			conflicts.length > 0
				? {
						message: `${notes(conflicts.length)} will stay where ${conflicts.length === 1 ? 'it is' : 'they are'}: a note already exists at the new path.`,
						items: conflicts.map((move) => `${move.from} → ${move.to}`),
					}
				: null,
	}
}

/** The notice once the renames ran. */
export function describeMoveResult(
	moved: number,
	skipped: readonly string[]
): string {
	const done = `${NOTICE_ICON.move} Moved ${notes(moved)}.`
	return skipped.length === 0
		? done
		: `${done} Left in place: ${skipped.join(', ')}.`
}
