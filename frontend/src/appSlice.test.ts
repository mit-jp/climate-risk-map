import { Interval } from 'luxon'
import { rest } from 'msw'
import { setupServer } from 'msw/node'
import reducer, { changeDataSource, changeDateRange, changeMapSelection, setTab } from './appSlice'
import { mapApi, MapVisualizationQueryParams } from './MapApi'
import { GeographyType, MapType, MapVisualization } from './MapVisualization'
import { store } from './store'

const TAB = 9
const year = (y: number) => Interval.fromISO(`${y}-01-01/${y}-12-31`)

const mapVisualization = (
    id: number,
    dateRangesBySource: MapVisualization['date_ranges_by_source'],
    mapType = MapType.Choropleth
) =>
    ({
        id,
        map_type: mapType,
        date_ranges_by_source: dateRangesBySource,
        sources: Object.fromEntries(
            Object.keys(dateRangesBySource).map((source) => [source, { id: Number(source) }])
        ),
    } as MapVisualization)

const initialState = reducer(undefined, setTab(TAB))
const select = (...maps: MapVisualization[]) =>
    maps.reduce((state, map) => reducer(state, changeMapSelection(map)), initialState)

describe('changeMapSelection', () => {
    it('selects the map when the tab has no selection yet', () => {
        const state = select(mapVisualization(1, { 5: [year(2010), year(2020)] }))
        expect(state.mapSelections.USA[TAB]).toEqual([
            { mapVisualization: 1, dataSource: 5, dateRange: year(2020) },
        ])
    })

    it('keeps the source and year if the new map has them', () => {
        const first = mapVisualization(1, { 5: [year(2010)] })
        const second = mapVisualization(2, { 4: [year(2030)], 5: [year(2010), year(2020)] })
        expect(select(first, second).mapSelections.USA[TAB]).toEqual([
            { mapVisualization: 2, dataSource: 5, dateRange: year(2010) },
        ])
    })

    it("uses the new map's defaults if it lacks the source and year", () => {
        const first = mapVisualization(1, { 5: [year(2010)] })
        const second = mapVisualization(2, { 6: [year(2020), year(2030)] })
        expect(select(first, second).mapSelections.USA[TAB]).toEqual([
            { mapVisualization: 2, dataSource: 6, dateRange: year(2030) },
        ])
    })

    it('zooms out for bubble maps', () => {
        const state = reducer(
            { ...initialState, zoomTo: 25, county: 25009 },
            changeMapSelection(mapVisualization(1, { 5: [year(2010)] }, MapType.Bubble))
        )
        expect(state.zoomTo).toBeUndefined()
        expect(state.county).toBeUndefined()
    })
})

describe('changeDateRange and changeDataSource', () => {
    const state = select(mapVisualization(1, { 5: [year(2010), year(2020)], 6: [year(2010)] }))

    it('change the selected map', () => {
        const changed = [
            changeDateRange({ mapVisualization: 1, dateRange: year(2010) }),
            changeDataSource({ mapVisualization: 1, dataSource: 6 }),
        ].reduce(reducer, state)
        expect(changed.mapSelections.USA[TAB]).toEqual([
            { mapVisualization: 1, dataSource: 6, dateRange: year(2010) },
        ])
    })

    it('throw if the map is not selected', () => {
        const message = 'Map visualization 2 is not selected'
        expect(() =>
            reducer(state, changeDateRange({ mapVisualization: 2, dateRange: year(2010) }))
        ).toThrow(message)
        expect(() =>
            reducer(state, changeDataSource({ mapVisualization: 2, dataSource: 6 }))
        ).toThrow(message)
    })
})

describe('loading map visualizations', () => {
    const server = setupServer(
        rest.get('/api/map-visualization', (_, res, ctx) =>
            res(
                ctx.json({
                    [TAB]: {
                        1: {
                            id: 1,
                            order: 1,
                            default_date_range: null,
                            date_ranges_by_source: {
                                5: [{ start_date: '2010-01-01', end_date: '2010-12-31' }],
                            },
                        },
                    },
                })
            )
        )
    )
    beforeAll(() => server.listen())
    afterAll(() => server.close())

    const load = async (params: MapVisualizationQueryParams) => {
        const request = store.dispatch(mapApi.endpoints.getMapVisualizations.initiate(params))
        await request.unwrap()
        request.unsubscribe()
    }

    it('selects a map in the requested region, even if another region is showing', async () => {
        expect(store.getState().app.region).toBe('USA')
        await load({ geographyType: GeographyType.World })
        const { mapSelections } = store.getState().app
        expect(mapSelections.World[TAB]).toEqual([
            { mapVisualization: 1, dataSource: 5, dateRange: year(2010) },
        ])
        expect(mapSelections.USA).toEqual({})
    })

    it("leaves the selections alone when the editor loads every region's maps", async () => {
        const before = store.getState().app.mapSelections
        await load({ includeDrafts: true })
        expect(store.getState().app.mapSelections).toBe(before)
    })
})
