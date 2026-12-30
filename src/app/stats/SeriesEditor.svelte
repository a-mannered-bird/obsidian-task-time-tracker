<script lang="ts">
	import type { BlockOptions, SeriesOptions } from 'core/stats/blockOptions'
	import {
		editorFields,
		measureChoices,
		ofChoices,
		withMeasure,
	} from 'core/stats/editor'
	import type { KnownData } from 'core/stats/gallery'
	import {
		isMeasure,
		isShow,
		MEASURE_INFO,
		otherShows,
		showName,
	} from 'core/stats/measures'
	import { parseEach, parseSubject } from 'core/stats/subjects'
	import { icon } from 'app/kit/icon'
	import { openColorMenu } from 'app/kit/colorMenu'
	import { NameSuggest } from './NameSuggest'
	import type { App } from 'obsidian'

	type Props = {
		app: App
		block: BlockOptions
		series: SeriesOptions
		/** Its name, for the buttons. */
		label: string
		/** The colors it is drawn in: one per task, tag or goal it follows. */
		colors: string[]
		known: KnownData
		onchange: (series: SeriesOptions) => void
		/** Absent for the only one. */
		onremove?: () => void
	}

	const {
		app,
		block,
		series,
		label,
		colors,
		known,
		onchange,
		onremove,
	}: Props = $props()

	const uid = $props.id()
	const info = $derived(MEASURE_INFO[series.measure])
	const shows = $derived(otherShows(series.measure))
	const fields = $derived(editorFields(block))
	let unknown = $state<string | null>(null)

	/** A single color, or a wheel of those of its tasks. */
	const swatch = $derived(
		colors.length > 1
			? `conic-gradient(${colors
					.map(
						(color, i) =>
							`${color} ${(i / colors.length) * 100}% ${((i + 1) / colors.length) * 100}%`
					)
					.join(', ')})`
			: (series.color ?? colors[0] ?? 'transparent')
	)

	const change = (next: Partial<SeriesOptions>) =>
		onchange({ ...series, ...next })

	function add(name: string) {
		const entry = name.trim()
		if (!entry || series.of.includes(entry)) return
		if (
			info.on === 'goal' &&
			!parseEach(entry) &&
			!parseSubject(entry, 'goal')
		) {
			unknown = 'Pick a goal of the list, or write it like Run / distance.'
			return
		}
		unknown = null
		change({ of: [...series.of, entry] })
	}

	function names(input: HTMLInputElement) {
		const suggest = new NameSuggest(
			app,
			input,
			() =>
				ofChoices(series.measure, known).filter(
					(name) => !series.of.includes(name)
				),
			add
		)
		return { destroy: () => suggest.close() }
	}

	const partners = (input: HTMLInputElement) => {
		const suggest = new NameSuggest(
			app,
			input,
			() => [...known.tasks, ...known.tags],
			(name) => change({ when: { kind: 'with', name } })
		)
		return { destroy: () => suggest.close() }
	}

	function setWhen(kind: string) {
		if (kind === 'alone' || kind === 'shared') change({ when: { kind } })
		else if (kind === 'with')
			change({ when: { kind, name: known.tasks[0] ?? 'Task' } })
		else change({ when: null })
	}
</script>

<fieldset class="series" aria-label="Data: {label}">
	<div class="head">
		<button
			class="swatch"
			aria-label="Color of {label}"
			style:--swatch={swatch}
			onclick={(event) =>
				openColorMenu(
					event,
					{
						current: series.color ?? undefined,
						clear: {
							title: 'Color of its task, tag or goal',
							checked: series.color === null,
						},
					},
					(color) => change({ color })
				)}
		></button>
		<select
			class="dropdown"
			aria-label="Measure"
			value={series.measure}
			onchange={({ currentTarget: { value } }) => {
				if (isMeasure(value)) onchange(withMeasure(series, value, known))
			}}
		>
			{#each measureChoices(block) as { value, label, off } (value)}
				{#if !off}<option {value}>{label}</option>{/if}
			{/each}
		</select>
		{#if onremove}
			<button
				class="clickable-icon remove"
				aria-label="Remove {label}"
				use:icon={'lucide-x'}
				onclick={onremove}
			></button>
		{/if}
	</div>
	<p class="help">{info.help}</p>

	{#if info.on !== 'day'}
		<div class="field">
			<label for="{uid}-of">Of</label>
			<div class="chips">
				{#each series.of as name (name)}
					<span class="chip"
						>{name}<button
							class="clickable-icon"
							aria-label="Remove {name}"
							use:icon={'lucide-x'}
							onclick={() =>
								change({ of: series.of.filter((other) => other !== name) })}
						></button></span
					>
				{/each}
				{#if series.of.length === 0 && info.on === 'work'}
					<span class="chip is-default">Everything</span>
				{/if}
				<input
					id="{uid}-of"
					type="text"
					placeholder={info.on === 'goal'
						? 'Add a goal…'
						: 'Add a task or tag…'}
					use:names
					onkeydown={(event) => {
						if (event.key !== 'Enter' || event.isComposing) return
						// The list takes Enter first when one of its rows is picked.
						if (event.defaultPrevented) return
						const input = event.currentTarget
						add(input.value)
						input.value = ''
					}}
				/>
			</div>
		</div>
		{#if unknown}<p class="help is-problem">{unknown}</p>{/if}
	{/if}

	<div class="small">
		{#if info.when}
			<div class="field">
				<label for="{uid}-when">When</label>
				<div class="inline">
					<select
						id="{uid}-when"
						class="dropdown"
						value={series.when?.kind ?? 'any'}
						onchange={({ currentTarget }) => setWhen(currentTarget.value)}
					>
						<option value="any">Any time</option>
						<option value="alone">Alone</option>
						<option value="shared">Shared with other tasks</option>
						<option value="with">Shared with…</option>
					</select>
					{#if series.when?.kind === 'with'}
						<input
							type="text"
							aria-label="Shared with"
							value={series.when.name}
							use:partners
							onchange={({ currentTarget: { value } }) => {
								const name = value.trim()
								if (name) change({ when: { kind: 'with', name } })
							}}
						/>
					{/if}
				</div>
			</div>
		{/if}

		{#if shows.length > 0}
			<div class="field">
				<label for="{uid}-show">Show</label>
				<select
					id="{uid}-show"
					class="dropdown"
					value={series.show ?? ''}
					onchange={({ currentTarget: { value } }) =>
						change({ show: isShow(value) ? value : null })}
				>
					<option value=""
						>{info.natural === null
							? series.measure === 'streak'
								? 'Current'
								: 'Usual way'
							: showName(series.measure, info.natural)}</option
					>
					{#each shows as show (show)}
						<option value={show}>{showName(series.measure, show)}</option>
					{/each}
				</select>
			</div>
		{/if}

		{#if fields.scale}
			<div class="field">
				<label for="{uid}-scale">Scale</label>
				<input
					id="{uid}-scale"
					type="text"
					placeholder="Like 0..3h"
					value={series.scale ?? ''}
					onchange={({ currentTarget: { value } }) =>
						change({ scale: value.trim() || null })}
				/>
			</div>
		{/if}
	</div>
</fieldset>

<style>
	.series {
		/* A fieldset is otherwise as wide as its content asks. */
		min-width: 0;
		margin: 0 0 var(--size-4-2);
		padding: var(--size-4-2) var(--size-4-3);
		border: 1px solid var(--background-modifier-border);
		border-radius: var(--radius-m);
	}

	.head {
		display: flex;
		align-items: center;
		gap: var(--size-4-2);
	}

	.head .dropdown {
		font-weight: var(--font-semibold);
	}

	.swatch {
		flex: none;
		width: 18px;
		height: 18px;
		padding: 0;
		border-radius: 50%;
		border: 1px solid var(--background-modifier-border-hover);
		background: var(--swatch);
		box-shadow: none;
		cursor: pointer;
	}

	.remove {
		margin-left: auto;
	}

	.help {
		margin: var(--size-4-1) 0 var(--size-4-2);
		color: var(--text-muted);
		font-size: var(--font-ui-smaller);
	}

	.is-problem {
		color: var(--text-error);
	}

	.field {
		display: grid;
		grid-template-columns: 3em minmax(0, 1fr);
		align-items: center;
		gap: var(--size-4-2);
		margin-top: var(--size-4-1);
		font-size: var(--font-ui-small);
	}

	.field label {
		color: var(--text-muted);
	}

	.field > .dropdown,
	.field > input {
		justify-self: start;
	}

	/* Short fields side by side, where there is room. */
	.small {
		display: flex;
		flex-wrap: wrap;
		gap: 0 var(--size-4-6);
	}

	.small .field {
		grid-template-columns: auto 1fr;
	}

	.small input {
		width: 10em;
	}

	.inline,
	.chips {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--size-4-1);
	}

	.chip {
		display: inline-flex;
		align-items: center;
		gap: 2px;
		padding: 2px 2px 2px var(--size-4-2);
		border-radius: var(--radius-l);
		background: var(--background-modifier-hover);
	}

	.chip.is-default {
		padding-right: var(--size-4-2);
		color: var(--text-muted);
	}

	.chip .clickable-icon {
		padding: 2px;
	}

	.chip .clickable-icon :global(svg) {
		width: 12px;
		height: 12px;
	}

	.chips input {
		flex: 1;
		min-width: 7em;
	}
</style>
