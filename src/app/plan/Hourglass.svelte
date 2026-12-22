<script lang="ts">
	import type { DayCapacity } from 'core/plan/capacity'
	import type { PlanFit } from 'core/plan/planTasks'
	import {
		CAP_HEIGHT as CAP,
		ESTIMATE_STEP,
		NECK_HEIGHT as NECK,
		SLICE_LINE_HEIGHT,
		sliceContent,
		type HourglassLayout,
		type TopSlice,
	} from 'core/plan/hourglass'
	import { stepTypedEstimate } from 'core/plan/estimateField'
	import { formatClockMinutes, formatHoursMinutes } from 'core/model/time'
	import { selectOnFocus } from 'app/kit/selectOnFocus'
	import { arrowStep } from 'app/kit/stepper'

	type Props = {
		layout: HourglassLayout
		capacity: DayCapacity
		fit: PlanFit
		/** The height of each bulb, zoom included, in pixels. */
		bulb: number
		/** Width it may take, in pixels. */
		width: number
		/** The task's sand color. */
		colorOf: (name: string) => string
		/** Sand falls only while the day goes on. */
		review: boolean
		/** A slice dragged to this many minutes, not written yet. */
		onpreview: (name: string, minutes: number) => void
		/** A drag ended where it began, or was interrupted. */
		oncancel: () => void
		/** A drag ended on this many minutes. */
		oncommit: (name: string, minutes: number) => void
		onstep: (name: string, minutes: number) => void
		/** An estimate typed in its field; false when it cannot be read. */
		ontype: (name: string, text: string) => boolean
		onmenu: (name: string, event: MouseEvent) => void
		/** Now, in minutes after the note's midnight, for the now line's label. */
		nowMinutes: number
	}

	const {
		layout,
		capacity,
		fit,
		bulb,
		width,
		colorOf,
		review,
		onpreview,
		oncancel,
		oncommit,
		onstep,
		ontype,
		onmenu,
		nowMinutes,
	}: Props = $props()

	const NECK_HALF = 2.5
	const MOUND_HEIGHT = 14
	const NECK_LABEL_TOP = 3
	const MARKS_HEIGHT = 22
	const UNTRACKED = 'var(--background-modifier-border-hover)'

	const glassWidth = $derived(Math.max(200, Math.min(360, width - 72)))
	const height = $derived(2 * bulb + 2 * NECK)
	const scale = $derived(bulb / Math.max(1, capacity.capacity))
	const nowY = $derived(Math.min(bulb, capacity.gone * scale))
	const need = $derived(layout.top.reduce((sum, s) => sum + s.minutes, 0))
	const sandTop = $derived(bulb - need * scale)
	/** Above both the now line and the sand, clear of the slices' controls. */
	const marksY = $derived(Math.max(2, Math.min(nowY, sandTop) - MARKS_HEIGHT))
	/** What the marks leave of the time gone, for its own label. */
	const goneRoom = $derived(review ? nowY : marksY)
	const pileTop = $derived(height - capacity.gone * scale)

	const glassPath = $derived.by(() => {
		const W = glassWidth
		const H = bulb
		const T = NECK
		const n = NECK_HALF
		const G = height
		const r = 36
		const mid = W / 2
		return [
			`M0,${r} Q0,0 ${r},0 H${W - r} Q${W},0 ${W},${r} V${H}`,
			`C${W},${H + T * 0.5} ${mid + n},${H + T * 0.55} ${mid + n},${H + T}`,
			`C${mid + n},${H + T * 1.45} ${W},${H + T * 1.5} ${W},${H + 2 * T}`,
			`V${G - r} Q${W},${G} ${W - r},${G} H${r} Q0,${G} 0,${G - r} V${H + 2 * T}`,
			`C0,${H + T * 1.5} ${mid - n},${H + T * 1.45} ${mid - n},${H + T}`,
			`C${mid - n},${H + T * 0.55} 0,${H + T * 0.5} 0,${H} Z`,
		].join(' ')
	})

	/** A heap from wall to wall, highest where the grains land. */
	const moundPath = $derived.by(() => {
		const W = glassWidth
		const H = MOUND_HEIGHT
		return [
			`M0,${H} V${H - 1}`,
			`C${W * 0.28},${H * 0.75} ${W * 0.38},0 ${W / 2},0`,
			`C${W * 0.62},0 ${W * 0.72},${H * 0.75} ${W},${H - 1}`,
			`V${H} Z`,
		].join(' ')
	})

	function sandColor(name: string | null): string {
		return name === null ? UNTRACKED : colorOf(name)
	}

	type Placed<T> = T & { y: number; h: number }

	const topSlices = $derived.by(() => {
		let below = 0
		return layout.top.map((slice): Placed<TopSlice> => {
			const h = slice.minutes * scale
			below += h
			return { ...slice, y: bulb - below, h }
		})
	})

	const bottomSlices = $derived.by(() => {
		let below = 0
		return layout.bottom.map((slice) => {
			const h = slice.minutes * scale
			below += h
			return { ...slice, y: height - below, h }
		})
	})

	const flowColor = $derived(
		review || layout.falling === null ? null : colorOf(layout.falling)
	)
	/** How far the grains fall, and how much longer a tall glass makes it. */
	const fall = $derived(Math.max(0, pileTop - bulb - NECK - 2))
	const slower = $derived(Math.max(1, Math.sqrt(fall / 150)))
	const grains = Array.from({ length: 26 }, (_, i) => ({
		x: (
			(((i * 37) % 17) / 16 - 0.5) *
			(1 + (((i * 29) % 13) / 12) * 2)
		).toFixed(1),
		size: (1 + (((i * 53) % 11) / 10) * 1.6).toFixed(1),
		duration: 0.5 + (((i * 29) % 13) / 12) * 0.35,
		delay: ((((i * 53) % 11) / 10) * 0.85 + i * 0.013).toFixed(2),
		light: i % 4 === 0,
	}))

	let drag: { name: string; y: number; minutes: number; last: number } | null =
		null

	function startDrag(event: PointerEvent, slice: TopSlice) {
		if (event.button !== 0) return
		event.preventDefault()
		const target = event.currentTarget
		if (target instanceof HTMLElement) target.setPointerCapture(event.pointerId)
		drag = {
			name: slice.task.name,
			y: event.clientY,
			minutes: slice.minutes,
			last: slice.minutes,
		}
	}

	function moveDrag(event: PointerEvent) {
		if (!drag) return
		drag.last = Math.max(0, drag.minutes + (drag.y - event.clientY) / scale)
		onpreview(drag.name, drag.last)
	}

	function endDrag() {
		if (!drag) return
		const { name, last, minutes } = drag
		drag = null
		if (Math.abs(last - minutes) >= 1) oncommit(name, last)
		else oncancel()
	}

	/** Drops the drag under way, if any. */
	export function cancelDrag() {
		if (!drag) return
		drag = null
		oncancel()
	}

	type FieldEvent<E> = E & { currentTarget: HTMLInputElement }

	function onFieldBlur(event: FieldEvent<FocusEvent>, slice: TopSlice) {
		const field = event.currentTarget
		const typed = field.value.trim()
		if (typed === slice.estimate) return
		if (!ontype(slice.task.name, typed)) field.value = slice.estimate
	}

	function onFieldKey(event: FieldEvent<KeyboardEvent>, slice: TopSlice) {
		const field = event.currentTarget
		const direction = arrowStep(event)
		if (direction) {
			event.preventDefault()
			const current = slice.task.estimate ?? 0
			field.value = stepTypedEstimate(field.value, current, direction)
		}
		if (event.key === 'Enter') field.blur()
		if (event.key === 'Escape') {
			field.value = slice.estimate
			field.blur()
		}
	}

	function onHandleKey(event: KeyboardEvent, name: string) {
		const step = event.shiftKey ? ESTIMATE_STEP : 5
		if (event.key === 'ArrowUp') onstep(name, step)
		else if (event.key === 'ArrowDown') onstep(name, -step)
		else return
		event.preventDefault()
	}
</script>

{#snippet line(name: string, amount: string)}
	<div class="line">
		<span class="name">{name}</span>
		<span class="amount">{amount}</span>
	</div>
{/snippet}

<div
	class="hourglass"
	style:width="{glassWidth + 48}px"
	style:height="{height + 2 * CAP}px"
>
	<div class="cap" style:top="0"></div>
	<div class="post left" style:top="{CAP}px" style:height="{height}px"></div>
	<div class="post right" style:top="{CAP}px" style:height="{height}px"></div>
	<div
		class="glass"
		style:left="24px"
		style:top="{CAP}px"
		style:width="{glassWidth}px"
		style:height="{height}px"
		style:clip-path="path('{glassPath}')"
	>
		<div class="gone" style:height="{nowY}px">
			{#if goneRoom >= 18}
				<span style:height="{goneRoom}px"
					>{formatHoursMinutes(capacity.gone)} gone</span
				>
			{/if}
		</div>
		{#each topSlices as slice (slice.task.name)}
			<div
				class="slice"
				style:top="{slice.y}px"
				style:height="{Math.max(1, slice.h)}px"
				style:background={colorOf(slice.task.name)}
			></div>
		{/each}
		{#if flowColor}
			<div
				class="slice"
				style:top="{bulb}px"
				style:height="{NECK + 1}px"
				style:background={flowColor}
			></div>
		{/if}
		{#each bottomSlices as slice (slice.name)}
			<div
				class="slice"
				style:top="{slice.y}px"
				style:height="{slice.h}px"
				style:background={sandColor(slice.name)}
			></div>
		{/each}
		{#if flowColor}
			<!-- A pixel into the pile, over the line its top slice draws. -->
			<div
				class="slice mound"
				style:top="{pileTop + 1 - MOUND_HEIGHT}px"
				style:height="{MOUND_HEIGHT}px"
				style:clip-path="path('{moundPath}')"
				style:background={flowColor}
			></div>
			<div
				class="stream"
				style:left="{glassWidth / 2}px"
				style:top="{bulb + NECK - 4}px"
				style:--fall="{fall}px"
			>
				{#each grains as grain, index (index)}
					<span
						class="grain"
						style:left="{grain.x}px"
						style:width="{grain.size}px"
						style:height="{grain.size}px"
						style:background={flowColor}
						style:opacity={grain.light ? 0.7 : 1}
						style:animation-duration="{(grain.duration * slower).toFixed(2)}s"
						style:animation-delay="-{grain.delay}s"
					></span>
				{/each}
			</div>
		{/if}
		<div class="grain-texture"></div>
		<div
			class="shine"
			style:top="22px"
			style:height="{Math.max(0, bulb - 40)}px"
		></div>
		<div
			class="shine"
			style:top="{bulb + 2 * NECK + 16}px"
			style:height="{Math.max(0, bulb - 40)}px"
		></div>
		{#if fit.over <= 0 && sandTop - nowY >= 18}
			<div class="free" style:top="{nowY}px" style:height="{sandTop - nowY}px">
				<span>{formatHoursMinutes(-fit.over)} free</span>
			</div>
		{/if}
		{#if fit.over > 0 && !review}
			<div
				class="over"
				style:top="{Math.max(0, sandTop)}px"
				style:height="{Math.max(18, nowY - Math.max(0, sandTop))}px"
			></div>
		{/if}
		{#if !review}
			<div class="now" style:top="{nowY}px"></div>
			<div class="marks" style:top="{marksY}px">
				<span class="now-mark">Now {formatClockMinutes(nowMinutes)}</span>
				{#if fit.over > 0}
					<span class="over-mark">{formatHoursMinutes(fit.over)} over</span>
				{/if}
			</div>
		{/if}
		{#each topSlices as slice (slice.task.name)}
			{@const content = sliceContent(slice.h)}
			<!-- svelte-ignore a11y_no_static_element_interactions -->
			<div
				class="label"
				style:--line="{SLICE_LINE_HEIGHT}px"
				style:top="{slice.y}px"
				style:height="{slice.h}px"
				oncontextmenu={(event) => onmenu(slice.task.name, event)}
			>
				{#if content.kind === 'full'}
					<div class="content" style:--name-lines={content.nameLines}>
						<div class="text">
							<div class="name">{slice.task.name}</div>
							<div class="amount">
								{slice.left} of
								<input
									class="estimate"
									type="text"
									aria-label="Estimate of {slice.task.name}"
									value={slice.estimate}
									size={Math.max(3, slice.estimate.length)}
									use:selectOnFocus
									onblur={(event) => onFieldBlur(event, slice)}
									onkeydown={(event) => onFieldKey(event, slice)}
								/>
							</div>
						</div>
						<button
							type="button"
							aria-label="Lower the estimate of {slice.task
								.name} by {ESTIMATE_STEP} minutes"
							onclick={() => onstep(slice.task.name, -ESTIMATE_STEP)}>−</button
						>
						<button
							type="button"
							aria-label="Raise the estimate of {slice.task
								.name} by {ESTIMATE_STEP} minutes"
							onclick={() => onstep(slice.task.name, ESTIMATE_STEP)}>+</button
						>
					</div>
				{:else if content.kind === 'small'}
					{@render line(slice.task.name, `${slice.left} of ${slice.estimate}`)}
				{/if}
			</div>
			{#if !review}
				<button
					type="button"
					class="handle"
					style:top="{slice.y - 5}px"
					aria-label="Resize what is left of {slice.task.name}"
					onpointerdown={(event) => startDrag(event, slice)}
					onpointermove={moveDrag}
					onpointerup={endDrag}
					onpointercancel={cancelDrag}
					onkeydown={(event) => onHandleKey(event, slice.task.name)}
				></button>
			{/if}
		{/each}
		{#if flowColor && layout.inNeck !== null}
			{@const name = layout.inNeck}
			<!-- svelte-ignore a11y_no_static_element_interactions -->
			<div
				class="label in-neck"
				style:--line="{SLICE_LINE_HEIGHT}px"
				style:top="{bulb + NECK_LABEL_TOP}px"
				style:height="{SLICE_LINE_HEIGHT}px"
				oncontextmenu={(event) => onmenu(name, event)}
			>
				<div class="line"><span class="name">{name}</span></div>
			</div>
		{/if}
		{#each bottomSlices as slice (slice.name)}
			{@const content = sliceContent(slice.h)}
			<!-- svelte-ignore a11y_no_static_element_interactions -->
			<div
				class="label"
				class:untracked={slice.name === null}
				style:--line="{SLICE_LINE_HEIGHT}px"
				style:top="{slice.y}px"
				style:height="{slice.h}px"
				oncontextmenu={(event) => {
					if (slice.name !== null) onmenu(slice.name, event)
				}}
			>
				{#if content.kind === 'full'}
					<div class="content" style:--name-lines={content.nameLines}>
						<div class="text">
							<div class="name">{slice.label}</div>
							<div class="amount">{slice.amount}</div>
						</div>
					</div>
				{:else if content.kind === 'small'}
					{@render line(slice.label, slice.amount)}
				{/if}
			</div>
		{/each}
	</div>
	<svg
		class="outline"
		aria-hidden="true"
		style:left="24px"
		style:top="{CAP}px"
		width={glassWidth}
		{height}
		viewBox="0 0 {glassWidth} {height}"
	>
		<path d={glassPath} />
	</svg>
	<div class="cap" style:top="{CAP + height}px"></div>
</div>

<style>
	.hourglass {
		position: relative;
		margin: 0 auto;
	}

	.cap {
		position: absolute;
		left: 0;
		right: 0;
		height: 16px;
		border-radius: 8px;
		background: linear-gradient(180deg, #9a7653, #6b4f37 55%, #4f3a28);
		box-shadow: 0 3px 8px rgba(0, 0, 0, 0.35);
		z-index: 5;
	}

	.post {
		position: absolute;
		width: 7px;
		border-radius: 4px;
		background: linear-gradient(90deg, #4f3a28, #8a6a4c 45%, #4f3a28);
	}

	.post.left {
		left: 10px;
	}

	.post.right {
		right: 10px;
	}

	.glass {
		position: absolute;
		background:
			linear-gradient(
				90deg,
				rgba(255, 255, 255, 0.05),
				rgba(255, 255, 255, 0.015) 35%,
				transparent 65%,
				rgba(255, 255, 255, 0.04)
			),
			var(--background-secondary);
	}

	.outline {
		position: absolute;
		overflow: visible;
		pointer-events: none;
		z-index: 4;
	}

	.outline path {
		fill: none;
		stroke: var(--background-modifier-border-focus);
		stroke-width: 1.5;
	}

	.gone {
		position: absolute;
		left: 0;
		right: 0;
		top: 0;
		background: rgba(0, 0, 0, 0.18);
		color: var(--text-muted);
		font-size: var(--font-ui-smaller);
	}

	.gone span {
		display: flex;
		align-items: center;
		justify-content: center;
	}

	.slice {
		position: absolute;
		left: 0;
		right: 0;
		box-shadow: inset 0 1px 0 rgba(0, 0, 0, 0.25);
		background-blend-mode: normal;
	}

	.slice::after {
		content: '';
		position: absolute;
		inset: 0;
		background: linear-gradient(
			90deg,
			rgba(0, 0, 0, 0.22),
			transparent 22%,
			rgba(255, 255, 255, 0.06) 40%,
			transparent 70%,
			rgba(0, 0, 0, 0.25)
		);
	}

	.mound {
		box-shadow: none;
	}

	.stream {
		position: absolute;
		width: 0;
		z-index: 1;
	}

	.grain {
		position: absolute;
		top: 0;
		translate: -50%;
		border-radius: 50%;
		animation-name: task-time-tracker-grain;
		animation-timing-function: linear;
		animation-iteration-count: infinite;
	}

	/* Moved by transform alone: animating the top would lay the glass out
	   and paint it again on every frame. */
	@keyframes task-time-tracker-grain {
		from {
			transform: translateY(0);
		}
		to {
			transform: translateY(var(--fall));
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.grain {
			animation: none;
		}
	}

	/* A small tile repeated: a filter over the whole glass would be computed
	   for all of its height, thousands of pixels once zoomed in. */
	.grain-texture {
		position: absolute;
		inset: 0;
		background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='s'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix type='saturate' values='0'/%3E%3C/filter%3E%3Crect width='160' height='160' filter='url(%23s)'/%3E%3C/svg%3E");
		mix-blend-mode: soft-light;
		opacity: 0.55;
		pointer-events: none;
	}

	.shine {
		position: absolute;
		left: 16px;
		width: 9px;
		border-radius: 5px;
		background: linear-gradient(
			180deg,
			rgba(255, 255, 255, 0.16),
			rgba(255, 255, 255, 0.03)
		);
		pointer-events: none;
		z-index: 2;
	}

	.free,
	.over {
		position: absolute;
		left: 0;
		right: 0;
		display: flex;
		align-items: center;
		font-size: var(--font-ui-smaller);
		pointer-events: none;
		z-index: 2;
	}

	.free {
		justify-content: center;
		color: var(--text-muted);
	}

	.over {
		box-sizing: border-box;
		border-top: 2px solid var(--text-error);
		background: repeating-linear-gradient(
			45deg,
			color-mix(in srgb, var(--text-error) 60%, transparent) 0 3px,
			color-mix(in srgb, var(--text-error) 12%, transparent) 3px 8px
		);
		z-index: 3;
	}

	.now {
		position: absolute;
		left: 0;
		right: 0;
		height: 0;
		border-top: 2px dashed var(--text-normal);
		z-index: 4;
	}

	.marks {
		position: absolute;
		left: 10px;
		right: 10px;
		display: flex;
		justify-content: space-between;
		font-size: var(--font-ui-smaller);
		font-weight: var(--font-semibold);
		pointer-events: none;
		z-index: 4;
	}

	.marks span {
		border-radius: var(--radius-s);
		padding: 0 5px;
	}

	.now-mark {
		color: var(--background-primary);
		background: var(--text-normal);
	}

	.over-mark {
		color: var(--text-on-accent);
		background: var(--text-error);
	}

	/* Clipped without becoming a scroller, which would keep the text from
	   following the view (see .content). */
	.label {
		position: absolute;
		left: 0;
		right: 0;
		display: flex;
		align-items: center;
		padding: 0 18px;
		box-sizing: border-box;
		overflow: clip;
		z-index: 3;
		color: #fff;
		text-shadow: 0 1px 2px rgba(0, 0, 0, 0.6);
		font-size: var(--font-ui-smaller);
		line-height: var(--line);
	}

	/* Its gray follows the theme, unlike the sand's colors. */
	.label.untracked {
		color: var(--text-normal);
		text-shadow: none;
	}

	/* The glass narrows fast below the bulb: a long name stays between its
	   walls. */
	.label.in-neck {
		justify-content: center;
		padding: 0 15%;
	}

	/* In a slice taller than the view, the text stays in sight. */
	.content {
		position: sticky;
		top: 8px;
		bottom: 8px;
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 6px;
	}

	.text {
		flex: 1;
		min-width: 0;
	}

	.name {
		font-weight: var(--font-semibold);
	}

	.content .name {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: var(--name-lines);
		line-clamp: var(--name-lines);
		overflow: hidden;
		overflow-wrap: anywhere;
	}

	.amount {
		white-space: nowrap;
	}

	.line {
		display: flex;
		gap: 6px;
		min-width: 0;
		white-space: nowrap;
	}

	.line .name,
	.line .amount {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	/* In a narrow sidebar the amount gives way before the name. */
	.line .amount {
		flex-shrink: 100;
	}

	.label .estimate {
		field-sizing: content;
		width: auto;
		min-width: 2ch;
		height: var(--line);
		min-height: 0;
		padding: 0 4px;
		border: 0;
		border-radius: var(--radius-s);
		background: rgba(0, 0, 0, 0.3);
		color: inherit;
		font-size: inherit;
		line-height: inherit;
		text-align: center;
		font-variant-numeric: tabular-nums;
	}

	.label button {
		height: 22px;
		min-width: 22px;
		padding: 0 6px;
		border-radius: var(--radius-s);
		background: rgba(0, 0, 0, 0.3);
		color: #fff;
		box-shadow: none;
		flex: none;
	}

	.handle {
		position: absolute;
		left: 0;
		right: 0;
		height: 10px;
		padding: 0;
		border: 0;
		border-radius: 0;
		background: transparent;
		box-shadow: none;
		cursor: ns-resize;
		z-index: 4;
		touch-action: none;
	}

	.handle:hover,
	.handle:focus-visible {
		border-top: 2px solid var(--text-normal);
	}
</style>
