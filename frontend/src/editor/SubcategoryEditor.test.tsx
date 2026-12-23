import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { rest } from 'msw'
import { setupServer } from 'msw/node'
import { MemoryRouter } from 'react-router-dom'
import { render } from '../test-utils'
import SubcategoryEditor from './SubcategoryEditor'

const SUBCATEGORIES = [
    { id: 1, name: 'Physical Risk Metrics' },
    { id: 4, name: 'Land Use' },
]
const TABS = [
    { id: 1, name: 'Water', normalized: false, order: 1 },
    { id: -1, name: 'drafts', normalized: false, order: 0 },
]
const map = (id: number, name: string, subcategory: number | null) => ({
    id,
    name,
    subcategory,
    date_ranges_by_source: { '1': [{ start_date: '2020-01-01', end_date: '2020-12-31' }] },
    default_date_range: null,
    sources: { '1': { id: 1, name: 'Source', description: '', link: '' } },
})
const MAPS_BY_TAB = {
    '1': { '7': map(7, 'Cropland Loss', 4) },
    '-1': { '8': map(8, 'Draft Forest Map', 4), '9': map(9, 'Unrelated', null) },
}

let renamed: { id: string; name: string }[] = []
let deleted: string[] = []

const server = setupServer(
    rest.get('/api/subcategory', (_, res, ctx) => res(ctx.json(SUBCATEGORIES))),
    rest.get('/api/map-visualization', (_, res, ctx) => res(ctx.json(MAPS_BY_TAB))),
    rest.get('/api/data-category', (_, res, ctx) => res(ctx.json(TABS))),
    rest.patch('/api/editor/subcategory/:id', (req, res, ctx) => {
        const { name } = req.body as { name: string }
        renamed.push({ id: req.params.id as string, name })
        return res(ctx.json({ id: Number(req.params.id), name }))
    }),
    rest.delete('/api/editor/subcategory/:id', (req, res, ctx) => {
        deleted.push(req.params.id as string)
        return res(ctx.status(200))
    })
)

beforeAll(() => server.listen())
afterEach(() => {
    server.resetHandlers()
    renamed = []
    deleted = []
})
afterAll(() => server.close())

async function openSubcategory(name: string) {
    render(
        <MemoryRouter>
            <SubcategoryEditor />
        </MemoryRouter>
    )
    userEvent.click(await screen.findByLabelText(name))
}

test('renames a subcategory', async () => {
    await openSubcategory('Land Use')

    const name = screen.getByRole('textbox', { name: 'name' })
    userEvent.clear(name)
    userEvent.type(name, 'Land Use Change')
    userEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(renamed).toEqual([{ id: '4', name: 'Land Use Change' }]))
})

test("says so when the new name is another subcategory's", async () => {
    server.use(
        rest.patch('/api/editor/subcategory/:id', (_, res, ctx) =>
            res(ctx.status(409), ctx.json(SUBCATEGORIES[0]))
        )
    )
    await openSubcategory('Land Use')

    const name = screen.getByRole('textbox', { name: 'name' })
    userEvent.clear(name)
    userEvent.type(name, 'physical risk metrics')
    userEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(
        await screen.findByText('There\'s already a subcategory called "Physical Risk Metrics"')
    ).toBeInTheDocument()
})

test("lists a subcategory's maps, drafts included, and won't delete it", async () => {
    await openSubcategory('Land Use')

    expect(await screen.findByText(/Cropland Loss/)).toBeInTheDocument()
    expect(screen.getByText(/Draft Forest Map/)).toBeInTheDocument()
    expect(screen.queryByText(/Unrelated/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete' })).toBeDisabled()
})

test('deletes a subcategory with no maps', async () => {
    await openSubcategory('Physical Risk Metrics')

    const deleteButton = screen.getByRole('button', { name: 'Delete' })
    await waitFor(() => expect(deleteButton).toBeEnabled())
    userEvent.click(deleteButton)

    await waitFor(() => expect(deleted).toEqual(['1']))
})
