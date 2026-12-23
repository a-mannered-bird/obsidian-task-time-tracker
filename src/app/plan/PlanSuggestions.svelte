<script lang="ts">
	import { formatGoalMinutes } from 'core/model/goals'
	import { NOTICE_ICON } from 'core/model/noticeText'
	import { stepTypedEstimate, typedEstimate } from 'core/plan/estimateField'
	import { describeSuggestion } from 'core/plan/planText'
	import type { Suggestion } from 'core/plan/suggestions'
	import { icon } from 'app/kit/icon'
	import { showNotice } from 'app/kit/notice'
	import { selectOnFocus } from 'app/kit/selectOnFocus'
	import { arrowStep } from 'app/kit/stepper'
	import { instantTooltip } from 'app/kit/tooltip'
	import PlanSheet from './PlanSheet.svelte'

	type Props = {
		suggestions: Suggestion[]
		hasIgnored: boolean
		weekday: string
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
		onignore: (name: string) => void
		onreset: () => void
		onclose: () => void
	}

	const {
		suggestions,
		hasIgnored,
		weekday,
		toggles,
		lookOf,
		onadd,
		onignore,
		onreset,
		onclose,
	}: Props = $props()

	/** Estimates typed here, by task: gone with the sheet unless added. */
	let typed = $state<Record<string, number>>({})

	const minutesOf = ({ name, estimate }: Suggestion) =>
		typed[name] ?? estimate.minutes

	type FieldEvent<E> = E & { currentTarget: HTMLInputElement }

	function onFieldBlur(event: FieldEvent<FocusEvent>, suggestion: Suggestion) {
		const field = event.currentTarget
		const current = minutesOf(suggestion)
		const shown = formatGoalMinutes(current)
		if (field.value.trim() === shown) return
		const result = typedEstimate(field.value.trim(), current)
		if ('error' in result) {
			showNotice(`${NOTICE_ICON.warning} ${result.error}.`)
			field.value = shown
			return
		}
		typed[suggestion.name] = result.minutes
		field.value = formatGoalMinutes(result.minutes)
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
		if (event.key === 'Enter') field.blur()
		if (event.key === 'Escape') {
			// Leaves the field, not the sheet.
			event.stopPropagation()
			field.value = formatGoalMinutes(current)
			field.blur()
		}
	}
</script>

<PlanSheet title="Suggestions" {toggles} {onclose}>
	{#snippet actions()}
		{#if hasIgnored}
			<button
				type="button"
				class="reset"
				aria-label="Reset ignored suggestions"
				onclick={onreset}
			>
				<span aria-hidden="true" use:icon={'rotate-ccw'}></span>Reset
			</button>
		{/if}
		{#if suggestions.length > 0}
			<button type="button" onclick={() => onadd(suggestions, minutesOf)}
				>Accept all</button
			>
		{/if}
	{/snippet}
	{#each suggestions as suggestion (suggestion.name)}
		{@const { name } = suggestion}
		{@const look = lookOf(name, suggestion.tags)}
		{@const { why, time } = describeSuggestion(
			suggestion,
			weekday,
			typed[name] ?? null
		)}
		{@const estimate = formatGoalMinutes(minutesOf(suggestion))}
		<div class="plan-suggestion">
			<div class="row">
				<div class="text">
					<span
						class="mark task"
						aria-hidden="true"
						style:--icon-color={look.color}
						use:icon={look.icon ?? 'hash'}
					></span>{name}
				</div>
				<button
					type="button"
					class="clickable-icon ignore"
					aria-label="Ignore {name}"
					onclick={() => onignore(name)}
					use:icon={'x'}
				></button>
			</div>
			<div class="row bottom">
				<div class="text detail">
					<div>
						<span class="mark" aria-hidden="true" use:icon={why.icon}
						></span>{why.text}
					</div>
					<div class="time">
						<span
							class="mark"
							role="img"
							aria-label={time.hint}
							use:icon={time.icon}
							use:instantTooltip
						></span><input
							class="estimate"
							type="text"
							aria-label="Estimate of {name}"
							value={estimate}
							size={Math.max(3, estimate.length)}
							use:selectOnFocus
							onblur={(event) => onFieldBlur(event, suggestion)}
							onkeydown={(event) => onFieldKey(event, suggestion)}
						/>{#if time.note}<span class="note"
								><span aria-hidden="true">·</span> {time.note}</span
							>{/if}
					</div>
				</div>
				<button
					type="button"
					class="mod-cta"
					aria-label="Add {name}"
					onclick={() => onadd([suggestion], minutesOf)}>Add</button
				>
			</div>
		</div>
	{:else}
		<p class="detail">Nothing left to suggest.</p>
	{/each}
</PlanSheet>

<style>
	.plan-suggestion {
		display: flex;
		flex-direction: column;
		gap: var(--size-2-1);
		padding: var(--size-4-2);
		border: 1px dashed var(--background-modifier-border);
		border-radius: var(--radius-m);
		font-size: var(--font-ui-small);
	}

	.reset {
		gap: var(--size-4-1);
	}

	.reset span {
		display: inline-flex;
	}

	.reset :global(svg) {
		width: 14px;
		height: 14px;
	}

	.row {
		display: flex;
		align-items: flex-start;
		gap: var(--size-4-2);
	}

	.row.bottom {
		align-items: flex-end;
	}

	.row button {
		flex: none;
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

	.time {
		display: flex;
		align-items: center;
		margin-top: var(--size-2-1);
	}

	.note {
		margin-left: var(--size-4-1);
	}

	.time .estimate {
		field-sizing: content;
		flex: none;
		width: auto;
		min-width: 4ch;
		height: 22px;
		min-height: 0;
		padding: 0 var(--size-2-2);
		color: var(--text-normal);
		font-size: inherit;
		font-weight: var(--font-semibold);
		font-variant-numeric: tabular-nums;
		text-align: center;
	}

	.row .ignore {
		padding: var(--size-2-1);
	}

	.ignore :global(svg) {
		width: 12px;
		height: 12px;
	}

	/* A finger needs more room than the small cross. */
	:global(body.is-mobile) .row .ignore {
		width: 32px;
		height: 32px;
	}
</style>
