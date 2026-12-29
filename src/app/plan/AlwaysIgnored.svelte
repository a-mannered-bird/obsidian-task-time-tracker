<script lang="ts">
	import { icon } from 'app/kit/icon'

	type Props = {
		items: { label: string; onrestore: () => void }[]
	}

	let { items }: Props = $props()

	let open = $state(false)
</script>

<div class="plan-always">
	<button
		type="button"
		class="clickable-icon toggle"
		aria-expanded={open}
		onclick={() => (open = !open)}
	>
		<span
			class="mark"
			aria-hidden="true"
			use:icon={open ? 'chevron-down' : 'chevron-right'}
		></span>Always ignored ({items.length})
	</button>
	{#if open}
		<ul>
			{#each items as { label, onrestore } (label)}
				<li>
					<span class="label">{label}</span>
					<button
						type="button"
						aria-label="Show again: {label}"
						onclick={onrestore}>Show again</button
					>
				</li>
			{/each}
		</ul>
	{/if}
</div>

<style>
	.plan-always {
		padding-top: var(--size-4-1);
		border-top: 1px solid var(--background-modifier-border);
		font-size: var(--font-ui-smaller);
	}

	.toggle {
		gap: var(--size-4-1);
		margin-left: calc(-1 * var(--size-2-3));
		padding: var(--size-2-2) var(--size-2-3);
		color: var(--text-muted);
		font-size: inherit;
	}

	.mark {
		display: inline-flex;
	}

	.mark :global(svg) {
		width: 14px;
		height: 14px;
	}

	ul {
		display: flex;
		flex-direction: column;
		gap: var(--size-4-1);
		margin: var(--size-4-1) 0 0;
		padding: 0 0 0 var(--size-4-2);
		list-style: none;
	}

	li {
		display: flex;
		align-items: center;
		gap: var(--size-4-2);
	}

	.label {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
	}

	li button {
		flex: none;
		height: auto;
		padding: var(--size-4-1) var(--size-4-2);
		font-size: inherit;
	}

	/* A finger needs more room than a pointer. */
	:global(body.is-mobile) .plan-always button {
		min-height: 36px;
	}
</style>
