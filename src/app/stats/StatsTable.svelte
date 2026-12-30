<script lang="ts">
	import {
		nextSort,
		type TableCell,
		type TableColumn,
		type TableModel,
	} from 'core/stats/figures'
	import type { SortOrder } from 'core/stats/blockOptions'
	import { icon } from 'app/kit/icon'
	import { instantTooltip } from 'app/kit/tooltip'

	type Props = {
		table: TableModel
		/** Called with the order a header asks for. */
		onsort: (sort: SortOrder) => void
	}

	const { table, onsort }: Props = $props()

	const sortedBy = (column: TableColumn) =>
		table.sort?.column === column.id ? table.sort : null
</script>

{#snippet content(cell: TableCell)}
	{#if cell.tooltip}
		<span
			class="task-time-tracker-has-tooltip"
			class:is-good={cell.tone === 'good'}
			use:instantTooltip={() => cell.tooltip ?? []}>{cell.text}</span
		>
	{:else}
		<span class:is-good={cell.tone === 'good'}>{cell.text}</span>
	{/if}
{/snippet}

<div class="table-scroll">
	<table>
		<thead>
			<tr>
				{#each table.columns as column (column.id)}
					{@const sort = sortedBy(column)}
					<th
						class:numeric={column.numeric}
						aria-sort={sort
							? sort.descending
								? 'descending'
								: 'ascending'
							: undefined}
					>
						<button
							class="sort"
							use:instantTooltip={() => column.tooltip ?? []}
							onclick={() => onsort(nextSort(table.sort, column))}
							>{column.label}{#if sort}<span
									class="arrow"
									aria-hidden="true"
									use:icon={sort.descending
										? 'lucide-arrow-down'
										: 'lucide-arrow-up'}
								></span>{/if}</button
						>
					</th>
				{/each}
			</tr>
		</thead>
		<tbody>
			{#each table.rows as row (row.id)}
				<tr class:faded={row.faded}>
					{#each row.cells as cell, i (i)}
						<td class:numeric={table.columns[i]?.numeric}>
							{#if i === 0 && row.color}
								<span class="named">
									<span
										class="swatch"
										style:background={row.color}
										aria-hidden="true"
									></span>{@render content(cell)}
								</span>
							{:else}
								{@render content(cell)}
							{/if}
						</td>
					{/each}
				</tr>
			{/each}
		</tbody>
		{#if table.footer}
			<tfoot>
				<tr>
					{#each table.footer as cell, i (i)}
						<td class:numeric={table.columns[i]?.numeric}>
							{@render content(cell)}
						</td>
					{/each}
				</tr>
			</tfoot>
		{/if}
	</table>
</div>

<style>
	.table-scroll {
		overflow-x: auto;
	}

	/* Overrides the theme's table look inside the block. */
	.table-scroll table {
		border-collapse: collapse;
		width: 100%;
		margin: 0;
		font-size: var(--font-ui-small);
		font-variant-numeric: tabular-nums;
	}

	.table-scroll th,
	.table-scroll td {
		border: none;
		border-bottom: 1px solid var(--background-modifier-border);
		background: none;
		padding: var(--size-4-1) var(--size-4-3) var(--size-4-1) 0;
		text-align: left;
		vertical-align: baseline;
		white-space: nowrap;
	}

	/* Names wrap so the numbers stay visible in a narrow pane. */
	.table-scroll td:first-child {
		white-space: normal;
		overflow-wrap: break-word;
		min-width: 8em;
	}

	.table-scroll th:last-child,
	.table-scroll td:last-child {
		padding-right: 0;
	}

	.sort {
		all: unset;
		display: inline-flex;
		align-items: center;
		gap: 0.2em;
		cursor: pointer;
		color: var(--text-muted);
		font-size: var(--font-ui-smaller);
		font-weight: var(--font-semibold);
	}

	.sort:hover {
		color: var(--text-normal);
	}

	.sort:focus-visible {
		outline: 2px solid var(--interactive-accent);
		outline-offset: 2px;
	}

	.arrow {
		display: inline-flex;
	}

	.arrow :global(svg) {
		width: 1em;
		height: 1em;
	}

	.table-scroll .numeric {
		text-align: right;
	}

	.is-good {
		color: var(--color-green);
	}

	.named {
		display: inline-flex;
		align-items: baseline;
		gap: var(--size-4-2);
	}

	.swatch {
		width: 10px;
		height: 10px;
		border-radius: 2px;
		flex: none;
	}

	.table-scroll .faded td {
		color: var(--text-muted);
	}

	.table-scroll tfoot td {
		border-bottom: none;
		font-weight: var(--font-semibold);
	}
</style>
