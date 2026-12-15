import { Map } from 'immutable'
import { useEffect, useReducer } from 'react'
import { GeoId } from './appSlice'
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

type GeoNameResponse = { id: GeoId; name: string; parent_name: string | null }

/**
 * Names don't change while the page is open, so each geography type's names are fetched once,
 * the first time they're needed, and kept until the page closes. Everyone who asks for a type
 * shares its one request.
 */
const requests: Partial<Record<GeographyType, Promise<GeoNames>>> = {}
const loaded: Partial<Record<GeographyType, GeoNames>> = {}

/** The names of every geography of one type, fetched once and then kept for the page's life. */
export const loadGeoNames = (geographyType: GeographyType): Promise<GeoNames> => {
    let request = requests[geographyType]
    if (!request) {
        request = fetch(`/api/geo-id?geography_type=${geographyType}`)
            .then((response) => {
                if (!response.ok) {
                    throw new Error(
                        `Couldn't load names: ${response.status} ${response.statusText}`
                    )
                }
                return response.json() as Promise<GeoNameResponse[]>
            })
            .then((names) => {
                const geoNames: GeoNames = Map(
                    names.map(({ id, name, parent_name: parentName }) => [
                        id,
                        parentName === null ? { name } : { name, parentName },
                    ])
                )
                loaded[geographyType] = geoNames
                return geoNames
            })
        // a failed request isn't kept, so the next use asks again
        request.catch(() => delete requests[geographyType])
        requests[geographyType] = request
    }
    return request
}

/** Forgets every type's names, so tests start from nothing. */
export const forgetGeoNames = () => {
    Object.keys(requests).forEach((type) => delete requests[Number(type) as GeographyType])
    Object.keys(loaded).forEach((type) => delete loaded[Number(type) as GeographyType])
}

/**
 * The names of every geography of one type, keyed by GeoId, as stored in the database.
 * Undefined while loading, if loading failed, or when geographyType is undefined.
 */
export const useGeoNames = (geographyType: GeographyType | undefined): GeoNames | undefined => {
    const [, namesArrived] = useReducer((count: number) => count + 1, 0)
    useEffect(() => {
        if (geographyType === undefined || loaded[geographyType]) {
            return undefined
        }
        let mounted = true
        loadGeoNames(geographyType).then(
            () => mounted && namesArrived(),
            () => undefined // shown as missing names; the next use tries again
        )
        return () => {
            mounted = false
        }
    }, [geographyType])
    return geographyType === undefined ? undefined : loaded[geographyType]
}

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
