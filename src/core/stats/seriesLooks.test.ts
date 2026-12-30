import { describe, expect, it } from 'vitest'
import { seriesColor } from 'core/model/chartColors'
import { seriesLooks, shadeOf, type LookRequest } from './seriesLooks'

const series = (id: string, rest: Partial<LookRequest> = {}): LookRequest => ({
	id,
	subject: id,
	chosen: null,
	own: undefined,
	expected: false,
	...rest,
})

describe('seriesLooks', () => {
	it('gives shades to subjects sharing a color, the first keeping it', () => {
		const looks = seriesLooks([
			series('Report', { own: 'blue' }),
			series('Email', { own: 'blue' }),
			series('Run', { own: 'green' }),
		])
		expect(looks.get('Report')?.color).toBe('blue')
		expect(looks.get('Email')?.color).toBe(shadeOf('blue', 1))
		expect(looks.get('Run')?.color).toBe('green')
	})

	it('takes the palette without a color, skipping the colors in use', () => {
		const looks = seriesLooks([
			series('Report', { own: seriesColor(0) }),
			series('Email'),
			series('Run'),
		])
		expect(looks.get('Email')?.color).toBe(seriesColor(1))
		expect(looks.get('Run')?.color).toBe(seriesColor(2))
	})

	it('keeps the color of one task and changes its pattern', () => {
		const looks = seriesLooks([
			series('time', { subject: '#work', own: 'blue' }),
			series('estimate', { subject: '#work', own: 'blue', expected: true }),
			series('alone', { subject: '#work', own: 'blue' }),
		])
		expect([...looks.values()]).toEqual([
			{ color: 'blue', pattern: 'solid' },
			{ color: 'blue', pattern: 'expected' },
			{ color: 'blue', pattern: 'variant' },
		])
	})

	it('draws an estimate solid when there is nothing it stands beside', () => {
		const looks = seriesLooks([
			series('estimate', { own: 'blue', expected: true }),
		])
		expect(looks.get('estimate')?.pattern).toBe('solid')
	})

	it('shades the variants past two, which patterns no longer tell apart', () => {
		const looks = seriesLooks(
			['any', 'alone', 'shared'].map((id) =>
				series(id, { subject: 'Study', own: 'blue' })
			)
		)
		expect(looks.get('shared')).toEqual({
			color: shadeOf('blue', 1),
			pattern: 'variant',
		})
	})

	it('uses the color chosen on a series as it is', () => {
		const looks = seriesLooks([
			series('a', { own: 'blue' }),
			series('b', { own: 'blue', chosen: 'hotpink' }),
		])
		expect(looks.get('b')).toEqual({ color: 'hotpink', pattern: 'solid' })
	})

	it('keeps the looks given before, whatever the new order', () => {
		const first = seriesLooks([
			series('Report', { own: 'blue' }),
			series('Email', { own: 'blue' }),
		])
		const next = seriesLooks(
			[
				series('Email', { own: 'blue' }),
				series('Slides', { own: 'blue' }),
				series('Report', { own: 'blue' }),
			],
			first
		)
		expect(next.get('Email')).toEqual(first.get('Email'))
		expect(next.get('Report')).toEqual(first.get('Report'))
		expect([...first.values()].map(({ color }) => color)).not.toContain(
			next.get('Slides')?.color
		)
	})
})
