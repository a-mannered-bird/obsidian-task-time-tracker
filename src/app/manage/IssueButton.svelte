<script lang="ts">
	import { issueLines } from 'core/manage/vaultIssues'
	import type { TaskIssue } from 'core/index/issues'
	import MarkerButton from 'app/kit/MarkerButton.svelte'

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
	<MarkerButton
		iconId="triangle-alert"
		label="Issues with {name}"
		color="var(--color-orange)"
		hint={() => [...issueLines(issues), { aside: `Click to open ${opens}` }]}
		{onclick}
	/>
{/if}
