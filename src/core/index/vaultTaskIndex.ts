import type { TFile } from 'obsidian'
import type { Goal, TagGoal } from 'core/model/types/goals'
import type { Task } from 'core/model/types/tasks'
import { taskMinutes } from 'core/model/aggregate'
import { goalLabel } from 'core/goals/goalCards'
import type { DailyLog } from 'core/notes/dailyLogs'

type NoteTasks = Pick<
	DailyLog,
	'date' | 'tasks' | 'dayStart' | 'dayEnd' | 'tagGoals'
>

/** Structural counterpart of DailyLogChange, holding only what is read. */
export type VaultTaskChange = { path: string; log: NoteTasks | null }

/** What the index reads; satisfied by DailyLogStore plus a file listing. */
export type VaultTaskSource = {
	/** Candidate daily note files for the initial scan. */
	listFiles(): TFile[]
	loadFile(file: TFile): Promise<NoteTasks | null>
	onChange(listener: (change?: VaultTaskChange) => void): () => void
}

/** Aggregate of one task name over every daily note of the vault. */
export type VaultTaskInfo = {
	name: string
	/** Number of daily notes containing the task. */
	noteCount: number
	/** Date of the most recent daily note containing the task. */
	lastUsed: Date
	/** Tags of the task's occurrence in that most recent note. */
	tags: string[]
	/** Every tag any line of the task carries, sorted. */
	lineTags: string[]
	/** The metric of every goal any line of the task holds (`time` for time goals), sorted. */
	goalLabels: string[]
	/** Goals of that same occurrence, carried over to a line added for it. */
	goals: Goal[]
	/** Minutes over all occurrences; running clocks count up to `now`. */
	totalMinutes: number
}

export type VaultTaskOccurrence = {
	path: string
	date: Date
	task: Task
	/** The note's start and end of day, when recorded; the day's window. */
	dayStart: Date | null
	dayEnd: Date | null
}

type NoteEntry = NoteTasks

export type IndexedNote = {
	path: string
	date: Date
	tasks: Task[]
	tagGoals: TagGoal[]
	dayStart: Date | null
	dayEnd: Date | null
}

/**
 * Vault-wide task aggregates over the daily notes, for the picker's vault
 * section and the task management panel. The initial scan is lazy (see
 * ensureBuilt); source change events keep the entries fresh afterwards, and a
 * bulk invalidation (change without payload) queues a rescan for the next use.
 */
/** A metric of the vault's goal lines, as its most recent line has it. */
export type KnownMetric = {
	metric: string
	unit: string
	/** The target of a yes/no goal; null for a number goal. */
	check: { target: boolean | null } | null
}

/** How far the scan is, in daily notes. */
export type ScanProgress = (done: number, total: number) => void

export class VaultTaskIndex {
	private byPath = new Map<string, NoteEntry>()
	private building: Promise<void> | null = null
	private built = false
	private generation = 0
	private scanListeners = new Set<ScanProgress>()

	constructor(private source: VaultTaskSource) {
		source.onChange((change) => this.apply(change))
	}

	/** True once the initial scan finished; change events keep it fresh. */
	get isReady(): boolean {
		return this.built
	}

	/**
	 * Scan every daily note once; concurrent calls share the same scan.
	 * `onProgress` follows it, one already under way included.
	 */
	ensureBuilt(onProgress?: ScanProgress): Promise<void> {
		if (this.built) return Promise.resolve()
		if (onProgress) this.scanListeners.add(onProgress)
		this.building ??= this.build()
		return this.building
	}

	/**
	 * Aggregates per task name, most used first: note count, then last used,
	 * then name — a deterministic default for the picker's vault section.
	 */
	snapshot(now = new Date()): VaultTaskInfo[] {
		const infos = new Map<string, VaultTaskInfo>()
		for (const entry of this.byPath.values()) {
			const counted = new Set<string>()
			for (const task of entry.tasks) {
				let info = infos.get(task.name)
				if (!info) {
					info = {
						name: task.name,
						noteCount: 0,
						lastUsed: entry.date,
						tags: task.tags,
						lineTags: [],
						goalLabels: [],
						goals: task.goals,
						totalMinutes: 0,
					}
					infos.set(task.name, info)
				}
				if (!counted.has(task.name)) {
					counted.add(task.name)
					info.noteCount++
				}
				// Strictly newer only: within a note (equal dates) the first
				// line keeps providing the tags and goals, whatever the note order.
				if (entry.date > info.lastUsed) {
					info.lastUsed = entry.date
					info.tags = task.tags
					info.goals = task.goals
				}
				for (const tag of task.tags) {
					if (!info.lineTags.includes(tag)) info.lineTags.push(tag)
				}
				for (const goal of task.goals) {
					const label = goalLabel(goal)
					if (!info.goalLabels.includes(label)) info.goalLabels.push(label)
				}
				info.totalMinutes += taskMinutes(task, now)
			}
		}
		for (const info of infos.values()) {
			info.lineTags.sort((a, b) => a.localeCompare(b))
			info.goalLabels.sort((a, b) => a.localeCompare(b))
		}
		return [...infos.values()].sort(
			(a, b) =>
				b.noteCount - a.noteCount ||
				b.lastUsed.valueOf() - a.lastUsed.valueOf() ||
				a.name.localeCompare(b.name)
		)
	}

	/** Every tag used on any task line, sorted. */
	allTags(): string[] {
		const tags = new Set<string>()
		for (const entry of this.byPath.values()) {
			for (const task of entry.tasks) {
				for (const tag of task.tags) tags.add(tag)
			}
		}
		return [...tags].sort((a, b) => a.localeCompare(b))
	}

	/**
	 * The goals of the task's first line holding any, in every note before
	 * `before`, with the note's date.
	 */
	goalDays(name: string, before: Date): { date: Date; goals: Goal[] }[] {
		return [...this.byPath.values()].flatMap((entry) => {
			if (entry.date >= before) return []
			const task = entry.tasks.find(
				(t) => t.name === name && t.goals.length > 0
			)
			return task ? [{ date: entry.date, goals: task.goals }] : []
		})
	}

	/** Every note's path, date, tasks, tag goals and day marks, in no particular order. */
	notes(): IndexedNote[] {
		return [...this.byPath].map(([path, entry]) => ({ path, ...entry }))
	}

	/** The tag goals of every note before `before` holding any, with its date. */
	tagGoalDays(before: Date): { date: Date; goals: TagGoal[] }[] {
		return [...this.byPath.values()]
			.filter((entry) => entry.date < before && entry.tagGoals.length > 0)
			.map((entry) => ({ date: entry.date, goals: entry.tagGoals }))
	}

	/** Every tag used on a task line, the most recently used first. */
	tagsByRecency(): string[] {
		const latest = new Map<string, number>()
		for (const entry of this.byPath.values()) {
			for (const task of entry.tasks) {
				for (const tag of task.tags) {
					latest.set(tag, Math.max(latest.get(tag) ?? 0, entry.date.valueOf()))
				}
			}
		}
		return [...latest]
			.sort(([a, at], [b, bt]) => bt - at || a.localeCompare(b))
			.map(([tag]) => tag)
	}

	/**
	 * Every metric used in a goal line, by name, as its most recent line
	 * has it: its unit, or for a yes/no goal its target.
	 */
	metrics(): KnownMetric[] {
		const latest = new Map<string, KnownMetric & { date: Date }>()
		for (const entry of this.byPath.values()) {
			for (const task of entry.tasks) {
				for (const goal of task.goals) {
					if (goal.kind === 'time') continue
					const known = latest.get(goal.metric)
					if (!known || entry.date > known.date) {
						latest.set(goal.metric, {
							metric: goal.metric,
							unit: goal.kind === 'metric' ? goal.unit : '',
							check: goal.kind === 'check' ? { target: goal.target } : null,
							date: entry.date,
						})
					}
				}
			}
		}
		return [...latest.values()]
			.map(({ metric, unit, check }) => ({ metric, unit, check }))
			.sort((a, b) => a.metric.localeCompare(b.metric))
	}

	/** Every line of the task across the vault, oldest note first. */
	occurrences(name: string): VaultTaskOccurrence[] {
		const result: VaultTaskOccurrence[] = []
		for (const [path, entry] of this.byPath) {
			for (const task of entry.tasks) {
				if (task.name === name) {
					result.push({
						path,
						date: entry.date,
						task,
						dayStart: entry.dayStart,
						dayEnd: entry.dayEnd,
					})
				}
			}
		}
		return result.sort((a, b) => a.date.valueOf() - b.date.valueOf())
	}

	private apply(change?: VaultTaskChange) {
		if (!change) {
			this.byPath.clear()
			this.built = false
			this.generation++
			return
		}
		if (change.log) {
			this.byPath.set(change.path, noteEntry(change.log))
		} else {
			this.byPath.delete(change.path)
		}
	}

	private async build(): Promise<void> {
		// A bulk invalidation while scanning bumps the generation; restart so
		// the finished index never mixes notes from before and after it.
		let generation: number
		do {
			generation = this.generation
			const files = this.source.listFiles()
			for (const [index, file] of files.entries()) {
				this.tellProgress(index, files.length)
				const log = await this.source.loadFile(file)
				if (generation !== this.generation) break
				if (log) this.byPath.set(file.path, noteEntry(log))
			}
			if (generation === this.generation)
				this.tellProgress(files.length, files.length)
		} while (generation !== this.generation)
		this.built = true
		this.building = null
		this.scanListeners.clear()
	}

	private tellProgress(done: number, total: number) {
		for (const listener of this.scanListeners) listener(done, total)
	}
}

/** Keep only what the index reads, not the whole DailyLog. */
function noteEntry(log: NoteTasks): NoteEntry {
	return {
		date: log.date,
		tasks: log.tasks,
		dayStart: log.dayStart,
		dayEnd: log.dayEnd,
		tagGoals: log.tagGoals,
	}
}
