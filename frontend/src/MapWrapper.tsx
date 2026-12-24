import { skipToken } from '@reduxjs/toolkit/dist/query'
import { Fragment, useMemo, useRef } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import Color from './Color'
import DataDescription from './DataDescription'
import DataProcessor, { getDomain } from './DataProcessor'
import DataSourceDescription from './DataSourceDescription'
import EmptyMap from './EmptyMap'
import { getLegendFormatter, getUnitString } from './Formatter'
import FullMap from './FullMap'
import { useGeoNames } from './GeoNames'
import Legend from './Legend'
import { DataQueryParams, useGetDataQuery } from './MapApi'
import MapControls from './MapControls'
import MapTitle, { EmptyMapTitle } from './MapTitle'
import MapTooltip from './MapTooltip'
import { GeographyType, MapType, MapVisualization, MapVisualizationId } from './MapVisualization'
import css from './MapWrapper.module.css'
import Overlays from './Overlays'
import ProbabilityDensity from './ProbabilityDensity'
import { mismatchedCounties } from './USACounties'
import { clickMap, selectMapTransform, selectSelections, stateId } from './appSlice'
import { RootState } from './store'

export const ZOOM_TRANSITION = { transition: 'all 0.5s cubic-bezier(0.4, 0, 0.2, 1)' }

export const getLegendTitle = (selectedMaps: MapVisualization[], isNormalized: boolean) => {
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

function getPdfDomain(selectedMaps: MapVisualization[]) {
    const firstSelection = selectedMaps[0]
    if (firstSelection === undefined) {
        return undefined
    }

    return firstSelection.pdf_domain
}

function shouldShowPdf(selectedMaps: MapVisualization[], isNormalized: boolean) {
    const firstSelection = selectedMaps[0]
    if (selectedMaps[0] !== undefined && selectedMaps[0].show_pdf === false) {
        return false
    }
    if (isNormalized) {
        return selectedMaps.length > 1
    }
    return firstSelection !== undefined && firstSelection.map_type === MapType.Choropleth
}

function MapWrapper({
    allMapVisualizations,
    isNormalized,
}: {
    allMapVisualizations: Record<MapVisualizationId, MapVisualization>
    isNormalized: boolean
}) {
    const dispatch = useDispatch()
    const map = useSelector((state: RootState) => state.app.map)
    const detailedView = useSelector((state: RootState) => state.app.detailedView)
    const zoomTo = useSelector((rootState: RootState) => rootState.app.zoomTo)
    const dataWeights = useSelector((rootState: RootState) => rootState.app.dataWeights)
    const transform = useSelector(selectMapTransform)
    const selections = useSelector(selectSelections)
    const region = useSelector((rootState: RootState) => rootState.app.region)
    const tab = useSelector((state: RootState) => state.app.tab?.name ?? '')
    const maps = useMemo(() => {
        return selections
            .map((selection) => selection.mapVisualization)
            .map((id) => allMapVisualizations[id])
            .filter((mapVisualization) => mapVisualization !== undefined)
    }, [allMapVisualizations, selections])
    const queryParams: DataQueryParams[] | undefined =
        Object.entries(selections).length > 0
            ? selections.map((selection) => ({
                  mapVisualization: selection.mapVisualization,
                  source: selection.dataSource,
                  startDate: selection.dateRange.start.toISODate(),
                  endDate: selection.dateRange.end.toISODate(),
              }))
            : undefined
    const { data } = useGetDataQuery(queryParams ?? skipToken)
    const mapRef = useRef<SVGGElement>(null)
    const isStateLevelOnlyData = useMemo(() => {
        if (data && maps.length > 0 && tab === 'combinatory metrics') {
            const noStateLevelMaps = maps.every((map) => {
                const mapList = data.get(map.id)

                const countryMap = new Map()
                const valueSet = new Set()

                mapList?.forEach(([geoId, value]) => {
                    const stateId = Math.floor(geoId / 1000)
                    valueSet.add(value)
                    if (!countryMap.get(stateId)) {
                        countryMap.set(stateId, [])
                    }
                    countryMap.get(stateId).push(value)
                })

                const allValuesSame = Array.from(countryMap.values()).every((state) => {
                    return state.every((val: number) => val === state[0])
                })

                // to prevent the warning from flashing when loading a new map
                if (valueSet.size === 0) {
                    return true
                }

                return !allValuesSame
            })
            return !noStateLevelMaps
        }
        return false
    }, [data, maps, tab])
    // Counties that changed between Census vintages can't be combined if the selected data has
    // different versions of them, so they're left out.
    const mismatched = useMemo(
        () =>
            data && map?.region === 'USA'
                ? mismatchedCounties(
                      map.topoJson,
                      maps.map(({ id }) => data.get(id) ?? [])
                  )
                : undefined,
        [data, map, maps]
    )
    const states = useGeoNames(mismatched?.size ? GeographyType.USAState : undefined)
    const processedData = useMemo(() => {
        const isInZoom = (geoId: number) =>
            !(zoomTo && region === 'USA' && !isStateLevelOnlyData) || stateId(geoId) === zoomTo
        return data
            ? DataProcessor({
                  data,
                  params: maps.map((map) => ({
                      mapId: map.id,
                      weight: dataWeights[map.id],
                      invertNormalized: map.invert_normalized,
                  })),
                  normalize: isNormalized,
                  filter: (geoId) => isInZoom(geoId) && !mismatched?.has(geoId),
              })
            : undefined
    }, [data, maps, dataWeights, zoomTo, isNormalized, region, isStateLevelOnlyData, mismatched])
    const getLegendTicks = (selectedMaps: MapVisualization[], isNormalized: boolean) =>
        isNormalized ? undefined : selectedMaps[0].legend_ticks

    if (map === undefined) {
        return <p>Loading</p>
    }

    // rectangle ("rect") below is made so that the user can zoom out by clicking on the map background
    // set to be transparent
    return (
        <>
            <div className={css.map}>
                {maps.length > 0 ? (
                    <MapTitle selectedMapVisualizations={maps} isNormalized={isNormalized} />
                ) : (
                    <EmptyMapTitle />
                )}
                <svg
                    id="map-svg"
                    version="1.1"
                    baseProfile="full"
                    xmlns="http://www.w3.org/2000/svg"
                    xmlnsXlink="http://www.w3.org/1999/xlink"
                    viewBox="0, 0, 1175, 610"
                >
                    <rect
                        x="0"
                        y="0"
                        width="1175"
                        height="610"
                        fill="white"
                        onClick={() => dispatch(clickMap(Number(-1)))}
                        style={{ opacity: 0 }}
                    />
                    {processedData ? (
                        <FullMap
                            ref={mapRef}
                            map={map}
                            selectedMapVisualizations={maps}
                            data={processedData}
                            detailedView={detailedView}
                            isNormalized={isNormalized}
                            transform={transform}
                            zoomable={!isStateLevelOnlyData}
                        />
                    ) : (
                        <EmptyMap map={map} transform={transform} />
                    )}
                    <Overlays />
                    {processedData &&
                        (() => {
                            // JavaScript goes here
                            const legendTitle = getLegendTitle(maps, isNormalized)
                            const legendFormatter = getLegendFormatter(maps, isNormalized)
                            const domain = getDomain(processedData)
                            const colorScheme = Color(isNormalized, detailedView, maps[0], domain)
                            const getArrayOfData = () =>
                                Array.from(processedData.valueSeq()).filter(
                                    (value) => value !== undefined
                                ) as number[]
                            const legendTicks = getLegendTicks(maps, isNormalized)
                            return (
                                <>
                                    <Legend
                                        title={legendTitle}
                                        colorScheme={colorScheme}
                                        tickFormat={legendFormatter}
                                        ticks={legendTicks}
                                        showHighLowLabels={isNormalized}
                                        x={
                                            {
                                                World: 0,
                                                USA: 875,
                                                EssexMassachusetts: 0,
                                                WorldAdm1: 0,
                                            }[map.region]
                                        }
                                        y={
                                            {
                                                World: 502,
                                                USA: 500,
                                                EssexMassachusetts: 502,
                                                WorldAdm1: 502,
                                            }[map.region]
                                        }
                                        width={290}
                                        height={60}
                                    />
                                    {shouldShowPdf(maps, isNormalized) && (
                                        <ProbabilityDensity
                                            data={getArrayOfData()}
                                            map={maps[0]}
                                            xRange={getPdfDomain(maps)}
                                            formatter={legendFormatter}
                                            continuous={detailedView}
                                            shouldNormalize={isNormalized}
                                            width={290}
                                            height={200}
                                        />
                                    )}
                                </>
                            )
                        })()}
                </svg>
                {isStateLevelOnlyData && (
                    <p className={css.note}>
                        You can&apos;t zoom into a state while state-level data is selected.
                    </p>
                )}
                {states && (
                    <p className={css.note}>
                        The counties of{' '}
                        {new Intl.ListFormat('en').format(
                            new Set(
                                [...(mismatched ?? [])].map(
                                    (county) => states.get(stateId(county))?.name ?? ''
                                )
                            )
                        )}{' '}
                        changed, and this data is from before and after the change. The counties
                        that changed are left blank.
                    </p>
                )}
                {map && (
                    <MapControls data={processedData} isNormalized={isNormalized} maps={maps} />
                )}
                <div className={css.dataDescriptions} id="data-desc">
                    {maps.map((map) => {
                        const selection = selections.find(
                            (selection) => selection.mapVisualization === map.id
                        )
                        const dataSource = selection && map.sources[selection.dataSource]
                        return (
                            <Fragment key={map.id}>
                                <DataDescription
                                    name={map.displayName}
                                    description={map.description}
                                />
                                {/* an empty cell keeps the next map's dropdowns in their grid columns */}
                                {dataSource ? (
                                    <DataSourceDescription dataSource={dataSource} />
                                ) : (
                                    <div />
                                )}
                            </Fragment>
                        )
                    })}
                </div>
            </div>
            <MapTooltip
                data={processedData}
                mapRef={mapRef}
                selectedMap={maps[0]}
                isNormalized={isNormalized}
            />
        </>
    )
}

export default MapWrapper
