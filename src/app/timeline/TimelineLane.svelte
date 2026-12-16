<script lang="ts">
	import { Menu } from 'obsidian'
	import { onMount, tick } from 'svelte'
	import { tagIcon } from 'core/model/icons'
	import type { TaskIssue } from 'core/index/issues'
	import { issueLines } from 'core/manage/vaultIssues'
	import type {
		ClockKey,
		ClockTimes,
		FinishedClockTimes,
		Task,
	} from 'core/model/types/tasks'
	import type { DayMark } from 'core/tracking/dayBoundaries'
	import {
		anyBlockBetween,
		blockLabel,
		clickedTimes,
		dragCopyTimes,
		dragTimes,
		drawnTimes,
		emptySpaceActions,
		formatTimeOfDay,
		layoutBlocks,
		nudgeTimes,
		sameTaskOverlaps,
		sameTimes,
		snapStepMinutes,
		type DragEdge,
		type EmptySpaceMarks,
		type TimelineBlock,
	} from 'core/tracking/timeline'
	import { iconAvailable } from 'app/kit/icon'
	import { TEST_IDS } from 'app/kit/testIds'
	import { openTaskManager } from 'app/manage/TaskManagerModal'
	import type TaskTimeTracker from 'main'
	import GhostBlock from './GhostBlock.svelte'
	import LaneBlock from './LaneBlock.svelte'
	import { blockColor } from './blockColor'
	import { addTaskItems } from './blockMenu'
	import type { IncomingBlock, LaneKind } from './laneKind'
	import type { PressTracker } from './pressTracker.svelte'
	import type { TimelineSurface } from './timelineSurface'

	/** Times shown for a block whose write is under way, until the note reloads. */
	type Pending = { id: string; times: ClockTimes }

	type Props = {
		plugin: TaskTimeTracker
		kind: LaneKind
		surface: TimelineSurface
		presses: PressTracker
		tasks: Task[]
		/** In start order, with the pending times. */
		blocks: TimelineBlock[]
		pending: Pending | null
		outsideDay: Set<string>
		/** The block marked after being asked for. */
		revealedId: string | null
		issuesOf: (block: TimelineBlock) => TaskIssue[]
		/** How far the start and end of day may go from the empty space's menu. */
		dayMarks: () => EmptySpaceMarks
		onmark: (mark: DayMark, at: Date) => void
		/** Where a task dragged in from outside the lane would land. */
		incoming?: IncomingBlock | null
		/** Faded behind the other lane, and out of reach. */
		behind?: boolean
		/** CSS lengths across the timeline. */
		left: string
		width: string
	}

	let {
		plugin,
		kind,
		surface,
		presses,
		tasks,
		blocks,
		pending = $bindable(),
		outsideDay,
		revealedId,
		issuesOf,
		dayMarks,
		onmark,
		incoming = null,
		behind = false,
		left,
		width,
	}: Props = $props()

	const NUDGE_SETTLE_MS = 600

	/** Where the block being dragged would land. */
	let ghost = $state<{ id: string; times: ClockTimes } | null>(null)
	/** Where the copy of a block would land, shown until it is written. */
	let copyGhost = $state<{ id: string; times: FinishedClockTimes } | null>(null)
	/** A new block drawn over empty space, shown until its task is picked. */
	let drawn = $state<FinishedClockTimes | null>(null)
	/** The block a click would add where the mouse rests on empty space. */
	let clickSlot = $state<FinishedClockTimes | null>(null)
	/** The mouse over empty space, replayed when the canvas scrolls under it. */
	let hover: PointerEvent | null = null
	/** The task picker is open, or the dropped copy is being written. */
	let picking = false
	let focusAfterReload: string | null = null
	let element = $state<HTMLElement>()

	type Nudge = { id: string; key: ClockKey; times: ClockTimes; timer: number }
	let nudge: Nudge | null = null

	const layout = $derived(layoutBlocks(blocks))
	const overlapping = $derived(sameTaskOverlaps(blocks))
	const taskColors = $derived(plugin.liveSettings.current.taskColors)
	const tagMappings = $derived(plugin.liveSettings.current.tagMappings)
	/** Where to ask for a first block: the middle of a view showing none. */
	const emptyHintAt = $derived.by(() => {
		const { axis, visible } = surface
		if (behind || !axis || !visible || !kind.emptyHint) return null
		if (drawn || clickSlot || copyGhost || incoming) return null
		const from = Math.max(visible.from.valueOf(), axis.start.valueOf())
		const to = Math.min(visible.to.valueOf(), axis.end.valueOf())
		if (from >= to) return null
		if (anyBlockBetween(blocks, visible.from, visible.to)) return null
		return new Date((from + to) / 2)
	})

	function tagsOf(taskName: string): string[] {
		return tasks.find((task) => task.name === taskName)?.tags ?? []
	}

	function colorOf(taskName: string): string {
		return blockColor(taskName, tagsOf(taskName), taskColors, tagMappings)
	}

	function tagIconsOf(tags: string[]): string[] {
		const tag = tagIcon(tags, tagMappings, iconAvailable)?.id
		return tag ? [tag] : []
	}

	function timesOf(block: TimelineBlock): ClockTimes {
		return pending?.id === block.id
			? pending.times
			: { start: block.key.start, end: block.key.end }
	}

	function keyOf(block: TimelineBlock): ClockKey {
		return { taskName: block.key.taskName, ...timesOf(block) }
	}

	/** Drawn in the block's text color: a tag's color would vanish on its block. */
	function iconsOf(block: TimelineBlock): string[] {
		return [
			...(kind.progressOf(block)?.done ? ['lucide-circle-check'] : []),
			...tagIconsOf(block.tags),
		]
	}

	function tooltip(block: TimelineBlock, issues: TaskIssue[]): string {
		const { range, duration } = blockLabel(block)
		return [
			block.key.taskName,
			`${range} · ${duration}`,
			...kind.detailsOf(block),
			...issueLines(issues),
		].join('\n')
	}

	/** A share of the lane's width, short of the strip kept free for drawing. */
	function across(columns: number, of: number): string {
		return `calc((100% - var(--draw-space)) * ${columns / of})`
	}

	// ----- writing -----

	async function write(id: string, key: ClockKey, times: ClockTimes) {
		if (sameTimes(key, times)) {
			if (pending?.id === id) pending = null
			return
		}
		pending = { id, times }
		const written = await kind.retime(key, times, id)
		if (!written && pending?.id === id) pending = null
	}

	// ----- pointer -----

	function onBlockPress(
		event: PointerEvent,
		block: TimelineBlock,
		edge: DragEdge
	) {
		if (event.button !== 0) return
		event.stopPropagation()
		flushNudge()
		// Alt counts as it is when pressing: held only later, it moves freely.
		const copies = edge === 'move' && event.altKey && kind.copy !== null
		const editable = kind.isEditable(block)
		presses.start(
			{
				ondrag: (deltaMs, event) => {
					if (copies) dragCopy(block, deltaMs, event)
					else if (editable) dragBlock(block, edge, deltaMs, event)
				},
				onrelease: ({ dragged, held, event }) => {
					if (dragged && copies) {
						if (copyGhost) void copyBlock(block, copyGhost.times)
					} else if (dragged) {
						const landed = ghost
						ghost = null
						if (landed) void write(landed.id, keyOf(block), landed.times)
					} else if (!held) {
						openMenu(block, { x: event.clientX, y: event.clientY })
					}
				},
				oncancel: () => {
					ghost = null
					if (!picking) copyGhost = null
				},
				onhold: () => (presses.selectedId = block.id),
			},
			event,
			event.pointerType !== 'touch' || presses.selectedId === block.id
		)
	}

	function dragBlock(
		block: TimelineBlock,
		edge: DragEdge,
		deltaMs: number,
		event: PointerEvent
	) {
		const options = surface.snapOptions(event, blocks, block.id)
		const times = dragTimes(timesOf(block), edge, deltaMs, options)
		if (surface.fitsInAxis(times)) ghost = { id: block.id, times }
	}

	function dragCopy(
		block: TimelineBlock,
		deltaMs: number,
		event: PointerEvent
	) {
		// The original stays in place, so the copy sticks to its edges too.
		const options = surface.snapOptions(event, blocks, null)
		const times = dragCopyTimes(timesOf(block), deltaMs, options)
		if (surface.fitsInAxis(times)) copyGhost = { id: block.id, times }
	}

	/** A press on the empty lane draws a new block (on touch, after a long press). */
	function onLanePress(event: PointerEvent) {
		if (event.target !== event.currentTarget) return
		// Released without moving, it adds a half-hour block unless it only
		// cleared the touch selection.
		const clickAdds = presses.selectedId === null
		presses.selectedId = null
		clickSlot = null
		if (event.button !== 0 || picking || !kind.add) return
		flushNudge()
		const anchor = surface.timeAt(event.clientY)
		presses.start(
			{
				ondrag: (_, event) => {
					if (!surface.axis) return
					const times = drawnTimes(
						anchor,
						surface.timeAt(event.clientY),
						surface.snapOptions(event, blocks, null),
						surface.axis.end
					)
					if (times && surface.fitsInAxis(times)) drawn = times
				},
				onrelease: ({ dragged, event }) => {
					const clicked = clickAdds ? clickedAt(anchor, event) : null
					const times = dragged ? drawn : clicked
					if (times && surface.fitsInAxis(times)) void pickTaskFor(times)
					else drawn = null
				},
				oncancel: () => {
					if (!picking) drawn = null
				},
			},
			event,
			event.pointerType !== 'touch'
		)
	}

	function onLanePointerMove(event: PointerEvent) {
		hover =
			kind.add &&
			event.pointerType === 'mouse' &&
			event.target === event.currentTarget
				? event
				: null
		updateClickSlot()
	}

	function onLanePointerLeave() {
		hover = null
		clickSlot = null
	}

	function updateClickSlot() {
		clickSlot =
			hover && !presses.pressed && !picking && presses.selectedId === null
				? clickedAt(surface.timeAt(hover.clientY), hover)
				: null
	}

	/** The canvas scrolled under a still mouse. */
	export function followScroll() {
		if (hover) updateClickSlot()
	}

	/** Whether a horizontal position on screen is over the lane. */
	export function spans(clientX: number): boolean {
		const rect = element?.getBoundingClientRect()
		return Boolean(rect && clientX >= rect.left && clientX <= rect.right)
	}

	/** The block a click adds, within the timeline. */
	function clickedAt(at: Date, event: PointerEvent): FinishedClockTimes | null {
		if (!surface.axis) return null
		const options = surface.snapOptions(event, blocks, null)
		const times = clickedTimes(at, options, surface.axis.end)
		return times && surface.fitsInAxis(times) ? times : null
	}

	async function pickTaskFor(times: FinishedClockTimes) {
		const { add, afterAdd } = kind
		if (!add) return
		drawn = times
		picking = true
		let added = false
		try {
			added = await add(times)
		} finally {
			picking = false
			drawn = null
		}
		if (added) await afterAdd?.(times)
	}

	async function copyBlock(block: TimelineBlock, times: FinishedClockTimes) {
		picking = true
		try {
			await kind.copy?.({ ...keyOf(block), end: block.end }, times)
		} finally {
			picking = false
			copyGhost = null
		}
	}

	// ----- keyboard -----

	function onKeyDown(event: KeyboardEvent, block: TimelineBlock) {
		if (event.key === 'Enter' || event.key === ' ') {
			event.preventDefault()
			flushNudge()
			openMenu(block, belowBlock(event.currentTarget))
			return
		}
		if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
		event.preventDefault()
		if (!kind.isEditable(block)) return
		const edge: DragEdge = event.shiftKey
			? 'end'
			: event.altKey
				? 'start'
				: 'move'
		if (nudge && nudge.id !== block.id) flushNudge()
		const times = nudgeTimes(
			nudge?.times ?? timesOf(block),
			edge,
			event.key === 'ArrowUp' ? -1 : 1,
			snapStepMinutes(surface.zoom),
			surface.editLimit
		)
		if (!surface.fitsInAxis(times)) return
		nudge ??= { id: block.id, key: keyOf(block), times, timer: 0 }
		nudge.times = times
		pending = { id: block.id, times }
		window.clearTimeout(nudge.timer)
		nudge.timer = window.setTimeout(flushNudge, NUDGE_SETTLE_MS)
	}

	/** Write the arrow-key moves of a block, at once or when the keys settle. */
	export function flushNudge() {
		const current = nudge
		if (!current) return
		nudge = null
		window.clearTimeout(current.timer)
		focusAfterReload = kind.idOf(
			current.key.taskName,
			current.times.start,
			current.id
		)
		void write(current.id, current.key, current.times)
	}

	onMount(() => flushNudge)

	// Arrow keys rewrite the block's id (its start); keep the focus on it.
	$effect(() => {
		void blocks
		const id = focusAfterReload
		if (!id || !element) return
		void tick().then(() => {
			const moved = Array.from(
				element?.querySelectorAll<HTMLElement>('[data-block-id]') ?? []
			).find((el) => el.dataset.blockId === id)
			if (moved) {
				focusAfterReload = null
				moved.focus()
			}
		})
	})

	// ----- menu -----

	function openMenu(block: TimelineBlock, position: { x: number; y: number }) {
		const menu = new Menu()
		const key = keyOf(block)
		const retime = (times: ClockTimes) => void write(block.id, key, times)
		const actions = kind.actions(block, key, blocks, retime)
		for (const action of actions) {
			menu.addItem((item) =>
				item
					.setTitle(action.title)
					.setIcon(action.icon)
					.setWarning(action.warning ?? false)
					.onClick(action.run)
			)
		}
		if (actions.length > 0) menu.addSeparator()
		addTaskItems(plugin, menu, key.taskName, tagsOf(key.taskName), position)
		menu.showAtPosition(position)
	}

	/** Where a menu opened from the keyboard appears: under the block. */
	function belowBlock(target: EventTarget | null): { x: number; y: number } {
		const rect =
			target instanceof HTMLElement
				? target.getBoundingClientRect()
				: { left: 0, bottom: 0 }
		return { x: rect.left, y: rect.bottom }
	}

	function onMoreClick(event: MouseEvent, block: TimelineBlock) {
		event.stopPropagation()
		flushNudge()
		openMenu(block, belowBlock(event.currentTarget))
	}

	function onContextMenu(event: MouseEvent, block: TimelineBlock) {
		event.preventDefault()
		// A long press on a touch screen also fires this: it selects the block.
		if (presses.pressed) return
		const fromKeyboard = event.clientX === 0 && event.clientY === 0
		openMenu(
			block,
			fromKeyboard
				? belowBlock(event.currentTarget)
				: { x: event.clientX, y: event.clientY }
		)
	}

	/**
	 * Right-click on empty space: add a block, start or end the day there.
	 * On a touch screen a long press draws a block instead, as it did.
	 */
	function onLaneContextMenu(event: MouseEvent) {
		if (event.target !== event.currentTarget) return
		event.preventDefault()
		if (presses.pressed || !surface.axis || picking || !kind.add) return
		const actions = emptySpaceActions(
			surface.timeAt(event.clientY),
			surface.snapOptions(event, blocks, null),
			surface.axis.end,
			dayMarks(),
			kind.addLabel
		)
		if (actions.length === 0) return
		const menu = new Menu()
		for (const action of actions) {
			menu.addItem((item) => {
				item.setTitle(action.label)
				if (action.kind === 'add') {
					item.setIcon('plus').onClick(() => void pickTaskFor(action.times))
				} else {
					item
						.setIcon(action.mark === 'start' ? 'sunrise' : 'sunset')
						.onClick(() => onmark(action.mark, action.at))
				}
			})
		}
		menu.showAtMouseEvent(event)
	}
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -- drawing a block is pointer-only; a clock can be added from the tracker tab -->
<div
	class="lanes"
	class:copying={copyGhost !== null}
	class:behind
	inert={behind}
	style:left
	style:width
	data-testid={kind.testId}
	bind:this={element}
	onpointerdown={onLanePress}
	oncontextmenu={onLaneContextMenu}
	onpointermove={onLanePointerMove}
	onpointerleave={onLanePointerLeave}
>
	{#if emptyHintAt}
		<p class="empty-hint" style:top="{surface.yOnAxis(emptyHintAt)}px">
			{kind.emptyHint}
		</p>
	{/if}
	{#each blocks as block (block.id)}
		{@const place = layout.get(block.id)}
		{#if place}
			{@const top = surface.yOnAxis(block.start)}
			{@const issues = issuesOf(block)}
			{@const blockLeft = across(place.column, place.columns)}
			{@const blockWidth = across(place.span, place.columns)}
			<LaneBlock
				{block}
				times={timesOf(block)}
				label={kind.labelOf(block)}
				title={tooltip(block, issues)}
				color={colorOf(block.key.taskName)}
				iconIds={iconsOf(block)}
				progress={kind.progressOf(block)}
				proposed={kind.isProposed(block)}
				{issues}
				{top}
				height={Math.max(2, surface.yOnAxis(block.end) - top)}
				left={blockLeft}
				width={blockWidth}
				overlap={overlapping.has(block.id)}
				outsideDay={outsideDay.has(block.id)}
				selected={presses.selectedId === block.id}
				revealed={revealedId === block.id}
				dragged={ghost?.id === block.id}
				onpress={(event, edge) => onBlockPress(event, block, edge)}
				onkeydown={(event) => onKeyDown(event, block)}
				oncontextmenu={(event) => onContextMenu(event, block)}
				onmore={(event) => onMoreClick(event, block)}
				onissues={() => openTaskManager(plugin, block.key.taskName)}
			/>
			{@const landing = ghost ?? copyGhost}
			{#if landing?.id === block.id}
				{@const { start, end } = landing.times}
				{@const landingTop = surface.yOnAxis(start)}
				<GhostBlock
					name={block.key.taskName}
					iconIds={iconsOf(block)}
					times={blockLabel({ ...block, start, end: end ?? surface.now }).range}
					color={colorOf(block.key.taskName)}
					top={landingTop}
					height={surface.yOnAxis(end ?? surface.now) - landingTop}
					left={blockLeft}
					width={blockWidth}
				/>
			{/if}
		{/if}
	{/each}
	{#if clickSlot && !drawn}
		{@const slotTop = surface.yOnAxis(clickSlot.start)}
		<div
			class="click-slot"
			aria-hidden="true"
			data-testid={TEST_IDS.timelineClickSlot}
			style:top="{slotTop}px"
			style:height="{surface.yOnAxis(clickSlot.end) - slotTop}px"
		></div>
	{/if}
	{#if drawn}
		{@const drawnTop = surface.yOnAxis(drawn.start)}
		<GhostBlock
			times="{formatTimeOfDay(drawn.start)}–{formatTimeOfDay(drawn.end)}"
			color="var(--interactive-accent)"
			top={drawnTop}
			height={surface.yOnAxis(drawn.end) - drawnTop}
		/>
	{/if}
	{#if incoming}
		{@const { taskName, times } = incoming}
		{@const incomingTop = surface.yOnAxis(times.start)}
		<GhostBlock
			name={taskName}
			iconIds={tagIconsOf(tagsOf(taskName))}
			times="{formatTimeOfDay(times.start)}–{formatTimeOfDay(times.end)}"
			color={colorOf(taskName)}
			top={incomingTop}
			height={surface.yOnAxis(times.end) - incomingTop}
		/>
	{/if}
</div>

<style>
	/*
	 * Blocks stop short of the right edge, so a new clock can always be
	 * drawn there, even beside the clocks of a busy hour.
	 */
	.lanes {
		--draw-space: 24px;
		position: absolute;
		top: 0;
		bottom: 0;
	}

	.lanes.behind {
		opacity: 0.35;
		pointer-events: none;
	}

	:global(body.is-mobile) .lanes {
		--draw-space: 40px;
	}

	.empty-hint {
		position: absolute;
		left: 0;
		right: 0;
		margin: 0;
		padding: 0 1em;
		transform: translateY(-50%);
		text-align: center;
		color: var(--text-faint);
		pointer-events: none;
	}

	/* Over the blocks it crosses, so the whole clock a click adds shows; under
	   the sticky toolbar (4) and a dragged block (5). */
	.click-slot {
		position: absolute;
		z-index: 3;
		left: 0;
		right: 0;
		box-sizing: border-box;
		border: 1px dashed var(--text-faint);
		border-radius: var(--radius-s);
		pointer-events: none;
	}
</style>
