import { screen } from '@testing-library/react'
import { rest } from 'msw'
import { setupServer } from 'msw/node'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { render } from '../test-utils'
import ReportCard from './ReportCard'

const server = setupServer(
    rest.get('/api/county', (_, res, ctx) => res(ctx.json({}))),
    rest.get('/api/state', (_, res, ctx) => res(ctx.json({}))),
    rest.get('/api/data-category', (_, res, ctx) =>
        res(
            ctx.json([
                { id: 1, name: 'water', normalized: false, order: 1 },
                { id: 8, name: 'combinatory metrics', normalized: true, order: 2 },
            ])
        )
    )
)

beforeAll(() => server.listen())
afterEach(() => server.resetHandlers())
afterAll(() => server.close())

test.each([
    [8, 'combinatory metrics'],
    [1, 'water'],
])('the title names the tab with id %i', async (id, name) => {
    render(
        <MemoryRouter initialEntries={[`/report-card/${id}`]}>
            <Routes>
                <Route path="/report-card/:category" element={<ReportCard />} />
            </Routes>
        </MemoryRouter>
    )
    expect(await screen.findByText(`County Report Card: ${name}`)).toBeInTheDocument()
})
