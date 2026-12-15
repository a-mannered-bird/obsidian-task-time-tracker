<script lang="ts">
	import type { TFile } from 'obsidian'
	import {
		countNotesBefore,
		findTemplateFile,
		type DailyTarget,
	} from 'core/notes/dailyNotes'
	import {
		APPLY_TEMPLATE,
		dismissHint,
		dismissHintLabel,
		hintContext,
		isHintHidden,
		seenHintContext,
		offerLine,
		PAST_NOTES_BEFORE_OFFER,
		templateOffer,
		templateSettingTarget,
		TEMPLATES_GUIDE_URL,
	} from 'core/notes/noteTemplate'
	import { icon } from 'app/kit/icon'
	import { openSettingAt } from 'app/kit/settingsTabs'
	import { instantTooltip } from 'app/kit/tooltip'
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

	const hintDismissal = $derived(plugin.liveSettings.current.templateHint)

	/*
	 * Read again whenever the view reloads the target: neither the core
	 * plugin's template, the template note nor the notes are reactive.
	 */
	const source = $derived.by(() => {
		void target
		const source = plugin.getNoteSource()
		return source.status === 'ready' ? source : null
	})
	const context = $derived(
		source ? hintContext(source.location, source.config.template) : null
	)

	// The Daily notes template is set outside the plugin: a template added or
	// removed there is only noticed here, and starts the dismissals over.
	$effect(() => {
		if (!context) return
		const seen = seenHintContext(hintDismissal, context)
		if (seen === hintDismissal) return
		plugin.settings.templateHint = seen
		void plugin.saveSettings()
	})

	const shown = $derived.by(() => {
		if (!source || !context) return null
		const { config } = source
		const offer = templateOffer({
			template: config.template,
			templateFound: findTemplateFile(plugin.app, config.template) !== null,
			noteExists: target.file !== null,
			pastNotes: countNotesBefore(
				config,
				plugin.app.vault.getMarkdownFiles().map((file) => file.path),
				target.date,
				PAST_NOTES_BEFORE_OFFER
			),
			hintHidden: isHintHidden(hintDismissal, context, new Date()),
		})
		if (!offer) return null
		const setting = templateSettingTarget(source.location, source.chosen)
		return {
			offer,
			line: offerLine(offer, source.location),
			setting: {
				tab: setting.tab === 'plugin' ? plugin.manifest.id : setting.tab,
				name: setting.setting,
			},
		}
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

	async function dismiss() {
		if (!context) return
		plugin.settings.templateHint = dismissHint(
			hintDismissal,
			context,
			new Date()
		)
		await plugin.saveSettings()
	}
</script>

{#if shown}
	{@const { offer, line, setting } = shown}
	<div class="template-offer" role="status">
		<p class="template-offer-text">
			{line.before}<a
				href={TEMPLATES_GUIDE_URL}
				target="_blank"
				rel="noopener"
				use:instantTooltip={() => ['How to build a template']}>{line.link}</a
			>{line.after}
		</p>
		{#if offer.kind === 'apply'}
			<button
				class="mod-cta template-offer-action"
				disabled={applying}
				onclick={() => void apply()}
			>
				{APPLY_TEMPLATE}
			</button>
		{:else}
			<button
				class="mod-cta template-offer-action"
				onclick={() => openSettingAt(plugin.app, setting.tab, setting.name)}
				>Open settings</button
			>
		{/if}
		{#if offer.kind === 'none'}
			<button
				class="clickable-icon template-offer-dismiss"
				aria-label="Dismiss"
				use:instantTooltip={() => [
					context ? dismissHintLabel(hintDismissal, context) : '',
				]}
				use:icon={'x'}
				onclick={() => void dismiss()}
			></button>
		{/if}
	</div>
{/if}

<style>
	/* Information, in blue: the daily view's warnings are orange. */
	.template-offer {
		display: flex;
		align-items: center;
		gap: 0.75em;
		margin-top: 0.5em;
		padding: 0.5em 0.6em 0.5em 0.75em;
		border: 1px solid rgba(var(--color-blue-rgb), 0.5);
		border-radius: var(--radius-s);
		background: rgba(var(--color-blue-rgb), 0.12);
		color: var(--text-normal);
		font-size: var(--font-ui-smaller);
	}

	.template-offer-text {
		flex: 1;
		min-width: 0;
		margin: 0;
	}

	.template-offer-action,
	.template-offer-dismiss {
		flex: none;
	}
</style>
