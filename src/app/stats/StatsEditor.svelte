<script lang="ts">
	import {
		compareMode,
		LEVELS,
		type BlockOptions,
		type SeriesOptions,
	} from 'core/stats/blockOptions'
	import { defaultTitle, type DrawnSeries } from 'core/stats/drawnSeries'
	import {
		CHART_CHOICES,
		COMPARE_CHOICES,
		editorFields,
		lastRange,
		rangeKind,
		styleChoices,
		withAddedSeries,
		withChart,
		withCompare,
		withSeries,
		withTimeSheet,
	} from 'core/stats/editor'
	import type { KnownData } from 'core/stats/gallery'
	import { MEASURE_INFO } from 'core/stats/measures'
	import {
		isRangeSpec,
		RANGE_LABELS,
		RANGE_PRESETS,
		rangePeriod,
	} from 'core/stats/ranges'
	import type { StepSize, StepUnit } from 'core/stats/steps'
	import { formatLocalDate } from 'core/model/time'
	import { addDays } from 'core/notes/dailyNotes'
	import { icon } from 'app/kit/icon'
	import SeriesEditor from './SeriesEditor.svelte'
	import StatsView from './StatsView.svelte'
	import type TaskTimeTracker from 'main'

	type Props = {
		plugin: TaskTimeTracker
		initial: BlockOptions
		known: KnownData
		/** Told of every change; the caller writes on Save. */
		onchange: (block: BlockOptions) => void
	}

	const { plugin, initial, known, onchange }: Props = $props()

	const uid = $props.id()
	// svelte-ignore state_referenced_locally -- where the edit starts from
	let block = $state.raw(initial)
	let drawn = $state.raw<DrawnSeries[]>([])

	function set(next: BlockOptions) {
		block = next
		onchange(next)
	}
	const change = (next: Partial<BlockOptions>) => set({ ...block, ...next })

	const fields = $derived(editorFields(block))
	const styles = $derived(styleChoices(block))
	const kind = $derived(rangeKind(block.range))
	const last = $derived(rangePeriod(block.range))
	const dates = $derived(block.range.split('..'))
	const units: StepUnit[] = ['day', 'week', 'month', 'year']
	const isUnit = (value: string): value is StepUnit =>
		units.some((unit) => unit === value)

	const extras = $derived(
		block.levels.length > 0 ||
			block.panels ||
			block.skipEmptyDays ||
			block.top !== null ||
			block.style !== null
	)

	function setRange(value: string) {
		if (value === 'last') change({ range: lastRange(8, 'week') })
		else if (value === 'dates') {
			const today = new Date()
			change({
				range: `${formatLocalDate(addDays(today, -13))}..${formatLocalDate(today)}`,
			})
		} else change({ range: value })
	}

	function setLast(count: number, unit: string) {
		if (Number.isInteger(count) && count > 0 && isUnit(unit))
			change({ range: lastRange(count, unit) })
	}

	function setDates(from: string, to: string) {
		const range = `${from}..${to}`
		if (isRangeSpec(range)) change({ range })
	}

	function setStep(unit: string, count = block.by?.count ?? 1) {
		const by: StepSize | null =
			isUnit(unit) && Number.isInteger(count) && count > 0
				? { count, unit }
				: null
		change({ by })
	}

	const setSeries = (index: number, series: SeriesOptions) =>
		set(
			withSeries(
				block,
				block.series.map((entry, i) => (i === index ? series : entry))
			)
		)

	const labelOf = ({ measure, of }: SeriesOptions) =>
		[MEASURE_INFO[measure].label, of.join(', ')].filter(Boolean).join(' · ')
</script>

<div class="editor">
	<div class="preview" role="region" aria-label="Preview">
		<StatsView
			{plugin}
			options={block}
			onsort={(sort) => change({ sort })}
			ondrawn={(series) => (drawn = series)}
		/>
	</div>

	<div class="options">
		<div class="charts" role="radiogroup" aria-label="Chart">
			{#each CHART_CHOICES as choice (choice.value)}
				<button
					role="radio"
					aria-checked={block.chart === choice.value}
					class:is-active={block.chart === choice.value}
					onclick={() => set(withChart(block, choice.value))}
				>
					<span class="chart-icon" aria-hidden="true" use:icon={choice.icon}
					></span>{choice.label}
				</button>
			{/each}
		</div>

		<div class="grid">
			<label for="{uid}-title">Title</label>
			<input
				id="{uid}-title"
				type="text"
				placeholder={defaultTitle(block)}
				value={block.title ?? ''}
				oninput={({ currentTarget: { value } }) =>
					change({ title: value.trim() || null })}
			/>

			<label for="{uid}-range">Range</label>
			<div class="inline">
				<select
					id="{uid}-range"
					class="dropdown"
					value={kind === 'preset' ? block.range : kind}
					onchange={({ currentTarget }) => setRange(currentTarget.value)}
				>
					{#each RANGE_PRESETS as preset (preset)}
						<option value={preset}>{RANGE_LABELS[preset]}</option>
					{/each}
					<option value="last">Last…</option>
					<option value="dates">Between two dates</option>
				</select>
				{#if kind === 'last' && last}
					<input
						type="number"
						min="1"
						aria-label="How many"
						value={last.count}
						onchange={({ currentTarget }) =>
							setLast(Number(currentTarget.value), last.unit)}
					/>
					<select
						class="dropdown"
						aria-label="Days, weeks, months or years"
						value={last.unit}
						onchange={({ currentTarget }) =>
							setLast(last.count, currentTarget.value)}
					>
						{#each units as unit (unit)}
							<option value={unit}>{unit}s</option>
						{/each}
					</select>
				{:else if kind === 'dates'}
					<input
						type="date"
						aria-label="From"
						value={dates[0]}
						onchange={({ currentTarget }) =>
							setDates(currentTarget.value, dates[1] ?? '')}
					/>
					<input
						type="date"
						aria-label="To"
						value={dates[1]}
						onchange={({ currentTarget }) =>
							setDates(dates[0] ?? '', currentTarget.value)}
					/>
				{/if}
			</div>

			{#if block.chart === 'table'}
				<label for="{uid}-rows">Rows</label>
				<select
					id="{uid}-rows"
					class="dropdown"
					value={block.timeSheet ? 'steps' : 'names'}
					onchange={({ currentTarget }) =>
						set(withTimeSheet(block, currentTarget.value === 'steps'))}
				>
					<option value="names">Tasks, tags or goals</option>
					<option value="steps">Days, weeks or months</option>
				</select>
			{/if}

			{#if fields.by}
				<label for="{uid}-by">Split by</label>
				<div class="inline">
					{#if block.by}
						<input
							type="number"
							min="1"
							aria-label="How many in each step"
							value={block.by.count}
							onchange={({ currentTarget }) =>
								setStep(block.by?.unit ?? 'day', Number(currentTarget.value))}
						/>
					{/if}
					<select
						id="{uid}-by"
						class="dropdown"
						value={block.by?.unit ?? 'auto'}
						onchange={({ currentTarget }) => setStep(currentTarget.value)}
					>
						<option value="auto">Automatic</option>
						{#each units as unit (unit)}
							<option value={unit}
								>{unit}{(block.by?.count ?? 1) > 1 ? 's' : ''}</option
							>
						{/each}
					</select>
				</div>
			{/if}

			{#if fields.compare}
				<label for="{uid}-compare">Compare with</label>
				<select
					id="{uid}-compare"
					class="dropdown"
					value={compareMode(block)}
					onchange={({ currentTarget }) => {
						const choice = COMPARE_CHOICES.find(
							({ value }) => value === currentTarget.value
						)
						if (choice) set(withCompare(block, choice.value))
					}}
				>
					{#each COMPARE_CHOICES as { value, label } (value)}
						<option {value}>{label}</option>
					{/each}
				</select>
			{/if}
		</div>

		<h4>Data</h4>
		{#each block.series as series, i (i)}
			<SeriesEditor
				app={plugin.app}
				{block}
				{series}
				label={labelOf(series)}
				colors={drawn
					.filter(({ options }) => options === series)
					.map(({ look }) => look.color)}
				{known}
				onchange={(next) => setSeries(i, next)}
				onremove={block.series.length > 1
					? () =>
							set(
								withSeries(
									block,
									block.series.filter((_, j) => j !== i)
								)
							)
					: undefined}
			/>
		{/each}
		<button class="add" onclick={() => set(withAddedSeries(block, known))}>
			<span aria-hidden="true" class="chart-icon" use:icon={'lucide-plus'}
			></span>Add data
		</button>

		<details open={extras}>
			<summary>More options</summary>
			<div class="grid">
				{#if styles.length > 0}
					<label for="{uid}-style">Style</label>
					<select
						id="{uid}-style"
						class="dropdown"
						value={block.style ?? ''}
						onchange={({ currentTarget }) =>
							change({
								style:
									styles.find(({ value }) => value === currentTarget.value)
										?.value ?? null,
							})}
					>
						<option value="">Automatic</option>
						{#each styles as { value, label, off } (value)}
							<option {value} disabled={off !== null}
								>{off ? `${label} (${off.toLowerCase()})` : label}</option
							>
						{/each}
					</select>
				{/if}
				{#if fields.top}
					<label for="{uid}-top">Show at most</label>
					<input
						id="{uid}-top"
						type="number"
						min="1"
						placeholder={block.chart === 'table' ? 'All' : '7'}
						value={block.top === 'all' ? '' : (block.top ?? '')}
						onchange={({ currentTarget }) => {
							const count = Number(currentTarget.value)
							change({
								top: Number.isInteger(count) && count > 0 ? count : null,
							})
						}}
					/>
				{/if}
				{#if fields.levels}
					<span class="name">Lines at</span>
					<div class="inline">
						{#each LEVELS as level (level)}
							<label class="check"
								><input
									type="checkbox"
									checked={block.levels.includes(level)}
									onchange={({ currentTarget: { checked } }) =>
										change({
											levels: checked
												? [...block.levels, level]
												: block.levels.filter((other) => other !== level),
										})}
								/>{level.charAt(0).toUpperCase() + level.slice(1)}</label
							>
						{/each}
					</div>
				{/if}
				{#if fields.panels}
					<span class="name">Graphs</span>
					<label class="check"
						><input
							type="checkbox"
							checked={block.panels}
							onchange={({ currentTarget: { checked } }) =>
								change({ panels: checked })}
						/>One small graph each, stacked</label
					>
				{/if}
				<span class="name">Averages</span>
				<label class="check"
					><input
						type="checkbox"
						checked={block.skipEmptyDays}
						onchange={({ currentTarget: { checked } }) =>
							change({ skipEmptyDays: checked })}
					/>Count only days with something logged</label
				>
			</div>
		</details>
	</div>
</div>

<style>
	.editor {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
		gap: var(--size-4-3);
	}

	.options {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		/* Room for the focus rings the scrolling would cut. */
		padding: 2px var(--size-4-1) var(--size-4-3) 2px;
	}

	.preview {
		flex: none;
		max-height: 40vh;
		overflow-y: auto;
		padding: var(--size-4-1) var(--size-4-3);
		border: 1px solid var(--background-modifier-border);
		border-radius: var(--radius-m);
		background: var(--background-primary);
	}

	.grid input[type='text'] {
		width: 100%;
	}

	.charts {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(115px, 1fr));
		gap: var(--size-4-2);
		margin-bottom: var(--size-4-3);
	}

	.charts button.is-active {
		box-shadow: inset 0 0 0 2px var(--interactive-accent);
	}

	.chart-icon {
		display: inline-flex;
		margin-right: var(--size-4-1);
	}

	.grid {
		display: grid;
		grid-template-columns: 7.5em minmax(0, 1fr);
		align-items: center;
		gap: var(--size-4-2);
		font-size: var(--font-ui-small);
	}

	.grid > label,
	.name {
		color: var(--text-muted);
	}

	.grid > .check {
		color: inherit;
	}

	.grid > .dropdown,
	.grid > input[type='number'] {
		justify-self: start;
	}

	input[type='number'] {
		width: 5em;
	}

	.inline {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--size-4-1) var(--size-4-2);
	}

	.check {
		display: inline-flex;
		align-items: center;
	}

	h4 {
		margin: var(--size-4-4) 0 var(--size-4-2);
		font-size: var(--font-ui-medium);
	}

	details {
		margin-top: var(--size-4-3);
	}

	summary {
		cursor: pointer;
		margin-bottom: var(--size-4-2);
		color: var(--text-muted);
		font-size: var(--font-ui-small);
	}
</style>
