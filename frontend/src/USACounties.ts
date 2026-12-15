import type { Feature, GeoJsonProperties } from 'geojson'
import { feature } from 'topojson-client'
import type { GeometryCollection } from 'topojson-specification'
import { Data2 } from './MapApi'
import { TopoJson } from './TopoJson'
import { GeoId } from './appSlice'

const features = (map: TopoJson, objectName: string) =>
    feature(map, map.objects[objectName] as GeometryCollection<GeoJsonProperties>).features

const VERSION_NAME = /^[a-z]{2}(Before)?(\d{4})$/

// Counties change from one Census vintage to the next, and data keeps the ids of its own vintage.
// So usa.json has every version of the counties that changed, in objects named after the state
// and the first vintage with the new counties: `ct2022` is Connecticut's planning regions
// (09110–09190), and `ctBefore2022` the eight counties (09001–09015) that they replaced. Likewise
// `ak2019` and `akBefore2019`. `counties` has the counties that never changed.

/** The versions of each state's changed counties, oldest first, keyed by the state's id. */
const countyVersions = (map: TopoJson): Map<GeoId, Feature[][]> => {
    const versions = new Map<GeoId, Feature[][]>()
    Object.keys(map.objects)
        .map((name) => ({ name, match: VERSION_NAME.exec(name) }))
        .filter(({ match }) => match)
        // "Before" versions sort first, then by vintage
        .sort((a, b) => Number(!a.match![1]) - Number(!b.match![1]) || +a.match![2] - +b.match![2])
        .forEach(({ name }) => {
            const counties = features(map, name)
            const state = Math.floor(Number(counties[0].id) / 1000)
            versions.set(state, [...(versions.get(state) ?? []), counties])
        })
    return versions
}

/**
 * Which version the ids belong to: the one with the most of them, or the newest of those.
 * Undefined if none of the ids are in any version.
 */
const versionOf = (versions: Feature[][], ids: { has: (id: GeoId) => boolean }) => {
    const counts = versions.map(
        (counties) => counties.filter((county) => ids.has(Number(county.id))).length
    )
    const most = Math.max(...counts)
    return most === 0 ? undefined : counts.lastIndexOf(most)
}

/** The US counties, with the version of each changed county that the data's ids belong to. */
export const USACounties = (map: TopoJson, data?: { has: (id: GeoId) => boolean }) => [
    ...features(map, 'counties'),
    ...[...countyVersions(map).values()].flatMap(
        (versions) => versions[(data && versionOf(versions, data)) ?? versions.length - 1]
    ),
]

/**
 * The ids of the counties that can't be combined across the datasets, because the datasets have
 * different versions of them: one has Connecticut's counties and another its planning regions.
 * Keyed by the id of the counties' state.
 */
export const mismatchedCounties = (map: TopoJson, datasets: Data2[]): Map<GeoId, Set<GeoId>> => {
    const idsOfEach = datasets.map((dataset) => new Set(dataset.map(([geoId]) => geoId)))
    const mismatched = new Map<GeoId, Set<GeoId>>()
    countyVersions(map).forEach((versions, state) => {
        const used = idsOfEach
            .map((ids) => versionOf(versions, ids))
            .filter((version) => version !== undefined)
        if (new Set(used).size > 1) {
            mismatched.set(state, new Set(versions.flat().map((county) => Number(county.id))))
        }
    })
    return mismatched
}
