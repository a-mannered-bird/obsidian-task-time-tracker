import { moment, normalizePath, type App, type TFile } from 'obsidian'

export type DailyNotesConfig = {
	/** Folder relative to the vault root; empty string = vault root. */
	folder: string
	/** Moment format of the note path inside the folder (may contain `/`). */
	format: string
	/** Template note path as set in the core plugin, or empty for none. */
	template: string
}

/** `'/Journal/'` → `'Journal'`; the setting is free text, vault paths have no surrounding slashes. */
function trimSurroundingSlashes(folder: string): string {
	return folder.replace(/^\/+|\/+$/g, '')
}

/** `2026-08-16`: the note path inside the folder, without extension. */
export function getDailyNoteName(config: DailyNotesConfig, date: Date): string {
	return moment(date).format(config.format)
}

/** `Journal/2026-08-16.md`; format may add sub folders (`YYYY/MM/YYYY-MM-DD`). */
export function getDailyNotePath(config: DailyNotesConfig, date: Date): string {
	const name = getDailyNoteName(config, date)
	const folder = trimSurroundingSlashes(config.folder)
	return normalizePath(folder ? `${folder}/${name}.md` : `${name}.md`)
}

/**
 * Date of a daily note, or null when the path is not inside the folder or
 * does not match the format exactly (strict parsing).
 */
export function getDailyNoteDate(
	config: DailyNotesConfig,
	path: string
): Date | null {
	const folder = trimSurroundingSlashes(config.folder)
	const prefix = folder ? `${folder}/` : ''
	if (!path.startsWith(prefix) || !path.endsWith('.md')) return null

	const name = path.slice(prefix.length, -'.md'.length)
	const parsed = moment(name, config.format, true)
	return parsed.isValid() ? parsed.toDate() : null
}

/** How many of the paths are notes of days before `day`, counting up to `upTo`. */
export function countNotesBefore(
	config: DailyNotesConfig,
	paths: Iterable<string>,
	day: Date,
	upTo: number
): number {
	const start = startOfDay(day)
	let count = 0
	for (const path of paths) {
		const date = getDailyNoteDate(config, path)
		if (date && date < start && ++count >= upTo) break
	}
	return count
}

export function isDailyNote(config: DailyNotesConfig, file: TFile): boolean {
	return getDailyNoteDate(config, file.path) !== null
}

export function addDays(date: Date, days: number): Date {
	const result = new Date(date)
	result.setDate(result.getDate() + days)
	return result
}

/** The daily note file for a date, if it exists in the vault. */
export function getDailyNoteFile(
	app: App,
	config: DailyNotesConfig,
	date: Date
): TFile | null {
	return app.vault.getFileByPath(getDailyNotePath(config, date))
}

/**
 * Closest existing daily note strictly before (`-1`) or after (`1`) the
 * date, or null when there is none.
 */
export function getAdjacentDailyNoteFile(
	app: App,
	config: DailyNotesConfig,
	date: Date,
	direction: -1 | 1
): TFile | null {
	let closest: { date: Date; file: TFile } | null = null
	for (const file of app.vault.getMarkdownFiles()) {
		const noteDate = getDailyNoteDate(config, file.path)
		if (!noteDate) continue
		if (direction === -1 ? noteDate >= date : noteDate <= date) continue
		if (
			!closest ||
			(direction === -1 ? noteDate > closest.date : noteDate < closest.date)
		)
			closest = { date: noteDate, file }
	}
	return closest?.file ?? null
}

/**
 * Create the daily note for the date from the configured template (empty
 * without one, or when the template note is missing), plus missing parent
 * folders.
 */
export async function createDailyNote(
	app: App,
	config: DailyNotesConfig,
	date: Date,
	now = new Date()
): Promise<TFile> {
	const path = getDailyNotePath(config, date)
	const content = await readDailyNoteTemplate(app, config, date, now)
	await createParentFolders(app, path)
	return app.vault.create(path, content)
}

/** Creates the folders above the path that do not exist yet. */
export async function createParentFolders(app: App, path: string) {
	let folder = ''
	for (const segment of path.split('/').slice(0, -1)) {
		folder = folder ? `${folder}/${segment}` : segment
		if (!app.vault.getFolderByPath(folder)) await app.vault.createFolder(folder)
	}
}

/** The template note the setting names, or null when unset or missing. */
export function findTemplateFile(app: App, template: string): TFile | null {
	if (!template) return null
	// The setting is a link path: usually without `.md`, maybe only a name.
	return app.metadataCache.getFirstLinkpathDest(normalizePath(template), '')
}

/** The template filled for the day (see renderDailyNoteTemplate), or '' without one. */
export async function readDailyNoteTemplate(
	app: App,
	config: DailyNotesConfig,
	date: Date,
	now = new Date()
): Promise<string> {
	const file = findTemplateFile(app, config.template)
	const template = file ? await app.vault.cachedRead(file) : ''
	return renderDailyNoteTemplate(template, config, date, now)
}

/**
 * The template's variables filled the way the core Templates plugin does:
 * `{{title}}`, `{{date}}` and `{{time}}`, the last two with an optional
 * Moment format (`{{date:dddd D MMMM}}`). Dates are the note's day, times
 * the current time.
 */
export function renderDailyNoteTemplate(
	template: string,
	config: DailyNotesConfig,
	date: Date,
	now: Date
): string {
	const title = getDailyNoteName(config, date).split('/').pop() ?? ''
	return template
		.replace(/\{\{\s*title\s*\}\}/gi, title)
		.replace(
			/\{\{\s*(date|time)\s*(?::([^}]*))?\}\}/gi,
			(_, variable: string, format: string | undefined) => {
				const isDate = variable.toLowerCase() === 'date'
				const fallback = isDate ? 'YYYY-MM-DD' : 'HH:mm'
				return moment(isDate ? date : now).format(format?.trim() || fallback)
			}
		)
}

/** A daily note to act on; `file` is null until its first write creates it. */
export type DailyTarget = {
	date: Date
	path: string
	file: TFile | null
}

/**
 * The daily note the daily view and the tracking commands act on: the
 * active file when it is a daily note, otherwise today's, existing or not.
 * Never an earlier note, tracking written there would land on the wrong
 * day, except `carriedOver` (see carryOverCandidate), which the caller
 * found still tracked in.
 */
export function resolveTarget(
	app: App,
	config: DailyNotesConfig,
	now = new Date(),
	carriedOver: DailyTarget | null = null
): DailyTarget {
	const active = app.workspace.getActiveFile()
	const activeDate = active ? getDailyNoteDate(config, active.path) : null
	if (active && activeDate) {
		return { date: activeDate, path: active.path, file: active }
	}
	if (carriedOver) return carriedOver
	const date = startOfDay(now)
	return {
		date,
		path: getDailyNotePath(config, date),
		file: getDailyNoteFile(app, config, date),
	}
}

/**
 * Yesterday's note while today's is not created: the day may still go on
 * in it past midnight (see isPastDay). Whether it does, only its content
 * tells: the caller reads it before passing it to resolveTarget.
 */
export function carryOverCandidate(
	app: App,
	config: DailyNotesConfig,
	now = new Date()
): DailyTarget | null {
	const today = startOfDay(now)
	if (getDailyNoteFile(app, config, today)) return null
	const date = addDays(today, -1)
	const file = getDailyNoteFile(app, config, date)
	return file ? { date, path: file.path, file } : null
}

/**
 * Whether the note's day is over, so the tracker no longer starts or stops
 * clocks there, only sets them after the fact: a past note followed by a
 * later one, or the latest note once older than yesterday (yesterday's may
 * still hold work going on past midnight).
 */
export function isPastDay(
	app: App,
	config: DailyNotesConfig,
	target: DailyTarget,
	now = new Date()
): boolean {
	const today = startOfDay(now)
	if (target.date >= today) return false
	return (
		target.date < addDays(today, -1) ||
		getAdjacentDailyNoteFile(app, config, target.date, 1) !== null
	)
}

/**
 * Whether the note of `date` is over: a later note exists, or a whole day
 * has passed since its own ended. Until then it is where the user still
 * tracks, the next day's note not being created yet, and a clock running
 * past midnight in it is ongoing, not forgotten. `latestNote` is the latest
 * note up to now: one made ahead for a later day ends none.
 */
export function isPastNote(
	date: Date,
	latestNote: Date | null,
	now: Date
): boolean {
	const day = startOfDay(date)
	if (latestNote && day < startOfDay(latestNote)) return true
	return now >= addDays(day, 2)
}

export function startOfDay(date: Date): Date {
	return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

export function isSameDay(a: Date, b: Date): boolean {
	return startOfDay(a).valueOf() === startOfDay(b).valueOf()
}
