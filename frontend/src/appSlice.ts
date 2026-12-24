import { createSelector, createSlice, PayloadAction } from '@reduxjs/toolkit'
import { geoPath } from 'd3'
import type { Feature, GeoJsonProperties, Geometry } from 'geojson'
import { Interval } from 'luxon'
import { feature } from 'topojson-client'
import type { GeometryCollection } from 'topojson-specification'
import { MapSelection } from './DataSelector'
import { mapApi, TabId } from './MapApi'
import {
    GeographyType,
    getDefaultSelection,
    getDefaultSource,
    MapType,
    MapVisualization,
    MapVisualizationId,
} from './MapVisualization'
import { RootState } from './store'
import { TopoJson } from './TopoJson'
import { WaterwayValue } from './WaterwayType'

export type TransmissionLineType =
    | 'Level 2 (230kV-344kV)'
    | 'Level 3 (>= 345kV)'
    | 'Level 2 & 3 (>= 230kV)'
export type OverlayName =
    | 'Highways'
    | 'Major railroads'
    | 'Transmission lines'
    | 'Marine highways'
    | 'Critical water habitats'
    | 'Endangered species'
export type Overlay = { topoJson?: TopoJson; shouldShow: boolean }
export type Region = 'USA' | 'World' | 'EssexMassachusetts' | 'WorldAdm1'
export const REGION_FOR: Record<GeographyType, Region> = {
    [GeographyType.USACounty]: 'USA',
    [GeographyType.World]: 'World',
    [GeographyType.USAState]: 'USA',
    [GeographyType.USACity]: 'EssexMassachusetts',
    [GeographyType.WorldAdm1]: 'WorldAdm1',
}
export type GeoMap = {
    topoJson: TopoJson
    region: Region
}
export type GeoId = number

/**
 * The state id is the most significant two-digits of a 5-digit county id.
 *
 * Example: 12345 -> 12, 123 -> 0
 * See https://en.wikipedia.org/wiki/List_of_United_States_FIPS_codes_by_county
 *
 * @param countyId the county id (or FIPS code)
 * @returns the state id
 */
export const stateId = (countyId: GeoId): GeoId => Math.floor(countyId / 1000)

interface AppState {
    readonly region: Region
    readonly map?: GeoMap
    readonly mapTransform?: string
    readonly overlays: Record<OverlayName, Overlay>
    readonly mapSelections: Record<Region, Record<TabId, MapSelection[]>>
    readonly dataWeights: Record<MapVisualizationId, number>
    readonly tabId: TabId | undefined
    readonly zoomTo: number | undefined
    readonly county: number | undefined
    readonly detailedView: boolean
    readonly waterwayValue: WaterwayValue
    readonly transmissionLineType: TransmissionLineType
    readonly isTourActive: boolean
    readonly hasSeenTour: boolean
}

const initialState: AppState = {
    region: 'USA',
    overlays: {
        Highways: { shouldShow: false },
        'Major railroads': { shouldShow: false },
        'Transmission lines': { shouldShow: false },
        'Marine highways': { shouldShow: false },
        'Critical water habitats': { shouldShow: false },
        'Endangered species': { shouldShow: false },
    },
    tabId: undefined,
    mapSelections: { USA: {}, World: {}, EssexMassachusetts: {}, WorldAdm1: {} },
    dataWeights: {},
    zoomTo: undefined,
    detailedView: true,
    waterwayValue: 'total',
    transmissionLineType: 'Level 3 (>= 345kV)',
    county: undefined,
    isTourActive: false,
    hasSeenTour: localStorage.getItem('hasSeenClimateTour') === 'true',
}

const getTabId = (state: AppState) => {
    if (state.tabId === undefined) {
        throw new Error('No tab is selected')
    }
    return state.tabId
}

const findSelection = (state: AppState, mapVisualization: MapVisualizationId) => {
    const selection = state.mapSelections[state.region][getTabId(state)]?.find(
        (selection) => selection.mapVisualization === mapVisualization
    )
    if (selection === undefined) {
        throw new Error(`Map visualization ${mapVisualization} is not selected`)
    }
    return selection
}

export const appSlice = createSlice({
    name: 'app',
    initialState,
    reducers: {
        setMap: (state, action: PayloadAction<GeoMap | undefined>) => {
            state.map = action.payload
        },
        setOverlay: (
            state,
            { payload }: PayloadAction<{ name: OverlayName; topoJson?: TopoJson }>
        ) => {
            state.overlays[payload.name].topoJson = payload.topoJson
        },
        setShowOverlay: (
            state,
            { payload }: PayloadAction<{ name: OverlayName; shouldShow: boolean }>
        ) => {
            state.overlays[payload.name].shouldShow = payload.shouldShow
        },
        setDetailedView: (state, action: PayloadAction<boolean>) => {
            state.detailedView = action.payload
        },
        setTab: (state, action: PayloadAction<TabId>) => {
            state.tabId = action.payload
        },
        changeWeight: (
            state,
            action: PayloadAction<{ mapVisualizationId: MapVisualizationId; weight: number }>
        ) => {
            const { mapVisualizationId, weight } = action.payload
            state.dataWeights[mapVisualizationId] = weight
        },
        changeDateRange: (
            state,
            {
                payload: { mapVisualization, dateRange },
            }: PayloadAction<{ mapVisualization: MapVisualizationId; dateRange: Interval }>
        ) => {
            findSelection(state, mapVisualization).dateRange = dateRange
        },
        changeDataSource: (
            state,
            {
                payload: { mapVisualization, dataSource },
            }: PayloadAction<{ mapVisualization: MapVisualizationId; dataSource: number }>
        ) => {
            findSelection(state, mapVisualization).dataSource = dataSource
        },
        /** Selects only this map, keeping the previous source and date range if it has them */
        changeMapSelection: (state, { payload: map }: PayloadAction<MapVisualization>) => {
            const tabId = getTabId(state)
            const previous = state.mapSelections[state.region][tabId]?.[0]
            const dataSource =
                previous !== undefined && previous.dataSource in map.sources
                    ? previous.dataSource
                    : getDefaultSource(map)
            const dateRanges = map.date_ranges_by_source[dataSource] ?? []
            const dateRange =
                dateRanges.find((range) => previous?.dateRange.equals(range)) ??
                map.default_date_range ??
                dateRanges.at(-1)!
            state.mapSelections[state.region][tabId] = [
                { mapVisualization: map.id, dataSource, dateRange },
            ]

            if (map.map_type === MapType.Bubble) {
                // don't zoom in to state on bubble map. it's unsupported right now
                state.zoomTo = undefined
                state.county = undefined
            }
        },
        setMapSelections: (state, action: PayloadAction<MapSelection[]>) => {
            state.mapSelections[state.region][getTabId(state)] = action.payload
        },
        setWaterwayValue(state, action: PayloadAction<WaterwayValue>) {
            state.waterwayValue = action.payload
        },
        setTransmissionLineType(state, action: PayloadAction<TransmissionLineType>) {
            state.transmissionLineType = action.payload
        },
        clickMap: (state, { payload }: PayloadAction<number>) => {
            const ZOOM_OUT_BUTTON = -1
            switch (state.region) {
                case 'USA': {
                    if (
                        // Zoom out if the selected county is clicked,
                        // or if the "Zoom Out" button is clicked.
                        (state.county && state.county === payload) ||
                        payload === ZOOM_OUT_BUTTON
                    ) {
                        state.zoomTo = undefined
                        state.county = undefined
                    } else {
                        state.zoomTo = stateId(payload)
                        state.county = payload
                    }
                    break
                }
                case 'World': {
                    // Zoom out if the selected country is clicked,
                    // or if the "Zoom Out" button is clicked.
                    state.zoomTo =
                        state.zoomTo === payload || payload === ZOOM_OUT_BUTTON
                            ? undefined
                            : payload
                    break
                }
                case 'EssexMassachusetts':
                case 'WorldAdm1': {
                    // Don't zoom in or out.
                    break
                }
                default: {
                    const unreachable: never = state.region
                    throw new Error(`Unhandled region: ${unreachable}`)
                }
            }
        },
        selectRegion: (state, { payload }: PayloadAction<Region>) => {
            state.region = payload
            state.zoomTo = undefined
            state.county = undefined
            // removes overlays when switching regions
            state.overlays = {
                Highways: { shouldShow: false },
                'Major railroads': { shouldShow: false },
                'Transmission lines': { shouldShow: false },
                'Marine highways': { shouldShow: false },
                'Critical water habitats': { shouldShow: false },
                'Endangered species': { shouldShow: false },
            }
        },
        setTourActive: (state, action: PayloadAction<boolean>) => {
            state.isTourActive = action.payload
            if (!action.payload) {
                state.hasSeenTour = true
                localStorage.setItem('hasSeenClimateTour', 'true')
            }
        },
    },
    extraReducers: (builder) => {
        builder.addMatcher(mapApi.endpoints.getTabs.matchFulfilled, (state, { payload, meta }) => {
            const includesDrafts = meta.arg.originalArgs
            if (!includesDrafts) {
                state.tabId = payload[0]?.id
            }
        })
        builder.addMatcher(
            mapApi.endpoints.getMapVisualizations.matchFulfilled,
            (state, { payload, meta }) => {
                const { geographyType } = meta.arg.originalArgs
                if (geographyType === undefined) {
                    return
                }
                Object.entries(payload).forEach(([tabId, mapVisualizations]) => {
                    const firstMap = Object.values(mapVisualizations).reduce((a, b) =>
                        a.order < b.order ? a : b
                    )
                    state.mapSelections[REGION_FOR[geographyType]][Number(tabId)] = [
                        getDefaultSelection(firstMap),
                    ]
                })
            }
        )
    },
})

export const {
    setMap,
    setShowOverlay,
    setOverlay,
    setDetailedView,
    changeWeight,
    changeDateRange,
    setTab,
    changeDataSource,
    changeMapSelection,
    setMapSelections,
    setWaterwayValue,
    setTransmissionLineType,
    clickMap,
    selectRegion,
    setTourActive,
} = appSlice.actions

// Accessors that return a new object every time, or run for a long time.
// Do not use these as they will always force a re-render, or take too long to re-render.
// Instead use the selectors that use them.
const generateMapTransform = (zoomTo: number | undefined, map: GeoMap | undefined) => {
    if (zoomTo === undefined || map === undefined) {
        return undefined
    }
    const objectName = {
        USA: 'states',
        World: 'countries',
        EssexMassachusetts: 'cities',
        WorldAdm1: 'regions',
    }[map.region]
    const objects = map.topoJson.objects[objectName]
    const features = feature(
        map.topoJson,
        objects as GeometryCollection<GeoJsonProperties>
    ).features.reduce((accumulator, currentValue) => {
        accumulator[currentValue.id as string] = currentValue
        return accumulator
    }, {} as Record<string, Feature<Geometry, GeoJsonProperties>>)
    const width = 900
    const height = 610
    // pad number id by 0s to match topojson
    // topoJson country id: "012", country id: 12
    // topoJson state id: "01", state id: 1
    // topoJson city id: "01260", city id: 1260
    const idLength = { USA: 2, World: 3, EssexMassachusetts: 10, WorldAdm1: 1 }[map.region]
    const zoomToId = String(zoomTo).padStart(idLength, '0')

    const zoomToFeature = features[zoomToId]
    if (zoomToFeature === undefined) {
        return undefined
    }

    const bounds = geoPath().bounds(zoomToFeature)
    const dx = bounds[1][0] - bounds[0][0]
    const dy = bounds[1][1] - bounds[0][1]
    const x = (bounds[0][0] + bounds[1][0]) / 2
    const y = (bounds[0][1] + bounds[1][1]) / 2
    const scale = 0.9 / Math.max(dx / width, dy / height)
    const translate = [width / 2 - scale * x, height / 2 - scale * y]
    const transform = `translate(${translate})scale(${scale})`
    return transform
}

// Selectors
export const selectSelections = (state: RootState) => {
    if (state.app.tabId === undefined) {
        return []
    }
    const mapSelections = state.app.mapSelections[state.app.region][state.app.tabId]
    if (mapSelections === undefined) {
        return []
    }

    return mapSelections
}

export const selectMapTransform = createSelector(
    (state: RootState) => state.app.zoomTo,
    (state: RootState) => state.app.map,
    generateMapTransform
)

export default appSlice.reducer
