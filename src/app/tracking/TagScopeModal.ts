import { Modal, Setting, type App } from 'obsidian'
import {
	KEEP_WARNING_HELP,
	type TagScopeQuestion,
} from 'core/tracking/tagScope'

export type TagScopeAnswer =
	| { scope: 'everywhere' }
	| { scope: 'note'; keepWarning: boolean }

/**
 * Ask whether tags changed in one note change in every note holding the
 * task. Resolves with null when dismissed.
 */
export function promptTagScope(
	app: App,
	taskName: string,
	question: TagScopeQuestion
): Promise<TagScopeAnswer | null> {
	return new Promise((resolve) => {
		new TagScopeModal(app, taskName, question, resolve).open()
	})
}

class TagScopeModal extends Modal {
	private answer: TagScopeAnswer | null = null
	private keepWarning = true

	constructor(
		app: App,
		private taskName: string,
		private question: TagScopeQuestion,
		private resolve: (answer: TagScopeAnswer | null) => void
	) {
		super(app)
	}

	onOpen(): void {
		const { contentEl, question } = this
		this.setTitle(`Change the tags of "${this.taskName}"`)
		contentEl.createEl('p', { text: question.intro })

		contentEl.createEl('h4', { text: 'In all notes' })
		for (const text of question.everywhere) contentEl.createEl('p', { text })

		contentEl.createEl('h4', { text: 'In this note only' })
		contentEl.createEl('p', {
			text: 'The other notes keep their tags, and you can undo the change.',
		})
		if (question.drift) contentEl.createEl('p', { text: question.drift })
		if (question.warningKey !== null) {
			new Setting(contentEl)
				.setName('Keep a warning as a reminder')
				.setDesc(KEEP_WARNING_HELP)
				.addToggle((toggle) =>
					toggle
						.setValue(this.keepWarning)
						.onChange((value) => (this.keepWarning = value))
				)
		}

		new Setting(contentEl)
			.addButton((button) =>
				button.setButtonText('Cancel').onClick(() => this.close())
			)
			.addButton((button) =>
				button
					.setButtonText('All notes')
					.onClick(() => this.choose({ scope: 'everywhere' }))
			)
			.addButton((button) =>
				button
					.setButtonText('This note only')
					.setCta()
					.onClick(() =>
						this.choose({ scope: 'note', keepWarning: this.keepWarning })
					)
			)
	}

	onClose(): void {
		this.contentEl.empty()
		this.resolve(this.answer)
	}

	private choose(answer: TagScopeAnswer): void {
		this.answer = answer
		this.close()
	}
}
