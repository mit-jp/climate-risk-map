import { Map } from 'immutable'
import { ForwardedRef, forwardRef } from 'react'
import BubbleMap from './BubbleMap'
import ChoroplethMap from './ChoroplethMap'
import { getUnitString } from './Formatter'
import { MapType, MapVisualization, NonEmptyArray } from './MapVisualization'
import { GeoId, GeoMap } from './appSlice'

export const getLegendTitle = (
    selectedMaps: NonEmptyArray<MapVisualization>,
    isNormalized: boolean
) => {
    const dataDefinition = selectedMaps[0]
    const unitString = getUnitString({ units: dataDefinition.units, isNormalized })

    if (isNormalized) {
        if (selectedMaps.some((value) => value.subcategory === 1)) {
            return selectedMaps.length > 1 ? 'Combined Relative Risk' : 'Relative Risk'
        }
        return 'Scaled Value'
    }
    return unitString
}

export const drawnMapType = (mapVisualization: MapVisualization, isNormalized: boolean) =>
    isNormalized ? MapType.Choropleth : mapVisualization.map_type

export enum Aggregation {
    State = 'state',
    County = 'county',
}
type Props = {
    map: GeoMap
    selectedMapVisualizations: NonEmptyArray<MapVisualization>
    data: Map<GeoId, number>
    detailedView: boolean
    isNormalized: boolean
    transform?: string
    zoomable?: boolean
}

function FullMap(
    {
        map,
        selectedMapVisualizations,
        data,
        detailedView,
        isNormalized,
        transform,
        zoomable,
    }: Props,
    ref: ForwardedRef<SVGGElement>
) {
    const mapVisualization = selectedMapVisualizations[0]
    const mapType = drawnMapType(mapVisualization, isNormalized)
    const legendTitle = getLegendTitle(selectedMapVisualizations, isNormalized)
    switch (mapType) {
        case MapType.Choropleth:
            return (
                <ChoroplethMap
                    map={map}
                    selectedMapVisualizations={selectedMapVisualizations}
                    data={data}
                    detailedView={detailedView}
                    isNormalized={isNormalized}
                    ref={ref}
                    transform={transform}
                    zoomable={zoomable}
                />
            )
        case MapType.Bubble:
            return (
                <BubbleMap
                    map={map}
                    data={data}
                    legendTitle={legendTitle}
                    color={mapVisualization.bubble_color}
                />
            )
        default:
            return null
    }
}

const FullMapForwardRef = forwardRef(FullMap)

export default FullMapForwardRef
