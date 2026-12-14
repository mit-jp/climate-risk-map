import { skipToken } from '@reduxjs/toolkit/query'
import { Map } from 'immutable'
import { GeoId, stateId } from './appSlice'
import { useGetGeoNamesQuery } from './MapApi'
import { GeographyType } from './MapVisualization'

export type GeoNames = Map<GeoId, string>

/**
 * The name of every geography of one type (county, nation, state, city), keyed by GeoId,
 * as stored in the database. Undefined while loading, or when geographyType is undefined.
 */
export const useGeoNames = (geographyType: GeographyType | undefined): GeoNames | undefined =>
    useGetGeoNamesQuery(geographyType ?? skipToken).data

/** "County, State" for a county GeoId, or undefined if either name is unknown. */
export const countyAndStateName = (
    countyId: GeoId,
    counties: GeoNames | undefined,
    states: GeoNames | undefined
): string | undefined => {
    const county = counties?.get(countyId)
    const state = states?.get(stateId(countyId))
    return county && state ? `${county}, ${state}` : undefined
}
