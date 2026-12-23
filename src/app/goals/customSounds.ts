import { SuggestModal, TFile, type App } from 'obsidian'
import {
	addCustomSound,
	customSoundUses,
	offeredSoundFiles,
	isUsed,
	MAX_CUSTOM_SOUND_BYTES,
	moveCustomSoundPaths,
	removalConfirmation,
	removeCustomSound,
	replaceCustomSound,
	soundProblemNotice,
	tooLargeText,
} from 'core/goals/customSounds'
import {
	customSoundName,
	soundChoiceName,
	type CustomSoundId,
} from 'core/goals/goalSounds'
import { confirm } from 'app/kit/ConfirmModal'
import { showNotice } from 'app/kit/notice'
import { showActionNotice } from 'app/kit/undoNotice'
import type TaskTimeTracker from 'main'
import type { CustomSoundSource } from './goalSounds'

/**
 * The plugin's custom sounds for the player: files read from the vault, and
 * a notice for a sound that fails, once per sound per session so that ten
 * goals sharing it do not pile notices up.
 */
export function customSoundSource(plugin: TaskTimeTracker): CustomSoundSource {
	const reported = new Set<CustomSoundId>()
	return {
		find: (id) => plugin.settings.customSounds.find((sound) => sound.id === id),
		read: async (path) => {
			const file = plugin.app.vault.getFileByPath(path)
			return file ? plugin.app.vault.readBinary(file) : null
		},
		failed: (sound, problem, instead) => {
			if (reported.has(sound.id)) return
			reported.add(sound.id)
			const name = instead
				? soundChoiceName(instead, plugin.settings.customSounds)
				: null
			const notice = showActionNotice(
				soundProblemNotice(sound, problem, name),
				[
					{
						label: 'Replace…',
						run: () => {
							notice.hide()
							void replaceCustomSoundFile(plugin, sound.id)
						},
					},
					{ label: 'Dismiss', run: () => notice.hide() },
				],
				0
			)
		},
	}
}

/** Sounds follow their files moved or renamed inside Obsidian. */
export function registerCustomSoundPaths(plugin: TaskTimeTracker): void {
	const { vault } = plugin.app
	plugin.registerEvent(
		vault.on('rename', (file, oldPath) => {
			const moved = moveCustomSoundPaths(
				plugin.settings.customSounds,
				oldPath,
				file.path
			)
			if (!moved) return
			plugin.settings.customSounds = moved
			plugin.sounds.forget(oldPath)
			void plugin.saveSettings()
		})
	)
	plugin.registerEvent(
		vault.on('modify', (file) => plugin.sounds.forget(file.path))
	)
}

/**
 * Adds a vault file, imported from the device or not, to the custom sounds
 * at once: the list is shared, whatever the picker it was added from saves.
 * Resolves with its sound, or null when nothing was chosen.
 */
export async function addCustomSoundFile(
	plugin: TaskTimeTracker
): Promise<CustomSoundId | null> {
	const path = await chooseSoundFile(plugin, 'Add custom sound')
	if (path === null) return null
	const { customSounds, id } = addCustomSound(
		plugin.settings.customSounds,
		path,
		() =>
			`custom:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
	)
	plugin.settings.customSounds = customSounds
	await plugin.saveSettings()
	return id
}

/** Points the sound at another file, mending every choice using it. */
export async function replaceCustomSoundFile(
	plugin: TaskTimeTracker,
	id: CustomSoundId
): Promise<boolean> {
	const sound = plugin.settings.customSounds.find((custom) => custom.id === id)
	if (!sound) return false
	const path = await chooseSoundFile(
		plugin,
		`Replace ${customSoundName(sound)}`
	)
	if (path === null) return false
	plugin.sounds.forget(sound.path)
	plugin.settings.customSounds = replaceCustomSound(
		plugin.settings.customSounds,
		id,
		path
	)
	await plugin.saveSettings()
	return true
}

/**
 * Takes the sound off the list, never deleting its file. A sound in use asks
 * first, naming what goes back to its default. Resolves true once removed.
 */
export async function removeCustomSoundAsked(
	plugin: TaskTimeTracker,
	id: CustomSoundId
): Promise<boolean> {
	const { settings } = plugin
	const sound = settings.customSounds.find((custom) => custom.id === id)
	if (!sound) return false
	const uses = customSoundUses(settings, id)
	if (isUsed(uses)) {
		const { message, items } = removalConfirmation(sound, uses)
		const confirmed = await confirm(plugin.app, {
			title: `Remove ${customSoundName(sound)}?`,
			message,
			items,
			confirmText: 'Remove',
		})
		if (!confirmed) return false
	}
	const removed = removeCustomSound(settings, id)
	settings.customSounds = removed.customSounds
	settings.typeSounds = removed.typeSounds
	settings.goalSounds = removed.goalSounds
	settings.goalWarningSounds = removed.goalWarningSounds
	settings.taskEstimateSounds = removed.taskEstimateSounds
	await plugin.saveSettings()
	return true
}

/** The path of an audio file of the vault, possibly imported first. */
async function chooseSoundFile(
	plugin: TaskTimeTracker,
	placeholder: string
): Promise<string | null> {
	const { app } = plugin
	const chosen = await new Promise<SoundFileChoice | null>((resolve) => {
		new SoundFileModal(plugin, placeholder, resolve).open()
	})
	if (chosen === null) return null
	if (chosen === IMPORT) return importSoundFile(app)
	if (chosen.stat.size > MAX_CUSTOM_SOUND_BYTES) {
		showNotice(tooLargeText(chosen.basename))
		return null
	}
	return chosen.path
}

const IMPORT = 'import'
type SoundFileChoice = TFile | typeof IMPORT

/** A file of this device copied into the vault's attachment folder. */
async function importSoundFile(app: App): Promise<string | null> {
	const file = await pickDeviceFile()
	if (!file) return null
	if (file.size > MAX_CUSTOM_SOUND_BYTES) {
		showNotice(tooLargeText(file.name))
		return null
	}
	const path = await app.fileManager.getAvailablePathForAttachment(file.name)
	const created = await app.vault.createBinary(path, await file.arrayBuffer())
	return created.path
}

function pickDeviceFile(): Promise<File | null> {
	return new Promise((resolve) => {
		const input = window.activeDocument.createElement('input')
		input.type = 'file'
		input.accept = 'audio/*'
		input.addEventListener('change', () => resolve(input.files?.[0] ?? null))
		input.addEventListener('cancel', () => resolve(null))
		input.click()
	})
}

class SoundFileModal extends SuggestModal<SoundFileChoice> {
	private chosen = false

	constructor(
		private plugin: TaskTimeTracker,
		placeholder: string,
		private resolve: (choice: SoundFileChoice | null) => void
	) {
		super(plugin.app)
		this.setPlaceholder(placeholder)
		this.emptyStateText = 'No audio file matches.'
	}

	getSuggestions(query: string): SoundFileChoice[] {
		const { vault } = this.app
		const paths = offeredSoundFiles(
			vault.getFiles().map((file) => file.path),
			this.plugin.settings.customSounds,
			query
		)
		const files = paths.flatMap((path) => vault.getFileByPath(path) ?? [])
		return [IMPORT, ...files]
	}

	renderSuggestion(choice: SoundFileChoice, el: HTMLElement): void {
		if (choice === IMPORT) {
			el.createSpan({ text: 'Import from this device…' })
			return
		}
		el.createSpan({ text: choice.basename })
		el.createSpan({
			cls: 'task-time-tracker-option-note',
			text: choice.parent?.isRoot() ? '' : (choice.parent?.path ?? ''),
		})
	}

	onChooseSuggestion(choice: SoundFileChoice): void {
		this.chosen = true
		this.resolve(choice)
	}

	onClose(): void {
		super.onClose()
		// Obsidian closes the modal before calling onChooseSuggestion.
		window.setTimeout(() => {
			if (!this.chosen) this.resolve(null)
		})
	}
}
