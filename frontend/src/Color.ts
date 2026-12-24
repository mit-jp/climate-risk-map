import * as scales from 'd3-scale-chromatic'
import {
    scaleSequential,
    scaleThreshold,
    schemeRdYlBu,
    interpolateRdYlBu,
    ScaleSequential,
    ScaleThreshold,
    ScaleDiverging,
    scaleDiverging,
    scaleDivergingSymlog,
    scaleSequentialSqrt,
} from 'd3'
import { ColorPalette, MapVisualization } from './MapVisualization'

export type ColorScheme =
    | ScaleSequential<string, never>
    | ScaleThreshold<number, string, never>
    | ScaleDiverging<string, never>

const blueYellowRed = (count: number) => {
    const scheme = schemeRdYlBu[count]
    if (scheme === undefined) {
        throw new Error(`d3 has no RdYlBu scheme with ${count} colors`)
    }
    return [...scheme].reverse()
}

const redBlueContinuous = scaleSequential<string>((x) => interpolateRdYlBu(1 - x))
export const redBlue = scaleThreshold<number, string, never>(
    [0.05, 0.25, 0.75, 0.95],
    blueYellowRed(5)
)
export const redBlueReportCard = scaleThreshold<number, string, never>(
    [0.01, 0.05, 0.25, 0.33, 0.5, 0.66, 0.75, 0.95, 0.99],
    blueYellowRed(10)
)

export const paletteInterpolator = (
    palette: ColorPalette,
    reversed: boolean
): ((x: number) => string) => {
    const interpolator = (scales as any)[`interpolate${palette.name}`]
    return reversed ? (x) => interpolator(1 - x) : interpolator
}

const colorScheme = (
    map: MapVisualization,
    trueDomain: { min: number; median: number; max: number }
): ColorScheme => {
    const type = map.scale_type.name
    let domain: number[]
    if (type === 'Diverging' || type === 'DivergingSymLog') {
        domain =
            map.color_domain.length >= 3
                ? map.color_domain
                : [trueDomain.min, trueDomain.median, trueDomain.max]
    } else {
        domain = map.color_domain.length >= 2 ? map.color_domain : [trueDomain.min, trueDomain.max]
    }

    const interpolator = paletteInterpolator(map.color_palette, map.reverse_scale)

    switch (type) {
        case 'Diverging':
            return scaleDiverging(domain, interpolator)
        case 'Sequential':
            return scaleSequential(domain, interpolator)
        case 'DivergingSymLog':
            return scaleDivergingSymlog(domain, interpolator)
        case 'SequentialSqrt':
            return scaleSequentialSqrt(domain, interpolator)
        default:
            throw new Error(`Unknown scale type: ${type}`)
    }
}

const Color = (
    shouldNormalize: boolean,
    continuous: boolean,
    map: MapVisualization,
    trueDomain: { min: number; median: number; max: number }
): ColorScheme => {
    if (shouldNormalize) {
        return continuous ? redBlueContinuous : redBlue
    }
    return colorScheme(map, trueDomain)
}

export default Color
