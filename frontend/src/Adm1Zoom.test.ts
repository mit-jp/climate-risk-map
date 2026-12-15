import type { Feature, GeoJsonProperties, Geometry } from 'geojson'
import { adm1ZoomBounds } from './Adm1Zoom'

/** A square region of `size` map pixels with its top left corner at x, y. */
const square = (x: number, y: number, size: number): number[][][] => [
    [
        [x, y],
        [x + size, y],
        [x + size, y + size],
        [x, y + size],
        [x, y],
    ],
]

const region = (
    id: number,
    country: number | undefined,
    ...polygons: number[][][][]
): Feature<Geometry, GeoJsonProperties> => ({
    type: 'Feature',
    id,
    properties: country === undefined ? {} : { country },
    geometry: { type: 'MultiPolygon', coordinates: polygons },
})

// A country with a mainland of two regions, and an island region far away. The mainland's
// second region has a small island that's far away too.
const regions = [
    region(1, 840, square(100, 100, 20)),
    region(2, 840, square(125, 100, 20), square(600, 300, 1)),
    region(3, 840, square(800, 400, 5)),
    region(4, 124, square(100, 50, 40)),
    region(5, undefined, square(10, 10, 2)),
]

describe('adm1ZoomBounds', () => {
    it("zooms to the part of the country that's near the clicked region", () => {
        expect(adm1ZoomBounds(regions, 1)).toEqual([
            [100, 100],
            [145, 120],
        ])
    })

    it("zooms to where a region's largest polygon is, not its far islands", () => {
        expect(adm1ZoomBounds(regions, 2)).toEqual([
            [100, 100],
            [145, 120],
        ])
    })

    it('zooms to a far part of a country on its own', () => {
        expect(adm1ZoomBounds(regions, 3)).toEqual([
            [800, 400],
            [805, 405],
        ])
    })

    it("leaves out other countries' regions", () => {
        expect(adm1ZoomBounds(regions, 4)).toEqual([
            [100, 50],
            [140, 90],
        ])
    })

    it('zooms to a region with no country on its own', () => {
        expect(adm1ZoomBounds(regions, 5)).toEqual([
            [10, 10],
            [12, 12],
        ])
    })

    it('is undefined for an unknown region', () => {
        expect(adm1ZoomBounds(regions, 99)).toBeUndefined()
    })
})
