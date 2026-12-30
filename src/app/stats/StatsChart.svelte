<script lang="ts">
	import type { ChartModel } from 'core/stats/chartModel'
	import { formatValue, unitKey } from 'core/stats/units'
	import ChartPlot from './ChartPlot.svelte'
	import SeriesKey from './SeriesKey.svelte'

	type Props = {
		model: ChartModel
		kind: 'column' | 'line'
		smooth: boolean
		/** A graph per unit, one above the other. */
		panels: boolean
		title: string
		/** Series left out, for the legend to say so. */
		hidden: number
		compact?: boolean
	}

	const {
		model,
		kind,
		smooth,
		panels,
		title,
		hidden,
		compact = false,
	}: Props = $props()

	let hovered = $state<number | null>(null)
	let focused = $state<string | null>(null)
	let plots = $state<HTMLElement>()

	const groups = $derived.by(() => {
		if (!panels) return [model.series]
		const byUnit = new Map<string, ChartModel['series']>()
		for (const entry of model.series) {
			const key = unitKey(entry.unit)
			byUnit.set(key, [...(byUnit.get(key) ?? []), entry])
		}
		// Series of one unit: a graph each, or asking for them changes nothing.
		return byUnit.size > 1
			? [...byUnit.values()]
			: model.series.map((entry) => [entry])
	})
	const height = $derived(
		groups.length > 1 ? (compact ? 70 : 130) : compact ? 130 : 220
	)

	const step = $derived(hovered === null ? null : model.steps[hovered])
	const shares = $derived(
		model.series.some(({ shared }) => shared?.some((minutes) => minutes > 0))
	)
	const rows = $derived.by(() => {
		if (hovered === null) return []
		const at = hovered
		const all = model.series.map((entry) => ({
			entry,
			value: entry.values[at] ?? null,
			before: entry.before?.[at] ?? null,
		}))
		// A stack reads from its top; empty parts of it are not there.
		return model.stacked ? all.filter(({ value }) => value).reverse() : all
	})
	const total = $derived.by(() => {
		if (hovered === null || !model.stacked || model.series.length < 2)
			return null
		const at = hovered
		return (
			model.covered?.[at] ??
			model.series.reduce((sum, { values }) => sum + (values[at] ?? 0), 0)
		)
	})
	/** On the side of the pointer's step with room. */
	const onLeft = $derived(hovered !== null && hovered >= model.steps.length / 2)
</script>

<!-- What a finger read stays shown until it taps elsewhere. -->
<svelte:window
	onpointerdown={({ target }) => {
		if (target instanceof Node && !plots?.contains(target)) hovered = null
	}}
/>

<div class="chart" class:compact>
	<div class="plots" bind:this={plots}>
		{#each groups as series, i (series.map((s) => s.id).join('|'))}
			<ChartPlot
				{model}
				{series}
				{kind}
				{smooth}
				{height}
				withDates={i === groups.length - 1}
				label={groups.length > 1
					? `${title}: ${series.map((s) => s.label).join(', ')}`
					: title}
				{hovered}
				onhover={(next) => (hovered = next)}
				{focused}
			/>
		{/each}

		{#if step && !compact}
			<div class="readout" class:on-left={onLeft}>
				<strong>{step.title}</strong>
				{#if total !== null}
					<div class="row">
						<b>{formatValue(model.series[0]!.unit, total)}</b>
						<span class="name">{model.covered ? 'covered' : 'in all'}</span>
					</div>
				{/if}
				{#each rows as { entry, value, before } (entry.id)}
					<div class="row">
						<SeriesKey look={entry.look} {kind} />
						<b>{formatValue(entry.unit, value)}</b>
						<span class="name">{entry.label}</span>
						{#if before !== null}
							<span class="name"
								>· before {formatValue(entry.unit, before)}</span
							>
						{/if}
					</div>
				{/each}
			</div>
		{/if}
	</div>

	{#if model.series.length > 1 || shares || hidden > 0}
		<ul class="legend" aria-label="Legend">
			{#each model.series as entry (entry.id)}
				<li
					onpointerenter={() => (focused = entry.id)}
					onpointerleave={() => (focused = null)}
				>
					<SeriesKey look={entry.look} {kind} />
					{entry.label}
				</li>
			{/each}
			{#if shares}
				<li class="aside">
					<span class="shared"></span>Shared with other tasks
				</li>
			{/if}
			{#if model.covered}
				<li class="aside"><span class="covered"></span>Time really covered</li>
			{/if}
			{#if hidden > 0}
				<li class="aside">{hidden} more not shown</li>
			{/if}
		</ul>
	{/if}
</div>

<style>
	.plots {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: var(--size-4-2);
	}

	.readout {
		position: absolute;
		top: 0;
		right: var(--size-4-1);
		z-index: 1;
		max-width: 60%;
		padding: var(--size-4-1) var(--size-4-2);
		border: 1px solid var(--background-modifier-border);
		border-radius: var(--radius-s);
		background: var(--background-secondary);
		box-shadow: var(--shadow-s);
		font-size: var(--font-ui-smaller);
		pointer-events: none;
	}

	.readout.on-left {
		right: auto;
		left: 40px;
	}

	.row {
		display: flex;
		align-items: center;
		gap: 0.4em;
	}

	.row b {
		white-space: nowrap;
		font-variant-numeric: tabular-nums;
	}

	.name {
		color: var(--text-muted);
	}

	/* Over the list look of notes. */
	.legend {
		display: flex;
		flex-wrap: wrap;
		gap: var(--size-2-1) var(--size-4-3);
		margin: var(--size-4-1) 0 0;
		padding: 0;
		list-style: none;
		font-size: var(--font-ui-smaller);
	}

	.compact .legend {
		max-height: 1.6em;
		overflow: hidden;
	}

	.legend li {
		display: inline-flex;
		align-items: center;
		gap: 0.4em;
		margin: 0;
		padding: 0;
	}

	.legend li::before {
		content: none;
	}

	.aside {
		color: var(--text-muted);
	}

	.shared {
		width: 10px;
		height: 10px;
		border-radius: 2px;
		background: repeating-linear-gradient(
			135deg,
			var(--text-muted) 0 2px,
			transparent 2px 4px
		);
	}

	.covered {
		width: 12px;
		height: 2px;
		background: var(--text-normal);
	}
</style>
