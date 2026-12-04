<script lang="ts">
	type Props = {
		title: string
		text: string
		/** Where to add the first one. */
		action?: { label: string; run: () => void }
	}

	const { title, text, action }: Props = $props()
</script>

<div class="empty">
	<p class="title">{title}</p>
	<p>{text}</p>
	{#if action}
		<button class="mod-cta" onclick={action.run}>{action.label}</button>
	{/if}
</div>

<style>
	.empty {
		padding: var(--size-4-8) var(--size-4-4);
		color: var(--text-muted);
		text-align: center;
	}

	.empty p {
		margin: 0 0 var(--size-4-2);
	}

	.empty .title {
		color: var(--text-normal);
		font-weight: var(--font-semibold);
	}

	.empty button {
		margin-top: var(--size-4-2);
	}
</style>
