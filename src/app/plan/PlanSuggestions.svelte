<script lang="ts">
	import { formatGoalMinutes } from 'core/model/goals'
	import { NOTICE_ICON } from 'core/model/noticeText'
	import { stepTypedEstimate, typedEstimate } from 'core/plan/estimateField'
	import type { IgnoredFor } from 'core/plan/ignored'
	import { SUGGESTIONS_HELP, describeSuggestion } from 'core/plan/planText'
	import type { Suggestion } from 'core/plan/suggestions'
	import { icon } from 'app/kit/icon'
	import { showNotice } from 'app/kit/notice'
	import { selectOnFocus } from 'app/kit/selectOnFocus'
	import { arrowStep } from 'app/kit/stepper'
	import IgnoredLine from './IgnoredLine.svelte'
	import PlanSheet from './PlanSheet.svelte'

	type Props = {
		/** The plan's suggestions, ignored ones included. */
		suggestions: Suggestion[]
		/** Shown when there is no suggestion to list. */
		emptyText: string
		/** The tasks ignored on every day, suggested now or not. */
		always: string[]
		weekday: string
		/** Which day the reasons call today. */
		currentDay: Date
		toggles: HTMLElement | null
		/** The task's icon and color, given its tags beside the note's. */
		lookOf: (
			name: string,
			tags: string[]
		) => { icon: string | null; color: string | undefined }
		onadd: (
			suggestions: Suggestion[],
			minutesOf: (suggestion: Suggestion) => number
		) => void
		onignore: (name: string, until: IgnoredFor) => void
		onrestore: (name: string) => void
		onreset: () => void
		onclose: () => void
		/** See PlanSheet. */
		element?: HTMLElement | null
	}

	let {
		suggestions,
		emptyText,
		always,
		weekday,
		currentDay,
		toggles,
		lookOf,
		onadd,
		onignore,
		onrestore,
		onreset,
		onclose,
		element = $bindable(null),
	}: Props = $props()

	/** Estimates typed here, by task: gone with the sheet unless added. */
	let typed = $state<Record<string, number>>({})

	/** Ignored since the sheet opened: a line stays in place of their card. */
	let justIgnored = $state<string[]>([])

	const offered = $derived(suggestions.filter(({ ignored }) => !ignored))
	const rows = $derived(
		suggestions.filter(
			({ name, ignored }) => !ignored || justIgnored.includes(name)
		)
	)

	function ignore(name: string) {
		justIgnored = [...justIgnored, name]
		onignore(name, 'day')
	}

	function restore(name: string) {
		justIgnored = justIgnored.filter((other) => other !== name)
		onrestore(name)
	}

	const minutesOf = ({ name, estimate }: Suggestion) =>
		typed[name] ?? estimate.minutes

	type FieldEvent<E> = E & { currentTarget: HTMLInputElement }

	/** Take the estimate in the field; false when it cannot be read. */
	function readField(field: HTMLInputElement, suggestion: Suggestion): boolean {
		const current = minutesOf(suggestion)
		const shown = formatGoalMinutes(current)
		if (field.value.trim() === shown) return true
		const result = typedEstimate(field.value.trim(), current)
		if ('error' in result) {
			showNotice(`${NOTICE_ICON.warning} ${result.error}.`)
			field.value = shown
			return false
		}
		typed[suggestion.name] = result.minutes
		field.value = formatGoalMinutes(result.minutes)
		return true
	}

	function onFieldKey(
		event: FieldEvent<KeyboardEvent>,
		suggestion: Suggestion
	) {
		const field = event.currentTarget
		const current = minutesOf(suggestion)
		const direction = arrowStep(event)
		if (direction) {
			event.preventDefault()
			field.value = stepTypedEstimate(field.value, current, direction)
		}
		if (event.key === 'Enter' && readField(field, suggestion))
			onadd([suggestion], minutesOf)
		if (event.key === 'Escape') {
			// Leaves the field, not the sheet.
			event.stopPropagation()
			field.value = formatGoalMinutes(current)
			field.blur()
		}
	}
</script>

<PlanSheet
	title="Suggestions"
	help={SUGGESTIONS_HELP}
	{toggles}
	{onclose}
	reset={suggestions.some(({ ignored }) => ignored === 'day')
		? { label: 'Reset ignored suggestions', onclick: onreset }
		: null}
	always={always.map((name) => ({
		label: name,
		onrestore: () => restore(name),
	}))}
	bind:element
>
	{#snippet actions()}
		{#if offered.length > 0}
			<button type="button" onclick={() => onadd(offered, minutesOf)}
				>Accept all</button
			>
		{/if}
	{/snippet}
	{#each rows as suggestion (suggestion.name)}
		{@const { name, ignored } = suggestion}
		{#if ignored}
			<IgnoredLine
				label={name}
				until={ignored}
				onundo={() => restore(name)}
				onalways={() => onignore(name, 'always')}
			/>
		{:else}
			{@const look = lookOf(name, suggestion.tags)}
			{@const { why, note } = describeSuggestion(
				suggestion,
				weekday,
				currentDay,
				typed[name] ?? null
			)}
			{@const estimate = formatGoalMinutes(minutesOf(suggestion))}
			<div class="plan-suggestion">
				<div class="text">
					<div>
						<span
							class="mark task"
							aria-hidden="true"
							style:--icon-color={look.color}
							use:icon={look.icon ?? 'hash'}
						></span>{name}
						<!-- Without the hint, Android's key moves to the next suggestion's
						     field and sends no Enter. -->
						<input
							class="estimate"
							type="text"
							enterkeyhint="done"
							aria-label="Estimate of {name}"
							value={estimate}
							size={Math.max(3, estimate.length)}
							use:selectOnFocus
							onblur={(event) => readField(event.currentTarget, suggestion)}
							onkeydown={(event) => onFieldKey(event, suggestion)}
						/>
					</div>
					<div class="detail">
						<span class="mark" aria-hidden="true" use:icon={why.icon}
						></span>{why.text}{#if note}{' '}<span aria-hidden="true">·</span>
							<span class="note">{note}</span>{/if}
					</div>
				</div>
				<div class="actions">
					<button
						type="button"
						class="clickable-icon"
						aria-label="Ignore {name}"
						onclick={() => ignore(name)}
						use:icon={'x'}
					></button>
					<button
						type="button"
						class="clickable-icon add"
						aria-label="Add {name}"
						onclick={() => onadd([suggestion], minutesOf)}
						use:icon={'plus'}
					></button>
				</div>
			</div>
		{/if}
	{:else}
		<p class="detail">{emptyText}</p>
	{/each}
</PlanSheet>

<style>
	.plan-suggestion {
		display: flex;
		align-items: center;
		gap: var(--size-4-2);
		padding: var(--size-4-2);
		border: 1px dashed var(--background-modifier-border);
		border-radius: var(--radius-m);
		font-size: var(--font-ui-small);
	}

	.text {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.detail {
		color: var(--text-muted);
		font-size: var(--font-ui-smaller);
	}

	/* One width for every icon, so that the texts after them line up. */
	.mark {
		display: inline-flex;
		flex: none;
		justify-content: center;
		width: 15px;
		margin-right: var(--size-4-1);
		vertical-align: -2px;
	}

	.mark :global(svg) {
		width: 13px;
		height: 13px;
	}

	.mark.task {
		color: var(--icon-color, var(--text-muted));
	}

	.mark.task :global(svg) {
		width: 15px;
		height: 15px;
	}

	/* Drops to the next line whole when the card is too narrow. */
	.note {
		display: inline-block;
	}

	.text .estimate {
		field-sizing: content;
		width: auto;
		min-width: 4ch;
		height: 22px;
		min-height: 0;
		margin-left: var(--size-2-1);
		padding: 0 var(--size-2-2);
		font-size: var(--font-ui-smaller);
		font-weight: var(--font-semibold);
		font-variant-numeric: tabular-nums;
		text-align: center;
		vertical-align: middle;
	}

	.actions {
		display: flex;
		flex: none;
		gap: var(--size-4-1);
	}

	.actions button {
		width: 26px;
		height: 26px;
		padding: 0;
	}

	.actions button :global(svg) {
		width: 14px;
		height: 14px;
	}

	.actions .add {
		border-radius: 50%;
		background: color-mix(in srgb, var(--interactive-accent) 15%, transparent);
		color: var(--text-accent);
	}

	.actions .add:hover {
		background: color-mix(in srgb, var(--interactive-accent) 28%, transparent);
	}

	/* A finger needs more room than a pointer. */
	:global(body.is-mobile) .actions button {
		width: 36px;
		height: 36px;
	}

	:global(body.is-mobile) .actions button :global(svg) {
		width: 18px;
		height: 18px;
	}
</style>
