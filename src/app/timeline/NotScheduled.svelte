<script lang="ts">
	import { onMount, tick } from 'svelte'
	import { tagIcon } from 'core/model/icons'
	import type { FinishedClockTimes, Task } from 'core/model/types/tasks'
	import type { DailyLog } from 'core/notes/dailyLogs'
	import {
		describeSuggestedLength,
		suggestedLength,
		taskHistories,
		type SuggestedLength,
	} from 'core/tracking/suggestedLength'
	import { taskChoice } from 'core/tracking/toggle'
	import { icon, iconAvailable } from 'app/kit/icon'
	import { instantTooltip } from 'app/kit/tooltip'
	import type TaskTimeTracker from 'main'
	import { blockColor } from './blockColor'
	import type { IncomingBlock } from './laneKind'
	import type { PressTracker } from './pressTracker.svelte'
	import { planSuggested, writeNewSlot } from './slotEdits'

	type Props = {
		plugin: TaskTimeTracker
		log: DailyLog
		/** The day's tasks without a planned slot. */
		tasks: Task[]
		/** The view's clock, ticking each minute. */
		now: Date
		presses: PressTracker
		/** The slot a drop would make; null where it would make none. */
		dropTimes: (
			event: PointerEvent,
			minutes: number
		) => FinishedClockTimes | null
		/** Called before a row is dragged. */
		onpress: () => void
		/** The slot the row being dragged would make, shown until written. */
		incoming: IncomingBlock | null
	}

	let {
		plugin,
		log,
		tasks,
		now,
		presses,
		dropTimes,
		onpress,
		incoming = $bindable(),
	}: Props = $props()

	const titleId = $props.id()
	const taskColors = $derived(plugin.liveSettings.current.taskColors)
	const tagMappings = $derived(plugin.liveSettings.current.tagMappings)
	/** Bumped when any note changes, or the index is built. */
	let notesVersion = $state(0)
	/** Null while the vault index scans. */
	const histories = $derived.by(() => {
		void notesVersion
		return plugin.vaultTasks.isReady
			? taskHistories(plugin.vaultTasks.notes(), log.date)
			: null
	})
	const rows = $derived(
		tasks.map((task) => ({
			task,
			length:
				histories && suggestedLength(task.name, log.tasks, histories, now),
		}))
	)

	let element = $state<HTMLElement>()
	/** The click ending a drag or a long press must not open the prompt. */
	let pressUsed = false
	/** The row to focus once the one planned with the keyboard is gone. */
	let focusNext: { gone: string; index: number } | null = null

	$effect(() => {
		void notesVersion
		if (plugin.vaultTasks.isReady) return
		void plugin.vaultTasks.ensureBuilt().then(() => notesVersion++)
	})

	onMount(() =>
		plugin.dailyLogs.viewUpdates.onChange(() => {
			notesVersion++
		})
	)

	$effect(() => {
		// Read first, for the effect to run again when they change.
		const names = tasks.map((task) => task.name)
		const next = focusNext
		if (!next || names.includes(next.gone)) return
		focusNext = null
		void tick().then(() => {
			const buttons = element?.querySelectorAll('button') ?? []
			buttons[Math.min(next.index, buttons.length - 1)]?.focus()
		})
	})

	// Not a Svelte attribute, which makes touchmove passive: once a finger
	// holds a row, its moves drag instead of scrolling.
	$effect(() => {
		const strip = element
		if (!strip) return
		const onTouchMove = (event: TouchEvent) => {
			if (presses.holdsFinger && event.cancelable) event.preventDefault()
		}
		strip.addEventListener('touchmove', onTouchMove, { passive: false })
		return () => strip.removeEventListener('touchmove', onTouchMove)
	})

	function onRowPress(
		event: PointerEvent,
		task: Task,
		length: SuggestedLength | null
	) {
		pressUsed = false
		if (event.button !== 0 || !length) return
		onpress()
		presses.selectedId = null
		presses.start(
			{
				ondrag: (_, event) => {
					const times = dropTimes(event, length.minutes)
					incoming = times && { taskName: task.name, times }
				},
				onrelease: ({ dragged, held }) => {
					pressUsed = dragged || held
					if (incoming) void drop(task, incoming.times)
				},
				oncancel: () => {
					pressUsed = true
					incoming = null
				},
			},
			event,
			event.pointerType !== 'touch'
		)
	}

	async function drop(task: Task, times: FinishedClockTimes) {
		try {
			await writeNewSlot(plugin, log.file, taskChoice(task), times)
		} finally {
			incoming = null
		}
	}

	async function onRowClick(
		event: MouseEvent,
		task: Task,
		length: SuggestedLength | null,
		index: number
	) {
		// A key press on the button also clicks it, with no click count.
		const withKeyboard = event.detail === 0
		if (!length || (pressUsed && !withKeyboard)) return
		if (withKeyboard) focusNext = { gone: task.name, index }
		const planned = await planSuggested(plugin, log, task, length)
		if (!planned) focusNext = null
	}
</script>

<section
	class="not-scheduled"
	aria-labelledby={titleId}
	aria-busy={histories === null}
	bind:this={element}
>
	<span
		id={titleId}
		class="title task-time-tracker-has-tooltip"
		use:instantTooltip={() => [
			'Drag a task onto the plan, or choose it to type when it starts',
		]}>Not scheduled</span
	>
	<ul>
		{#each rows as { task, length }, index (task.name)}
			{@const tag = tagIcon(task.tags, tagMappings, iconAvailable)}
			{@const details = length && describeSuggestedLength(length)}
			{@const label = details ? `${task.name} · ${details}` : task.name}
			<li>
				<button
					class="row"
					class:dragged={incoming?.taskName === task.name}
					style:--block-color={blockColor(
						task.name,
						task.tags,
						taskColors,
						tagMappings
					)}
					aria-label={label}
					disabled={length === null}
					use:instantTooltip={() => [label]}
					onpointerdown={(event) => onRowPress(event, task, length)}
					onclick={(event) => void onRowClick(event, task, length, index)}
					oncontextmenu={(event) => event.preventDefault()}
				>
					{#if tag}
						<span class="icon" use:icon={tag.id}></span>
					{/if}
					<span class="name">{task.name}</span>
					{#if details}
						<span class="details">· {details}</span>
					{/if}
				</button>
			</li>
		{/each}
	</ul>
</section>

<style>
	.not-scheduled {
		/* One height for every row, whatever it says: the text comes once the
		   vault is read, and the timeline below must not move then. */
		--row-height: 1.9em;
		margin: 0.25em 0;
		font-size: var(--font-ui-smaller);
	}

	:global(body.is-mobile) .not-scheduled {
		--row-height: 2.8em;
	}

	.title {
		color: var(--text-muted);
	}

	/* Cut through a row, to show that there are more. */
	ul {
		max-height: calc(var(--row-height) * 3.5);
		margin: 0.2em 0 0;
		padding: 0;
		overflow-y: auto;
		list-style: none;
	}

	li {
		height: var(--row-height);
		margin: 0;
		padding: 0 0 2px;
		box-sizing: border-box;
	}

	.row {
		display: flex;
		align-items: center;
		justify-content: flex-start;
		gap: 0.35em;
		width: 100%;
		height: 100%;
		padding: 0 6px 0 7px;
		border: none;
		border-left: 3px solid var(--block-color);
		border-radius: var(--radius-s);
		box-shadow: none;
		background: var(--background-modifier-hover);
		color: var(--text-normal);
		font-size: inherit;
		font-weight: var(--font-normal);
		cursor: grab;
		touch-action: pan-y;
		user-select: none;
		-webkit-user-select: none;
	}

	.row:hover {
		background: var(--background-modifier-active-hover);
	}

	.row:focus-visible {
		outline: 2px solid var(--interactive-accent);
		outline-offset: -2px;
		box-shadow: none;
	}

	.row.dragged {
		opacity: 0.5;
	}

	.icon {
		display: flex;
		flex: none;
		--icon-size: 1em;
	}

	.name,
	.details {
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	.name {
		flex: 0 1 auto;
	}

	/* The name gives way last: it says which task this is. */
	.details {
		flex: 0 1000 auto;
		color: var(--text-muted);
		font-variant-numeric: tabular-nums;
	}
</style>
