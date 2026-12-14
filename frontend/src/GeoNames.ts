import { skipToken } from '@reduxjs/toolkit/query'
import { Map } from 'immutable'
import { GeoId } from './appSlice'
import { useGetGeoNamesQuery } from './MapApi'
import { GeographyType } from './MapVisualization'

/** A geography's name and the name of its parent geography (a county's state), if any. */
export type GeoName = { name: string; parentName?: string }
export type GeoNames = Map<GeoId, GeoName>

/**
 * What each geography type is called in CSV columns, and its parent, for types that are
 * shown with their parent's name ("Essex, Massachusetts"). Cities have a parent (their
 * county), but the city map covers a single county, so it isn't shown.
 */
const NAMING: Record<GeographyType, { column: string; parentColumn?: string }> = {
    [GeographyType.USACounty]: { column: 'county', parentColumn: 'state' },
    [GeographyType.World]: { column: 'nation' },
    [GeographyType.USAState]: { column: 'state' },
    [GeographyType.USACity]: { column: 'city' },
}

/**
 * The names of every geography of one type, keyed by GeoId, as stored in the database.
 * Undefined while loading, or when geographyType is undefined.
 */
export const useGeoNames = (geographyType: GeographyType | undefined): GeoNames | undefined =>
    useGetGeoNamesQuery(geographyType ?? skipToken).data

/** The name to show for a geography: "Essex, Massachusetts" for a county, "Brazil" for a nation. */
export const displayName = (
    geographyType: GeographyType,
    geoName: GeoName | undefined
): string | undefined => {
    if (!geoName) {
        return undefined
    }
    const { parentColumn } = NAMING[geographyType]
    return parentColumn && geoName.parentName
        ? `${geoName.name}, ${geoName.parentName}`
        : geoName.name
}

/** The CSV columns that name a geography, parent first: ["state", "county"] for counties. */
export const nameColumns = (geographyType: GeographyType): string[] => {
    const { column, parentColumn } = NAMING[geographyType]
    return parentColumn ? [parentColumn, column] : [column]
}

/** The values for nameColumns(geographyType). */
export const nameValues = (
    geographyType: GeographyType,
    geoName: GeoName | undefined
): Record<string, string | undefined> => {
    const { column, parentColumn } = NAMING[geographyType]
    return {
        ...(parentColumn && { [parentColumn]: geoName?.parentName }),
        [column]: geoName?.name,
    }
}
