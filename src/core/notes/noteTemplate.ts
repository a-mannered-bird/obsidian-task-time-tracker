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
 * - `none`: no template, a hint at setting one, unless dismissed.
 */
export type TemplateOffer =
	| { kind: 'apply'; noteExists: boolean }
	| { kind: 'missing'; template: string }
	| { kind: 'none' }

export function templateOffer(
	template: string,
	templateFound: boolean,
	noteExists: boolean
): TemplateOffer {
	if (!template) return { kind: 'none' }
	if (!templateFound) return { kind: 'missing', template }
	return { kind: 'apply', noteExists }
}

export const APPLY_TEMPLATE = 'Apply template'
export const TEMPLATES_GUIDE_LINK = 'How to build a template'

export function applyTemplateLine(noteExists: boolean): string {
	return noteExists
		? "Today's note is empty: start it from your template."
		: "Today's note isn't created yet: start it from your template."
}

/** Where the template of the notes tracking goes is set. */
function templateSettingName(location: NoteLocation): string {
	return location === 'daily'
		? 'the Daily notes settings'
		: "this plugin's settings, under Notes"
}

export function noTemplateLine(location: NoteLocation): string {
	return `Start each day with your tasks and goals already planned: set a template in ${templateSettingName(location)}.`
}

export function missingTemplateLine(
	template: string,
	location: NoteLocation
): string {
	return `Your template "${template}" wasn't found. Check its path in ${templateSettingName(location)}.`
}

export const TEMPLATE_APPLIED = `${NOTICE_ICON.add} Started today's note from your template.`

export const TEMPLATER_OFF_NOTICE = `${NOTICE_ICON.warning} Your template holds Templater commands, but the Templater plugin is off: they were left as written.`

export function templaterErrorNotice(message: string): string {
	return `${NOTICE_ICON.warning} Templater could not run your template: ${message}`
}
