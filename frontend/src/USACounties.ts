import type { Feature, GeoJsonProperties } from 'geojson'
import { feature } from 'topojson-client'
import type { GeometryCollection } from 'topojson-specification'
import { Data2 } from './MapApi'
import { TopoJson } from './TopoJson'
import { GeoId, stateId } from './appSlice'

type Ids = { has: (id: GeoId) => boolean }
type VintageRange = [since: number, until: number]

// Counties change from one Census vintage (a year) to the next, and data keeps the ids of its
// own vintage. So usa.json has both the old and the new counties, and says which is which:
// Connecticut's eight counties have `until: 2021` in their properties, and the planning regions
// that replaced them have `since: 2022`. A county with neither is in every vintage.
const vintageRange = ({ properties }: Feature): VintageRange => [
    properties?.since ?? -Infinity,
    properties?.until ?? Infinity,
]

const allCounties = (map: TopoJson) =>
    feature(map, map.objects.counties as GeometryCollection<GeoJsonProperties>).features

/** The vintages that the data can be from: those that have every county in it */
const vintageRangeOfData = (counties: Feature[], data: Ids): VintageRange =>
    counties
        .filter((county) => data.has(Number(county.id)))
        .map(vintageRange)
        .reduce(
            ([since, until], [otherSince, otherUntil]) => [
                Math.max(since, otherSince),
                Math.min(until, otherUntil),
            ],
            [-Infinity, Infinity]
        )

/** The counties to draw for this data: those of the newest vintage that the data can be from */
export const USACounties = (map: TopoJson, data?: Ids) => {
    const counties = allCounties(map)
    const [first, last] = data ? vintageRangeOfData(counties, data) : [-Infinity, Infinity]
    // data whose counties have contradictory vintages gets the newest counties
    const vintage = first <= last ? last : Infinity
    return counties.filter((county) => {
        const [since, until] = vintageRange(county)
        return since <= vintage && vintage <= until
    })
}

/**
 * The counties that can't be drawn on one map with these datasets, by state: a dataset has
 * them, and another dataset is from vintages that don't. For example, one dataset has
 * Connecticut's counties and another its planning regions.
 */
export const mismatchedCounties = (map: TopoJson, datasets: Data2[]): Map<GeoId, Set<GeoId>> => {
    const counties = allCounties(map)
    const idsOfEach = datasets.map((dataset) => new Set(dataset.map(([geoId]) => geoId)))
    const rangeOfEach = idsOfEach.map((ids) => vintageRangeOfData(counties, ids))
    const mismatched = new Map<GeoId, Set<GeoId>>()
    counties
        .filter((county) => idsOfEach.some((ids) => ids.has(Number(county.id))))
        .filter((county) => {
            const [since, until] = vintageRange(county)
            return rangeOfEach.some(([first, last]) => until < first || last < since)
        })
        .map((county) => Number(county.id))
        .forEach((id) =>
            mismatched.set(stateId(id), (mismatched.get(stateId(id)) ?? new Set()).add(id))
        )
    return mismatched
}
