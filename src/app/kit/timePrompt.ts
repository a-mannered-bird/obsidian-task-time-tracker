import { Modal, setIcon, Setting, type App, type IconName } from 'obsidian'
import type { TimeRequest } from 'core/tracking/toggle'
import {
	describeTypedTime,
	minutesBefore,
	timeOfDayBefore,
} from 'core/tracking/typedTime'
import { formatTimeOfDay } from 'core/tracking/timeline'
import { focusInput } from './focusInput'
import { createStepper } from './stepper'

type Request = TimeRequest & {
	confirmText?: string
	/**
	 * Ask for a time of day only, opening on this time: where minutes before
	 * now mean nothing, as on a day that is over. The line under the field
	 * then names the day even when it is today.
	 */
	timeOnly?: Date
	/**
	 * Set apart from the usual prompts, in the warning color with this icon
	 * before the title: a question about something left undone.
	 */
	warning?: IconName
	/** A muted line under the description, such as what the time opens on. */
	reminder?: string
}

/** Shift-clicking a stepper moves by this many minutes. */
const BIG_STEP = 5

/** How often a prompt counting back from now checks that the minute turned. */
const NOW_CHECK_MS = 1000

/**
 * Ask for a time as minutes before the request's reference or as a time of
 * day: one choice shown as two fields kept in step. Null when dismissed.
 */
export function promptTime(app: App, request: Request): Promise<Date | null> {
	return new Promise((resolve) => {
		new TimePromptModal(app, request, resolve).open()
	})
}

class TimePromptModal extends Modal {
	private submitted = false
	/** The value of the field typed in last: the one submitted. */
	private typed = '0'
	/** The field typed in last; the other one follows it. */
	private typedIn: 'minutes' | 'time' = 'minutes'
	/** The minute of now the fields were last derived at. */
	private shownMinute = ''
	private nowTimer: number | null = null
	private minutesEl: HTMLInputElement | null = null
	private timeEl: HTMLInputElement | null = null
	/** Under the fields: the day when it is not today, or the error. */
	private statusEl: HTMLElement | null = null
	constructor(
		app: App,
		private request: Request,
		private resolve: (at: Date | null) => void
	) {
		super(app)
	}

	onOpen(): void {
		const { request, contentEl } = this
		this.setTitle(request.title)
		if (request.warning) {
			this.modalEl.addClass('task-time-tracker-warning-prompt')
			const iconEl = this.titleEl.createSpan({
				cls: 'task-time-tracker-warning-prompt-icon',
			})
			setIcon(iconEl, request.warning)
			this.titleEl.prepend(iconEl)
		}
		if (request.description) {
			contentEl.createEl('p', { text: request.description })
		}
		if (request.reminder) {
			contentEl.createEl('p', {
				cls: 'task-time-tracker-prompt-reminder',
				text: request.reminder,
			})
		}

		const choice = contentEl.createDiv({ cls: 'task-time-tracker-time-choice' })
		if (request.timeOnly) {
			this.typedIn = 'time'
			this.typed = formatTimeOfDay(request.timeOnly)
			this.timeEl = this.buildTime(
				choice.createDiv({ cls: 'task-time-tracker-time-option' }),
				request.timeOnly
			)
		} else {
			const options = choice.createDiv({
				cls: 'task-time-tracker-time-options',
			})
			this.minutesEl = this.buildMinutes(
				options.createDiv({ cls: 'task-time-tracker-time-option' })
			)
			options
				.createDiv({ cls: 'task-time-tracker-time-or' })
				.createSpan({ text: 'or' })
			this.timeEl = this.buildTime(
				options.createDiv({ cls: 'task-time-tracker-time-option' })
			)
		}

		this.statusEl = contentEl.createEl('p', {
			cls: 'task-time-tracker-prompt-status',
		})
		this.showStatus()

		new Setting(contentEl)
			.addButton((button) =>
				button.setButtonText('Cancel').onClick(() => this.close())
			)
			.addButton((button) =>
				button
					.setButtonText(request.confirmText ?? 'OK')
					.setCta()
					.onClick(() => this.submit())
			)

		const first = this.minutesEl ?? this.timeEl
		if (first) focusInput(first, { select: first === this.minutesEl })

		if (!request.reference && !request.timeOnly) {
			this.shownMinute = formatTimeOfDay(new Date())
			this.nowTimer = window.setInterval(() => this.followNow(), NOW_CHECK_MS)
		}
	}

	onClose(): void {
		if (this.nowTimer !== null) window.clearInterval(this.nowTimer)
		this.contentEl.empty()
		if (!this.submitted) this.resolve(null)
	}

	private buildMinutes(option: HTMLElement): HTMLInputElement {
		const { reference } = this.request
		const label = reference
			? `Minutes before ${formatTimeOfDay(reference)}`
			: 'Minutes ago'
		option.createSpan({ cls: 'task-time-tracker-time-label', text: label })
		const input = createStepper(option, {
			label,
			lessLabel: 'One minute less',
			moreLabel: 'One minute more',
			onStep: (sign, event) => {
				const current = parseInt(input.value, 10)
				const by = event.shiftKey ? BIG_STEP : 1
				input.value = String((isNaN(current) ? 0 : current) + sign * by)
				this.minutesTyped(input.value)
			},
		})
		input.step = '1'
		input.value = '0'
		option.createSpan({
			cls: 'task-time-tracker-time-hint',
			text: 'Negative is in the future',
		})

		input.addEventListener('input', () => {
			this.minutesTyped(input.value)
		})
		this.submitOnEnter(input)
		return input
	}

	private buildTime(
		option: HTMLElement,
		initial = this.reference()
	): HTMLInputElement {
		option.createSpan({ cls: 'task-time-tracker-time-label', text: 'Time' })
		const input = option.createEl('input', {
			cls: 'task-time-tracker-time-input',
			attr: { type: 'time', 'aria-label': 'Time' },
		})
		input.value = formatTimeOfDay(initial)
		input.addEventListener('input', () => {
			this.timeTyped(input.value)
		})
		this.submitOnEnter(input)
		return input
	}

	/** The request's reference, else now. */
	private reference(): Date {
		return this.request.reference ?? new Date()
	}

	/**
	 * Keep the fields true as time passes: the field typed in holds its
	 * value, the other one is derived again from the new now.
	 */
	private followNow(): void {
		const minute = formatTimeOfDay(new Date())
		if (minute === this.shownMinute) return
		this.shownMinute = minute
		if (this.typedIn === 'minutes') this.minutesTyped(this.typed)
		else this.timeTyped(this.typed)
	}

	private minutesTyped(value: string): void {
		this.typed = value
		this.typedIn = 'minutes'
		const time = timeOfDayBefore(value, this.reference())
		if (this.timeEl && time !== null) this.timeEl.value = time
		this.showStatus()
	}

	private timeTyped(value: string): void {
		this.typed = value
		this.typedIn = 'time'
		const reference = this.reference()
		const parsed = this.request.parse(value, reference)
		if (this.minutesEl && 'at' in parsed) {
			this.minutesEl.value = String(minutesBefore(parsed.at, reference))
		}
		this.showStatus()
	}

	private submitOnEnter(input: HTMLInputElement): void {
		input.addEventListener('keydown', (event) => {
			if (event.key === 'Enter') {
				event.preventDefault()
				this.submit()
			}
		})
	}

	private showStatus(): void {
		if (this.typed.trim() === '') {
			this.setStatus('', false)
			return
		}
		const reference = this.reference()
		const parsed = this.request.parse(this.typed, reference)
		if ('error' in parsed) {
			this.setStatus(parsed.error, true)
		} else
			this.setStatus(
				describeTypedTime(
					parsed.at,
					new Date(),
					this.request.verb,
					this.request.timeOnly !== undefined
				) ?? '',
				false
			)
	}

	private setStatus(text: string, isError: boolean): void {
		this.statusEl?.toggleClass('is-error', isError)
		this.statusEl?.setText(text)
	}

	private submit(): void {
		const parsed = this.request.parse(this.typed, this.reference())
		if ('error' in parsed) {
			this.setStatus(parsed.error, true)
			return
		}
		this.submitted = true
		this.resolve(parsed.at)
		this.close()
	}
}
