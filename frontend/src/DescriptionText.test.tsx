import { render, screen } from '@testing-library/react'
import DescriptionText from './DescriptionText'

// The paragraph's whole text, across any links in it
const showDescription = (text: string) => {
    const { container } = render(<DescriptionText text={text} />)
    return () => container.textContent
}

test('plain text renders unchanged', () => {
    const text = 'Withdrawal (fresh surface + groundwater) / Runoff. 0.3 is slightly exploited.'
    const shownText = showDescription(text)
    expect(shownText()).toBe(text)
    expect(screen.queryByRole('link')).toBeNull()
})

test('bare URLs become links that open safely in a new tab', () => {
    showDescription('Data Downloaded from https://edg.epa.gov/EPADataCommons/public/ORD/')
    const link = screen.getByRole('link')
    expect(link).toHaveAttribute('href', 'https://edg.epa.gov/EPADataCommons/public/ORD/')
    expect(link).toHaveTextContent('https://edg.epa.gov/EPADataCommons/public/ORD/')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
})

test('trailing punctuation and wrapping parens stay out of the link', () => {
    const text =
        'water withdrawal from the USGS (https://water.usgs.gov/watuse/data/), and maps: ' +
        'https://www.nrcs.usda.gov/a.png https://www.nrcs.usda.gov/b.png. Done.'
    const shownText = showDescription(text)
    expect(screen.getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual([
        'https://water.usgs.gov/watuse/data/',
        'https://www.nrcs.usda.gov/a.png',
        'https://www.nrcs.usda.gov/b.png',
    ])
    expect(shownText()).toBe(text)
})

test('balanced parens inside a URL are kept', () => {
    showDescription('See https://en.wikipedia.org/wiki/Mercury_(planet).')
    expect(screen.getByRole('link')).toHaveAttribute(
        'href',
        'https://en.wikipedia.org/wiki/Mercury_(planet)'
    )
})

test('markdown links show their text', () => {
    const shownText = showDescription(
        'Based on [Di et al, 2021](https://doi.org/10.7927/0rvr-4538).'
    )
    const link = screen.getByRole('link', { name: 'Di et al, 2021' })
    expect(link).toHaveAttribute('href', 'https://doi.org/10.7927/0rvr-4538')
    expect(shownText()).toBe('Based on Di et al, 2021.')
})

test('only http and https links are made', () => {
    const text = '[click](javascript:alert(1)) and [data](data:text/html,hi) and ftp://example.com'
    const shownText = showDescription(text)
    expect(screen.queryByRole('link')).toBeNull()
    expect(shownText()).toBe(text)
})

test('HTML in a description is shown as text, not rendered', () => {
    const text = 'Contact <Lucas.Tcheuko@usda.gov> or <a href="https://evil.example">here</a>'
    const shownText = showDescription(text)
    expect(shownText()).toBe(text)
    expect(screen.queryByRole('link', { name: 'here' })).toBeNull()
})
