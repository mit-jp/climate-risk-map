import { Info } from '@mui/icons-material'
import { styled, Tooltip, tooltipClasses, TooltipProps } from '@mui/material'
import { useDispatch, useSelector } from 'react-redux'
import { clickMap, GeoId, Region, stateId } from './appSlice'
import { GeoNames, useGeoNames } from './GeoNames'
import css from './MapTitle.module.css'
import { GeographyType, MapVisualization } from './MapVisualization'
import { RootState } from './store'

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
    counties: GeoNames | undefined,
    states: GeoNames | undefined
) => {
    if (countyId) {
        if (!counties || !states) {
            return '' // names are still loading
        }
        const countyName = counties.get(countyId) ?? 'Unknown County'
        const stateName = states.get(stateId(countyId)) ?? 'Unknown State'
        return `${countyName}, ${stateName}`
    }
    return {
        USA: 'United States',
        World: 'World',
        EssexMassachusetts: 'Essex County, Massachusetts',
    }[region]
}

type Props = {
    selectedMapVisualizations: MapVisualization[]
    isNormalized: boolean
    showStateLevelWarning: boolean
}

const BigTooltip = styled(({ className, ...props }: TooltipProps) => (
    <Tooltip {...props} arrow placement="top" classes={{ popper: className }} />
))(({ theme }) => ({
    [`& .${tooltipClasses.arrow}`]: {
        color: theme.palette.common.black,
    },
    [`& .${tooltipClasses.tooltip}`]: {
        backgroundColor: theme.palette.common.black,
        fontSize: theme.typography.fontSize,
    },
}))

function MapTitle({ selectedMapVisualizations, isNormalized, showStateLevelWarning }: Props) {
    const zoomTo = useSelector((state: RootState) => state.app.zoomTo)
    const dispatch = useDispatch()
    const countyId = useSelector((state: RootState) => state.app.county)
    const region = useSelector((state: RootState) => state.app.region)
    const counties = useGeoNames(countyId ? GeographyType.USACounty : undefined)
    const states = useGeoNames(countyId ? GeographyType.USAState : undefined)

    return (
        <div className={css.mapTitleContainer}>
            {zoomTo && (
                // creates a button that zooms back out if zoomed into a state or country
                <button
                    type="button"
                    className={css.zoomOutButton}
                    onClick={() => dispatch(clickMap(-1))}
                >
                    Zoom Out
                </button>
            )}
            <h3 id={css.mapTitle}>
                {getTitle(selectedMapVisualizations)}
                {isNormalized && (
                    <BigTooltip
                        title="The normalized value is the percentile
                of the raw data. If you select multiple data,
                we take the mean of the ranked values."
                    >
                        <Info
                            sx={{
                                verticalAlign: 'middle',
                                marginLeft: '8px',
                                marginBottom: '3px',
                            }}
                        />
                    </BigTooltip>
                )}
            </h3>
            <p id={css.mapSubtitle}>{getSubtitle(countyId, region, counties, states)}</p>
            {showStateLevelWarning && (
                <div id={css.stateDataWarning} className={zoomTo ? css.zoomed : ''}>
                    {' '}
                    <h3 id={css.stateDataWarningTitle}>⚠️ Data Limitation Notice</h3>
                    <p id={css.stateDataWarningParagraph}>
                        This dataset contains state-level data. <br /> For accurate analysis, we
                        have disabled state analysis while state-level data is enabled.
                    </p>
                </div>
            )}
        </div>
    )
}

export function EmptyMapTitle() {
    const dispatch = useDispatch()
    const zoomTo = useSelector((state: RootState) => state.app.zoomTo)
    return (
        <div className={css.mapTitleContainer}>
            {zoomTo && (
                <button
                    type="button"
                    className={css.zoomOutButton}
                    onClick={() => dispatch(clickMap(-1))}
                >
                    Zoom Out
                </button>
            )}
            <h1 id={css.noMetricTitle}>No metric selected</h1>
        </div>
    )
}
export default MapTitle
