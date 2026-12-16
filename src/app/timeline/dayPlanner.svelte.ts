import { onMount, untrack } from 'svelte'
import { SvelteMap, SvelteSet } from 'svelte/reactivity'
import type { Interval, Task } from 'core/model/types/tasks'
import type { DailyLog } from 'core/notes/dailyLogs'
import {
	atMinutesFromMidnight,
	minutesFromMidnight,
	planBudget,
	planChanges,
	proposedBlocks,
	proposePlan,
	slotCandidates,
	taskCandidate,
	usualDayEnd,
	type PlanBudget,
	type PlanCandidate,
	type PlanningMode,
	type Proposal,
} from 'core/tracking/planDay'
import { earliestSlotStart, slotBlocks } from 'core/tracking/plannedSlots'
import {
	suggestedLength,
	taskHistories,
	unscheduledTasks,
	type SuggestedLength,
} from 'core/tracking/suggestedLength'
import type { TimelineBlock } from 'core/tracking/timeline'
import type TaskTimeTracker from 'main'
import { acceptPlan } from './slotEdits'

/** A task not scheduled; its length is null while the vault index scans. */
export type UnscheduledRow = { task: Task; length: SuggestedLength | null }

/** What is being planned: the candidates, and where the selected ones go. */
export type Planning = {
	mode: PlanningMode
	candidates: PlanCandidate[]
	proposal: Proposal
}

type Options = {
	plugin: TaskTimeTracker
	log: () => DailyLog | null
	/** The view's clock, ticking each minute. */
	now: () => Date
	/** The plan is in front, of a day still to be planned. */
	active: () => boolean
}

export type DayPlanner = ReturnType<typeof createDayPlanner>

/**
 * The state of planning the day: until when, what is not scheduled, and the
 * plan being proposed by Plan my day or Replan. Nothing of a proposal is in
 * the note until accepted. Call while a component initializes.
 */
export function createDayPlanner({ plugin, log, now, active }: Options) {
	/** Bumped when any note changes, or the index is built. */
	let notesVersion = $state(0)
	let mode = $state<PlanningMode | null>(null)
	const selected = new SvelteSet<string>()
	/** The times given by hand to proposed slots, by candidate. */
	const pinned = new SvelteMap<string, Interval>()
	/** Where the Plan until line being dragged would land. */
	let draggedUntil = $state<Date | null>(null)
	/** Accepted: the proposal shows until the note reloads with it. */
	let accepting = $state(false)

	const unscheduled = $derived.by(() => {
		const current = log()
		return current && active()
			? unscheduledTasks(current.tasks, current.date)
			: []
	})
	const savedUntil = $derived(plugin.liveSettings.current.planUntil)
	/** Null while the vault index scans. */
	const notes = $derived.by(() => {
		void notesVersion
		return plugin.vaultTasks.isReady ? plugin.vaultTasks.notes() : null
	})
	const rows = $derived.by((): UnscheduledRow[] => {
		const current = log()
		if (!current || unscheduled.length === 0) return []
		const histories = notes && taskHistories(notes, current.date)
		return unscheduled.map((task) => ({
			task,
			length:
				histories &&
				suggestedLength(task.name, current.tasks, histories, now()),
		}))
	})
	const recordedUntil = $derived.by(() => {
		const current = log()
		if (!current || !active()) return null
		const minutes = savedUntil ?? (notes && usualDayEnd(notes, current.date))
		return minutes === null
			? null
			: atMinutesFromMidnight(current.date, minutes)
	})
	const until = $derived(recordedUntil && (draggedUntil ?? recordedUntil))

	const openSlots = $derived.by(() => {
		const current = log()
		return current && active() ? slotCandidates(current.tasks, now()) : []
	})
	const slipped = $derived(
		openSlots.filter((slot) => slot.kind === 'slot' && slot.slipped)
	)
	const planning = $derived.by((): Planning | null => {
		const current = log()
		if (!mode || !current || !until) return null
		const candidates = candidatesFor(mode)
		if (candidates.length === 0) return null
		const proposal = proposePlan({
			tasks: current.tasks,
			candidates,
			selected,
			pinned,
			from: earliestSlotStart(current.date, current.dayStart, now()),
			until,
		})
		return { mode, candidates, proposal }
	})
	/** The plan's slots, as the proposal would leave them. */
	const blocks = $derived.by((): TimelineBlock[] => {
		const tasks = log()?.tasks ?? []
		return planning
			? proposedBlocks(tasks, planning.candidates, planning.proposal.times)
			: slotBlocks(tasks)
	})
	const budget = $derived.by((): PlanBudget | null => {
		const current = log()
		if (!current || !until) return null
		return planBudget(blocks, current.date, current.dayStart, now(), until)
	})
	/** What the button opens; null when there is nothing to plan. */
	const offered = $derived.by((): PlanningMode | null => {
		if (slipped.length > 0) return 'replan'
		return unscheduled.length > 0 ? 'plan' : null
	})

	function candidatesFor(mode: PlanningMode): PlanCandidate[] {
		const tasks = rows.flatMap(({ task, length }) =>
			length ? [taskCandidate(task, length)] : []
		)
		return mode === 'plan' ? tasks : [...openSlots, ...tasks]
	}

	function close() {
		mode = null
		accepting = false
		selected.clear()
		pinned.clear()
	}

	$effect(() => {
		void notesVersion
		const needed = active() && (unscheduled.length > 0 || savedUntil === null)
		if (!needed || plugin.vaultTasks.isReady) return
		void plugin.vaultTasks.ensureBuilt().then(() => notesVersion++)
	})

	onMount(() =>
		plugin.dailyLogs.viewUpdates.onChange(() => {
			notesVersion++
		})
	)

	$effect(() => {
		void log()
		if (untrack(() => accepting)) close()
	})

	// What was being planned is another note's.
	const path = $derived(log()?.file.path)
	$effect(() => {
		void path
		untrack(close)
	})

	return {
		get rows() {
			return rows
		},
		get until() {
			return until
		},
		/** The limit apart from a drag under way, for the axis not to follow it. */
		get recordedUntil() {
			return recordedUntil
		},
		get budget() {
			return budget
		},
		get offered() {
			return offered
		},
		/** Everything the button needs is known. */
		get ready() {
			return until !== null && rows.every(({ length }) => length !== null)
		},
		get planning() {
			return planning
		},
		get blocks() {
			return blocks
		},
		get accepting() {
			return accepting
		},
		isSelected: (id: string) => selected.has(id),
		isProposed: (id: string) => planning?.proposal.times.has(id) ?? false,
		candidate: (id: string): PlanCandidate | null =>
			planning?.candidates.find((candidate) => candidate.id === id) ?? null,
		dragUntil(at: Date | null) {
			draggedUntil = at
		},
		saveUntil(at: Date) {
			const current = log()
			draggedUntil = null
			if (!current) return
			plugin.settings.planUntil = minutesFromMidnight(current.date, at)
			void plugin.saveSettings()
		},
		/** Everything is selected to plan the day, the slipped slots to replan. */
		open() {
			if (!offered) return
			close()
			const chosen = offered === 'plan' ? candidatesFor('plan') : slipped
			for (const { id } of chosen) selected.add(id)
			mode = offered
		},
		close,
		/** Left out, a slot goes back to its place and a task to the list. */
		select(id: string, chosen: boolean) {
			if (chosen) selected.add(id)
			else {
				selected.delete(id)
				pinned.delete(id)
			}
		},
		selectAll(chosen: boolean) {
			if (!chosen) {
				selected.clear()
				pinned.clear()
				return
			}
			for (const { id } of planning?.candidates ?? []) selected.add(id)
		},
		/** Give a candidate its times by hand; the others go around it. */
		place(id: string, times: Interval) {
			selected.add(id)
			pinned.set(id, times)
		},
		async accept() {
			const current = log()
			if (!current || !planning || accepting) return
			const changes = planChanges(planning.candidates, planning.proposal.times)
			accepting = true
			const written = await acceptPlan(plugin, current.file, changes)
			if (!written) accepting = false
		},
	}
}
