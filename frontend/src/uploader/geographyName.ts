import { GeographyType, isGeographyType } from '../MapVisualization'

const PLAIN_NAMES: Record<GeographyType, string> = {
    [GeographyType.USACounty]: 'US county',
    [GeographyType.World]: 'country',
    [GeographyType.USAState]: 'US state',
    [GeographyType.USACity]: 'Massachusetts city or town',
    [GeographyType.WorldAdm1]: 'world state or province',
}

/**
 * A geography type's name in plain English, like "US county" for usa-county.
 * Falls back to its database name in `types` for a type without a plain name.
 */
export default function geographyName(
    id: number | undefined,
    types: { id: number; name: string }[] = []
): string | undefined {
    if (id === undefined) return undefined
    return (
        (isGeographyType(id) ? PLAIN_NAMES[id] : undefined) ?? types.find((t) => t.id === id)?.name
    )
}
