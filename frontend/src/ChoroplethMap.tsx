import { geoPath } from 'd3'
import type { Feature, GeoJsonProperties } from 'geojson'
import { Map } from 'immutable'
import { ForwardedRef, forwardRef } from 'react'
import { useDispatch } from 'react-redux'
import { feature } from 'topojson-client'
import type { GeometryCollection } from 'topojson-specification'
import css from './ChoroplethMap.module.css'
import Color from './Color'
import { getDomain } from './DataProcessor'
import { MapVisualization } from './MapVisualization'
import { ZOOM_TRANSITION } from './MapWrapper'
import StateMap from './StateMap'
import { TopoJson } from './TopoJson'
import { GeoId, GeoMap, clickMap } from './appSlice'

const MISSING_DATA_COLOR = '#ccc'

const path = geoPath()

const features = (map: TopoJson, objectName: string) =>
    feature(map, map.objects[objectName] as GeometryCollection<GeoJsonProperties>).features

const stateOf = (county: Feature) => String(county.id).slice(0, 2)

// usa.json has two versions of the counties that changed since 2017: Connecticut's eight counties
// (09001–09015) became nine planning regions (09110–09190) in 2022, and Alaska's Valdez-Cordova
// (02261) split into Chugach (02063) and Copper River (02066) in 2019. For each of those states,
// draw the new counties if the data has any of them, or else the old ones older datasets use.
export const USACounties = (map: TopoJson, data?: Map<GeoId, number>) => {
    const newCounties = features(map, 'newCounties')
    const statesWithNewCounties = new Set(
        newCounties.filter((county) => data?.has(Number(county.id))).map(stateOf)
    )
    return [
        ...features(map, 'counties'),
        ...newCounties.filter((county) => statesWithNewCounties.has(stateOf(county))),
        ...features(map, 'oldCounties').filter(
            (county) => !statesWithNewCounties.has(stateOf(county))
        ),
    ]
}

export const countries = (map: TopoJson) =>
    feature(map, map.objects.countries as GeometryCollection<GeoJsonProperties>).features

export const massachusettsCities = (map: TopoJson) =>
    feature(map, map.objects.cities as GeometryCollection<GeoJsonProperties>).features

export const adm1Regions = (map: TopoJson) =>
    feature(map, map.objects.regions as GeometryCollection<GeoJsonProperties>).features

type Props = {
    map: GeoMap
    selectedMapVisualizations: MapVisualization[]
    data: Map<GeoId, number>
    detailedView: boolean
    isNormalized: boolean
    transform?: string
    zoomable?: boolean
}

function ChoroplethMap(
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
    const dispatch = useDispatch()
    const onRegionClicked = (event: any) =>
        Number(event.target?.id) && zoomable ? dispatch(clickMap(Number(event.target.id))) : null
    const domain = getDomain(data)
    const colorScheme = Color(isNormalized, detailedView, selectedMapVisualizations[0], domain)
    const color = (regionId: number) => {
        const value = data.get(regionId)
        return colorScheme(value as any) ?? MISSING_DATA_COLOR
    }
    const borders = {
        USA: USACounties,
        World: countries,
        EssexMassachusetts: massachusettsCities,
        WorldAdm1: adm1Regions,
    }[map.region](map.topoJson, data)

    return (
        <>
            <g id={css.regions} transform={transform} style={ZOOM_TRANSITION} ref={ref}>
                {borders.map((region) => (
                    <path
                        key={region.id}
                        id={region.id as string}
                        fill={color(Number(region.id))}
                        d={path(region)!}
                        onClick={onRegionClicked}
                    />
                ))}
            </g>
            {map.region === 'USA' && <StateMap topoJson={map.topoJson} transform={transform} />}
        </>
    )
}

const ChoroplethMapForwardRef = forwardRef(ChoroplethMap)

export default ChoroplethMapForwardRef
