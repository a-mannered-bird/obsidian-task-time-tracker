import { describe, expect, it } from 'vitest'
import {
	dismissHint,
	dismissHintLabel,
	hasTemplaterCommands,
	hintContext,
	isHintHidden,
	NO_HINT_DISMISSAL,
	readHintDismissal,
	seenHintContext,
	isBlankNote,
	offerLine,
	templateOffer,
	templateSettingTarget,
} from './noteTemplate'

describe('isBlankNote', () => {
	it('is blank when only whitespace is written', () => {
		expect(isBlankNote('')).toBe(true)
		expect(isBlankNote('\n  \n\t')).toBe(true)
	})

	it('is not blank once anything is written, frontmatter included', () => {
		expect(isBlankNote('---\nday_start: 2026-12-14T07:00:00\n---\n')).toBe(
			false
		)
		expect(isBlankNote('# Monday')).toBe(false)
	})
})

describe('hasTemplaterCommands', () => {
	it('finds interpolation, execution and whitespace-trimming tags', () => {
		expect(hasTemplaterCommands('# <% tp.file.title %>')).toBe(true)
		expect(hasTemplaterCommands('<%* if (weekend) { -%>')).toBe(true)
		expect(hasTemplaterCommands('<%_ tR += "x" _%>')).toBe(true)
	})

	it('leaves core template variables to the plugin', () => {
		expect(hasTemplaterCommands('# {{date:dddd D MMMM}}')).toBe(false)
	})
})

describe('templateOffer', () => {
	const state = {
		template: 'Templates/Day',
		templateFound: true,
		noteExists: false,
		pastNotes: 2,
		hintHidden: false,
	}

	it('offers to apply a template that exists, telling a missing note from an empty one', () => {
		expect(templateOffer(state)).toEqual({ kind: 'apply', noteExists: false })
		expect(templateOffer({ ...state, noteExists: true })).toEqual({
			kind: 'apply',
			noteExists: true,
		})
	})

	it('names a template set but not found', () => {
		expect(templateOffer({ ...state, templateFound: false })).toEqual({
			kind: 'missing',
			template: 'Templates/Day',
		})
	})

	it('hints at setting one when none is set, unless dismissed', () => {
		const none = { ...state, template: '', templateFound: false }
		expect(templateOffer(none)).toEqual({ kind: 'none' })
		expect(templateOffer({ ...none, hintHidden: true })).toBeNull()
	})

	it('waits for two past notes before offering anything', () => {
		expect(templateOffer({ ...state, pastNotes: 1 })).toBeNull()
		expect(templateOffer({ ...state, template: '', pastNotes: 0 })).toBeNull()
	})
})

describe('offerLine', () => {
	it('links the words naming the template to the guide', () => {
		expect(offerLine({ kind: 'apply', noteExists: true }, 'daily')).toEqual({
			before: "Today's note is empty: start it from ",
			link: 'your template',
			after: '.',
		})
		expect(offerLine({ kind: 'none' }, 'tracker').link).toBe('set a template')
	})

	it('points to the settings where the template of that location is set', () => {
		expect(offerLine({ kind: 'none' }, 'daily').after).toBe(
			' in the Daily notes settings.'
		)
		expect(offerLine({ kind: 'none' }, 'tracker').after).toBe(
			" in this plugin's settings, under Notes."
		)
	})
})

describe('templateSettingTarget', () => {
	it("is the core plugin's template field for daily notes", () => {
		expect(templateSettingTarget('daily', true)).toEqual({
			tab: 'daily-notes',
			setting: 'Template file location',
		})
	})

	it("is the plugin's own template field, or the location choice until one is made", () => {
		expect(templateSettingTarget('tracker', true)).toEqual({
			tab: 'plugin',
			setting: 'Template',
		})
		expect(templateSettingTarget('tracker', false)).toEqual({
			tab: 'plugin',
			setting: 'Where tracking goes',
		})
	})
})

describe('the hint dismissals', () => {
	const context = hintContext('daily', '')
	const dismissedOn = new Date(2026, 11, 14, 9)

	it('hides the hint for a month after the first dismissal', () => {
		const once = dismissHint(NO_HINT_DISMISSAL, context, dismissedOn)
		expect(isHintHidden(once, context, new Date(2027, 0, 13))).toBe(true)
		expect(isHintHidden(once, context, new Date(2027, 0, 14, 9))).toBe(false)
	})

	it('hides it for good after the second', () => {
		const once = dismissHint(NO_HINT_DISMISSAL, context, dismissedOn)
		const twice = dismissHint(once, context, new Date(2027, 0, 20))
		expect(isHintHidden(twice, context, new Date(2030, 0, 1))).toBe(true)
	})

	it('starts over once a template is added or removed, or the location changes', () => {
		const twice = dismissHint(
			dismissHint(NO_HINT_DISMISSAL, context, dismissedOn),
			context,
			dismissedOn
		)
		const withTemplate = hintContext('daily', 'Templates/Day')
		const seen = seenHintContext(twice, withTemplate)
		expect(seenHintContext(seen, context)).toEqual(NO_HINT_DISMISSAL)
		expect(isHintHidden(seen, context, dismissedOn)).toBe(false)
		expect(isHintHidden(twice, hintContext('tracker', ''), dismissedOn)).toBe(
			false
		)
	})

	it('says what the next dismissal does', () => {
		expect(dismissHintLabel(NO_HINT_DISMISSAL, context)).toBe(
			'Hide for a month'
		)
		const once = dismissHint(NO_HINT_DISMISSAL, context, dismissedOn)
		expect(dismissHintLabel(once, context)).toBe("Don't show again")
	})

	it('keeps the dismissals while the context stays', () => {
		const once = dismissHint(NO_HINT_DISMISSAL, context, dismissedOn)
		expect(seenHintContext(once, context)).toBe(once)
	})

	it('reads none from broken saved data', () => {
		expect(readHintDismissal({ count: 'two' })).toEqual(NO_HINT_DISMISSAL)
		const once = dismissHint(NO_HINT_DISMISSAL, context, dismissedOn)
		expect(readHintDismissal(JSON.parse(JSON.stringify(once)))).toEqual(once)
	})
})
