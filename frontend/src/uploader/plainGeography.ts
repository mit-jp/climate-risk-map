import { GeographyType, isGeographyType } from '../MapVisualization'

const PLAIN_GEOGRAPHY: Record<GeographyType, string> = {
    [GeographyType.USACounty]: 'US county',
    [GeographyType.World]: 'country',
    [GeographyType.USAState]: 'US state',
    [GeographyType.USACity]: 'Massachusetts city or town',
    [GeographyType.WorldAdm1]: 'state or province of any country',
}

/** What a geography type's data is by, in plain English, like "US county" for usa-county */
export default function plainGeography(id: number | undefined): string | undefined {
    return id !== undefined && isGeographyType(id) ? PLAIN_GEOGRAPHY[id] : undefined
}
