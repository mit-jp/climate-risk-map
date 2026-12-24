import { drawnMapType } from './FullMap'
import { MapType, MapVisualization } from './MapVisualization'

const bubble = { map_type: MapType.Bubble } as MapVisualization
const choropleth = { map_type: MapType.Choropleth } as MapVisualization

describe('drawnMapType', () => {
    it('draws a bubble map as a choropleth in a normalized tab', () => {
        expect(drawnMapType(bubble, true)).toBe(MapType.Choropleth)
    })

    it('draws a bubble map as bubbles outside a normalized tab', () => {
        expect(drawnMapType(bubble, false)).toBe(MapType.Bubble)
    })

    it('draws a choropleth as a choropleth in either kind of tab', () => {
        expect(drawnMapType(choropleth, true)).toBe(MapType.Choropleth)
        expect(drawnMapType(choropleth, false)).toBe(MapType.Choropleth)
    })
})
