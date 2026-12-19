<script lang="ts">
	import type { DayCapacity } from 'core/plan/capacity'
	import type { PlanFit } from 'core/plan/planTasks'
	import {
		ESTIMATE_STEP,
		sliceContent,
		type HourglassLayout,
		type TopSlice,
	} from 'core/plan/hourglass'
	import { formatHoursMinutes } from 'core/model/time'
	import { formatClockMinutes } from 'core/model/time'

	type Props = {
		layout: HourglassLayout
		capacity: DayCapacity
		fit: PlanFit
		/** Height of the room the hourglass fills at zoom 1, in pixels. */
		room: number
		/** Width it may take, in pixels. */
		width: number
		zoom: number
		/** The task's sand color. */
		colorOf: (name: string) => string
		/** Sand falls only while the day goes on. */
		review: boolean
		/** A slice dragged to this cost, not written yet. */
		onpreview: (name: string, cost: number) => void
		/** A drag ended on this cost. */
		oncommit: (name: string, cost: number) => void
		onstep: (name: string, minutes: number) => void
		onmenu: (name: string, event: MouseEvent) => void
		/** Now, in minutes after the note's midnight, for the now line's label. */
		nowMinutes: number
	}

	const {
		layout,
		capacity,
		fit,
		room,
		width,
		zoom,
		colorOf,
		review,
		onpreview,
		oncommit,
		onstep,
		onmenu,
		nowMinutes,
	}: Props = $props()

	const NECK = 52
	const NECK_HALF = 6
	const CAP = 16
	const UNTRACKED = 'var(--background-modifier-border-hover)'

	const glassWidth = $derived(Math.max(200, Math.min(360, width - 72)))
	const bulb = $derived(
		Math.max(120, (room - 2 * NECK - 2 * CAP - 24) / 2) * zoom
	)
	const height = $derived(2 * bulb + 2 * NECK)
	const scale = $derived(bulb / Math.max(1, capacity.capacity))
	const nowY = $derived(Math.min(bulb, capacity.gone * scale))
	const need = $derived(layout.top.reduce((sum, s) => sum + s.minutes, 0))
	const sandTop = $derived(bulb - need * scale)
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

	function sand(colors: string[], striped = false): string {
		const [first, second] = colors
		if (!first) return UNTRACKED
		if (second) {
			const stops = colors
				.map((c, i) => `${c} ${i * 6}px ${(i + 1) * 6}px`)
				.join(',')
			return `repeating-linear-gradient(135deg,${stops})`
		}
		return striped
			? `repeating-linear-gradient(135deg,${first} 0 4px,color-mix(in srgb,${first} 35%,transparent) 4px 8px)`
			: first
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
		layout.falling === null ? null : colorOf(layout.falling)
	)
	const grains = Array.from({ length: 26 }, (_, i) => ({
		x: (
			(((i * 37) % 17) / 16 - 0.5) *
			(3 + (((i * 29) % 13) / 12) * 4)
		).toFixed(1),
		size: (1 + (((i * 53) % 11) / 10) * 1.6).toFixed(1),
		duration: (0.5 + (((i * 29) % 13) / 12) * 0.35).toFixed(2),
		delay: ((((i * 53) % 11) / 10) * 0.85 + i * 0.013).toFixed(2),
		light: i % 4 === 0,
	}))

	let drag: { name: string; y: number; cost: number; last: number } | null =
		null

	function startDrag(event: PointerEvent, slice: TopSlice) {
		if (event.button !== 0) return
		event.preventDefault()
		const target = event.currentTarget
		if (target instanceof HTMLElement) target.setPointerCapture(event.pointerId)
		drag = {
			name: slice.task.name,
			y: event.clientY,
			cost: slice.minutes,
			last: slice.minutes,
		}
	}

	function moveDrag(event: PointerEvent) {
		if (!drag) return
		drag.last = Math.max(0, drag.cost + (drag.y - event.clientY) / scale)
		onpreview(drag.name, drag.last)
	}

	function endDrag() {
		if (!drag) return
		const { name, last, cost } = drag
		drag = null
		if (Math.abs(last - cost) >= 1) oncommit(name, last)
		else onpreview(name, cost)
	}

	function onHandleKey(event: KeyboardEvent, name: string) {
		const step = event.shiftKey ? ESTIMATE_STEP : 5
		if (event.key === 'ArrowUp') onstep(name, step)
		else if (event.key === 'ArrowDown') onstep(name, -step)
		else return
		event.preventDefault()
	}
</script>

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
			{#if nowY >= 26}
				<span>{formatHoursMinutes(capacity.gone)} gone</span>
			{/if}
		</div>
		{#each topSlices as slice (slice.task.name)}
			<div
				class="slice"
				style:top="{slice.y}px"
				style:height="{Math.max(1, slice.h)}px"
				style:background={sand([colorOf(slice.task.name)], slice.striped)}
			></div>
		{/each}
		{#if flowColor && topSlices[0]?.task.name === layout.falling}
			<div
				class="slice"
				style:top="{bulb}px"
				style:height="{NECK + 1}px"
				style:background={flowColor}
			></div>
		{/if}
		{#each bottomSlices as slice (slice.label)}
			<div
				class="slice"
				style:top="{slice.y}px"
				style:height="{slice.h}px"
				style:background={sand(slice.names.map(colorOf))}
			></div>
		{/each}
		{#if flowColor && !review}
			<div
				class="mound"
				style:left="{glassWidth / 2 - 55}px"
				style:top="{pileTop - 9}px"
				style:background={flowColor}
			></div>
			<div
				class="stream"
				style:left="{glassWidth / 2}px"
				style:top="{bulb + NECK - 4}px"
				style:height="{Math.max(0, pileTop - bulb - NECK - 2)}px"
			>
				{#each grains as grain, index (index)}
					<span
						class="grain"
						style:left="{grain.x}px"
						style:width="{grain.size}px"
						style:height="{grain.size}px"
						style:background={flowColor}
						style:opacity={grain.light ? 0.7 : 1}
						style:animation-duration="{grain.duration}s"
						style:animation-delay="-{grain.delay}s"
					></span>
				{/each}
			</div>
		{/if}
		<svg class="grain-texture" aria-hidden="true" width="100%" height="100%">
			<filter id="task-time-tracker-sand">
				<feTurbulence
					type="fractalNoise"
					baseFrequency="0.9"
					numOctaves="2"
					stitchTiles="stitch"
				/>
				<feColorMatrix type="saturate" values="0" />
			</filter>
			<rect width="100%" height="100%" filter="url(#task-time-tracker-sand)" />
		</svg>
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
			>
				<span>{formatHoursMinutes(fit.over)} over</span>
			</div>
		{/if}
		{#if !review}
			<div class="now" style:top="{nowY}px">
				<span>Now {formatClockMinutes(nowMinutes)}</span>
			</div>
		{/if}
		{#each topSlices as slice (slice.task.name)}
			{@const content = sliceContent(slice.h)}
			<!-- svelte-ignore a11y_no_static_element_interactions -->
			<div
				class="label"
				style:top="{slice.y}px"
				style:height="{slice.h}px"
				oncontextmenu={(event) => onmenu(slice.task.name, event)}
			>
				{#if content !== 'none'}
					<span class="name" class:small={content === 'small'}
						>{slice.task.name}</span
					>
					<span class="amount">{slice.amount}</span>
				{/if}
				{#if content === 'full'}
					<span class="spacer"></span>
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
					onpointercancel={endDrag}
					onkeydown={(event) => onHandleKey(event, slice.task.name)}
				></button>
			{/if}
		{/each}
		{#each bottomSlices as slice (slice.label)}
			<!-- svelte-ignore a11y_no_static_element_interactions -->
			<div
				class="label"
				style:top="{slice.y}px"
				style:height="{slice.h}px"
				oncontextmenu={(event) => {
					const [only, more] = slice.names
					if (only && !more) onmenu(only, event)
				}}
			>
				{#if sliceContent(slice.h) !== 'none'}
					<span class="name small">{slice.label}</span>
					<span class="amount">{slice.amount}</span>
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
		display: flex;
		align-items: center;
		justify-content: center;
		color: var(--text-faint);
		font-size: var(--font-ui-smaller);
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
		position: absolute;
		width: 110px;
		height: 10px;
		border-radius: 50% 50% 0 0 / 100% 100% 0 0;
	}

	.stream {
		position: absolute;
		width: 0;
		z-index: 1;
	}

	.grain {
		position: absolute;
		top: 0;
		border-radius: 50%;
		animation-name: task-time-tracker-grain;
		animation-timing-function: linear;
		animation-iteration-count: infinite;
	}

	@keyframes task-time-tracker-grain {
		from {
			top: 0%;
		}
		90% {
			opacity: 1;
		}
		to {
			top: 100%;
			opacity: 0.2;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.grain {
			animation: none;
		}
	}

	.grain-texture {
		position: absolute;
		inset: 0;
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
		align-items: flex-start;
		justify-content: flex-end;
		padding: 4px 12px 0 0;
		box-sizing: border-box;
		border-top: 2px solid var(--text-error);
		background: repeating-linear-gradient(
			45deg,
			color-mix(in srgb, var(--text-error) 60%, transparent) 0 3px,
			color-mix(in srgb, var(--text-error) 12%, transparent) 3px 8px
		);
		z-index: 3;
	}

	.over span {
		color: var(--text-on-accent);
		background: var(--text-error);
		border-radius: var(--radius-s);
		padding: 1px 6px;
		font-weight: var(--font-semibold);
	}

	.now {
		position: absolute;
		left: 0;
		right: 0;
		height: 0;
		border-top: 2px dashed var(--text-normal);
		z-index: 4;
	}

	.now span {
		position: absolute;
		left: 10px;
		top: -10px;
		font-size: var(--font-ui-smaller);
		font-weight: var(--font-semibold);
		color: var(--background-primary);
		background: var(--text-normal);
		border-radius: var(--radius-s);
		padding: 0 5px;
	}

	.label {
		position: absolute;
		left: 0;
		right: 0;
		display: flex;
		align-items: center;
		gap: 6px;
		padding: 0 18px;
		box-sizing: border-box;
		overflow: hidden;
		z-index: 3;
		color: #fff;
		text-shadow: 0 1px 2px rgba(0, 0, 0, 0.6);
		font-size: var(--font-ui-smaller);
		white-space: nowrap;
	}

	/* In a narrow sidebar the amount gives way before the name. */
	.label .name {
		flex: 0 1 auto;
		min-width: min(40%, 6em);
		font-weight: var(--font-semibold);
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.label .amount {
		flex: 0 4 auto;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		opacity: 0.9;
	}

	.label .spacer {
		flex: 1;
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
