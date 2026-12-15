import { createSelector, createSlice, original, PayloadAction } from '@reduxjs/toolkit'
import { geoPath } from 'd3'
import type { Feature, GeoJsonProperties, Geometry } from 'geojson'
import { Interval } from 'luxon'
import { feature } from 'topojson-client'
import type { GeometryCollection } from 'topojson-specification'
import { adm1Country, adm1ZoomBounds, Bounds } from './Adm1Zoom'
import { MapSelection } from './DataSelector'
import { mapApi, Tab, TabId } from './MapApi'
import {
    GeographyType,
    getDefaultSelection,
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
    readonly tab: Tab | undefined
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
    tab: undefined,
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
        setTab: (state, action: PayloadAction<Tab>) => {
            state.tab = action.payload
        },
        changeWeight: (
            state,
            action: PayloadAction<{ mapVisualizationId: MapVisualizationId; weight: number }>
        ) => {
            const { mapVisualizationId, weight } = action.payload
            state.dataWeights[mapVisualizationId] = weight
        },
        changeDateRange: (state, action: PayloadAction<Interval>) => {
            if (state.tab === undefined) {
                return
            }
            state.mapSelections[state.region][state.tab.id][0].dateRange = action.payload
        },
        changeDataSource: (state, action: PayloadAction<number>) => {
            if (state.tab === undefined) {
                return
            }
            state.mapSelections[state.region][state.tab.id][0].dataSource = action.payload
        },
        changeMapSelection: (state, action: PayloadAction<MapVisualization>) => {
            if (state.tab === undefined) {
                return
            }
            const selection = state.mapSelections[state.region][state.tab.id][0]
            const mapVisualization = action.payload
            selection.mapVisualization = mapVisualization.id
            const possibleDataSources = Object.values(mapVisualization.sources).map((s) => s.id)
            if (!possibleDataSources.includes(selection.dataSource)) {
                selection.dataSource = mapVisualization?.default_source ?? possibleDataSources[0]
            }
            const possibleDates = mapVisualization.date_ranges_by_source[selection.dataSource] ?? []
            if (selection.dateRange && !possibleDates.includes(selection.dateRange)) {
                if (mapVisualization.default_date_range) {
                    selection.dateRange = mapVisualization.default_date_range
                } else {
                    selection.dateRange = possibleDates.at(-1)!
                }
            }

            if (mapVisualization?.map_type === MapType.Bubble) {
                // don't zoom in to state on bubble map. it's unsupported right now
                state.zoomTo = undefined
                state.county = undefined
            }
        },
        setMapSelections: (state, action: PayloadAction<MapSelection[]>) => {
            if (state.tab === undefined) {
                return
            }
            state.mapSelections[state.region][state.tab.id] = action.payload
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
                case 'WorldAdm1': {
                    // Zoom to the clicked region's country. Zoom out if a region of the country
                    // zoomed to is clicked, or if the "Zoom Out" button is clicked.
                    const topoJson = state.map && original(state.map)?.topoJson
                    const sameCountry =
                        topoJson !== undefined &&
                        state.zoomTo !== undefined &&
                        (state.zoomTo === payload ||
                            (adm1Country(topoJson, payload) !== undefined &&
                                adm1Country(topoJson, payload) ===
                                    adm1Country(topoJson, state.zoomTo)))
                    state.zoomTo = sameCountry || payload === ZOOM_OUT_BUTTON ? undefined : payload
                    break
                }
                case 'EssexMassachusetts': {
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
        builder.addMatcher(mapApi.endpoints.getTabs.matchFulfilled, (state, actions) => {
            const firstTab = actions.payload[0]
            state.tab = firstTab
        })
        builder.addMatcher(
            mapApi.endpoints.getMapVisualizations.matchFulfilled,
            (state, actions) => {
                Object.entries(actions.payload).forEach(([tabId, mapVisualizations]) => {
                    const firstMap = Object.values(mapVisualizations).reduce((a, b) =>
                        a.order < b.order ? a : b
                    )
                    state.mapSelections[state.region][Number(tabId)] = [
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

    const bounds =
        map.region === 'WorldAdm1'
            ? adm1ZoomBounds(Object.values(features), zoomTo)
            : (geoPath().bounds(features[zoomToId]) as Bounds)
    if (!bounds) {
        return undefined
    }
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
export const selectSelectedTab = (state: RootState) => state.app.tab
export const selectSelections = (state: RootState) => {
    if (state.app.tab === undefined) {
        return []
    }
    const mapSelections = state.app.mapSelections[state.app.region][state.app.tab.id]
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
