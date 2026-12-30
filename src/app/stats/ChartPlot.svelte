<script lang="ts">
	import type { ChartModel, ChartSeries } from 'core/stats/chartModel'
	import { linePath, runsOf, type Point } from 'core/stats/linePath'
	import { positionOn, type Scale } from 'core/stats/scales'
	import { axisName, formatTick, type Unit } from 'core/stats/units'

	type Props = {
		model: ChartModel
		/** The series of this graph: all of them, or one unit's. */
		series: ChartSeries[]
		kind: 'column' | 'line'
		smooth: boolean
		height: number
		/** Whether it carries the dates, as the last of stacked graphs does. */
		withDates: boolean
		label: string
		/** The step under the pointer, shared by stacked graphs. */
		hovered: number | null
		onhover: (step: number | null) => void
		/** The series whose legend is hovered: the others fade. */
		focused: string | null
	}

	const {
		model,
		series,
		kind,
		smooth,
		height,
		withDates,
		label,
		hovered,
		onhover,
		focused,
	}: Props = $props()

	const uid = $props.id()
	const TOP = 10
	const DATES = 20
	const BAR_MAX = 24
	const GAP = 2
	const AXIS_FONT = 11

	let width = $state(0)

	type Axis = { key: string; unit: Unit; scale: Scale }

	const NO_SCALE: Scale = { from: 0, to: 1, ticks: [] }
	const scaleOf = (key: string) => model.scales.get(key) ?? NO_SCALE
	const all = $derived<Axis[]>(
		[...new Map(series.map((entry) => [entry.scale, entry.unit]))].map(
			([key, unit]) => ({ key, unit, scale: scaleOf(key) })
		)
	)
	/** Two units get an axis each; more would need the tooltip to be read. */
	const axes = $derived(all.length <= 2 ? all : [])

	const axisWidth = (axis: Axis | undefined) =>
		axis
			? 10 +
				6.2 *
					Math.max(
						...axis.scale.ticks.map((t) => formatTick(axis.unit, t).length),
						1
					)
			: 6
	const left = $derived(axisWidth(axes[0]))
	const right = $derived(axisWidth(axes[1]))
	const named = $derived(axes.some(({ unit }) => axisName(unit) !== null))
	const top = $derived(TOP + (named ? 12 : 0))
	const bottom = $derived(height - (withDates ? DATES : 6))
	const plotWidth = $derived(Math.max(width - left - right, 10))
	const slot = $derived(plotWidth / Math.max(model.steps.length, 1))

	const y = (of: { scale: string }, value: number) =>
		bottom - positionOn(scaleOf(of.scale), value) * (bottom - top)
	const middle = (step: number) => left + slot * (step + 0.5)

	/** The dates that fit, the last ones kept rather than the first. */
	const datesEvery = $derived(
		Math.max(
			1,
			Math.ceil(
				(Math.max(...model.steps.map((s) => s.label.length), 1) * 6.4 + 12) /
					slot
			)
		)
	)
	const showsDate = (step: number) =>
		(model.steps.length - 1 - step) % datesEvery === 0

	/** Centered under its step, but never cut by the edge of the chart. */
	const dateX = (step: number) => {
		const half = (model.steps[step]!.label.length * 6.2) / 2
		return Math.max(half, Math.min(middle(step), width - half))
	}

	const faded = (id: string) => focused !== null && focused !== id
	const patternId = (index: number) => `${uid}-variant-${index}`
	const sharedId = `${uid}-shared`

	type Bar = {
		series: ChartSeries
		index: number
		x: number
		y: number
		width: number
		height: number
		/** Rounds the top corners, of the last bar of a stack alone. */
		cap: boolean
		sharedHeight: number
	}

	const barsOf = (step: number): Bar[] => {
		const groupWidth = Math.min(
			slot * 0.72,
			model.stacked ? BAR_MAX : (BAR_MAX + GAP) * series.length
		)
		const start = middle(step) - groupWidth / 2
		if (!model.stacked) {
			const barWidth = Math.max(
				(groupWidth - GAP * (series.length - 1)) / series.length,
				1
			)
			return series.flatMap((entry, index) => {
				const value = entry.values[step] ?? null
				if (value === null) return []
				const at = y(entry, value)
				return [
					{
						series: entry,
						index,
						x: start + index * (barWidth + GAP),
						y: at,
						width: barWidth,
						height: value === 0 ? 0 : Math.max(bottom - at, 1),
						cap: true,
						sharedHeight: 0,
					},
				]
			})
		}
		let total = 0
		const present = series.flatMap((entry, index) =>
			entry.values[step] ? [{ entry, index }] : []
		)
		return present.map(({ entry, index }, i) => {
			const value = entry.values[step] ?? 0
			const from = y(entry, total)
			total += value
			const to = y(entry, total)
			const barHeight = Math.max(from - to - (i > 0 ? GAP : 0), 1)
			return {
				series: entry,
				index,
				x: start,
				y: to,
				width: groupWidth,
				height: barHeight,
				cap: i === present.length - 1,
				sharedHeight:
					value > 0
						? barHeight * Math.min((entry.shared?.[step] ?? 0) / value, 1)
						: 0,
			}
		})
	}

	/** Whether tasks ran together in the step: its bar is then too tall. */
	const isCovered = (step: number) => {
		const total = series.reduce((sum, s) => sum + (s.values[step] ?? 0), 0)
		return model.covered !== null && (model.covered[step] ?? 0) < total
	}

	/** A bar square at the baseline, its end rounded. */
	function barPath(bar: Pick<Bar, 'x' | 'y' | 'width' | 'height' | 'cap'>) {
		const r = bar.cap ? Math.min(4, bar.width / 2, bar.height) : 0
		const { x, width: w, height: h } = bar
		const end = bar.y + h
		return `M${x},${end}V${bar.y + r}Q${x},${bar.y} ${x + r},${bar.y}H${x + w - r}Q${x + w},${bar.y} ${x + w},${bar.y + r}V${end}Z`
	}

	const barFill = (bar: Bar) =>
		bar.series.look.pattern === 'expected'
			? 'transparent'
			: bar.series.look.pattern === 'variant'
				? `url(#${patternId(bar.index)})`
				: bar.series.look.color

	/** What a stack, or each bar of a group, was in the period compared with. */
	const ghostsOf = (step: number) => {
		if (!series.some(({ before }) => before)) return []
		if (model.stacked) {
			const total = series.reduce((sum, s) => sum + (s.before?.[step] ?? 0), 0)
			const at = y(series[0]!, total)
			const w = Math.min(slot * 0.92, BAR_MAX + 10)
			return total > 0
				? [
						{
							x: middle(step) - w / 2,
							y: at,
							width: w,
							height: bottom - at,
							cap: true,
							color: 'var(--text-muted)',
						},
					]
				: []
		}
		return barsOf(step).flatMap((bar) => {
			const before = bar.series.before?.[step]
			if (!before) return []
			const at = y(bar.series, before)
			return [
				{
					x: bar.x - 3,
					y: at,
					width: bar.width + 6,
					height: bottom - at,
					cap: true,
					color: bar.series.look.color,
				},
			]
		})
	}

	const pointsOf = (entry: ChartSeries, values: (number | null)[]): Point[][] =>
		runsOf(values).map((run) =>
			run.map(({ index, value }) => ({
				x: middle(index),
				y: y(entry, value),
			}))
		)

	const lastStep = $derived(model.steps.length - 1)
	const running = $derived(model.steps[lastStep]?.unfinished ?? false)

	/** The line up to the last finished step, and the stretch still moving. */
	function linesOf(entry: ChartSeries) {
		const cut = running && entry.values.length > 1 ? lastStep : lastStep + 1
		const settled = entry.values.map((v, i) => (i < cut ? v : null))
		const moving = entry.values.map((v, i) => (i >= cut - 1 ? v : null))
		return {
			settled: pointsOf(entry, settled),
			moving: cut === lastStep ? pointsOf(entry, moving) : [],
		}
	}

	const dashes: Record<string, string | undefined> = {
		solid: undefined,
		expected: '6 4',
		variant: '0.5 5',
	}

	const levels = $derived(
		model.levels.filter((line) =>
			line.seriesId === null
				? true
				: series.some(({ id }) => id === line.seriesId)
		)
	)
	const LABEL_ROW = 13
	/** Each label over its line, or under it where another line is close. */
	const levelLabels = $derived.by(() => {
		const sorted = levels
			.map((line) => ({ line, at: y(line, line.value) }))
			.sort((a, b) => a.at - b.at)
		let previous = -Infinity
		return sorted.map(({ line, at }, i) => {
			const above = at - 4
			const crowded =
				above - LABEL_ROW < (sorted[i - 1]?.at ?? -Infinity) + 2 || above < top
			previous = Math.max(
				crowded ? at + LABEL_ROW - 1 : above,
				previous + LABEL_ROW
			)
			return { line, at: previous }
		})
	})

	function follow(event: PointerEvent & { currentTarget: SVGSVGElement }) {
		const { left: x } = event.currentTarget.getBoundingClientRect()
		const step = Math.floor((event.clientX - x - left) / slot)
		onhover(step >= 0 && step < model.steps.length ? step : null)
	}
</script>

<div class="plot" bind:clientWidth={width}>
	{#if width > 0}
		<svg
			{width}
			{height}
			role="img"
			aria-label={label}
			onpointermove={follow}
			onpointerdown={follow}
			onpointerleave={(event) => {
				// A finger lifted leaves too: what it read stays until a tap elsewhere.
				if (event.pointerType !== 'touch') onhover(null)
			}}
		>
			<defs>
				{#each series as entry, i (entry.id)}
					<pattern
						id={patternId(i)}
						width="5"
						height="5"
						patternUnits="userSpaceOnUse"
						patternTransform="rotate(45)"
					>
						<rect width="5" height="5" fill={entry.look.color} opacity="0.25" />
						<rect width="2.5" height="5" fill={entry.look.color} />
					</pattern>
				{/each}
				<pattern
					id={sharedId}
					width="6"
					height="6"
					patternUnits="userSpaceOnUse"
					patternTransform="rotate(45)"
				>
					<rect class="shared-stripe" width="2.5" height="6" />
				</pattern>
			</defs>

			{#each axes as { key, unit, scale }, i (key)}
				{@const name = axisName(unit)}
				{#each scale.ticks as tick (tick)}
					{#if i === 0}
						<line
							class="grid"
							x1={left}
							x2={width - right}
							y1={y({ scale: key }, tick)}
							y2={y({ scale: key }, tick)}
						/>
					{/if}
					<text
						class="tick"
						font-size={AXIS_FONT}
						x={i === 0 ? left - 6 : width - right + 6}
						y={y({ scale: key }, tick)}
						text-anchor={i === 0 ? 'end' : 'start'}
						dominant-baseline="middle">{formatTick(unit, tick)}</text
					>
				{/each}
				{#if name}
					<text
						class="tick"
						font-size={AXIS_FONT}
						x={i === 0 ? 0 : width}
						y="9"
						text-anchor={i === 0 ? 'start' : 'end'}>{name}</text
					>
				{/if}
			{/each}

			{#if hovered !== null && hovered < model.steps.length}
				{#if kind === 'column'}
					<rect
						class="band"
						x={left + slot * hovered}
						width={slot}
						y={top}
						height={bottom - top}
					/>
				{:else}
					<line
						class="crosshair"
						x1={middle(hovered)}
						x2={middle(hovered)}
						y1={top}
						y2={bottom}
					/>
				{/if}
			{/if}

			{#if kind === 'column'}
				{#each model.steps as step, s (step.start.valueOf())}
					{#each ghostsOf(s) as ghost, g (g)}
						<path d={barPath(ghost)} fill={ghost.color} opacity="0.2" />
					{/each}
					<g opacity={step.unfinished ? 0.55 : 1}>
						{#each barsOf(s) as bar (bar.series.id)}
							{#if bar.height > 0}
								<g opacity={faded(bar.series.id) ? 0.2 : 1}>
									<path
										d={barPath(bar)}
										fill={barFill(bar)}
										stroke={bar.series.look.pattern === 'expected'
											? bar.series.look.color
											: 'none'}
										stroke-width="1.5"
									/>
									{#if bar.sharedHeight > 0}
										<path
											d={barPath({ ...bar, height: bar.sharedHeight })}
											fill="url(#{sharedId})"
										/>
									{/if}
								</g>
							{/if}
						{/each}
						{#if isCovered(s)}
							{@const at = y(series[0]!, model.covered?.[s] ?? 0)}
							<line
								class="covered"
								x1={middle(s) - Math.min(slot * 0.42, BAR_MAX / 2 + 4)}
								x2={middle(s) + Math.min(slot * 0.42, BAR_MAX / 2 + 4)}
								y1={at}
								y2={at}
							/>
						{/if}
					</g>
				{/each}
			{:else}
				{#each series as entry (entry.id)}
					{@const lines = linesOf(entry)}
					{@const dash = dashes[entry.look.pattern]}
					<g
						class="line"
						stroke={entry.look.color}
						opacity={faded(entry.id) ? 0.2 : 1}
					>
						{#each pointsOf(entry, entry.before ?? []) as points, i (i)}
							<path d={linePath(points, smooth)} opacity="0.3" />
						{/each}
						{#each lines.settled as points, i (i)}
							<path d={linePath(points, smooth)} stroke-dasharray={dash} />
						{/each}
						{#each lines.moving as points, i (i)}
							<path
								d={linePath(points, false)}
								stroke-dasharray={dash}
								opacity="0.45"
							/>
						{/each}
						{#each entry.values as value, s (s)}
							{@const alone =
								value !== null &&
								(entry.values[s - 1] ?? null) === null &&
								(entry.values[s + 1] ?? null) === null}
							{#if value !== null && (s === hovered || alone || model.steps.length <= 14)}
								<circle
									cx={middle(s)}
									cy={y(entry, value)}
									r={s === hovered ? 5 : 4}
									fill={entry.look.color}
								/>
							{/if}
						{/each}
					</g>
				{/each}
			{/if}

			{#each levels as line, i (i)}
				<line
					class="level"
					x1={left}
					x2={width - right}
					y1={y(line, line.value)}
					y2={y(line, line.value)}
				/>
			{/each}
			{#each levelLabels as { line, at }, i (i)}
				<text
					class="level-label"
					font-size={AXIS_FONT}
					x={width - right - 4}
					y={at}
					text-anchor="end">{line.label}</text
				>
			{/each}

			<line
				class="baseline"
				x1={left}
				x2={width - right}
				y1={bottom}
				y2={bottom}
			/>
			{#if withDates}
				{#each model.steps as step, s (step.start.valueOf())}
					{#if showsDate(s)}
						<text
							class="tick"
							font-size={AXIS_FONT}
							x={dateX(s)}
							y={height - 5}
							text-anchor="middle">{step.label}</text
						>
					{/if}
				{/each}
			{/if}
		</svg>
	{/if}
</div>

<style>
	.plot {
		width: 100%;
	}

	svg {
		display: block;
		overflow: visible;
		/* A finger scrolls the note past the chart; a tap reads it. */
		touch-action: pan-y;
	}

	text {
		font-family: var(--font-interface);
	}

	.tick {
		fill: var(--text-muted);
		font-variant-numeric: tabular-nums;
	}

	.grid {
		stroke: var(--background-modifier-border);
		stroke-width: 1;
	}

	.baseline {
		stroke: var(--background-modifier-border-hover);
		stroke-width: 1;
	}

	.band {
		fill: var(--background-modifier-hover);
	}

	.crosshair {
		stroke: var(--text-faint);
		stroke-width: 1;
	}

	.shared-stripe {
		fill: var(--background-primary);
		opacity: 0.6;
	}

	.covered {
		stroke: var(--text-normal);
		stroke-width: 2;
	}

	.line path {
		fill: none;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	/* A ring in the note's color keeps dots apart where lines cross. */
	.line circle {
		stroke: var(--background-primary);
		stroke-width: 2;
	}

	.level {
		stroke: var(--text-muted);
		stroke-width: 1.5;
		stroke-dasharray: 6 4;
	}

	/* An outline in the note's color, so it reads over bars. */
	.level-label {
		fill: var(--text-muted);
		paint-order: stroke;
		stroke: var(--background-primary);
		stroke-width: 3;
		stroke-linejoin: round;
	}
</style>
