import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { rest } from 'msw'
import { setupServer } from 'msw/node'
import { MemoryRouter } from 'react-router-dom'
import { render } from '../test-utils'
import SubcategoryPicker from './SubcategoryPicker'

const SUBCATEGORIES = [
    { id: 1, name: 'Physical Risk Metrics' },
    { id: 4, name: 'Land Use' },
]

let created: { name: string }[] = []

const server = setupServer(
    rest.get('/api/subcategory', (_, res, ctx) => res(ctx.json(SUBCATEGORIES))),
    rest.post('/api/editor/subcategory', (req, res, ctx) => {
        const body = req.body as { name: string }
        created.push(body)
        return res(ctx.json({ id: 14, name: body.name }))
    })
)

beforeAll(() => server.listen())
afterEach(() => {
    server.resetHandlers()
    created = []
})
afterAll(() => server.close())

function renderPicker(onChange: (subcategory: number | undefined) => void) {
    render(
        <MemoryRouter>
            <SubcategoryPicker value={undefined} onChange={onChange} />
        </MemoryRouter>
    )
}

async function typeIntoPicker(text: string) {
    const input = await screen.findByRole('combobox')
    userEvent.type(input, text)
}

test('creates a subcategory from the typed name and selects it', async () => {
    const onChange = jest.fn()
    renderPicker(onChange)

    await typeIntoPicker('Water Stress')
    userEvent.click(await screen.findByRole('option', { name: 'Add "Water Stress"' }))

    await waitFor(() => expect(onChange).toHaveBeenCalledWith(14))
    expect(created).toEqual([{ name: 'Water Stress' }])
})

test("doesn't offer to add a name that already exists", async () => {
    renderPicker(jest.fn())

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
    renderPicker(onChange)

    await typeIntoPicker('Water Stress')
    userEvent.click(await screen.findByRole('option', { name: 'Add "Water Stress"' }))

    await waitFor(() => expect(onChange).toHaveBeenCalledWith(15))
})

test('says so when the subcategory could not be added', async () => {
    server.use(rest.post('/api/editor/subcategory', (_, res, ctx) => res(ctx.status(500))))
    const onChange = jest.fn()
    renderPicker(onChange)

    await typeIntoPicker('Water Stress')
    userEvent.click(await screen.findByRole('option', { name: 'Add "Water Stress"' }))

    expect(await screen.findByText('Couldn\'t add "Water Stress"')).toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()
})
