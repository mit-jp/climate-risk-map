import { useSelector } from 'react-redux'
import { useParams } from 'react-router-dom'
import { GeoId, Region } from './appSlice'
import { displayName, GeoNames, useGeoNames } from './GeoNames'
import css from './MapTitle.module.css'
import { GeographyType, MapVisualization } from './MapVisualization'
import { RootState } from './store'
import TOUR_TARGET from './tour/tourTargets'
import { Button, Info, Tooltip } from './ui'

const getTitle = (selectedMaps: MapVisualization[]) => {
    if (selectedMaps.length > 1) {
        return 'Combined data'
    }
    if (selectedMaps.length === 0) {
        return ''
    }
    return selectedMaps[0].displayName
}

const getSubtitle = (
    countyId: GeoId | undefined,
    region: Region,
    counties: GeoNames | undefined
) => {
    if (countyId) {
        if (!counties) {
            return '' // names are still loading
        }
        return displayName(GeographyType.USACounty, counties.get(countyId)) ?? 'Unknown County'
    }
    return {
        USA: 'United States',
        World: 'World',
        EssexMassachusetts: 'Essex County, Massachusetts',
        WorldAdm1: 'World states and provinces',
    }[region]
}

type Props = {
    selectedMapVisualizations: MapVisualization[]
    isNormalized: boolean
    showStateLevelWarning: boolean
    statesWithMismatchedCounties: GeoId[]
}

const list = (names: string[]) =>
    names.length < 3
        ? names.join(' and ')
        : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`

function MapTitle({
    selectedMapVisualizations,
    isNormalized,
    showStateLevelWarning,
    statesWithMismatchedCounties,
}: Props) {
    const zoomTo = useSelector((state: RootState) => state.app.zoomTo)
    const countyId = useSelector((state: RootState) => state.app.county)
    const region = useSelector((state: RootState) => state.app.region)
    const { tabId } = useParams()
    const counties = useGeoNames(countyId ? GeographyType.USACounty : undefined)
    const subtitle = getSubtitle(countyId, region, counties)
    const states = useGeoNames(
        statesWithMismatchedCounties.length > 0 ? GeographyType.USAState : undefined
    )

    return (
        <>
            {/* the tooltip sits beside the heading, not inside it, so it
                does not inherit the heading's larger em font size */}
            <div id={css.mapTitle}>
                <h3>{getTitle(selectedMapVisualizations)}</h3>
                {isNormalized && (
                    <Tooltip tip="The normalized value is the percentile of the raw data. If you select multiple data, we take the mean of the ranked values.">
                        <Info className={css.infoIcon} />
                    </Tooltip>
                )}
            </div>
            {/* the subtitle names the selected place; with a county selected
                it doubles as the link to that county's report card */}
            {countyId ? (
                <div id={TOUR_TARGET.reportCard} className={css.subtitle}>
                    <Button
                        color="accent"
                        onClick={() => window.open(`/report-card/${tabId ?? '8'}/${countyId}`)}
                    >
                        View report card for {subtitle}
                    </Button>
                    <Tooltip tip="Shows detailed county information including national and state percentiles for all metrics. Higher percentiles indicate higher risk.">
                        <Info />
                    </Tooltip>
                </div>
            ) : (
                <p className={css.subtitle}>{subtitle}</p>
            )}
            {showStateLevelWarning && (
                <div className={`${css.warning} ${zoomTo ? css.zoomed : ''}`}>
                    <h3>Data Limitation Notice</h3>
                    <p>
                        This dataset contains state-level data. <br /> For accurate analysis, we
                        have disabled state analysis while state-level data is enabled.
                    </p>
                </div>
            )}
            {states && (
                <div className={css.warning}>
                    <h3>Some counties can&apos;t be combined</h3>
                    <p>
                        The counties of{' '}
                        {list(statesWithMismatchedCounties.map((id) => states.get(id)?.name ?? ''))}{' '}
                        changed, and this data is from before and after the change. <br />
                        The counties that changed are left blank.
                    </p>
                </div>
            )}
        </>
    )
}

export function EmptyMapTitle() {
    return <h1 id={css.noMetricTitle}>No metric selected</h1>
}
export default MapTitle
