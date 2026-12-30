import { MarkdownView, type TFile } from 'obsidian'
import {
	addDays,
	createDailyNote,
	findTemplateFile,
	getDailyNoteDate,
	getDailyNoteFile,
	resolveTarget,
	isDayAhead,
	startOfDay,
	targetOf,
	type DailyNotesConfig,
	type DailyTarget,
} from 'core/notes/dailyNotes'
import { isDayCarriedOver, isPastDay } from 'core/notes/dailyLogs'
import type { StopContext } from 'core/tracking/handOff'
import {
	BLOCKED_NOTICE,
	describeTrackingNotesPick,
} from 'core/notes/noteLocation'
import { templateNotFoundNotice } from 'core/notes/noteTemplate'
import { TaskNote } from 'core/model/note'
import { parseTasks } from 'core/model/parser'
import type { Edit, HistoryTargets } from 'core/history/history'
import type { NoteIo, NoteText, RewriteOutcome } from 'core/notes/noteRewrite'
import { BUSY_NOTICE, GONE_NOTICE } from 'core/tracking/trackingRun'
import { chooseNoteLocation } from './noteLocationPrompts'
import { savePlannedBounds } from './plannedBounds'
import { runTemplaterOnNewNote } from './templater'
import { NOTICE_DURATION, showNotice } from 'app/kit/notice'
import { plainNoticeText } from 'core/model/noticeText'
import type TaskTimeTracker from 'main'

/**
 * Yesterday's note while it stays the current day past midnight (see
 * isDayCarriedOver), else null.
 */
async function carriedOverTarget(
	plugin: TaskTimeTracker,
	config: DailyNotesConfig,
	now: Date
): Promise<DailyTarget | null> {
	const { app, dailyLogs } = plugin
	const today = startOfDay(now)
	const date = addDays(today, -1)
	const file = getDailyNoteFile(app, config, date)
	const log = file && (await dailyLogs.loadFile(file))
	if (!log) return null
	const todayFile = getDailyNoteFile(app, config, today)
	const todayLog = todayFile && (await dailyLogs.loadFile(todayFile))
	return isDayCarriedOver(log, todayLog, now)
		? { date, path: file.path, file }
		: null
}

/**
 * The current day's note, whichever is open, existing or not: today's, or
 * yesterday's while its day goes on past midnight.
 */
export async function currentDayTarget(
	plugin: TaskTimeTracker,
	config: DailyNotesConfig,
	now = new Date()
): Promise<DailyTarget> {
	return (
		(await carriedOverTarget(plugin, config, now)) ??
		targetOf(plugin.app, config, startOfDay(now))
	)
}

/** isPastDay for a note's day, reading the note of the day after it. */
export async function isDayPast(
	plugin: TaskTimeTracker,
	date: Date,
	now = new Date()
): Promise<boolean> {
	return isPastDay(
		date,
		await plugin.dailyLogs.loadByDate(addDays(date, 1)),
		now
	)
}

/**
 * resolveTarget, where yesterday's note stays the target while it is the
 * current day: leaving for another note must not move the view to the next
 * day. Once its end of day is set, or without tracking, today's takes over.
 */
export async function resolveCurrentTarget(
	plugin: TaskTimeTracker,
	config: DailyNotesConfig,
	now = new Date()
): Promise<DailyTarget> {
	return resolveTarget(
		plugin.app,
		config,
		now,
		await carriedOverTarget(plugin, config, now)
	)
}

/**
 * The note commands act on (see resolveCurrentTarget), or null when there are no
 * notes to track in: the location is asked first when nobody chose one,
 * and a notice says why while the chosen daily notes are off.
 */
export async function currentTarget(
	plugin: TaskTimeTracker
): Promise<DailyTarget | null> {
	const source = plugin.getNoteSource()
	if (source.status === 'ready')
		return resolveCurrentTarget(plugin, source.config)
	if (source.status === 'blocked') {
		showNotice(BLOCKED_NOTICE)
		return null
	}
	const location = await chooseNoteLocation(
		plugin.app,
		plugin.settings.trackingNotes
	)
	if (!location) return null
	await plugin.setNoteLocation(location)
	return currentTarget(plugin)
}

/**
 * The note the clocks go to: the one commands act on, but the current day's
 * while a note made ahead is open, which is there to be planned.
 */
export async function trackingTarget(
	plugin: TaskTimeTracker
): Promise<DailyTarget | null> {
	const target = await currentTarget(plugin)
	const config = plugin.getDailyNotesConfig()
	const now = new Date()
	return target && config && isDayAhead(target.date, now)
		? currentDayTarget(plugin, config, now)
		: target
}

/**
 * Creates the note of a day in the notes tracking goes to, from the
 * template, its Templater commands run. The first one settles a location
 * nobody chose, and says where it went.
 */
export async function createTrackingNote(
	plugin: TaskTimeTracker,
	date: Date
): Promise<TFile> {
	const source = plugin.getNoteSource()
	// Callers only get a target from a ready source; it can only have changed
	// under them if the core plugin was turned off in between.
	if (source.status !== 'ready')
		throw new Error(plainNoticeText(BLOCKED_NOTICE))
	warnIfTemplateMissing(plugin, source.config)
	const file = await createDailyNote(plugin.app, source.config, date)
	await runTemplaterOnNewNote(plugin.app, file)
	if (!source.chosen) {
		await plugin.setNoteLocation(source.location)
		showNotice(describeTrackingNotesPick(file.path), NOTICE_DURATION * 2)
	}
	return file
}

/** Warns when a template is set but no note answers to it. */
export function warnIfTemplateMissing(
	plugin: TaskTimeTracker,
	config: DailyNotesConfig
): void {
	if (config.template && !findTemplateFile(plugin.app, config.template))
		showNotice(templateNotFoundNotice(config.template))
}

/** The target's file, created when this is its first write. */
export async function ensureTargetFile(
	plugin: TaskTimeTracker,
	target: DailyTarget
): Promise<TFile> {
	return (
		plugin.app.vault.getFileByPath(target.path) ??
		createTrackingNote(plugin, target.date)
	)
}

/**
 * noteIo for a target that may not exist yet: it reads as empty, and a
 * write over that empty content creates it.
 */
export function targetIo(
	plugin: TaskTimeTracker,
	target: DailyTarget,
	edit: Edit
): NoteIo {
	const file = () => plugin.app.vault.getFileByPath(target.path)
	return {
		day: target.date,
		read: async () => {
			const existing = file()
			return existing ? readNoteContent(plugin, existing) : ''
		},
		replace: async (expected, next) => {
			const existing = file()
			if (!existing && expected !== '') return false
			const written = existing ?? (await ensureTargetFile(plugin, target))
			return noteIo(plugin, written, edit).replace(expected, next)
		},
	}
}

/** Tell about a write that did not happen; true when it did. */
export function wrote(outcome: RewriteOutcome): boolean {
	if (outcome === 'gone') showNotice(GONE_NOTICE)
	if (outcome === 'busy') showNotice(BUSY_NOTICE)
	return outcome === 'written'
}

/** What a notice about clocks stopped in `content` measures them against. */
export function stopContext(
	plugin: TaskTimeTracker,
	path: string,
	content: string
): StopContext {
	const day = trackingDay(plugin, path)
	return {
		tasks: parseTasks(content.split('\n'), day),
		day,
		now: new Date(),
	}
}

/** The day of a note tracking goes to, or null for any other path. */
export function noteDay(plugin: TaskTimeTracker, path: string): Date | null {
	const config = plugin.getDailyNotesConfig()
	return config ? getDailyNoteDate(config, path) : null
}

/**
 * The day of a tracking note, which its clocks are read against. A note
 * renamed or moved away meanwhile has none, and must not be written to.
 */
export function trackingDay(plugin: TaskTimeTracker, path: string): Date {
	const day = noteDay(plugin, path)
	if (!day) throw new Error(`${path} is not a tracking note`)
	return day
}

/**
 * The note as the user sees it right now. An open editor only writes to disk
 * two seconds after the last change, so a command run right after an edit or
 * an undo would otherwise act on the previous content, and its write would
 * then discard that edit.
 */
export async function readNoteContent(
	plugin: TaskTimeTracker,
	file: TFile
): Promise<string> {
	await saveOpenEditors(plugin, file)
	return plugin.app.vault.read(file)
}

export async function readTaskNote(
	plugin: TaskTimeTracker,
	file: TFile
): Promise<TaskNote> {
	return new TaskNote(
		await readNoteContent(plugin, file),
		trackingDay(plugin, file.path)
	)
}

/**
 * Compare-and-swap access to the note for writers that must not overwrite
 * a change made since their read. Every write lands on `edit`, the action
 * it belongs to, for undo and redo.
 */
export function noteIo(
	plugin: TaskTimeTracker,
	file: TFile,
	edit: Edit
): NoteIo {
	return {
		day: trackingDay(plugin, file.path),
		...noteTextIo(plugin, file, edit),
	}
}

/** noteIo for any note, tracking or not: a statistics block's, say. */
export function noteTextIo(
	plugin: TaskTimeTracker,
	file: TFile,
	edit: Edit
): NoteText {
	const io = untrackedIo(plugin, file)
	return {
		read: () => io.read(),
		replace: async (expected, next) => {
			const replaced = await io.replace(expected, next)
			if (replaced) edit.record(file.path, expected, next)
			return replaced
		},
	}
}

/** What undo and redo write to, their writes not recorded again. */
export function historyTargets(plugin: TaskTimeTracker): HistoryTargets {
	return {
		io: (path) => {
			const file = plugin.app.vault.getFileByPath(path)
			return file ? untrackedIo(plugin, file) : null
		},
		readPlannedBounds: () => plugin.settings.plannedDayBounds,
		writePlannedBounds: (bounds, paths) =>
			savePlannedBounds(plugin, bounds, paths),
	}
}

function untrackedIo(plugin: TaskTimeTracker, file: TFile): NoteText {
	return {
		read: () => readNoteContent(plugin, file),
		replace: async (expected, next) => {
			await saveOpenEditors(plugin, file)
			let replaced = false
			await plugin.app.vault.process(file, (current) => {
				replaced = current === expected
				// Only tracking notes are told of again, and so forgotten.
				if (replaced && noteDay(plugin, file.path))
					plugin.dailyLogs.expectWrite(file.path, next)
				return replaced ? next : current
			})
			return replaced
		},
	}
}

/** Save the editors of the note holding changes of the user not on disk yet. */
export async function saveOpenEditors(plugin: TaskTimeTracker, file: TFile) {
	// Only after an edit of the user newer than the file: an editor can also
	// differ from the file because Obsidian has not refreshed it yet after an
	// outside write (sync), and saving that one would overwrite the write.
	const lastEdit = plugin.userEdits.get(file.path)
	if (lastEdit === undefined || lastEdit.at <= file.stat.mtime) return
	for (const leaf of plugin.app.workspace.getLeavesOfType('markdown')) {
		const { view } = leaf
		if (view instanceof MarkdownView && view.file === file) await view.save()
	}
}
