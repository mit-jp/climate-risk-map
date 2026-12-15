import type { Feature, GeoJsonProperties } from 'geojson'
import { feature } from 'topojson-client'
import type { GeometryCollection } from 'topojson-specification'
import { Data2 } from './MapApi'
import { TopoJson } from './TopoJson'
import { GeoId, stateId } from './appSlice'

type Ids = { has: (id: GeoId) => boolean }
/** A span of Census vintages (years), first to last */
type Vintages = [number, number]

// Counties change from one Census vintage to the next, and data keeps the ids of its own vintage.
// So usa.json has every version of the counties that changed, and each of those says which
// vintages have it: Connecticut's eight counties have `lastVintage: 2021` in their properties,
// and the planning regions that replaced them `firstVintage: 2022`. A county with neither is in
// every vintage.
const vintagesOf = ({ properties }: Feature): Vintages => [
    properties?.firstVintage ?? -Infinity,
    properties?.lastVintage ?? Infinity,
]

const overlap = ([first, last]: Vintages, [otherFirst, otherLast]: Vintages) =>
    first <= otherLast && otherFirst <= last

const allCounties = (map: TopoJson) =>
    feature(map, map.objects.counties as GeometryCollection<GeoJsonProperties>).features

/** The vintages that have every one of these counties that the data has */
const vintagesOfData = (counties: Feature[], data: Ids): Vintages =>
    counties
        .filter((county) => data.has(Number(county.id)))
        .map(vintagesOf)
        .reduce(
            ([first, last], [otherFirst, otherLast]) => [
                Math.max(first, otherFirst),
                Math.min(last, otherLast),
            ],
            [-Infinity, Infinity]
        )

/** The US counties as they were in the newest vintage that the data's ids can be from */
export const USACounties = (map: TopoJson, data?: Ids) => {
    const counties = allCounties(map)
    const [first, last] = data ? vintagesOfData(counties, data) : [-Infinity, Infinity]
    // data whose counties no single vintage has gets the newest counties
    const vintage = first <= last ? last : Infinity
    return counties.filter((county) => overlap(vintagesOf(county), [vintage, vintage]))
}

/**
 * The datasets' counties that can't be combined, because no vintage has both them and another
 * dataset's counties: one dataset has Connecticut's counties, another its planning
 * regions. Keyed by the id of the counties' state.
 */
export const mismatchedCounties = (map: TopoJson, datasets: Data2[]): Map<GeoId, Set<GeoId>> => {
    const counties = allCounties(map)
    const idsOfEach = datasets.map((dataset) => new Set(dataset.map(([geoId]) => geoId)))
    const vintages = idsOfEach.map((ids) => vintagesOfData(counties, ids))
    const mismatched = new Map<GeoId, Set<GeoId>>()
    counties
        .filter((county) => idsOfEach.some((ids) => ids.has(Number(county.id))))
        .filter((county) => !vintages.every((ofData) => overlap(vintagesOf(county), ofData)))
        .map((county) => Number(county.id))
        .forEach((id) =>
            mismatched.set(stateId(id), (mismatched.get(stateId(id)) ?? new Set()).add(id))
        )
    return mismatched
}
