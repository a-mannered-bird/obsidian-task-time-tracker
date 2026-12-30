<script lang="ts">
	import type { DayCapacity } from 'core/plan/capacity'
	import type { PlanFit } from 'core/plan/planTasks'
	import {
		CAP_HEIGHT as CAP,
		NECK_HEIGHT as NECK,
		nowLine,
		type GlassShape,
	} from 'core/plan/glassShape'
	import {
		ESTIMATE_STEP,
		SLICE_LINE_HEIGHT,
		dayEnding,
		dayOpening,
		estimateGap,
		litPart,
		sliceContent,
		type BottomSlice,
		type EstimateGap,
		type HourglassLayout,
		type MissUnit,
		type SharedTime,
		type TopSlice,
		type Verdict,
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
		/** The size of the glass, zoom included. */
		shape: GlassShape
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
		/** The day is still to come: no now to mark, and the neck holds its sand. */
		ahead: boolean
		/** What the tags of the misses are told in. */
		missUnit: MissUnit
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
		shape,
		width,
		colorOf,
		iconOf,
		ended,
		past,
		ahead,
		missUnit,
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
	/** How much each strand more widens the neck by, up to a widest one. */
	const NECK_HALF_STEP = 2
	const WIDEST_NECK_HALF = 8
	const MOUND_HEIGHT = 14
	const NECK_LABEL_TOP = 3
	/** How far the caps reach past the glass, on each side. */
	const OVERHANG = 24
	const MARKS_HEIGHT = 22
	/** Kept between the text over the empty glass and its edges. */
	const LABEL_MARGIN = 6
	/** The least height a line of that text shows in, margins included. */
	const LABEL_ROOM = 24
	const UNTRACKED =
		'color-mix(in srgb, var(--text-muted) 40%, var(--background-secondary))'

	const glassWidth = $derived(
		Math.max(200, Math.min(360, width - 2 * OVERHANG - 24))
	)
	const outerWidth = $derived(glassWidth + 2 * OVERHANG)
	/** The height of the top bulb, where the neck begins. */
	const bulb = $derived(shape.top)
	const height = $derived(shape.top + 2 * NECK + shape.bottom)
	const scale = $derived(shape.scale)
	const need = $derived(layout.top.reduce((sum, s) => sum + s.minutes, 0))
	const nowY = $derived(nowLine(shape, { left: capacity.left, need }))
	const sandTop = $derived(bulb - need * scale)
	/** Above both the now line and the sand, clear of the slices' controls. */
	const marksY = $derived(
		Math.max(LABEL_MARGIN, Math.min(nowY, sandTop) - MARKS_HEIGHT)
	)
	const ending = $derived(ended ? dayEnding(capacity, need) : null)
	/** What the closed neck says, over the sand it holds. */
	const gate = $derived.by(() => {
		if (ending) return ending.notDone && { label: ending.label, icon: 'moon' }
		const label = ahead ? dayOpening(capacity, need, layout.flow) : null
		return label && { label, icon: 'sunrise' }
	})
	const pileTop = $derived(height - capacity.gone * scale)

	const flow = $derived(layout.flow)
	/** Several strands need a wider neck to be told apart. */
	const neckHalf = $derived(
		Math.min(
			WIDEST_NECK_HALF,
			NECK_HALF + NECK_HALF_STEP * Math.max(0, flow.length - 1)
		)
	)

	const glassPath = $derived.by(() => {
		const W = glassWidth
		const H = bulb
		const T = NECK
		const n = neckHalf
		const G = height
		const r = 10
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

	/**
	 * The slice under the heap: the highest, unless what falls has no slice yet,
	 * being just started.
	 */
	const heaped = $derived.by(() => {
		const highest = bottomSlices.at(-1)
		const name = highest?.task?.name ?? null
		const falls = flow.some(({ task }) => task === name)
		return flow.length === 0 || falls ? highest : undefined
	})
	/** The strands of the funnel, from the left. */
	const funnel = $derived(
		flow.map(({ task }, index) => ({
			task,
			color: sandColor(task),
			path: strandPath(index / flow.length),
		}))
	)

	/**
	 * A strand of the funnel, from this part of its width to the right wall:
	 * the next one is drawn over it, as two side by side would show a seam. Its
	 * edge follows the glass, whose curve it shares (see glassPath).
	 */
	function strandPath(from: number): string {
		const T = NECK
		const at = (part: number, half: number) =>
			glassWidth / 2 + (2 * part - 1) * half
		const wide = glassWidth / 2
		const edge = (part: number) => [at(part, wide), at(part, neckHalf)] as const
		const [left, leftNeck] = edge(from)
		const [right, rightNeck] = edge(1)
		return [
			`M${left},0 V1 C${left},${1 + T * 0.5} ${leftNeck},${1 + T * 0.55} ${leftNeck},${1 + T}`,
			`H${rightNeck} C${rightNeck},${1 + T * 0.55} ${right},${1 + T * 0.5} ${right},1 V0 Z`,
		].join(' ')
	}

	function heapPath(under: number): string {
		const W = glassWidth
		const H = MOUND_HEIGHT
		return [
			`M0,${H} C${W * 0.28},${H * 0.75} ${W * 0.38},0 ${W / 2},0`,
			`C${W * 0.62},0 ${W * 0.72},${H * 0.75} ${W},${H}`,
			`V${H + under} H0 Z`,
		].join(' ')
	}

	/** The heap of several strands, side by side over the pile. */
	const crest = $derived(
		flow.length > 1
			? {
					y: (bottomSlices.at(-1)?.y ?? Math.round(pileTop)) - MOUND_HEIGHT,
					path: heapPath(1),
				}
			: null
	)
	/**
	 * The heap from wall to wall, highest where the grains land, and its slice
	 * under it. One shape, as two would show a seam between them at some zooms.
	 * A task just started has no slice yet: the heap then goes a pixel into the
	 * pile.
	 */
	const lump = $derived.by(() => {
		if (crest) return null
		const slice = heaped
		const color = slice
			? sandColor(slice.task?.name ?? null)
			: flow[0] && sandColor(flow[0].task)
		if (!color) return null
		const H = MOUND_HEIGHT
		const h = Math.max(1, slice?.h ?? 0)
		return {
			y: (slice?.y ?? Math.round(pileTop)) - H,
			h: H + h,
			path: heapPath(h),
			color,
			lit: slice ? litOf(slice) : 1,
			gap: slice ? gapOf(slice) : null,
		}
	})
	const pile = $derived(
		lump ? bottomSlices.filter((slice) => slice !== heaped) : bottomSlices
	)
	const heapTop = $derived((crest ?? lump)?.y)
	const ESTIMATE_LABEL_HEIGHT = 15
	/** Between the label and the top of its line. */
	const ESTIMATE_LABEL_GAP = 4
	/** Kept free at the right of the view, where a scrollbar can show. */
	const VIEW_MARGIN = 8
	const bottomPulses = ({ task }: BottomSlice) =>
		(task && pulses.bottom[task.name]) ?? 0
	const litOf = (slice: BottomSlice) => litPart(slice, layout.estimateLine)
	const gapOf = (slice: BottomSlice) => estimateGap(slice, layout.estimateLine)
	/** Where the view ends on the right, from the hourglass's left edge. */
	const viewEnd = $derived(Math.min(width, (width + outerWidth) / 2))
	/**
	 * The line of every estimate, along the layers with one. At the edge, it
	 * stands just inside the outline, which would cover it.
	 */
	const estimateLine = $derived.by(() => {
		if (layout.estimateLine === null) return null
		const estimated = bottomSlices.filter((slice) => slice.used !== null)
		const [lowest] = estimated
		const highest = estimated.at(-1)
		if (!lowest || !highest) return null
		const top = highest === heaped ? (heapTop ?? highest.y) : highest.y
		return {
			left: Math.min(layout.estimateLine * glassWidth, glassWidth - 4),
			top,
			height: lowest.y + lowest.h - top,
		}
	})
	const LEFT_LABEL_HEIGHT = 16
	/** Half the height of the closed neck. */
	const GATE_HALF = 13
	/**
	 * The time left, in the middle of the free space between the neck, once
	 * wide enough, and the pile with its Estimate label. Without the room, it
	 * stays right under the collar rather than over the sand.
	 */
	const leftLabelTop = $derived.by(() => {
		const ceiling = bulb + 1.5 * NECK
		const floor = Math.min(
			heapTop ?? pileTop,
			(estimateLine?.top ?? height) - ESTIMATE_LABEL_HEIGHT - ESTIMATE_LABEL_GAP
		)
		const middle = (ceiling + floor - LEFT_LABEL_HEIGHT) / 2
		const lowest = floor - LEFT_LABEL_HEIGHT - LABEL_MARGIN
		const collar = gate ? GATE_HALF : 0
		return Math.max(bulb + NECK + collar + 4, Math.min(middle, lowest))
	})
	const estimateHint: TooltipHint = () => [
		'The line represents each task’s estimate.',
		'Stripes on its left are the time missing: once the task is finished, your estimate was too long.',
		'Stripes on its right are the time over: your estimate was too short.',
	]
	const exactHint: TooltipHint = () => [
		'Spot on! The task took as long as you estimated.',
	]
	const sharedHint =
		({ title, why, partners }: SharedTime): TooltipHint =>
		() => [title, { aside: why }, ...partners]
	/** How far the grains fall, and how much longer a tall glass makes it. */
	const fall = $derived(Math.max(0, pileTop - bulb - NECK - 2))
	const slower = $derived(Math.max(1, Math.sqrt(fall / 150)))
	/** Enough of them in each of several strands for its color to be seen. */
	const STRAND_GRAINS = 14
	const strandWidth = $derived((2 * neckHalf) / Math.max(1, flow.length))
	/** Where each strand falls, from the middle of the neck. */
	const strandX = (index: number) => strandWidth * (index + 0.5) - neckHalf
	const grains = Array.from({ length: 26 }, (_, i) => ({
		x: (((i * 37) % 17) / 16 - 0.5) * (1 + (((i * 29) % 13) / 12) * 2),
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
	lit = 1,
	gap: EstimateGap | null = null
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
		{@render accuracy(lit, gap)}
	</div>
{/snippet}

{#snippet accuracy(lit: number, gap: EstimateGap | null)}
	{#if lit < 1}
		<div class="dim" style:left="{lit * 100}%"></div>
	{/if}
	{#if gap}
		<div
			class="gap"
			class:exceeded={gap.over}
			style:left="{gap.from * 100}%"
			style:width="{(gap.to - gap.from) * 100}%"
		></div>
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

{#snippet verdictTag(verdict: Verdict | null)}
	{#if verdict === 'exact'}
		<span
			class="verdict exact"
			role="img"
			aria-label="Exact estimate"
			use:icon={'check'}
			use:instantTooltip={exactHint}
		></span>
	{:else if verdict}
		<span class="verdict">{verdict[missUnit]}</span>
	{/if}
{/snippet}

{#snippet title(label: string, task: string | null)}
	{@const id = task === null ? null : iconOf(task)}
	{#if id}<span class="task-icon" aria-hidden="true" use:icon={id}
		></span>{/if}{label}
{/snippet}

{#snippet dayMark(label: string, id: string)}
	<span class="day-mark"
		><span class="task-icon" aria-hidden="true" use:icon={id}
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
	style:width="{outerWidth}px"
	style:height="{height + 2 * CAP}px"
>
	<div class="cap" style:top="0"></div>
	<div
		class="collar"
		class:shut={gate}
		class:opens={!ended}
		class:slides={!past}
		style:top="{CAP + bulb + NECK}px"
		style:--opening="{2 * neckHalf}px"
	>
		{#if gate}
			{@render dayMark(gate.label, gate.icon)}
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
		{#if !ended && !ahead}
			<div class="gone" style:height="{nowY}px">
				{#if marksY >= LABEL_ROOM}
					<span style:height="{marksY}px" style:padding-top="{LABEL_MARGIN}px"
						>{formatHoursMinutes(capacity.gone)} gone</span
					>
				{/if}
			</div>
		{/if}
		<!-- A pixel under the bulb's sand, for the same reason as the layers. -->
		{#each funnel as { task, color, path } (task)}
			<div
				class="slice"
				style:top="{bulb - 1}px"
				style:height="{NECK + 1}px"
				style:--sand={color}
				style:clip-path="path('{path}')"
				use:pulse={task === null ? 0 : (pulses.top[task] ?? 0)}
			></div>
		{/each}
		{#each topSlices as slice, index (slice.task.name)}
			{@render sand(
				slice.y,
				gate && index === 0 ? slice.h + NECK : Math.max(1, slice.h),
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
				heapTop !== undefined || index < pile.length - 1,
				index > 0,
				false,
				bottomPulses(slice),
				litOf(slice),
				gapOf(slice)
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
				{@render accuracy(lump.lit, lump.gap)}
			</div>
		{/if}
		{#if crest}
			<div
				class="crest"
				style:top="{crest.y}px"
				style:height="{MOUND_HEIGHT + 1}px"
				style:clip-path="path('{crest.path}')"
			>
				{#each funnel as { task, color }, index (task)}
					<div
						class="slice"
						style:top="0"
						style:height="100%"
						style:--sand={color}
						style:clip-path="inset(0 0 0 {(index / funnel.length) * 100}%)"
					></div>
				{/each}
			</div>
		{/if}
		{#each funnel as { task, color }, strand (task)}
			<div
				class="stream"
				style:left="{glassWidth / 2 + strandX(strand)}px"
				style:top="{bulb + NECK - 4}px"
				style:--fall="{fall}px"
			>
				{#each funnel.length > 1 ? grains.slice(0, STRAND_GRAINS) : grains as grain, index (index)}
					<span
						class="grain"
						style:left="{(grain.x * strandWidth) / (2 * NECK_HALF)}px"
						style:width="{grain.size}px"
						style:height="{grain.size}px"
						style:background={color}
						style:opacity={grain.light ? 0.7 : 1}
						style:animation-duration="{(grain.duration * slower).toFixed(2)}s"
						style:animation-delay="-{Number(grain.delay) + strand * 0.17}s"
					></span>
				{/each}
			</div>
		{/each}
		{#if estimateLine}
			<div
				class="estimate-line"
				style:left="{estimateLine.left}px"
				style:top="{estimateLine.top}px"
				style:height="{estimateLine.height}px"
			></div>
		{/if}
		<div
			class="shine"
			style:top="22px"
			style:height="{Math.max(0, bulb - 40)}px"
		></div>
		<div
			class="shine"
			style:top="{bulb + 2 * NECK + 16}px"
			style:height="{Math.max(0, shape.bottom - 40)}px"
		></div>
		{#if fit.over <= 0 && sandTop - nowY >= LABEL_ROOM}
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
			{#if !ahead}
				<div class="now" style:top="{nowY}px"></div>
			{/if}
			<div class="marks" style:top="{marksY}px">
				{#if !ahead}
					<span class="now-mark">Now {formatClockMinutes(nowMinutes)}</span>
				{/if}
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
				{@render dayMark(ending.label, 'moon')}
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
		{#if flow.some(({ neckLabel }) => neckLabel)}
			<div
				class="in-neck"
				style:top="{bulb + NECK_LABEL_TOP}px"
				style:height="{SLICE_LINE_HEIGHT}px"
			>
				{#each flow as { task, neckLabel } (task)}
					<!-- Empty over the strand of a layer: each name is on its own sand. -->
					<!-- svelte-ignore a11y_no_static_element_interactions -->
					<div
						class="label"
						class:untracked={task === null}
						style:--line="{SLICE_LINE_HEIGHT}px"
						oncontextmenu={(event) => {
							if (task !== null) onmenu(task, event)
						}}
					>
						{#if neckLabel}
							<div class="line">
								<span class="name">{@render title(neckLabel, task)}</span>
							</div>
						{/if}
					</div>
				{/each}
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
					<!-- With room for it, a line of the name goes to "drawn as". -->
					{@const stacked = slice.shared !== null && content.nameLines > 1}
					<div
						class="content"
						style:--name-lines={content.nameLines - Number(stacked)}
					>
						<div class="text">
							<div class="name">
								{@render title(slice.label, slice.task?.name ?? null)}
							</div>
							<div class="time" class:stacked>
								<span class="amount">{slice.amount}</span>
								{@render drawnAs(slice.shared)}
							</div>
						</div>
						{@render verdictTag(slice.verdict)}
					</div>
				{:else if content.kind === 'small'}
					{@render line(slice.label, slice.task?.name ?? null, slice.amount)}
					{@render drawnAs(slice.shared)}
					{@render verdictTag(slice.verdict)}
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
	{#if !ended}
		<div
			class="time-left"
			style:top="{CAP + leftLabelTop}px"
			style:line-height="{LEFT_LABEL_HEIGHT}px"
		>
			{formatHoursMinutes(capacity.left)} left
		</div>
	{/if}
	{#if estimateLine}
		{@const left = OVERHANG + estimateLine.left}
		<div
			class="estimate-mark task-time-tracker-has-tooltip"
			style:left="{left}px"
			style:top="{CAP +
				estimateLine.top -
				ESTIMATE_LABEL_HEIGHT -
				ESTIMATE_LABEL_GAP}px"
			style:line-height="{ESTIMATE_LABEL_HEIGHT}px"
			style:--room="{viewEnd - VIEW_MARGIN - left}px"
			use:instantTooltip={estimateHint}
		>
			Estimate
		</div>
	{/if}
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
		width: calc(var(--opening) + 13px);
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

	.collar.shut.opens {
		width: 15em;
	}

	@media (prefers-reduced-motion: no-preference) {
		.collar.shut.slides {
			transition:
				width 300ms ease-out,
				height 300ms ease-out;
		}
	}

	.day-mark {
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
		box-sizing: border-box;
		display: flex;
		align-items: center;
		justify-content: center;
	}

	/* In front of the glass, which would cut it at the neck. The glass's color
	   behind it keeps the falling grains off the text. */
	.time-left {
		position: absolute;
		left: 50%;
		translate: -50%;
		padding: 0 4px;
		border-radius: var(--radius-s);
		background: color-mix(
			in srgb,
			var(--obsidian-violet) 6%,
			var(--background-secondary)
		);
		color: var(--text-muted);
		font-size: var(--font-ui-smaller);
		white-space: nowrap;
		pointer-events: none;
		z-index: 5;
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

	/* What separates the time spent from the estimate: striped over the dim
	   sand when missing, over the bright sand when exceeding it. */
	.gap {
		--stripe: rgba(255, 255, 255, 0.28);
		position: absolute;
		top: 0;
		bottom: 0;
		background: repeating-linear-gradient(
			45deg,
			var(--stripe) 0 2px,
			transparent 2px 6px
		);
	}

	.gap.exceeded {
		--stripe: rgba(255, 255, 255, 0.5);
	}

	/* White does not show on sand already light: black does. The clamp is 100
	   (white) under a lightness of 70, else 0. */
	@supports (background: lch(from red l c h)) {
		.gap.exceeded {
			--stripe: lch(from var(--sand) clamp(0, (70 - l) * 1000, 100) 0 h / 0.45);
		}
	}

	/* Its dark edge keeps it in sight on light sand. */
	.estimate-line {
		position: absolute;
		width: 0;
		border-left: 1.5px dashed rgba(255, 255, 255, 0.85);
		filter: drop-shadow(0 0 1px rgba(0, 0, 0, 0.6));
		pointer-events: none;
		z-index: 2;
	}

	/* In front of the glass, which would cut it. Centered on the line, unless
	   that takes it past the room there is on the right. */
	.estimate-mark {
		position: absolute;
		translate: min(-50%, var(--room) - 100%);
		padding: 0 4px;
		border-radius: var(--radius-s);
		background: var(--background-primary);
		color: var(--text-normal);
		font-size: var(--font-ui-smaller);
		white-space: nowrap;
		z-index: 6;
	}

	/* How the estimate turned out, at the right end of the layer. */
	.verdict {
		flex: none;
		margin-left: auto;
		padding: 0 5px;
		border-radius: 7px;
		background: rgba(255, 255, 255, 0.92);
		color: #22222a;
		font-weight: var(--font-semibold);
		line-height: 14px;
		text-shadow: none;
		white-space: nowrap;
	}

	/* A gold medal among the plain tags of the misses. Without a word, which
	   would push "drawn as" out of a narrow sidebar. */
	.verdict.exact {
		--icon-size: 12px;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 16px;
		height: 16px;
		padding: 0;
		border-radius: 50%;
		background: linear-gradient(135deg, #ffe58a, #f5b921);
		box-shadow:
			0 0 0 1px rgba(255, 255, 255, 0.7),
			0 0 8px rgba(255, 205, 60, 0.8);
		color: #3d2a00;
	}

	.time {
		display: flex;
		column-gap: 6px;
	}

	.time.stacked {
		flex-direction: column;
		align-items: flex-start;
	}

	/* The first to give way in a narrow sidebar: the amount says more. */
	.drawn {
		flex-shrink: 100000;
		min-width: 0;
		max-width: 100%;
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

	.crest {
		position: absolute;
		left: 0;
		right: 0;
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
	.in-neck {
		position: absolute;
		left: 0;
		right: 0;
		display: flex;
		padding: 0 4%;
		z-index: 3;
	}

	.in-neck .label {
		position: relative;
		flex: 1 1 0;
		min-width: 0;
		justify-content: center;
		padding: 0 3px;
	}

	.in-neck .label:first-child {
		padding-left: 8%;
	}

	.in-neck .label:last-child {
		padding-right: 8%;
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
