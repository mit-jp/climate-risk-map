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

test('bare URLs are left as text', () => {
    const text = 'Data Downloaded from https://edg.epa.gov/EPADataCommons/public/ORD/'
    const shownText = showDescription(text)
    expect(shownText()).toBe(text)
    expect(screen.queryByRole('link')).toBeNull()
})

test('markdown links show their text and open safely in a new tab', () => {
    const shownText = showDescription(
        'Based on [Di et al, 2021](https://doi.org/10.7927/0rvr-4538) and ' +
            '[CIESIN, 2018](https://doi.org/10.7927/H4F47M65).'
    )
    const link = screen.getByRole('link', { name: 'Di et al, 2021' })
    expect(link).toHaveAttribute('href', 'https://doi.org/10.7927/0rvr-4538')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    expect(screen.getByRole('link', { name: 'CIESIN, 2018' })).toHaveAttribute(
        'href',
        'https://doi.org/10.7927/H4F47M65'
    )
    expect(shownText()).toBe('Based on Di et al, 2021 and CIESIN, 2018.')
})

test('only http and https links are made', () => {
    const text = '[click](javascript:alert(1)) and [data](data:text/html,hi)'
    const shownText = showDescription(text)
    expect(screen.queryByRole('link')).toBeNull()
    expect(shownText()).toBe(text)
})

test('HTML in a description is shown as text, not rendered', () => {
    const text = 'Contact <Lucas.Tcheuko@usda.gov> or <a href="https://evil.example">here</a>'
    const shownText = showDescription(text)
    expect(shownText()).toBe(text)
    expect(screen.queryByRole('link')).toBeNull()
})

test('each line is a paragraph, and blank lines and stray spaces are dropped', () => {
    const { container } = render(
        <DescriptionText
            text={
                ' Avalanche is a mass of snow.\nExpected Annual Loss (EAL) is...\n\n  See [NRI](https://hazards.fema.gov/nri). \n'
            }
        />
    )
    expect(container).toContainHTML(
        '<div><p>Avalanche is a mass of snow.</p><p>Expected Annual Loss (EAL) is...</p>' +
            '<p>See <a href="https://hazards.fema.gov/nri" target="_blank" rel="noopener noreferrer">NRI</a>.</p></div>'
    )
})
