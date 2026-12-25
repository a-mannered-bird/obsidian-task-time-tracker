<script lang="ts">
	import type { DayCapacity } from 'core/plan/capacity'
	import type { PlanFit } from 'core/plan/planTasks'
	import {
		CAP_HEIGHT as CAP,
		ESTIMATE_STEP,
		FUNNEL_CURVE,
		NECK_HEIGHT as NECK,
		SLICE_LINE_HEIGHT,
		dayEnding,
		funnelOpening,
		litPart,
		sliceContent,
		type BottomSlice,
		type HourglassLayout,
		type SharedTime,
		type TopSlice,
	} from 'core/plan/hourglass'
	import { stepTypedEstimate } from 'core/plan/estimateField'
	import { formatClockMinutes, formatHoursMinutes } from 'core/model/time'
	import { icon } from 'app/kit/icon'
	import { LONG_PRESS_MS, SCROLL_SLOP_PX } from 'app/kit/longPress'
	import { selectOnFocus } from 'app/kit/selectOnFocus'
	import { arrowStep } from 'app/kit/stepper'
	import { instantTooltip, type TooltipHint } from 'app/kit/tooltip'
	import { pulse } from './pulse'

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
		/** The task's icon, from its tags. */
		iconOf: (name: string) => string | null
		/** The day is over: nothing falls, and the neck holds what was not done. */
		ended: boolean
		/** The note is of an earlier day, whose neck closed long ago. */
		past: boolean
		/** How many times each task's layer was told to pulse, by bulb. */
		pulses: Readonly<Record<'top' | 'bottom', Record<string, number>>>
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
		iconOf,
		ended,
		past,
		pulses,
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
	/** How far the caps reach past the glass, on each side. */
	const OVERHANG = 24
	const MARKS_HEIGHT = 22
	const UNTRACKED =
		'color-mix(in srgb, var(--text-muted) 40%, var(--background-secondary))'

	const glassWidth = $derived(
		Math.max(200, Math.min(360, width - 2 * OVERHANG - 24))
	)
	const height = $derived(2 * bulb + 2 * NECK)
	const scale = $derived(bulb / Math.max(1, capacity.capacity))
	const nowY = $derived(Math.min(bulb, capacity.gone * scale))
	const need = $derived(layout.top.reduce((sum, s) => sum + s.minutes, 0))
	const sandTop = $derived(bulb - need * scale)
	/** Above both the now line and the sand, clear of the slices' controls. */
	const marksY = $derived(Math.max(2, Math.min(nowY, sandTop) - MARKS_HEIGHT))
	const ending = $derived(ended ? dayEnding(capacity, need) : null)
	const pileTop = $derived(height - capacity.gone * scale)

	const glassPath = $derived.by(() => {
		const W = glassWidth
		const H = bulb
		const T = NECK
		const n = NECK_HALF
		const G = height
		const r = 10
		const mid = W / 2
		const { neck, wall } = FUNNEL_CURVE
		return [
			`M0,${r} Q0,0 ${r},0 H${W - r} Q${W},0 ${W},${r} V${H}`,
			`C${W},${H + T * (1 - wall)} ${mid + n},${H + T * (1 - neck)} ${mid + n},${H + T}`,
			`C${mid + n},${H + T * (1 + neck)} ${W},${H + T * (1 + wall)} ${W},${H + 2 * T}`,
			`V${G - r} Q${W},${G} ${W - r},${G} H${r} Q0,${G} 0,${G - r} V${H + 2 * T}`,
			`C0,${H + T * (1 + wall)} ${mid - n},${H + T * (1 + neck)} ${mid - n},${H + T}`,
			`C${mid - n},${H + T * (1 - neck)} 0,${H + T * (1 - wall)} 0,${H} Z`,
		].join(' ')
	})

	function sandColor(name: string | null): string {
		return name === null ? UNTRACKED : colorOf(name)
	}

	type Placed<T> = T & { y: number; h: number }

	/**
	 * The slices stacked up from `floor`, on whole pixels so that their
	 * edges look the same at every zoom.
	 */
	function stack<T extends { minutes: number }>(
		slices: readonly T[],
		floor: number
	): Placed<T>[] {
		let below = 0
		return slices.map((slice) => {
			const bottom = Math.round(floor - below)
			below += slice.minutes * scale
			const y = Math.round(floor - below)
			return { ...slice, y, h: bottom - y }
		})
	}

	const topSlices = $derived(stack(layout.top, bulb))
	const bottomSlices = $derived(stack(layout.bottom, height))

	const flow = $derived(layout.flow)
	const flowColor = $derived(flow && sandColor(flow.task))
	/**
	 * The slice under the heap: that of the falling sand, or once nothing falls
	 * the highest, where the last grains landed.
	 */
	const heaped = $derived(
		flow
			? bottomSlices.find((slice) => (slice.task?.name ?? null) === flow.task)
			: bottomSlices.at(-1)
	)
	/**
	 * The heap from wall to wall, highest where the grains land, and its slice
	 * under it. One shape, as two would show a seam between them at some zooms.
	 * A task just started has no slice yet: the heap then goes a pixel into the
	 * pile.
	 */
	const lump = $derived.by(() => {
		const slice = heaped
		const color = slice ? sandColor(slice.task?.name ?? null) : flowColor
		if (!color) return null
		const W = glassWidth
		const H = MOUND_HEIGHT
		const h = Math.max(1, slice?.h ?? 0)
		const path = [
			`M0,${H} C${W * 0.28},${H * 0.75} ${W * 0.38},0 ${W / 2},0`,
			`C${W * 0.62},0 ${W * 0.72},${H * 0.75} ${W},${H}`,
			`V${H + h} H0 Z`,
		].join(' ')
		return {
			y: (slice?.y ?? Math.round(pileTop)) - H,
			h: H + h,
			path,
			color,
			lit: slice ? litOf(slice) : 1,
		}
	})
	const pile = $derived(bottomSlices.filter((slice) => slice !== heaped))
	const ESTIMATE_LABEL_HEIGHT = 15
	const bottomPulses = ({ task }: BottomSlice) =>
		(task && pulses.bottom[task.name]) ?? 0
	const litOf = (slice: BottomSlice) => litPart(slice, layout.estimateLine)
	/** How far right the line's label may go at `y`, as a part of the width. */
	function markEndAt(y: number): number {
		const half = glassWidth / 2
		const opening = funnelOpening(y - bulb - NECK)
		const wall = half + NECK_HALF + (half - NECK_HALF) * opening
		return Math.min(0.91, (wall - 4) / glassWidth)
	}
	/** The line of every estimate, along the layers with one. */
	const estimateLine = $derived.by(() => {
		if (layout.estimateLine === null) return null
		const estimated = bottomSlices.filter((slice) => slice.used !== null)
		const [lowest] = estimated
		const highest = estimated.at(-1)
		if (!lowest || !highest) return null
		const top = lump && highest === heaped ? lump.y : highest.y
		return {
			left: `${layout.estimateLine * 100}%`,
			top,
			height: lowest.y + lowest.h - top,
			markEnd: markEndAt(top - ESTIMATE_LABEL_HEIGHT),
		}
	})
	const estimateHint: TooltipHint = () => [
		'The line is each task’s estimate. It moves in when one is exceeded.',
		'Bright sand is the time spent: short of the line under it, past the line over it.',
	]
	const sharedHint =
		({ title, why, partners }: SharedTime): TooltipHint =>
		() => [title, { aside: why }, ...partners]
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

	type Drag = {
		name: string
		/** Where the pointer landed. */
		x0: number
		y0: number
		/** Where the drag is measured from: where the pointer was once armed. */
		y: number
		minutes: number
		last: number
		touch: boolean
		/** Movement now drags: a mouse, or a finger after the long press. */
		armed: boolean
		timer: number
	}
	let drag: Drag | null = null
	/** The task whose edge a finger holds, after the long press. */
	let held = $state<string | null>(null)

	function startDrag(event: PointerEvent, slice: TopSlice) {
		if (event.button !== 0) return
		cancelDrag()
		event.preventDefault()
		const target = event.currentTarget
		if (target instanceof HTMLElement) target.setPointerCapture(event.pointerId)
		const touch = event.pointerType === 'touch'
		const current: Drag = {
			name: slice.task.name,
			x0: event.clientX,
			y0: event.clientY,
			y: event.clientY,
			minutes: slice.minutes,
			last: slice.minutes,
			touch,
			armed: !touch,
			timer: 0,
		}
		if (touch) {
			current.timer = window.setTimeout(() => {
				current.armed = true
				held = current.name
				navigator.vibrate?.(15)
			}, LONG_PRESS_MS)
		}
		drag = current
	}

	function moveDrag(event: PointerEvent) {
		if (!drag) return
		if (!drag.armed) {
			const { clientX, clientY } = event
			const moved = Math.hypot(clientX - drag.x0, clientY - drag.y0)
			if (moved > SCROLL_SLOP_PX) dropDrag()
			else drag.y = clientY
			return
		}
		drag.last = Math.max(0, drag.minutes + (drag.y - event.clientY) / scale)
		onpreview(drag.name, drag.last)
	}

	function endDrag() {
		if (!drag) return
		const { name, last, minutes, armed } = drag
		dropDrag()
		if (!armed) return
		if (Math.abs(last - minutes) >= 1) oncommit(name, last)
		else oncancel()
	}

	/** Drops the drag under way, if any. */
	export function cancelDrag() {
		const wasArmed = drag?.armed
		dropDrag()
		if (wasArmed) oncancel()
	}

	function dropDrag() {
		window.clearTimeout(drag?.timer)
		drag = null
		held = null
	}

	/**
	 * A long press on an estimate opens no menu: its menu button does, and a
	 * held finger is how its edge starts a drag.
	 */
	let pressedByTouch = false

	/** A held finger would otherwise also open the system's long-press menu. */
	function onHandleContextMenu(event: MouseEvent) {
		if (drag?.touch) event.preventDefault()
	}

	/**
	 * Once a finger holds an edge, its moves drag instead of scrolling. Not
	 * through a Svelte attribute, which would make the listener passive.
	 */
	function dragInsteadOfScroll(element: HTMLElement) {
		const onTouchMove = (event: TouchEvent) => {
			if (drag?.touch && drag.armed && event.cancelable) event.preventDefault()
		}
		element.addEventListener('touchmove', onTouchMove, { passive: false })
		return {
			destroy() {
				element.removeEventListener('touchmove', onTouchMove)
				dropDrag()
			},
		}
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

<!--
	A layer of sand. One with another over it goes a pixel under it, or the
	glass would show between the two when their edge falls between pixels.
-->
{#snippet sand(
	y: number,
	h: number,
	color: string,
	covered: boolean,
	ruled = false,
	leftOver = false,
	pulseCount = 0,
	lit = 1
)}
	<div
		class="slice"
		class:ruled
		class:left-over={leftOver}
		class:covered
		style:top="{covered ? y - 1 : y}px"
		style:height="{covered ? h + 1 : h}px"
		style:--sand={color}
		use:pulse={pulseCount}
	>
		{@render dim(lit)}
	</div>
{/snippet}

{#snippet dim(lit: number)}
	{#if lit < 1}
		<div class="dim" style:left="{lit * 100}%"></div>
	{/if}
{/snippet}

{#snippet drawnAs(shared: SharedTime | null)}
	{#if shared}
		<span
			class="drawn task-time-tracker-has-tooltip"
			aria-label={shared.drawn}
			use:instantTooltip={sharedHint(shared)}>{shared.drawn}</span
		>
	{/if}
{/snippet}

{#snippet title(label: string, task: string | null)}
	{@const id = task === null ? null : iconOf(task)}
	{#if id}<span class="task-icon" aria-hidden="true" use:icon={id}
		></span>{/if}{label}
{/snippet}

{#snippet dayEnded(label: string)}
	<span class="day-ended"
		><span class="task-icon" aria-hidden="true" use:icon={'moon'}
		></span>{label}</span
	>
{/snippet}

{#snippet line(label: string, task: string | null, amount: string)}
	<div class="line">
		<span class="name">{@render title(label, task)}</span>
		<span class="amount">{amount}</span>
	</div>
{/snippet}

<div
	class="hourglass"
	class:ended
	use:dragInsteadOfScroll
	style:width="{glassWidth + 2 * OVERHANG}px"
	style:height="{height + 2 * CAP}px"
>
	<div class="cap" style:top="0"></div>
	<div
		class="collar"
		class:shut={ending?.notDone}
		class:slides={!past}
		style:top="{CAP + bulb + NECK}px"
	>
		{#if ending?.notDone}
			{@render dayEnded(ending.label)}
		{/if}
	</div>
	<div class="post left" style:top="{CAP}px" style:height="{height}px"></div>
	<div class="post right" style:top="{CAP}px" style:height="{height}px"></div>
	<div
		class="glass"
		style:left="{OVERHANG}px"
		style:top="{CAP}px"
		style:width="{glassWidth}px"
		style:height="{height}px"
		style:clip-path="path('{glassPath}')"
	>
		{#if !ended}
			<div class="gone" style:height="{nowY}px">
				{#if marksY >= 18}
					<span style:height="{marksY}px"
						>{formatHoursMinutes(capacity.gone)} gone</span
					>
				{/if}
			</div>
		{/if}
		{#if flowColor && flow?.neckLabel}
			{@render sand(bulb, NECK, flowColor, topSlices.length > 0)}
		{/if}
		{#each topSlices as slice, index (slice.task.name)}
			{@render sand(
				slice.y,
				(ended && index === 0) || slice.task.name === flow?.task
					? slice.h + NECK
					: Math.max(1, slice.h),
				colorOf(slice.task.name),
				index < topSlices.length - 1,
				index > 0,
				true,
				pulses.top[slice.task.name]
			)}
		{/each}
		{#each pile as slice, index (slice.task?.name ?? null)}
			{@render sand(
				slice.y,
				slice.h,
				sandColor(slice.task?.name ?? null),
				lump !== null || index < pile.length - 1,
				index > 0,
				false,
				bottomPulses(slice),
				litOf(slice)
			)}
		{/each}
		{#if lump}
			<div
				class="slice"
				style:top="{lump.y}px"
				style:height="{lump.h}px"
				style:--sand={lump.color}
				style:clip-path="path('{lump.path}')"
				use:pulse={heaped ? bottomPulses(heaped) : 0}
			>
				{@render dim(lump.lit)}
			</div>
		{/if}
		{#if flowColor}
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
		{#if estimateLine}
			<div
				class="estimate-line"
				style:--line-left={estimateLine.left}
				style:top="{estimateLine.top}px"
				style:height="{estimateLine.height}px"
			></div>
			<div
				class="estimate-mark"
				style:--line-left={estimateLine.left}
				style:--mark-end={estimateLine.markEnd}
				style:top="{estimateLine.top - ESTIMATE_LABEL_HEIGHT}px"
				style:line-height="{ESTIMATE_LABEL_HEIGHT}px"
			>
				<span
					class="task-time-tracker-has-tooltip"
					use:instantTooltip={estimateHint}>Estimate</span
				>
			</div>
		{/if}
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
		{#if fit.over > 0 && !ended}
			<div
				class="over"
				style:top="{Math.max(0, sandTop)}px"
				style:height="{Math.max(18, nowY - Math.max(0, sandTop))}px"
			></div>
		{/if}
		{#if !ended}
			<div class="now" style:top="{nowY}px"></div>
			<div class="marks" style:top="{marksY}px">
				<span class="now-mark">Now {formatClockMinutes(nowMinutes)}</span>
				{#if fit.over > 0}
					<span class="over-mark">{formatHoursMinutes(fit.over)} over</span>
				{/if}
			</div>
		{/if}
		{#if ending?.notDone}
			<div class="marks" style:top="{marksY}px">
				<span class="not-done-mark">{ending.notDone}</span>
			</div>
		{:else if ending}
			<div class="run-out" style:height="{bulb}px">
				{@render dayEnded(ending.label)}
			</div>
		{/if}
		{#each topSlices as slice (slice.task.name)}
			{@const content = sliceContent(slice.h)}
			<!-- svelte-ignore a11y_no_static_element_interactions -->
			<div
				class="label left-over"
				style:--line="{SLICE_LINE_HEIGHT}px"
				style:top="{slice.y}px"
				style:height="{slice.h}px"
				onpointerdown={(event) =>
					(pressedByTouch = event.pointerType === 'touch')}
				oncontextmenu={(event) => {
					if (pressedByTouch) event.preventDefault()
					else onmenu(slice.task.name, event)
				}}
			>
				{#if content.kind === 'full'}
					<div class="content" style:--name-lines={content.nameLines}>
						<div class="text">
							<div class="name">
								{@render title(slice.task.name, slice.task.name)}
							</div>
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
						{#if !ended}
							<button
								type="button"
								class="menu-button"
								aria-label="Estimate actions for {slice.task.name}"
								use:icon={'more-horizontal'}
								onclick={(event) => onmenu(slice.task.name, event)}
							></button>
						{/if}
					</div>
				{:else if content.kind === 'small'}
					{@render line(
						slice.task.name,
						slice.task.name,
						`${slice.left} of ${slice.estimate}`
					)}
				{/if}
			</div>
			{#if !ended}
				<button
					type="button"
					class="handle"
					class:held={held === slice.task.name}
					style:top="{slice.y - 5}px"
					aria-label="Resize what is left of {slice.task.name}"
					onpointerdown={(event) => startDrag(event, slice)}
					onpointermove={moveDrag}
					onpointerup={endDrag}
					onpointercancel={cancelDrag}
					oncontextmenu={onHandleContextMenu}
					onkeydown={(event) => onHandleKey(event, slice.task.name)}
				></button>
			{/if}
		{/each}
		{#if flow?.neckLabel}
			{@const { task, neckLabel } = flow}
			<!-- svelte-ignore a11y_no_static_element_interactions -->
			<div
				class="label in-neck"
				class:untracked={task === null}
				style:--line="{SLICE_LINE_HEIGHT}px"
				style:top="{bulb + NECK_LABEL_TOP}px"
				style:height="{SLICE_LINE_HEIGHT}px"
				oncontextmenu={(event) => {
					if (task !== null) onmenu(task, event)
				}}
			>
				<div class="line">
					<span class="name">{@render title(neckLabel, task)}</span>
				</div>
			</div>
		{/if}
		{#each bottomSlices as slice (slice.task?.name ?? null)}
			{@const content = sliceContent(slice.h)}
			<div
				class="label"
				class:untracked={slice.task === null}
				style:--line="{SLICE_LINE_HEIGHT}px"
				style:top="{slice.y}px"
				style:height="{slice.h}px"
			>
				{#if content.kind === 'full'}
					<!-- With room for it, one line less of name lets the time wrap. -->
					{@const wraps = slice.shared !== null && content.nameLines > 1}
					<div
						class="content"
						style:--name-lines={content.nameLines - Number(wraps)}
					>
						<div class="text">
							<div class="name">
								{@render title(slice.label, slice.task?.name ?? null)}
							</div>
							<div class="time" class:wraps>
								<span class="amount">{slice.amount}</span>
								{@render drawnAs(slice.shared)}
							</div>
						</div>
					</div>
				{:else if content.kind === 'small'}
					{@render line(slice.label, slice.task?.name ?? null, slice.amount)}
					{@render drawnAs(slice.shared)}
				{/if}
			</div>
		{/each}
	</div>
	<svg
		class="outline"
		aria-hidden="true"
		style:left="{OVERHANG}px"
		style:top="{CAP}px"
		width={glassWidth}
		{height}
		viewBox="0 0 {glassWidth} {height}"
	>
		<path d={glassPath} />
	</svg>
	<div class="cap bottom" style:top="{CAP + height}px"></div>
</div>

<style>
	/* Obsidian: black slabs in both themes, only their edges change. */
	.hourglass {
		--obsidian-violet: #7f77dd;
		--obsidian-pale: #cecbf6;
		--obsidian-edge: #7f77dd;
		--obsidian-glass-edge: #8f87e6;
		--obsidian-slab: linear-gradient(180deg, #2c2a3a, #08080c);
		position: relative;
		margin: 0 auto;
	}

	:global(.theme-light) .hourglass {
		--obsidian-edge: #3c3489;
		--obsidian-glass-edge: #534ab7;
	}

	.cap {
		position: absolute;
		left: 0;
		right: 0;
		height: 16px;
		box-sizing: border-box;
		overflow: hidden;
		border: 1px solid var(--obsidian-edge);
		border-radius: 4px;
		background: var(--obsidian-slab);
		box-shadow: inset 0 1px 0 var(--obsidian-pale);
		z-index: 5;
	}

	.cap.bottom {
		transform: scaleY(-1);
	}

	/* The light the polished slab reflects: a wide band and a thin one. */
	.cap::before {
		content: '';
		position: absolute;
		top: 0;
		bottom: 0;
		left: 20px;
		width: 52px;
		transform: skewX(-38deg);
		background: linear-gradient(
			90deg,
			var(--obsidian-violet) 0 38px,
			transparent 38px 44px,
			var(--obsidian-pale) 44px
		);
		opacity: 0.42;
	}

	.collar {
		position: absolute;
		left: 50%;
		width: 18px;
		height: 6px;
		box-sizing: border-box;
		transform: translate(-50%, -50%);
		border: 1px solid var(--obsidian-edge);
		border-radius: 3px;
		background: #17142e;
		z-index: 5;
	}

	/* A gate across the neck, holding the sand that did not fall. */
	.collar.shut {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 13em;
		height: 2em;
		overflow: hidden;
		color: #fff;
		font-size: var(--font-ui-smaller);
		font-weight: var(--font-semibold);
	}

	@media (prefers-reduced-motion: no-preference) {
		.collar.shut.slides {
			transition:
				width 300ms ease-out,
				height 300ms ease-out;
		}
	}

	.day-ended {
		flex: none;
		white-space: nowrap;
	}

	/* All the sand fell: the end of the day is told where it was. */
	.run-out {
		position: absolute;
		top: 0;
		left: 0;
		right: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		color: var(--text-muted);
		font-size: var(--font-ui-smaller);
	}

	/* The obsidian loses its violet: the glass is at rest. */
	.ended :is(.cap, .post, .collar) {
		filter: grayscale(0.85);
	}

	.post {
		position: absolute;
		width: 5px;
		box-sizing: border-box;
		border: solid var(--obsidian-edge);
		border-width: 0 1px;
		background: linear-gradient(
			90deg,
			#0b0a12,
			#6a62c4 33%,
			#14122a 66%,
			#08080c
		);
	}

	.post.left {
		left: 9px;
	}

	.post.right {
		right: 9px;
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
			color-mix(in srgb, var(--obsidian-violet) 6%, var(--background-secondary));
	}

	.outline {
		position: absolute;
		overflow: visible;
		pointer-events: none;
		z-index: 4;
	}

	.outline path {
		fill: none;
		stroke: var(--obsidian-glass-edge);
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
		background: var(--sand);
		left: 0;
		right: 0;
	}

	.slice.ruled {
		box-shadow: inset 0 -1px 0 rgba(0, 0, 0, 0.25);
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

	/* The part of the sand past the time spent, towards the estimate. */
	.dim {
		position: absolute;
		top: 0;
		right: 0;
		bottom: 0;
		background: rgba(8, 8, 16, 0.45);
	}

	/*
	 * Darker does not show on sand already dark: its dim part is paler instead.
	 * The clamp is 1 under a lightness of 32, else 0. Without relative colors
	 * (an Obsidian installed long ago), the shade above stays.
	 */
	@supports (background: lch(from red l c h)) {
		.dim {
			background: lch(
				from var(--sand) calc(l * 0.55 + clamp(0, (32 - l) * 1000, 1) * 26)
					calc(c * 0.6) h
			);
		}
	}

	/* Its dark edge keeps it in sight on light sand. */
	.estimate-line {
		position: absolute;
		width: 0;
		/* At the edge, just inside the outline, which would cover it. */
		left: min(var(--line-left), 100% - 4px);
		border-left: 1.5px dashed rgba(255, 255, 255, 0.85);
		filter: drop-shadow(0 0 1px rgba(0, 0, 0, 0.6));
		pointer-events: none;
		z-index: 2;
	}

	/* Starts at the line, or as near it as fits in the glass, which narrows
	   above a full bulb. */
	.estimate-mark {
		position: absolute;
		left: 0;
		width: calc(var(--mark-end) * 100%);
		display: flex;
		pointer-events: none;
		font-size: var(--font-ui-smaller);
		z-index: 3;
	}

	.estimate-mark::before {
		content: '';
		flex: 0 1 calc(var(--line-left) / var(--mark-end));
	}

	/* It can lie on the sand of a layer without an estimate. */
	.estimate-mark span {
		flex: none;
		padding: 0 4px;
		border-radius: var(--radius-s);
		background: color-mix(in srgb, var(--background-primary) 75%, transparent);
		color: var(--text-normal);
		pointer-events: auto;
	}

	.time {
		display: flex;
		column-gap: 6px;
	}

	.time.wraps {
		flex-wrap: wrap;
	}

	/* The first to give way in a narrow sidebar: the amount says more. */
	.drawn {
		flex-shrink: 100000;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		text-decoration-color: currentColor;
		/* Room for the underline, which the clipping would cut. */
		padding-bottom: 3px;
		margin-bottom: -3px;
	}

	/* Not a gap, which would take its room from the amount even with no
	   width left for this text. */
	.line + .drawn {
		text-indent: 6px;
	}

	.time .amount {
		flex: none;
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

	.now-mark,
	.not-done-mark {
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

	/* What was planned and not done: the sand that will not fall. Opaque, or
	   the layers would show through each other where they overlap. */
	.ended .slice.left-over {
		background: color-mix(
			in srgb,
			var(--sand) 40%,
			var(--background-secondary)
		);
	}

	.ended .slice.left-over::before {
		content: '';
		position: absolute;
		top: 0;
		left: 0;
		right: 0;
		height: min(2px, 100%);
		background: var(--sand);
	}

	/* Its first pixel is under the layer above. */
	.ended .slice.left-over.covered::before {
		top: 1px;
	}

	/* These follow the theme, unlike the sand's colors. */
	.label.untracked,
	.ended .label.left-over {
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

	.task-icon {
		margin-right: 3px;
	}

	.task-icon :global(svg) {
		width: 12px;
		height: 12px;
		vertical-align: -1px;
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

	/* In a narrow sidebar the amount gives way before the name: so much more
	   that the name does not lose the fraction of a pixel that would cut it. */
	.line .amount {
		flex-shrink: 100000;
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

	.label .menu-button {
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 0 4px;
		--icon-size: 16px;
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
		/* A swipe from an edge scrolls: only a long press drags it. */
		touch-action: pan-y;
		user-select: none;
		-webkit-user-select: none;
		-webkit-touch-callout: none;
	}

	.handle.held,
	.handle:hover,
	.handle:focus-visible {
		border-top: 2px solid var(--text-normal);
	}
</style>
