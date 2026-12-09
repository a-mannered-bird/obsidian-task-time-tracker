import { ButtonComponent, Modal, Setting } from 'obsidian'
import {
	isKnownSound,
	soundChoiceName,
	type SoundChoice,
} from 'core/goals/goalSounds'
import {
	WARNING_KIND_NAMES,
	warningSoundTypeOf,
	type WarningKind,
	type WarningThreshold,
} from 'core/goals/goalWarnings'
import type TaskTimeTracker from 'main'
import { pickTypeSound } from './SoundPickerModal'
import { renderWarningRows } from './warningRows'

/**
 * Edit the warnings every goal of a kind follows, unless it has its own,
 * and their sound. Nothing changes before Save. Resolves with whether it
 * was saved.
 */
export function editTypeWarnings(
	plugin: TaskTimeTracker,
	kind: WarningKind
): Promise<boolean> {
	return new Promise((resolve) => {
		new TypeWarningsModal(plugin, kind, resolve).open()
	})
}

class TypeWarningsModal extends Modal {
	private thresholds: WarningThreshold[]
	private sound: SoundChoice
	private saved = false
	private soundButton: ButtonComponent | undefined

	constructor(
		private plugin: TaskTimeTracker,
		private kind: WarningKind,
		private resolve: (saved: boolean) => void
	) {
		super(plugin.app)
		this.thresholds = plugin.settings.typeWarnings[kind]
		this.sound = plugin.settings.typeSounds[this.soundType()]
	}

	private soundType() {
		return warningSoundTypeOf({ atMost: this.kind === 'atMost' })
	}

	onOpen(): void {
		const { contentEl } = this
		this.setTitle(WARNING_KIND_NAMES[this.kind])
		renderWarningRows(contentEl, {
			thresholds: this.thresholds,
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
					const picked = await pickTypeSound(
						this.plugin,
						this.soundType(),
						this.sound
					)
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
						settings.typeWarnings = {
							...settings.typeWarnings,
							[this.kind]: this.thresholds,
						}
						// A custom sound removed in the picker went back to its default.
						if (isKnownSound(this.sound, settings.customSounds))
							settings.typeSounds = {
								...settings.typeSounds,
								[this.soundType()]: this.sound,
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
