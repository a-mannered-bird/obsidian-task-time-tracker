import { describe, expect, it } from 'vitest'
import { detectIssues, visibleIssues } from 'core/index/issues'
import { VaultTaskIndex } from 'core/index/vaultTaskIndex'
import { fakeVault } from 'test/fakeVault'
import { tagScopeQuestion } from './tagScope'

const NONE = { ignoredIssueKinds: [], dismissedIssues: [] }
const TODAY = '2026-08-03.md'

async function indexOf(notes: Record<string, string>) {
	const index = new VaultTaskIndex(fakeVault(notes).source)
	await index.ensureBuilt()
	return index
}

const NOTES = {
	'2026-08-01.md': '- [ ] Email #work',
	'2026-08-02.md': '- [ ] Email #admin\n- [ ] Gym #sport',
	[TODAY]: '- [ ] Email #work\n- [ ] Chores #home',
}

describe('tagScopeQuestion', () => {
	it('asks nothing for a task of this note only', async () => {
		const index = await indexOf(NOTES)
		expect(tagScopeQuestion(index, NONE, TODAY, 'Chores', ['#x'])).toBeNull()
	})

	it('asks nothing when the change matches the other notes', async () => {
		const index = await indexOf({
			'2026-08-01.md': '- [ ] Email #work #focus',
			[TODAY]: '- [ ] Email #work',
		})
		expect(
			tagScopeQuestion(index, NONE, TODAY, 'Email', ['#work', '#focus'])
		).toBeNull()
	})

	it('says what changing every note does, tags only others carry included', async () => {
		const index = await indexOf(NOTES)
		const question = tagScopeQuestion(index, NONE, TODAY, 'Email', [
			'#work',
			'#focus',
		])
		expect(question?.change).toEqual({
			add: ['#work', '#focus'],
			remove: ['#admin'],
		})
		expect(question?.intro).toContain('2 other notes')
		expect(question?.everywhere[0]).toBe(
			'Set the tags of "Email" to "#work", "#focus" on 3 task lines across 3 notes (removing "#admin").'
		)
	})

	it('gives the key dismissing the warning the change leaves', async () => {
		const question = tagScopeQuestion(
			await indexOf(NOTES),
			NONE,
			TODAY,
			'Email',
			['#focus']
		)
		const after = await indexOf({ ...NOTES, [TODAY]: '- [ ] Email #focus' })
		const drifts = detectIssues(after, new Date(2026, 7, 3)).filter(
			(issue) => issue.kind === 'tag-drift'
		)
		expect(drifts).toHaveLength(1)
		expect(
			visibleIssues(drifts, {
				ignoredIssueKinds: [],
				dismissedIssues: [question?.warningKey ?? ''],
			})
		).toEqual([])
	})

	it('offers no warning to dismiss when drift is not warned about', async () => {
		const question = tagScopeQuestion(
			await indexOf(NOTES),
			{ ignoredIssueKinds: ['tag-drift'], dismissedIssues: [] },
			TODAY,
			'Email',
			['#focus']
		)
		expect(question?.drift).not.toBeNull()
		expect(question?.warningKey).toBeNull()
	})

	it('speaks of no drift for a new order of the same tags', async () => {
		const index = await indexOf({
			'2026-08-01.md': '- [ ] Email #work #admin',
			[TODAY]: '- [ ] Email #work #admin',
		})
		expect(
			tagScopeQuestion(index, NONE, TODAY, 'Email', ['#admin', '#work'])
		).toMatchObject({ drift: null, warningKey: null })
	})
})
