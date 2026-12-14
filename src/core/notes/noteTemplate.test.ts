import { describe, expect, it } from 'vitest'
import {
	hasTemplaterCommands,
	isBlankNote,
	templateOffer,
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
	it('offers to apply a template that exists, telling a missing note from an empty one', () => {
		expect(templateOffer('Templates/Day', true, false)).toEqual({
			kind: 'apply',
			noteExists: false,
		})
		expect(templateOffer('Templates/Day', true, true)).toEqual({
			kind: 'apply',
			noteExists: true,
		})
	})

	it('names a template set but not found', () => {
		expect(templateOffer('Templates/Gone', false, true)).toEqual({
			kind: 'missing',
			template: 'Templates/Gone',
		})
	})

	it('hints at setting one when none is set', () => {
		expect(templateOffer('', false, false)).toEqual({ kind: 'none' })
	})
})
