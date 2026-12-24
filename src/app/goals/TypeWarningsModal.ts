import { ButtonComponent, Modal, Setting } from 'obsidian'
import {
	isKnownSound,
	soundChoiceName,
	type GoalSoundType,
	type SoundChoice,
} from 'core/goals/goalSounds'
import {
	WARNING_KIND_NAMES,
	warningSoundTypeOf,
	type WarningKind,
} from 'core/goals/goalWarnings'
import {
	type WarningBase,
	type WarningThreshold,
} from 'core/goals/warningThresholds'
import { ESTIMATE_WARNINGS_NAME } from 'core/plan/estimateWarnings'
import type TaskTimeTracker from 'main'
import { pickTypeSound } from './SoundPickerModal'
import { renderWarningRows } from './warningRows'

/** The warnings and the sound a kind of goal, or every estimate, follows. */
type GeneralWarnings = {
	title: string
	base: WarningBase
	soundType: GoalSoundType
	thresholds: WarningThreshold[]
	/** Puts the thresholds in the settings, saved right after. */
	apply: (thresholds: WarningThreshold[]) => void
}

/**
 * Edit the warnings every goal of a kind follows, unless it has its own,
 * and their sound. Nothing changes before Save. Resolves with whether it
 * was saved.
 */
export function editTypeWarnings(
	plugin: TaskTimeTracker,
	kind: WarningKind
): Promise<boolean> {
	const { settings } = plugin
	return editGeneralWarnings(plugin, {
		title: WARNING_KIND_NAMES[kind],
		base: 'target',
		soundType: warningSoundTypeOf({ atMost: kind === 'atMost' }),
		thresholds: settings.typeWarnings[kind],
		apply: (thresholds) => {
			settings.typeWarnings = { ...settings.typeWarnings, [kind]: thresholds }
		},
	})
}

/** The same for the estimates of the Plan tab. */
export function editEstimateWarnings(
	plugin: TaskTimeTracker
): Promise<boolean> {
	const { settings } = plugin
	return editGeneralWarnings(plugin, {
		title: ESTIMATE_WARNINGS_NAME,
		base: 'estimate',
		soundType: 'estimate-near',
		thresholds: settings.estimateWarnings,
		apply: (thresholds) => (settings.estimateWarnings = thresholds),
	})
}

function editGeneralWarnings(
	plugin: TaskTimeTracker,
	warnings: GeneralWarnings
): Promise<boolean> {
	return new Promise((resolve) => {
		new TypeWarningsModal(plugin, warnings, resolve).open()
	})
}

class TypeWarningsModal extends Modal {
	private thresholds: WarningThreshold[]
	private sound: SoundChoice
	private saved = false
	private soundButton: ButtonComponent | undefined

	constructor(
		private plugin: TaskTimeTracker,
		private warnings: GeneralWarnings,
		private resolve: (saved: boolean) => void
	) {
		super(plugin.app)
		this.thresholds = warnings.thresholds
		this.sound = plugin.settings.typeSounds[warnings.soundType]
	}

	onOpen(): void {
		const { contentEl } = this
		const { title, base, soundType } = this.warnings
		this.setTitle(title)
		renderWarningRows(contentEl, {
			thresholds: this.thresholds,
			base,
			onChange: (thresholds) => {
				this.thresholds = thresholds
				this.soundButton?.setDisabled(thresholds.length === 0)
			},
		})
		new Setting(contentEl).setName('Sound').addButton((button) => {
			this.soundButton = button
			button
				.setButtonText(this.soundName())
				.setDisabled(this.thresholds.length === 0)
				.onClick(async () => {
					const picked = await pickTypeSound(this.plugin, soundType, this.sound)
					if (picked === null) return
					this.sound = picked
					button.setButtonText(this.soundName())
				})
		})
		new Setting(contentEl)
			.addButton((button) =>
				button.setButtonText('Cancel').onClick(() => this.close())
			)
			.addButton((button) =>
				button
					.setButtonText('Save')
					.setCta()
					.onClick(async () => {
						const { settings } = this.plugin
						this.warnings.apply(this.thresholds)
						// A custom sound removed in the picker went back to its default.
						if (isKnownSound(this.sound, settings.customSounds))
							settings.typeSounds = {
								...settings.typeSounds,
								[soundType]: this.sound,
							}
						await this.plugin.saveSettings()
						this.saved = true
						this.close()
					})
			)
	}

	private soundName(): string {
		return soundChoiceName(this.sound, this.plugin.settings.customSounds)
	}

	onClose(): void {
		this.contentEl.empty()
		this.resolve(this.saved)
	}
}
