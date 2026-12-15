import { geoPath } from 'd3'
import type { Feature, GeoJsonProperties, Geometry, Position } from 'geojson'
import type { GeometryCollection } from 'topojson-specification'
import { TopoJson } from './TopoJson'

export type Bounds = [[number, number], [number, number]]

/**
 * Parts of a country closer together than this, in map pixels, are zoomed to together. Farther
 * apart, they're zoomed to separately, so clicking Texas zooms to the contiguous United States
 * instead of fitting Alaska and Hawaii too.
 */
const GAP = 12

const path = geoPath()

const countryOf = (properties: GeoJsonProperties): number | undefined =>
    typeof properties?.country === 'number' ? properties.country : undefined

const countries = new WeakMap<TopoJson, Map<number, number | undefined>>()

/** The id of an ADM1 region's country, read from adm1-topo.json, or undefined if it has none. */
export const adm1Country = (topoJson: TopoJson, regionId: number): number | undefined => {
    let byRegion = countries.get(topoJson)
    if (!byRegion) {
        const { geometries } = topoJson.objects.regions as GeometryCollection<GeoJsonProperties>
        byRegion = new Map(geometries.map((g) => [Number(g.id), countryOf(g.properties ?? null)]))
        countries.set(topoJson, byRegion)
    }
    return byRegion.get(regionId)
}

type Polygon = { regionId: number; bounds: Bounds; area: number }

const polygonsOf = (region: Feature<Geometry, GeoJsonProperties>): Polygon[] => {
    const { geometry } = region
    let rings: Position[][][] = []
    if (geometry.type === 'Polygon') {
        rings = [geometry.coordinates]
    } else if (geometry.type === 'MultiPolygon') {
        rings = geometry.coordinates
    }
    return rings.map((coordinates) => {
        const polygon = { type: 'Polygon' as const, coordinates }
        return {
            regionId: Number(region.id),
            bounds: path.bounds(polygon) as Bounds,
            area: path.area(polygon),
        }
    })
}

const near = (a: Bounds, b: Bounds) =>
    a[0][0] - GAP <= b[1][0] &&
    b[0][0] - GAP <= a[1][0] &&
    a[0][1] - GAP <= b[1][1] &&
    b[0][1] - GAP <= a[1][1]

const union = (boxes: Bounds[]): Bounds => [
    [Math.min(...boxes.map((b) => b[0][0])), Math.min(...boxes.map((b) => b[0][1]))],
    [Math.max(...boxes.map((b) => b[1][0])), Math.max(...boxes.map((b) => b[1][1]))],
]

/**
 * The bounds to zoom to when an ADM1 region is clicked: the part of its country that the
 * region's largest polygon is in. A country's polygons are grouped with their neighbors, so
 * a country with land far apart (the United States, France, Fiji) zooms to the part clicked.
 * A region with no country zooms to itself.
 */
export const adm1ZoomBounds = (
    regions: Feature<Geometry, GeoJsonProperties>[],
    regionId: number
): Bounds | undefined => {
    const clicked = regions.find((region) => Number(region.id) === regionId)
    if (!clicked) {
        return undefined
    }
    const country = countryOf(clicked.properties)
    const polygons = (
        country === undefined
            ? [clicked]
            : regions.filter((region) => countryOf(region.properties) === country)
    ).flatMap(polygonsOf)
    const home = polygons
        .filter((polygon) => polygon.regionId === regionId)
        .reduce((largest, polygon) => (polygon.area > largest.area ? polygon : largest))

    // grow the group of polygons near the home polygon until nothing else is near it
    const group = [home]
    let rest = polygons.filter((polygon) => polygon !== home)
    for (let i = 0; i < group.length; i += 1) {
        const { bounds } = group[i]
        group.push(...rest.filter((polygon) => near(bounds, polygon.bounds)))
        rest = rest.filter((polygon) => !near(bounds, polygon.bounds))
    }
    return union(group.map((polygon) => polygon.bounds))
}
