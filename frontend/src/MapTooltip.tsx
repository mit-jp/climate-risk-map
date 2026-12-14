import { Map } from 'immutable'
import { RefObject, useEffect, useState } from 'react'
import { GeoId } from './appSlice'
import css from './CountyTooltip.module.css'
import { formatData } from './Formatter'
import { countyAndStateName, useGeoNames } from './GeoNames'
import { GeographyType, MapVisualization } from './MapVisualization'

type TooltipHover = { x: number; y: number; id: number }
type Props = {
    data: Map<GeoId, number> | undefined
    mapRef: RefObject<SVGGElement>
    selectedMap: MapVisualization | undefined
    isNormalized: boolean
}

function MapTooltip({ data, mapRef, selectedMap, isNormalized }: Props) {
    const [hover, setHover] = useState<TooltipHover>()
    const geographyType = selectedMap?.geography_type
    const names = useGeoNames(geographyType)
    // county names are shown as "County, State"
    const states = useGeoNames(
        geographyType === GeographyType.USACounty ? GeographyType.USAState : undefined
    )

    useEffect(() => {
        const element = mapRef.current
        if (!element) {
            return () => {}
        }

        const onTouchMove = (event: any) => {
            setHover({
                x: event.touches[0].pageX + 30,
                y: event.touches[0].pageY - 45,
                id: Number(event.target.id),
            })
        }
        const onMouseMove = (event: any) => {
            setHover({
                x: event.pageX + 10,
                y: event.pageY - 25,
                id: Number(event.target.id),
            })
        }
        const onHoverEnd = () => setHover(undefined)

        element.addEventListener('mouseout', onHoverEnd)
        element.addEventListener('touchend', onHoverEnd)
        element.addEventListener('mousemove', onMouseMove)
        element.addEventListener('touchmove', onTouchMove)
        return () => {
            element.removeEventListener('mouseout', onHoverEnd)
            element.removeEventListener('touchend', onHoverEnd)
            element.removeEventListener('mousemove', onMouseMove)
            element.removeEventListener('touchmove', onTouchMove)
        }
    }, [mapRef, data])

    if (!hover || !data || !selectedMap) {
        return null
    }

    let text = ''
    if (hover?.id) {
        const name =
            (geographyType === GeographyType.USACounty
                ? countyAndStateName(hover.id, names, states)
                : names?.get(hover.id)) ?? '---'

        const value = data?.get(hover.id)
        text = `${name}: ${formatData(value, {
            type: selectedMap.formatter_type,
            decimals: selectedMap.decimals,
            units: selectedMap.units,
            isNormalized,
        })}`
    }

    return (
        <div id={css.tooltip} style={{ left: hover?.x, top: hover?.y }}>
            {text}
        </div>
    )
}

export default MapTooltip
