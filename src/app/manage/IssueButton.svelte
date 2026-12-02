<script lang="ts">
	import { issueLines } from 'core/manage/vaultIssues'
	import type { TaskIssue } from 'core/index/issues'
	import { icon } from 'app/kit/icon'
	import { instantTooltip } from 'app/kit/tooltip'

	type Props = {
		/** The task or goal the issues are about. */
		name: string
		issues: TaskIssue[]
		/** Where a click leads, as the tooltip says it. */
		opens: string
		onclick: () => void
	}

	const { name, issues, opens, onclick }: Props = $props()
</script>

{#if issues.length > 0}
	<button
		class="issue-button"
		aria-label="Issues with {name}"
		use:instantTooltip={() => [
			...issueLines(issues),
			{ aside: `Click to open ${opens}` },
		]}
		use:icon={'triangle-alert'}
		{onclick}
	></button>
{/if}

<style>
	.issue-button {
		all: unset;
		position: relative;
		flex: none;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 18px;
		height: 18px;
		border-radius: var(--radius-s);
		color: var(--color-orange);
		cursor: pointer;
		touch-action: manipulation;
	}

	.issue-button :global(svg) {
		width: 14px;
		height: 14px;
	}

	.issue-button:hover {
		background: var(--background-modifier-hover);
	}

	.issue-button:focus-visible {
		outline: 2px solid var(--interactive-accent);
		outline-offset: 1px;
	}

	/* A finger-sized target around the small icon. */
	:global(body.is-mobile) .issue-button::before {
		content: '';
		position: absolute;
		inset: -6px;
	}
</style>
