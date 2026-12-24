import { ReactElement } from 'react'
import { ErrorBoundary } from './App'
import { render, screen } from './test-utils'

function Broken(): ReactElement {
    throw new Error('broken page')
}

describe('ErrorBoundary', () => {
    it('shows a message instead of a blank page when rendering fails', () => {
        const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {})
        render(
            <ErrorBoundary>
                <Broken />
            </ErrorBoundary>
        )
        expect(screen.getByRole('heading', { name: 'Something went wrong' })).toBeInTheDocument()
        consoleError.mockRestore()
    })
})
