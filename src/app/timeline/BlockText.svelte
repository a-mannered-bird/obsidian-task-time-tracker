<script lang="ts">
	import { icon } from 'app/kit/icon'

	type Props = {
		/** Left out of a block too short for its name. */
		name?: string
		iconIds?: string[]
		/** Left out of a block too short for a second line. */
		times?: string
	}

	const { name, iconIds = [], times }: Props = $props()
</script>

{#if name !== undefined}
	<span class="block-name"
		>{#each iconIds as id (id)}<span
				class="block-icon"
				aria-hidden="true"
				use:icon={id}
			></span>{/each}{name}</span
	>
{/if}
{#if times !== undefined}
	<span class="block-times">{times}</span>
{/if}

<style>
	.block-name,
	.block-times {
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
		line-height: 16px;
	}

	.block-name {
		/* Kept clear for what a block draws over its top right corner. */
		padding-right: var(--block-corner, 0);
		font-weight: var(--font-semibold);
	}

	.block-icon {
		margin-right: 3px;
	}

	.block-icon :global(svg) {
		width: 12px;
		height: 12px;
		vertical-align: -1px;
	}

	.block-times {
		color: var(--text-muted);
		font-variant-numeric: tabular-nums;
	}
</style>
