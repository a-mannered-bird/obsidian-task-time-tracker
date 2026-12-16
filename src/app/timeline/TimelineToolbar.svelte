<script lang="ts">
	import { Menu } from 'obsidian'
	import type { Snippet } from 'svelte'
	import { formatTimelineDay, ZOOM_MAX, ZOOM_MIN } from 'core/tracking/timeline'
	import {
		TIMELINE_LAYOUT_LABELS,
		TIMELINE_LAYOUTS,
		type TimelineLayer,
		type TimelineLayout,
	} from 'core/tracking/timelineLayout'
	import { icon } from 'app/kit/icon'
	import { instantTooltip, type TooltipHint } from 'app/kit/tooltip'

	type Props = {
		date: Date
		/** Pixels per hour. */
		zoom: number
		/** Whether the note has anything to fit the view to. */
		fittable: boolean
		layout: TimelineLayout
		/** What is in front when shown one at a time. */
		layer: TimelineLayer
		/** The day's totals, in the tooltip of each layer's name. */
		totals: Record<TimelineLayer, string | null>
		/** CSS widths of the lanes shown side by side. */
		widths: Record<TimelineLayer, string>
		onlayout: (layout: TimelineLayout) => void
		onlayer: (layer: TimelineLayer) => void
		onzoom: (factor: number) => void
		onfit: () => void
		onplantomorrow: () => void
		/** What the Plan tomorrow button says besides its name. */
		planTomorrowHint: TooltipHint
		/** Between the controls and the names of the lanes, sticking with them. */
		children?: Snippet
		element?: HTMLElement
		height?: number
	}

	let {
		date,
		zoom,
		fittable,
		layout,
		layer,
		totals,
		widths,
		onlayout,
		onlayer,
		onzoom,
		onfit,
		onplantomorrow,
		planTomorrowHint,
		children,
		element = $bindable(),
		height = $bindable(0),
	}: Props = $props()

	const ZOOM_BUTTON_FACTOR = 1.5
	const LAYERS: { layer: TimelineLayer; label: string }[] = [
		{ layer: 'plan', label: 'Plan' },
		{ layer: 'tracked', label: 'Tracked' },
	]
	const LAYOUT_ICONS: Record<TimelineLayout, string> = {
		'side-by-side': 'columns-2',
		'one-at-a-time': 'layers-2',
		'tracked-only': 'clock',
	}

	function chooseLayout(event: MouseEvent) {
		const menu = new Menu()
		for (const choice of TIMELINE_LAYOUTS) {
			menu.addItem((item) =>
				item
					.setTitle(TIMELINE_LAYOUT_LABELS[choice])
					.setIcon(LAYOUT_ICONS[choice])
					.setChecked(choice === layout)
					.onClick(() => onlayout(choice))
			)
		}
		const button = event.currentTarget
		if (!(button instanceof HTMLElement)) return
		const { left, bottom } = button.getBoundingClientRect()
		menu.showAtPosition({ x: left, y: bottom })
	}
</script>

<div class="timeline-toolbar" bind:this={element} bind:offsetHeight={height}>
	<div class="controls">
		<span class="timeline-day">{formatTimelineDay(date)}</span>
		{#if layout === 'one-at-a-time'}
			<div class="layer-switch" role="group" aria-label="Show">
				{#each LAYERS as choice (choice.layer)}
					<button
						aria-pressed={choice.layer === layer}
						use:instantTooltip={() => [totals[choice.layer]]}
						onclick={() => onlayer(choice.layer)}>{choice.label}</button
					>
				{/each}
			</div>
		{/if}
		<div class="view-buttons">
			<button
				class="clickable-icon"
				aria-label="Plan tomorrow"
				use:instantTooltip={planTomorrowHint}
				use:icon={'calendar-plus'}
				onclick={onplantomorrow}
			></button>
			<button
				class="clickable-icon"
				aria-label="Timeline layout: {TIMELINE_LAYOUT_LABELS[layout]}"
				use:icon={LAYOUT_ICONS[layout]}
				onclick={chooseLayout}
			></button>
			<button
				class="clickable-icon"
				aria-label="Zoom out"
				use:icon={'zoom-out'}
				disabled={zoom <= ZOOM_MIN}
				onclick={() => onzoom(1 / ZOOM_BUTTON_FACTOR)}
			></button>
			<button
				class="clickable-icon"
				aria-label="Zoom in"
				use:icon={'zoom-in'}
				disabled={zoom >= ZOOM_MAX}
				onclick={() => onzoom(ZOOM_BUTTON_FACTOR)}
			></button>
			<button
				class="clickable-icon"
				aria-label="Fit the day"
				use:icon={'fold-vertical'}
				disabled={!fittable}
				onclick={onfit}
			></button>
		</div>
	</div>
	{@render children?.()}
	{#if layout === 'side-by-side'}
		<div class="lane-names">
			{#each LAYERS as { layer, label } (layer)}
				<span class="lane-name" style:width={widths[layer]}
					><span
						class:task-time-tracker-has-tooltip={totals[layer] !== null}
						use:instantTooltip={() => [totals[layer]]}>{label}</span
					></span
				>
			{/each}
		</div>
	{/if}
</div>

<style>
	.timeline-toolbar {
		position: sticky;
		top: 0;
		z-index: 4;
		padding: 0.25em 0;
		background: var(--timeline-page);
		/* Sticks below the panel's top padding (DailyView's .tab-panel), so
		   the grid would show through that band: the shadow covers it. */
		box-shadow: 0 calc(-1 * var(--size-4-2)) 0 var(--timeline-page);
	}

	.controls {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: flex-end;
		gap: 0.25em;
	}

	.timeline-day {
		margin-right: auto;
		font-size: var(--font-ui-smaller);
		color: var(--text-muted);
		font-weight: var(--font-semibold);
	}

	/* Together on a line of their own where a narrow panel lacks the room. */
	.view-buttons {
		display: flex;
		gap: 0.25em;
	}

	:global(body:not(.is-mobile)) .view-buttons .clickable-icon {
		padding: var(--size-2-1);
	}

	.layer-switch {
		display: flex;
		gap: 1px;
		padding: 1px;
		border-radius: var(--button-radius);
		background: var(--background-modifier-border);
	}

	.layer-switch button {
		height: auto;
		padding: 0.2em 0.5em;
		border: none;
		box-shadow: none;
		background: transparent;
		color: var(--text-muted);
		font-size: var(--font-ui-smaller);
	}

	.layer-switch button[aria-pressed='true'] {
		background: var(--interactive-accent);
		color: var(--text-on-accent);
	}

	/* Over the lanes, past the labels of the hours: the timeline's own size. */
	.lane-names {
		display: flex;
		font-size: var(--font-ui-smaller);
		color: var(--text-muted);
	}

	.lane-name:first-child {
		margin-left: var(--gutter);
	}

	.lane-name {
		overflow: hidden;
		text-align: center;
		white-space: nowrap;
		text-overflow: ellipsis;
	}
</style>
