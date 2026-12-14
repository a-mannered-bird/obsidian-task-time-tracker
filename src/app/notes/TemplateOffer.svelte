<script lang="ts">
	import type { TFile } from 'obsidian'
	import { findTemplateFile, type DailyTarget } from 'core/notes/dailyNotes'
	import {
		APPLY_TEMPLATE,
		applyTemplateLine,
		missingTemplateLine,
		noTemplateLine,
		templateOffer,
		TEMPLATES_GUIDE_LINK,
		TEMPLATES_GUIDE_URL,
	} from 'core/notes/noteTemplate'
	import { icon } from 'app/kit/icon'
	import { openPluginSettings, openSettingsTab } from 'app/kit/settingsTabs'
	import { applyTemplate } from 'app/vault/noteTemplate'
	import type TaskTimeTracker from 'main'

	type Props = {
		plugin: TaskTimeTracker
		/** Today's note, missing or still blank. */
		target: DailyTarget
		/** Opens the note the template just created. */
		oncreated: (file: TFile) => void
	}

	const { plugin, target, oncreated }: Props = $props()

	const dismissed = $derived(plugin.liveSettings.current.templateHintDismissed)

	/*
	 * Read again whenever the view reloads the target: neither the core
	 * plugin's template nor the template note itself is reactive.
	 */
	const shown = $derived.by(() => {
		const source = plugin.getNoteSource()
		if (source.status !== 'ready') return null
		const { template } = source.config
		const found = findTemplateFile(plugin.app, template) !== null
		const offer = templateOffer(template, found, target.file !== null)
		if (offer.kind === 'none' && dismissed) return null
		return { offer, location: source.location }
	})

	let applying = $state(false)

	async function apply() {
		applying = true
		try {
			const created = target.file === null
			const file = await applyTemplate(plugin, target)
			if (file && created) oncreated(file)
		} finally {
			applying = false
		}
	}

	function openTemplateSetting() {
		if (shown?.location === 'daily') openSettingsTab(plugin.app, 'daily-notes')
		else openPluginSettings(plugin.app, plugin.manifest.id)
	}

	async function dismiss() {
		plugin.settings.templateHintDismissed = true
		await plugin.saveSettings()
	}
</script>

{#if shown}
	{@const { offer, location } = shown}
	<div class="template-offer" role="status">
		<span class="template-offer-icon" use:icon={'file-plus-2'}></span>
		<div class="template-offer-body">
			<p>
				{#if offer.kind === 'apply'}
					{applyTemplateLine(offer.noteExists)}
				{:else if offer.kind === 'missing'}
					{missingTemplateLine(offer.template, location)}
				{:else}
					{noTemplateLine(location)}
				{/if}
			</p>
			<div class="template-offer-actions">
				{#if offer.kind === 'apply'}
					<button
						class="mod-cta"
						disabled={applying}
						onclick={() => void apply()}
					>
						{APPLY_TEMPLATE}
					</button>
				{:else}
					<button onclick={openTemplateSetting}>Open settings</button>
				{/if}
				<a href={TEMPLATES_GUIDE_URL} target="_blank" rel="noopener"
					>{TEMPLATES_GUIDE_LINK}</a
				>
			</div>
		</div>
		{#if offer.kind === 'none'}
			<button
				class="clickable-icon template-offer-dismiss"
				aria-label="Dismiss"
				use:icon={'x'}
				onclick={() => void dismiss()}
			></button>
		{/if}
	</div>
{/if}

<style>
	.template-offer {
		display: flex;
		align-items: flex-start;
		gap: 0.5em;
		margin-top: 0.5em;
		padding: 0.5em 0.6em;
		border-radius: var(--radius-s);
		background: var(--background-modifier-hover);
		font-size: var(--font-ui-smaller);
	}

	.template-offer-icon {
		flex: none;
		color: var(--text-muted);
	}

	.template-offer-icon :global(svg) {
		display: block;
		width: 1.25em;
		height: 1.25em;
	}

	.template-offer-body {
		flex: 1;
		min-width: 0;
	}

	.template-offer-body p {
		margin: 0 0 0.4em;
	}

	.template-offer-actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.75em;
	}

	.template-offer-dismiss {
		flex: none;
		padding: 0;
	}
</style>
