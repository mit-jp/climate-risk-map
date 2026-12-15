import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { rest } from 'msw'
import { setupServer } from 'msw/node'
import { render } from '../test-utils'
import SubcategoryPicker from './SubcategoryPicker'

const SUBCATEGORIES = [
    { id: 1, name: 'Physical Risk Metrics' },
    { id: 4, name: 'Land Use' },
]

// Map 7 is in two tabs, and should be counted once
const map = {
    id: 7,
    subcategory: 4,
    date_ranges_by_source: { '1': [{ start_date: '2020-01-01', end_date: '2020-12-31' }] },
    default_date_range: null,
    sources: { '1': { id: 1, name: 'Source', description: '', link: '' } },
}
const MAPS_BY_TAB = { '1': { '7': map }, '8': { '7': map } }

let created: { name: string }[] = []
let renamed: { id: string; name: string }[] = []
let deleted: string[] = []

const server = setupServer(
    rest.get('/api/subcategory', (_, res, ctx) => res(ctx.json(SUBCATEGORIES))),
    rest.get('/api/map-visualization', (_, res, ctx) => res(ctx.json(MAPS_BY_TAB))),
    rest.post('/api/editor/subcategory', (req, res, ctx) => {
        const body = req.body as { name: string }
        created.push(body)
        return res(ctx.json({ id: 14, name: body.name }))
    }),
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
    created = []
    renamed = []
    deleted = []
})
afterAll(() => server.close())

async function typeIntoPicker(text: string) {
    const input = await screen.findByRole('combobox')
    userEvent.type(input, text)
}

test('creates a subcategory from the typed name and selects it', async () => {
    const onChange = jest.fn()
    render(<SubcategoryPicker value={undefined} onChange={onChange} />)

    await typeIntoPicker('Water Stress')
    userEvent.click(await screen.findByRole('option', { name: 'Add "Water Stress"' }))

    await waitFor(() => expect(onChange).toHaveBeenCalledWith(14))
    expect(created).toEqual([{ name: 'Water Stress' }])
})

test("doesn't offer to add a name that already exists", async () => {
    render(<SubcategoryPicker value={undefined} onChange={jest.fn()} />)

    await typeIntoPicker('land use')

    expect(await screen.findByRole('option', { name: 'Land Use' })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: /^Add/ })).not.toBeInTheDocument()
})

test('selects the existing subcategory if the server says it already exists', async () => {
    server.use(
        rest.post('/api/editor/subcategory', (_, res, ctx) =>
            res(ctx.status(409), ctx.json({ id: 15, name: 'Water stress' }))
        )
    )
    const onChange = jest.fn()
    render(<SubcategoryPicker value={undefined} onChange={onChange} />)

    await typeIntoPicker('Water Stress')
    userEvent.click(await screen.findByRole('option', { name: 'Add "Water Stress"' }))

    await waitFor(() => expect(onChange).toHaveBeenCalledWith(15))
})

test('says so when the subcategory could not be added', async () => {
    server.use(rest.post('/api/editor/subcategory', (_, res, ctx) => res(ctx.status(500))))
    const onChange = jest.fn()
    render(<SubcategoryPicker value={undefined} onChange={onChange} />)

    await typeIntoPicker('Water Stress')
    userEvent.click(await screen.findByRole('option', { name: 'Add "Water Stress"' }))

    expect(await screen.findByText('Couldn\'t add "Water Stress"')).toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()
})

async function openEditDialog() {
    userEvent.click(await screen.findByRole('button', { name: 'Rename or delete subcategories' }))
    return screen.findByRole('dialog')
}

test('renames a subcategory', async () => {
    render(<SubcategoryPicker value={undefined} onChange={jest.fn()} />)
    await openEditDialog()

    const name = screen.getByRole('textbox', { name: 'Name of Land Use' })
    userEvent.clear(name)
    userEvent.type(name, 'Land Use Change{enter}')

    await waitFor(() => expect(renamed).toEqual([{ id: '4', name: 'Land Use Change' }]))
})

test("says so when the new name is another subcategory's", async () => {
    server.use(
        rest.patch('/api/editor/subcategory/:id', (_, res, ctx) =>
            res(ctx.status(409), ctx.json(SUBCATEGORIES[0]))
        )
    )
    render(<SubcategoryPicker value={undefined} onChange={jest.fn()} />)
    await openEditDialog()

    const name = screen.getByRole('textbox', { name: 'Name of Land Use' })
    userEvent.clear(name)
    userEvent.type(name, 'physical risk metrics{enter}')

    expect(await screen.findByText('"Physical Risk Metrics" already exists')).toBeInTheDocument()
})

test('deletes a subcategory with no maps, but not one with maps', async () => {
    render(<SubcategoryPicker value={undefined} onChange={jest.fn()} />)
    await openEditDialog()

    expect(await screen.findByText('1 map')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete Land Use' })).toBeDisabled()

    userEvent.click(screen.getByRole('button', { name: 'Delete Physical Risk Metrics' }))
    await waitFor(() => expect(deleted).toEqual(['1']))
})
