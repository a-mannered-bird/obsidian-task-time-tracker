<script lang="ts">
	import type { DayFix } from 'core/plan/dayFixes'
	import { warningSubject } from 'core/plan/ignored'
	import {
		describePlanWarning,
		type PlanWarning,
		type WarningAction,
	} from 'core/plan/warnings'
	import { icon } from 'app/kit/icon'
	import PlanSheet from './PlanSheet.svelte'

	type Props = {
		warnings: PlanWarning[]
		hasIgnored: boolean
		/** The day planned. */
		date: Date
		toggles: HTMLElement | null
		onfix: (warning: PlanWarning) => void
		onfixday: (fix: DayFix) => void
		/** Look for the tag's tasks, to change their estimates. */
		onsearch: (tag: string) => void
		onignore: (warning: PlanWarning) => void
		onreset: () => void
		onclose: () => void
		/** See PlanSheet. */
		element?: HTMLElement | null
	}

	let {
		warnings,
		hasIgnored,
		date,
		toggles,
		onfix,
		onfixday,
		onsearch,
		onignore,
		onreset,
		onclose,
		element = $bindable(null),
	}: Props = $props()

	const keyOf = (warning: PlanWarning) =>
		`${warning.kind} ${warningSubject(warning) ?? ''}`

	function run(warning: PlanWarning, { dayFix, searchTag }: WarningAction) {
		if (dayFix) onfixday(dayFix)
		else if (searchTag) onsearch(searchTag)
		else onfix(warning)
	}
</script>

<PlanSheet
	title="Warnings"
	{toggles}
	{onclose}
	reset={hasIgnored
		? { label: 'Reset ignored warnings', onclick: onreset }
		: null}
	bind:element
>
	{#each warnings as warning (keyOf(warning))}
		{@const { text, detail, actions } = describePlanWarning(warning, date)}
		<div class="plan-warning">
			<span class="mark" aria-hidden="true" use:icon={'alert-triangle'}></span>
			<div class="text">
				<div>{text}</div>
				<div class="detail">{detail}</div>
			</div>
			<button
				type="button"
				class="clickable-icon ignore"
				aria-label="Ignore: {text}"
				onclick={() => onignore(warning)}
				use:icon={'x'}
			></button>
			{#if actions.length > 0}
				<div class="fixes">
					{#each actions as action (action.label)}
						<button type="button" onclick={() => run(warning, action)}
							>{action.label}</button
						>
					{/each}
				</div>
			{/if}
		</div>
	{:else}
		<p class="detail">
			{hasIgnored
				? 'No other warnings.'
				: 'The plan fits your day and your goals.'}
		</p>
	{/each}
</PlanSheet>

<style>
	.plan-warning {
		display: grid;
		grid-template-columns: auto 1fr auto;
		align-items: start;
		gap: var(--size-4-1) var(--size-4-2);
		padding: var(--size-4-2);
		background: color-mix(in srgb, var(--text-error) 8%, transparent);
		border: 1px solid color-mix(in srgb, var(--text-error) 35%, transparent);
		border-radius: var(--radius-m);
		font-size: var(--font-ui-small);
	}

	.mark {
		color: var(--text-error);
	}

	.text {
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.detail {
		color: var(--text-muted);
		font-size: var(--font-ui-smaller);
	}

	.ignore {
		width: 26px;
		height: 26px;
		padding: 0;
	}

	.ignore :global(svg) {
		width: 14px;
		height: 14px;
	}

	.fixes {
		grid-column: 1 / -1;
		display: flex;
		flex-wrap: wrap;
		justify-content: end;
		gap: var(--size-4-2);
	}

	.fixes button {
		white-space: nowrap;
	}

	/* A finger needs more room than a pointer. */
	:global(body.is-mobile) .ignore {
		width: 36px;
		height: 36px;
	}

	:global(body.is-mobile) .ignore :global(svg) {
		width: 18px;
		height: 18px;
	}
</style>
