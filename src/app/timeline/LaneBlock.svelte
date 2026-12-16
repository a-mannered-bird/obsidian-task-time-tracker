<script lang="ts">
	import type { TaskIssue } from 'core/index/issues'
	import type { SlotProgress } from 'core/model/plannedTime'
	import { isReversed } from 'core/model/intervals'
	import type { ClockTimes } from 'core/model/types/tasks'
	import {
		blockLabel,
		type DragEdge,
		type TimelineBlock,
	} from 'core/tracking/timeline'
	import { icon } from 'app/kit/icon'
	import IssueButton from 'app/manage/IssueButton.svelte'
	import BlockText from './BlockText.svelte'

	type Props = {
		block: TimelineBlock
		/** The times its line holds, or is being given. */
		times: ClockTimes
		/** Accessible name: the task and its times. */
		label: string
		title: string
		color: string
		iconIds: string[]
		/** How much of a planned slot is done; null for a clock. */
		progress: SlotProgress | null
		/** Not in the note yet. */
		proposed: boolean
		issues: TaskIssue[]
		/** Position in the lane: px down it, CSS lengths across it. */
		top: number
		height: number
		left: string
		width: string
		overlap: boolean
		outsideDay: boolean
		/** Chosen by a long press on touch screens; its edges grow. */
		selected: boolean
		/** Marked after being asked for. */
		revealed: boolean
		/** Being dragged: its ghost shows where it would land. */
		dragged: boolean
		onpress: (event: PointerEvent, edge: DragEdge) => void
		onkeydown: (event: KeyboardEvent) => void
		oncontextmenu: (event: MouseEvent) => void
		onmore: (event: MouseEvent) => void
		onissues: () => void
	}

	const {
		block,
		times,
		label,
		title,
		color,
		iconIds,
		progress,
		proposed,
		issues,
		top,
		height,
		left,
		width,
		overlap,
		outsideDay,
		selected,
		revealed,
		dragged,
		onpress,
		onkeydown,
		oncontextmenu,
		onmore,
		onissues,
	}: Props = $props()

	/** Shortest block that shows its ⋯ button (18 px and its 3 px inset); a tap opens the same menu. */
	const MORE_BUTTON_MIN_PX = 24
	/** Below this, the gap drawn inside a block would cover nearly all of its color. */
	const SLIVER_MAX_PX = 4

	/** The share of a slot filled by its task's tracked time, all once done. */
	const filled = $derived.by(() => {
		if (!progress) return undefined
		const share = progress.done ? 1 : progress.filledMinutes / progress.minutes
		return `${share * 100}%`
	})

	const shownTimes = $derived.by(() => {
		// Two lines of text and the top padding.
		if (height < 36) return undefined
		const { range, duration } = blockLabel(block)
		return height >= 48 ? `${range} · ${duration}` : range
	})
</script>

<div
	class="block"
	class:planned={progress !== null}
	class:proposed
	class:running={block.running}
	class:sliver={height < SLIVER_MAX_PX}
	class:reversed={isReversed(times)}
	class:overlap
	class:outside-day={outsideDay}
	class:selected
	class:revealed
	aria-current={revealed ? 'true' : undefined}
	class:dragged
	role="button"
	tabindex="0"
	data-block-id={block.id}
	aria-label={label}
	{title}
	style:--block-color={color}
	style:--filled={filled}
	style:top="{top}px"
	style:height="{height}px"
	style:--block-height="{height}px"
	style:left
	style:width
	onpointerdown={(event) => onpress(event, 'move')}
	{onkeydown}
	{oncontextmenu}
>
	<div
		class="handle handle-start"
		aria-hidden="true"
		onpointerdown={(event) => onpress(event, 'start')}
	></div>
	<BlockText
		name={height >= 16 ? block.key.taskName : undefined}
		{iconIds}
		times={shownTimes}
	/>
	{#if height >= MORE_BUTTON_MIN_PX}
		{#if issues.length > 0}
			<!-- svelte-ignore a11y_no_static_element_interactions -- only keeps presses and keys on the button from reaching the block -->
			<span
				class="block-issues"
				onpointerdown={(event) => event.stopPropagation()}
				onkeydown={(event) => event.stopPropagation()}
			>
				<IssueButton
					name={label}
					{issues}
					opens="the task manager"
					onclick={onissues}
				/>
			</span>
		{/if}
		<button
			class="block-more"
			tabindex="-1"
			aria-label="More actions for {label}"
			use:icon={'more-horizontal'}
			onpointerdown={(event) => event.stopPropagation()}
			onclick={onmore}
		></button>
	{/if}
	<div
		class="handle handle-end"
		aria-hidden="true"
		onpointerdown={(event) => onpress(event, 'end')}
	></div>
</div>

<style>
	.block {
		position: absolute;
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		overflow: hidden;
		/* The text sits off the top edge once the block has room for it, and
		   stays centered in a block only just tall enough for its name. */
		padding: clamp(0px, calc((var(--block-height, 0px) - 16px) / 2), 4px) 6px 0
			7px;
		/*
		 * Only the left side is a border: `overflow: hidden` keeps the edge
		 * handles inside the padding box, so a top or bottom border would be a
		 * strip that moves the block instead of resizing it. The gap between
		 * touching blocks is drawn inside instead.
		 */
		border-left: 3px solid var(--block-color);
		box-shadow: inset 0 0 0 1px var(--timeline-background);
		border-radius: var(--radius-s);
		background: color-mix(
			in srgb,
			var(--block-color) 25%,
			var(--timeline-background)
		);
		color: var(--text-normal);
		cursor: grab;
		user-select: none;
		-webkit-user-select: none;
		touch-action: pan-y;
		z-index: 1;
	}

	/* A prediction rather than a record: outlined, and filled from the top as
	   its task's time is tracked. */
	.block.planned {
		border-left-style: dashed;
		box-shadow: inset 0 0 0 1px
			color-mix(in srgb, var(--block-color) 45%, var(--timeline-background));
		background: linear-gradient(
			to bottom,
			color-mix(in srgb, var(--block-color) 25%, var(--timeline-background))
				var(--filled),
			color-mix(in srgb, var(--block-color) 7%, var(--timeline-background))
				var(--filled)
		);
	}

	.block.proposed {
		opacity: 0.65;
	}

	.block.sliver {
		box-shadow: none;
		background: var(--block-color);
	}

	.block:focus-visible {
		outline: 2px solid var(--interactive-accent);
		outline-offset: 1px;
		z-index: 3;
	}

	.block.overlap,
	.block.outside-day {
		outline: 2px dashed var(--text-warning);
		outline-offset: -2px;
	}

	/* Outside the line it is drawn as, which an inner outline would cover. */
	.block.reversed {
		outline: 2px dashed var(--text-warning);
		outline-offset: 1px;
	}

	.block.running {
		animation: running-pulse 2s ease-in-out infinite;
	}

	@keyframes running-pulse {
		50% {
			background: color-mix(
				in srgb,
				var(--block-color) 40%,
				var(--timeline-background)
			);
		}
	}

	.block.revealed {
		outline: 3px solid var(--text-accent);
		outline-offset: 2px;
		z-index: 3;
	}

	/* A few flashes to catch the eye; the outline stays. */
	@media (prefers-reduced-motion: no-preference) {
		.block.revealed {
			animation: revealed-flash 0.6s ease-in-out 3;
		}
	}

	@keyframes revealed-flash {
		50% {
			outline-color: transparent;
		}
	}

	.block.dragged {
		opacity: 0.4;
	}

	.block.selected {
		touch-action: none;
		box-shadow: 0 0 0 2px var(--interactive-accent);
		z-index: 3;
	}

	.handle {
		position: absolute;
		left: 0;
		right: 0;
		height: 6px;
		cursor: ns-resize;
		z-index: 1;
	}

	.handle-start {
		top: 0;
	}

	.handle-end {
		bottom: 0;
	}

	.block.running .handle-end {
		box-sizing: border-box;
		border-bottom: 2px dashed var(--block-color);
	}

	/*
	 * Above the edge handles, so a press near the top right corner opens the
	 * menu instead of resizing. Shown while pointing at the block with a mouse; always on
	 * touch, where it is the visible way to the menu.
	 */
	.block-more {
		position: absolute;
		top: 3px;
		right: 3px;
		z-index: 2;
		box-sizing: border-box;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 18px;
		height: 18px;
		padding: 0;
		border: none;
		border-radius: 50%;
		box-shadow: none;
		background: color-mix(
			in srgb,
			var(--block-color) 15%,
			var(--timeline-background)
		);
		color: var(--text-muted);
		cursor: pointer;
		touch-action: manipulation;
	}

	.block-more :global(svg) {
		width: 14px;
		height: 14px;
	}

	.block-more:hover {
		background: color-mix(
			in srgb,
			var(--block-color) 40%,
			var(--timeline-background)
		);
		color: var(--text-normal);
	}

	.block-more:active {
		background: color-mix(
			in srgb,
			var(--block-color) 60%,
			var(--timeline-background)
		);
	}

	/* A finger-sized target around the small round button. */
	:global(body.is-mobile) .block-more::before {
		content: '';
		position: absolute;
		inset: -6px;
	}

	@media (hover: hover) {
		.block-more {
			opacity: 0;
		}

		.block:is(:hover, :focus-visible, .selected) .block-more {
			opacity: 1;
		}
	}

	.block:has(.block-more) {
		--block-corner: 22px;
	}

	/* The plan's lane is narrow: its names only give way to ⋯ once it shows. */
	@media (hover: hover) {
		.block.planned:not(:hover, :focus-visible, .selected) {
			--block-corner: 0;
		}
	}

	/* In the corner, being always shown; above the edge handles like ⋯. */
	.block-issues {
		position: absolute;
		top: 3px;
		right: 3px;
		z-index: 2;
		display: inline-flex;
	}

	.block:has(.block-issues) .block-more {
		right: 24px;
	}

	.block:has(.block-issues) {
		--block-corner: 44px;
	}

	.block.selected .handle {
		height: 18px;
		background: color-mix(in srgb, var(--interactive-accent) 25%, transparent);
	}
</style>
