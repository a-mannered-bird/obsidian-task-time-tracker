import {
	TFile,
	Vault,
	type App,
	type CachedMetadata,
	type Plugin,
} from 'obsidian'
import {
	buildDailyLog,
	isOnlyPlanned,
	type DailyLog,
	type DailyLogChange,
	type DailyLogSource,
} from 'core/notes/dailyLogs'
import {
	addDays,
	getDailyNoteDate,
	getDailyNoteFile,
	type DailyNotesConfig,
} from 'core/notes/dailyNotes'

import { OwnWrites } from 'core/notes/ownWrites'
import { ViewUpdates } from 'core/notes/viewUpdates'
import type { UserEdit } from './userEdits'

type CacheEntry = { mtime: number; log: DailyLog }

/**
 * Loads and caches the daily logs (parsed daily notes). Entries are keyed by path and
 * validated against the file's mtime, so a missed event can never serve stale
 * data; events only drop entries early and notify listeners.
 */
export class DailyLogStore implements DailyLogSource {
	private cache = new Map<string, CacheEntry>()
	private listeners = new Set<(change?: DailyLogChange) => void>()

	/** For views showing many notes: held back during vault-wide runs. */
	readonly viewUpdates = new ViewUpdates()

	private ownWrites = new OwnWrites()

	constructor(
		private app: App,
		/** Null while there are no notes to read (see NoteSource). */
		private getConfig: () => DailyNotesConfig | null,
		/** The user's last change of a note in an editor. */
		private userEdit: (path: string) => UserEdit | undefined
	) {}

	/** The plugin is about to write `content` to the note. */
	expectWrite(path: string, content: string): void {
		this.ownWrites.expect(path, content)
	}

	/** The note holds what this device last wrote to it, plugin or user. */
	private isLocal(path: string, content: string): boolean {
		if (this.ownWrites.take(path, content)) return true
		return this.userEdit(path)?.content() === content
	}

	private dateOf(path: string): Date | null {
		const config = this.getConfig()
		return config ? getDailyNoteDate(config, path) : null
	}

	/** Hook vault/metadata events; call once from the plugin's onload. */
	register(plugin: Plugin) {
		plugin.registerEvent(
			this.app.metadataCache.on('changed', (file, data, cache) => {
				if (!this.dateOf(file.path)) return
				const previous = this.cache.get(file.path) ?? null
				const log = this.buildDailyLog(file, data, cache)
				this.cache.set(file.path, { mtime: file.stat.mtime, log })
				const local = this.isLocal(file.path, data)
				this.notifyListeners({ path: file.path, log, previous, local })
			})
		)
		plugin.registerEvent(
			this.app.metadataCache.on('deleted', (file) => this.drop(file.path))
		)
		plugin.registerEvent(
			this.app.vault.on('rename', (file, oldPath) => {
				this.drop(oldPath)
				// The metadata cache only fires `changed` on content changes, so
				// a note renamed into the daily notes folder/format is loaded
				// here to keep listeners (e.g. the vault task index) complete.
				if (file instanceof TFile && this.dateOf(file.path)) {
					void this.loadFile(file).then((log) => {
						if (log) {
							this.notifyListeners({
								path: file.path,
								log,
								previous: null,
								local: false,
							})
						}
					})
				}
			})
		)
	}

	/**
	 * Subscribe to every change of a note, as it happens (views: see
	 * `viewUpdates`); returns the unsubscribe function.
	 */
	onChange(listener: (change?: DailyLogChange) => void): () => void {
		this.listeners.add(listener)
		return () => this.listeners.delete(listener)
	}

	clear() {
		this.cache.clear()
		this.notifyListeners()
	}

	async loadByDate(date: Date): Promise<DailyLog | null> {
		const config = this.getConfig()
		const file = config ? getDailyNoteFile(this.app, config, date) : null
		return file ? this.loadFile(file) : null
	}

	/** Existing daily notes between the two dates, inclusive, oldest first. */
	async loadRange(from: Date, to: Date): Promise<DailyLog[]> {
		const logs: DailyLog[] = []
		for (let date = from; date <= to; date = addDays(date, 1)) {
			const log = await this.loadByDate(date)
			if (log) logs.push(log)
		}
		return logs
	}

	/** Date of the oldest daily note, or null when there is none. */
	earliestDate(): Date | null {
		let earliest: Date | null = null
		for (const date of this.noteDates()) {
			if (!earliest || date < earliest) earliest = date
		}
		return earliest
	}

	async latestDate(now: Date): Promise<Date | null> {
		const latestFirst = this.noteDates()
			.filter((date) => date <= now)
			.sort((a, b) => b.valueOf() - a.valueOf())
		for (const date of latestFirst) {
			const log = await this.loadByDate(date)
			if (log && !isOnlyPlanned(log, now)) return date
		}
		return null
	}

	/**
	 * The dates of the daily notes. Only the daily notes folder is walked
	 * (recursively, as the format may contain sub folders); with the vault
	 * root as folder that is the whole vault.
	 */
	private noteDates(): Date[] {
		const config = this.getConfig()
		if (!config) return []
		const folder = config.folder
			? this.app.vault.getFolderByPath(config.folder)
			: this.app.vault.getRoot()
		if (!folder) return []

		const dates: Date[] = []
		Vault.recurseChildren(folder, (file) => {
			if (!(file instanceof TFile)) return
			const date = getDailyNoteDate(config, file.path)
			if (date) dates.push(date)
		})
		return dates
	}

	async loadFile(file: TFile): Promise<DailyLog | null> {
		const cached = this.cache.get(file.path)
		if (cached && cached.mtime === file.stat.mtime) return cached.log

		if (!this.dateOf(file.path)) return null

		const content = await this.app.vault.cachedRead(file)
		const metadata = this.app.metadataCache.getFileCache(file)
		const log = this.buildDailyLog(file, content, metadata)
		this.cache.set(file.path, { mtime: file.stat.mtime, log })
		return log
	}

	private buildDailyLog(
		file: TFile,
		content: string,
		metadata: CachedMetadata | null
	): DailyLog {
		return buildDailyLog(
			file,
			this.dateOf(file.path) ?? new Date(NaN),
			content,
			metadata?.frontmatter ?? {}
		)
	}

	private drop(path: string) {
		const previous = this.cache.get(path)
		if (!previous) return
		this.cache.delete(path)
		this.ownWrites.forget(path)
		this.notifyListeners({ path, log: null, previous, local: false })
	}

	private notifyListeners(change?: DailyLogChange) {
		this.listeners.forEach((listener) => listener(change))
		this.viewUpdates.notify()
	}
}
