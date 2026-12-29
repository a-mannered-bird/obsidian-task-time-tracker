<script lang="ts">
	import type { IgnoredFor } from 'core/plan/ignored'
	import { icon } from 'app/kit/icon'

	type Props = {
		/** What was ignored, as its card named it. */
		label: string
		until: IgnoredFor
		onundo: () => void
		/** Null when it can only be ignored for the day. */
		onalways: (() => void) | null
	}

	let { label, until, onundo, onalways }: Props = $props()
</script>

<div class="plan-ignored" role="group" aria-label={label}>
	<div class="what">
		<strong>{label}</strong>
		<span aria-hidden="true">·</span>
		<span>{until === 'always' ? 'always ignored' : 'ignored for today'}</span>
	</div>
	<button type="button" class="clickable-icon" onclick={onundo}>Undo</button>
	{#if until === 'day' && onalways}
		<button type="button" class="clickable-icon always" onclick={onalways}>
			<span class="mark" aria-hidden="true" use:icon={'bell-off'}></span>Always
			ignore
		</button>
	{/if}
</div>

<style>
	.plan-ignored {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0 var(--size-4-2);
		padding: var(--size-4-1) var(--size-4-2);
		border-radius: var(--radius-m);
		background: var(--background-secondary);
		color: var(--text-muted);
		font-size: var(--font-ui-smaller);
	}

	.what {
		flex: 1 1 100%;
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.what strong {
		color: var(--text-normal);
		font-weight: var(--font-semibold);
	}

	.plan-ignored button {
		gap: var(--size-4-1);
		/* The text of the buttons lines up with the label's. */
		margin: 0 calc(-1 * var(--size-2-3));
		padding: var(--size-2-2) var(--size-2-3);
		font-size: inherit;
	}

	.plan-ignored .always {
		color: var(--text-accent);
	}

	.mark {
		display: inline-flex;
	}

	.mark :global(svg) {
		width: 13px;
		height: 13px;
	}

	/* A finger needs more room than a pointer. */
	:global(body.is-mobile) .plan-ignored button {
		min-height: 36px;
	}
</style>
