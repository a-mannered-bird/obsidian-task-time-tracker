<script lang="ts">
	import { Menu } from 'obsidian'
	import {
		OLD_BLOCK_MESSAGE,
		type BlockOptions,
		type ReadBlock,
	} from 'core/stats/blockOptions'
	import { clickPoint } from 'app/kit/clickPoint'
	import { icon } from 'app/kit/icon'
	import { instantTooltip } from 'app/kit/tooltip'
	import StatsView from './StatsView.svelte'
	import type { BlockActions } from './blockActions'
	import type TaskTimeTracker from 'main'

	type Props = {
		plugin: TaskTimeTracker
		block: ReadBlock
		/** Null where the block cannot be written: a canvas text card. */
		actions: BlockActions | null
		oncopy: () => void
	}

	const { plugin, block, actions, oncopy }: Props = $props()

	function openMenu(event: MouseEvent) {
		const menu = new Menu()
		menu.addItem((item) =>
			item.setTitle('Copy block').setIcon('copy').onClick(oncopy)
		)
		if (actions) {
			menu.addItem((item) =>
				item
					.setTitle('Duplicate below')
					.setIcon('copy-plus')
					.onClick(actions.duplicate)
			)
			menu.addSeparator()
			menu.addItem((item) =>
				item
					.setTitle('Delete block')
					.setIcon('trash-2')
					.setWarning(true)
					.onClick(actions.remove)
			)
		}
		menu.showAtPosition(clickPoint(event), event.view?.document)
	}
</script>

{#snippet buttons()}
	<span class="buttons">
		{#if actions}
			<button
				class="clickable-icon"
				aria-label="Edit statistics block"
				use:instantTooltip
				use:icon={'lucide-pencil'}
				onclick={() => actions.edit()}
			></button>
		{/if}
		<button
			class="clickable-icon"
			aria-label="More actions on this block"
			use:instantTooltip
			use:icon={'lucide-ellipsis'}
			onclick={openMenu}
		></button>
	</span>
{/snippet}

{#snippet chart(options: BlockOptions)}
	<StatsView
		{plugin}
		{options}
		actions={buttons}
		onsort={actions ? (sort) => actions.write({ ...options, sort }) : undefined}
	/>
{/snippet}

{#if block.status === 'ok'}
	<div class="block">{@render chart(block.options)}</div>
{:else if block.status === 'errors'}
	<div class="task-time-tracker-block-error" role="alert">
		<strong>This statistics block has a problem</strong>
		<ul>
			{#each block.errors as error (error)}
				<li>{error}</li>
			{/each}
		</ul>
		{#if actions}
			<button onclick={() => actions.edit()}>Edit</button>
		{/if}
	</div>
{:else}
	<div class="task-time-tracker-block-unavailable">
		<p>
			{block.status === 'old'
				? OLD_BLOCK_MESSAGE
				: 'This statistics block is empty.'}
		</p>
		{#if actions}
			<button class="mod-cta" onclick={() => actions.edit()}
				>Choose a chart</button
			>
		{/if}
	</div>
{/if}

<style>
	.buttons {
		display: inline-flex;
		margin-left: auto;
		opacity: 0;
		transition: opacity 100ms;
	}

	.block:hover .buttons,
	.buttons:focus-within {
		opacity: 1;
	}

	/* No pointer to hover with: always there. */
	@media (hover: none) {
		.buttons {
			opacity: 1;
		}
	}

	/* Live Preview puts its own button, showing the source, in that corner. */
	:global(.cm-embed-block) .buttons {
		margin-right: 32px;
	}

	.task-time-tracker-block-unavailable p {
		margin-top: 0;
	}
</style>
