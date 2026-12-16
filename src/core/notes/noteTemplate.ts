import { moment } from 'obsidian'
import { NOTICE_ICON } from 'core/model/noticeText'
import type { NoteLocation } from './noteLocation'

export const TEMPLATES_GUIDE_URL =
	'https://github.com/a-mannered-bird/obsidian-task-time-tracker/blob/main/docs/guide/templates.md'

/** Nothing written in it yet, as a note just created without a template. */
export function isBlankNote(content: string): boolean {
	return content.trim() === ''
}

/** Holds a Templater tag (`<% … %>`, `<%* … %>` and their variants). */
export function hasTemplaterCommands(text: string): boolean {
	return text.includes('<%')
}

/**
 * What the daily view offers while today's note is missing or blank:
 * - `apply`: start it from the template;
 * - `missing`: a template is set but no note answers to it;
 * - `none`: no template, a hint at setting one, unless dismissed (see
 *   isHintHidden).
 */
export type TemplateOffer =
	| { kind: 'apply'; noteExists: boolean }
	| { kind: 'missing'; template: string }
	| { kind: 'none' }

/**
 * Past notes needed before the offer first shows: a new user meets the
 * plugin first, and learns of templates once tracking is a habit.
 */
export const PAST_NOTES_BEFORE_OFFER = 2

export function templateOffer(state: {
	template: string
	templateFound: boolean
	noteExists: boolean
	pastNotes: number
	hintHidden: boolean
}): TemplateOffer | null {
	if (state.pastNotes < PAST_NOTES_BEFORE_OFFER) return null
	if (!state.template) return state.hintHidden ? null : { kind: 'none' }
	if (!state.templateFound) return { kind: 'missing', template: state.template }
	return { kind: 'apply', noteExists: state.noteExists }
}

/**
 * The no-template hint's dismissals, in the context they were made: where
 * tracking goes and whether a template is set (see hintContext). Dismissed
 * once, the hint comes back a month later; twice, it is gone. A change of
 * context starts over.
 */
export type HintDismissal = {
	context: string
	count: number
	/** ISO date and time of the latest dismissal. */
	at: string | null
}

export const NO_HINT_DISMISSAL: HintDismissal = {
	context: '',
	count: 0,
	at: null,
}

export function hintContext(location: NoteLocation, template: string): string {
	return `${location}:${template ? 'template' : 'none'}`
}

export function isHintHidden(
	dismissal: HintDismissal,
	context: string,
	now: Date
): boolean {
	if (dismissal.context !== context || dismissal.count === 0) return false
	if (dismissal.count >= 2 || !dismissal.at) return true
	return moment(now).isBefore(moment(dismissal.at).add(1, 'month'))
}

export function dismissHint(
	dismissal: HintDismissal,
	context: string,
	now: Date
): HintDismissal {
	const count = dismissal.context === context ? dismissal.count : 0
	return { context, count: count + 1, at: moment(now).format() }
}

/**
 * The dismissals once the context is seen as it is now: kept while it is
 * the one they were made in, forgotten once it changed (a template added
 * or removed, another location).
 */
export function seenHintContext(
	dismissal: HintDismissal,
	context: string
): HintDismissal {
	return dismissal.count > 0 && dismissal.context !== context
		? NO_HINT_DISMISSAL
		: dismissal
}

/** What dismissing the hint now does, for its button's tooltip. */
export function dismissHintLabel(
	dismissal: HintDismissal,
	context: string
): string {
	return dismissal.context === context && dismissal.count > 0
		? "Don't show again"
		: 'Hide for a month'
}

/** Saved dismissals from data.json, none when broken. */
export function readHintDismissal(value: unknown): HintDismissal {
	if (typeof value !== 'object' || value === null) return NO_HINT_DISMISSAL
	const context: unknown = Reflect.get(value, 'context')
	const count: unknown = Reflect.get(value, 'count')
	const at: unknown = Reflect.get(value, 'at')
	if (typeof context !== 'string' || typeof count !== 'number')
		return NO_HINT_DISMISSAL
	return { context, count, at: typeof at === 'string' ? at : null }
}

export const APPLY_TEMPLATE = 'Apply template'

/** A line of the offer, `link` opening the templates guide. */
export type LinkedLine = { before: string; link: string; after: string }

/** Where the template of the notes tracking goes is set. */
function templateSettingName(location: NoteLocation): string {
	return location === 'daily'
		? 'the Daily notes settings'
		: "this plugin's settings, under Notes"
}

export function offerLine(
	offer: TemplateOffer,
	location: NoteLocation
): LinkedLine {
	switch (offer.kind) {
		case 'apply':
			return {
				before: offer.noteExists
					? "Today's note is empty: start it from "
					: "Today's note isn't created yet: start it from ",
				link: 'your template',
				after: '.',
			}
		case 'missing':
			return {
				before: '',
				link: 'Your template',
				after: ` "${offer.template}" wasn't found. Check its path in ${templateSettingName(location)}.`,
			}
		case 'none':
			return {
				before: 'Start each day with your tasks and goals already planned: ',
				link: 'set a template',
				after: ` in ${templateSettingName(location)}.`,
			}
	}
}

/** The setting the offer's Open settings button points at. */
export function templateSettingTarget(
	location: NoteLocation,
	chosen: boolean
): { tab: 'daily-notes' | 'plugin'; setting: string } {
	if (location === 'daily')
		return { tab: 'daily-notes', setting: 'Template file location' }
	// Until a location is chosen, the plugin's tab shows only that choice.
	return { tab: 'plugin', setting: chosen ? 'Template' : 'Where tracking goes' }
}

export const TEMPLATE_APPLIED = `${NOTICE_ICON.add} Started today's note from your template.`

export function templateNotFoundNotice(template: string): string {
	return `${NOTICE_ICON.warning} Your template "${template}" wasn't found: the note was started without it. Check its path in the settings.`
}

export const TEMPLATER_OFF_NOTICE = `${NOTICE_ICON.warning} Your template holds Templater commands, but the Templater plugin is off: they were left as written.`

/** Templater's setting that runs its commands in new notes, as its settings tab names it. */
export const TEMPLATER_TRIGGER_SETTING =
	'Trigger Templater on new file creation'

export const TEMPLATER_TRIGGER_OFF_NOTICE = `${NOTICE_ICON.warning} Your template holds Templater commands, but Templater's "${TEMPLATER_TRIGGER_SETTING}" setting is off: they were left as written. Turn it on to run them.`

export function templaterErrorNotice(message: string): string {
	return `${NOTICE_ICON.warning} Templater could not run your template: ${message}`
}
