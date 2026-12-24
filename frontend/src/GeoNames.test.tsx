import { render, screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { displayName, forgetGeoNames, loadGeoNames, useGeoNames } from './GeoNames'
import { GeographyType } from './MapVisualization'

let requests: string[] = []
let failNext = false
const server = setupServer(
    http.get('/api/geo-id', ({ request }) => {
        requests.push(new URL(request.url).searchParams.get('geography_type')!)
        if (failNext) {
            failNext = false
            return new HttpResponse(null, { status: 500 })
        }
        return HttpResponse.json([{ id: 25009, name: 'Essex', parent_name: 'Massachusetts' }])
    })
)

beforeAll(() => server.listen())
beforeEach(() => {
    requests = []
    failNext = false
    forgetGeoNames()
})
afterAll(() => server.close())

function CountyName({ geographyType }: { geographyType?: GeographyType }) {
    const names = useGeoNames(geographyType)
    return <p>{names ? displayName(GeographyType.USACounty, names.get(25009)) : 'loading'}</p>
}

describe('loadGeoNames', () => {
    it('fetches each type once and keeps it', async () => {
        const [first, second] = await Promise.all([
            loadGeoNames(GeographyType.USACounty),
            loadGeoNames(GeographyType.USACounty),
        ])
        const later = await loadGeoNames(GeographyType.USACounty)
        expect(first.get(25009)).toEqual({ name: 'Essex', parentName: 'Massachusetts' })
        expect(second).toBe(first)
        expect(later).toBe(first)
        expect(requests).toEqual(['1'])
    })

    it('asks again after a failed request', async () => {
        failNext = true
        await expect(loadGeoNames(GeographyType.World)).rejects.toThrow('500')
        const names = await loadGeoNames(GeographyType.World)
        expect(names.size).toBe(1)
        expect(requests).toEqual(['2', '2'])
    })
})

describe('useGeoNames', () => {
    it('shares one request between components and keeps the names after they unmount', async () => {
        const { unmount } = render(
            <>
                <CountyName geographyType={GeographyType.USACounty} />
                <CountyName geographyType={GeographyType.USACounty} />
            </>
        )
        expect(screen.getAllByText('loading')).toHaveLength(2)
        expect(await screen.findAllByText('Essex, Massachusetts')).toHaveLength(2)
        unmount()

        render(<CountyName geographyType={GeographyType.USACounty} />)
        // already loaded: shown on the first render, with no new request
        expect(screen.getByText('Essex, Massachusetts')).toBeInTheDocument()
        expect(requests).toEqual(['1'])
    })

    it('asks for nothing without a geography type', () => {
        render(<CountyName />)
        expect(screen.getByText('loading')).toBeInTheDocument()
        expect(requests).toEqual([])
    })
})

describe('displayName', () => {
    it('adds the state to a county', () => {
        expect(
            displayName(GeographyType.USACounty, { name: 'Essex', parentName: 'Massachusetts' })
        ).toBe('Essex, Massachusetts')
    })

    it('adds the country to a state or province', () => {
        expect(
            displayName(GeographyType.WorldAdm1, { name: 'Manitoba', parentName: 'Canada' })
        ).toBe('Manitoba, Canada')
    })

    it("leaves out a state's country and a city's county", () => {
        expect(
            displayName(GeographyType.USAState, {
                name: 'Massachusetts',
                parentName: 'United States of America',
            })
        ).toBe('Massachusetts')
        expect(displayName(GeographyType.USACity, { name: 'Amesbury', parentName: 'Essex' })).toBe(
            'Amesbury'
        )
    })

    it('is undefined for an unknown geography', () => {
        expect(displayName(GeographyType.World, undefined)).toBeUndefined()
    })
})
