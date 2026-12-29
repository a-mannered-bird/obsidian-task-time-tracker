<script lang="ts">
	import type { DayFix } from 'core/plan/dayFixes'
	import type { FoundWarning } from 'core/plan/dayPlan'
	import {
		canAlwaysIgnore,
		describeIgnoredWarning,
		warningKey,
		type IgnoredFor,
		type WarningKey,
	} from 'core/plan/ignored'
	import { WARNINGS_HELP } from 'core/plan/planText'
	import {
		describePlanWarning,
		type PlanWarning,
		type WarningAction,
	} from 'core/plan/warnings'
	import { icon } from 'app/kit/icon'
	import IgnoredLine from './IgnoredLine.svelte'
	import PlanSheet from './PlanSheet.svelte'

	type Props = {
		/** The plan's warnings, ignored ones included. */
		found: FoundWarning[]
		/** Shown when there is no warning to list. */
		emptyText: string
		/** Those ignored on every day, the plan's or not. */
		always: WarningKey[]
		/** The day planned. */
		date: Date
		toggles: HTMLElement | null
		onfix: (warning: PlanWarning) => void
		onfixday: (fix: DayFix) => void
		/** Look for the tag's tasks, to change their estimates. */
		onsearch: (tag: string) => void
		onignore: (key: WarningKey, until: IgnoredFor) => void
		onrestore: (key: WarningKey) => void
		onreset: () => void
		onclose: () => void
		/** See PlanSheet. */
		element?: HTMLElement | null
	}

	let {
		found,
		emptyText,
		always,
		date,
		toggles,
		onfix,
		onfixday,
		onsearch,
		onignore,
		onrestore,
		onreset,
		onclose,
		element = $bindable(null),
	}: Props = $props()

	const idOf = ({ kind, name }: WarningKey) => `${kind} ${name ?? ''}`

	/** Ignored since the sheet opened: a line stays in place of their card. */
	let justIgnored = $state<string[]>([])

	const rows = $derived(
		found
			.map((entry) => ({ ...entry, key: warningKey(entry.warning) }))
			.filter(({ ignored, key }) => !ignored || justIgnored.includes(idOf(key)))
	)

	function ignore(key: WarningKey) {
		justIgnored = [...justIgnored, idOf(key)]
		onignore(key, 'day')
	}

	function restore(key: WarningKey) {
		justIgnored = justIgnored.filter((id) => id !== idOf(key))
		onrestore(key)
	}

	function run(warning: PlanWarning, { dayFix, searchTag }: WarningAction) {
		if (dayFix) onfixday(dayFix)
		else if (searchTag) onsearch(searchTag)
		else onfix(warning)
	}
</script>

<PlanSheet
	title="Warnings"
	help={WARNINGS_HELP}
	{toggles}
	{onclose}
	reset={found.some(({ ignored }) => ignored === 'day')
		? { label: 'Reset ignored warnings', onclick: onreset }
		: null}
	always={always.map((key) => ({
		label: describeIgnoredWarning(key),
		onrestore: () => restore(key),
	}))}
	bind:element
>
	{#each rows as { warning, ignored, key } (idOf(key))}
		{#if ignored}
			<IgnoredLine
				label={describeIgnoredWarning(key)}
				until={ignored}
				onundo={() => restore(key)}
				onalways={canAlwaysIgnore(key) ? () => onignore(key, 'always') : null}
			/>
		{:else}
			{@const { text, detail, actions } = describePlanWarning(warning, date)}
			<div class="plan-warning">
				<span class="mark" aria-hidden="true" use:icon={'alert-triangle'}
				></span>
				<div class="text">
					<div>{text}</div>
					<div class="detail">{detail}</div>
				</div>
				<button
					type="button"
					class="clickable-icon ignore"
					aria-label="Ignore: {text}"
					onclick={() => ignore(key)}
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
		{/if}
	{:else}
		<p class="detail">{emptyText}</p>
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
