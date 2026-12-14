import { HelpOutline } from '@mui/icons-material'
import {
    Button,
    Checkbox,
    FormControl,
    FormControlLabel,
    IconButton,
    InputLabel,
    MenuItem,
    Popover,
    Select,
    Switch,
    Tooltip,
    Typography,
} from '@mui/material'
import { csvFormat } from 'd3'
import { saveAs } from 'file-saver'
import { Map } from 'immutable'
import { Fragment, useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { useParams } from 'react-router-dom'
import { getLegendTitle } from './FullMap'
import { countyAndStateName, GeoNames, useGeoNames } from './GeoNames'
import css from './MapControls.module.css'
import { GeographyType, MapVisualization } from './MapVisualization'
import waterwayTypes, { WaterwayValue } from './WaterwayType'
import {
    GeoId,
    Overlay,
    OverlayName,
    REGION_FOR,
    TransmissionLineType,
    setDetailedView,
    setShowOverlay,
    setTransmissionLineType,
    setWaterwayValue,
    stateId,
} from './appSlice'
import { RootState } from './store'

const getFilename = (selectedMaps: MapVisualization[], isNormalized: boolean) => {
    const unitString = getLegendTitle(selectedMaps, isNormalized)
    if (unitString === 'Mean of selected data') {
        return unitString
    }
    return selectedMaps[0].displayName + unitString
}

const transmissionLinesTypes: TransmissionLineType[] = [
    'Level 2 (230kV-344kV)',
    'Level 3 (>= 345kV)',
    'Level 2 & 3 (>= 230kV)',
]

function OverlaySubControl({ name }: { name: OverlayName }) {
    const dispatch = useDispatch()
    const waterwayValue = useSelector((state: RootState) => state.app.waterwayValue)
    const transmissionLineType = useSelector((state: RootState) => state.app.transmissionLineType)
    if (name === 'Transmission lines') {
        return (
            <FormControl>
                <InputLabel shrink className={css.overlayOptionsLabel} id="transmission-lines-type">
                    Type
                </InputLabel>
                <Select
                    labelId="transmission-lines-type"
                    value={transmissionLineType}
                    className={css.overlayOptions}
                    onChange={(event) =>
                        dispatch(
                            setTransmissionLineType(event.target.value as TransmissionLineType)
                        )
                    }
                >
                    {transmissionLinesTypes.map((value) => (
                        <MenuItem key={value} value={value}>
                            {value}
                        </MenuItem>
                    ))}
                </Select>
            </FormControl>
        )
    }
    if (name === 'Marine highways') {
        return (
            <FormControl>
                <InputLabel shrink className={css.overlayOptionsLabel} id="waterway-type">
                    Tonnage
                </InputLabel>
                <Select
                    labelId="waterway-type"
                    value={waterwayValue}
                    className={css.overlayOptions}
                    onChange={(event) =>
                        dispatch(setWaterwayValue(event.target.value as WaterwayValue))
                    }
                >
                    {waterwayTypes.map(({ name, value }) => (
                        <MenuItem key={value} value={value}>
                            {name}
                        </MenuItem>
                    ))}
                </Select>
            </FormControl>
        )
    }
    return null
}

function OverlayCheckBoxes({ overlays }: { overlays: Record<OverlayName, Overlay> }) {
    const dispatch = useDispatch()

    return (
        <>
            {Object.entries(overlays).map(([overlayName, overlay]) => (
                <Fragment key={overlayName}>
                    <FormControlLabel
                        control={
                            <Checkbox
                                onChange={(_, value) =>
                                    dispatch(
                                        setShowOverlay({
                                            name: overlayName as OverlayName,
                                            shouldShow: value,
                                        })
                                    )
                                }
                                title={overlayName}
                                color="primary"
                            />
                        }
                        label={overlayName}
                    />
                    {overlay.shouldShow && <OverlaySubControl name={overlayName as OverlayName} />}
                </Fragment>
            ))}
        </>
    )
}

function triggerImageDownload(imgURL: string, maps: MapVisualization[], isNormalized: boolean) {
    const a = document.createElement('a')
    a.download = getFilename(maps, isNormalized)
    a.target = '_blank'
    a.href = imgURL

    a.click()
}

type Props = {
    data: Map<GeoId, number> | undefined
    isNormalized: boolean
    maps: MapVisualization[]
}

type CsvNames = {
    counties?: GeoNames
    states?: GeoNames
    nations?: GeoNames
    cities?: GeoNames
}

/** The map's data as CSV, sorted by id, with name columns that match its geography type. */
export const dataToCsv = (
    geographyType: GeographyType,
    data: Map<GeoId, number>,
    { counties, states, nations, cities }: CsvNames
): string => {
    const withNames = <T extends object>(names: (id: GeoId) => T, columns: (keyof T & string)[]) =>
        csvFormat(
            data
                .sortBy((_, id) => id)
                .map((value, id) => ({ id, ...names(id), value }))
                .valueSeq()
                .toArray(),
            ['id', ...columns, 'value']
        )
    switch (geographyType) {
        case GeographyType.USACounty:
            return withNames(
                (id) => ({ state: states?.get(stateId(id)), county: counties?.get(id) }),
                ['state', 'county']
            )
        case GeographyType.USAState:
            return withNames((id) => ({ state: states?.get(id) }), ['state'])
        case GeographyType.World:
            return withNames((id) => ({ nation: nations?.get(id) }), ['nation'])
        case GeographyType.USACity:
            return withNames((id) => ({ city: cities?.get(id) }), ['city'])
        default: {
            const unreachable: never = geographyType
            return unreachable
        }
    }
}

function MapControls({ data, isNormalized, maps }: Props) {
    const dispatch = useDispatch()
    const overlays = useSelector((state: RootState) => state.app.overlays)
    const detailedView = useSelector((state: RootState) => state.app.detailedView)

    const countyId = useSelector((state: RootState) => state.app.county)
    const geographyType = maps[0]?.geography_type
    const region = REGION_FOR[geographyType]
    const params = useParams()
    const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null)
    const { tabId } = params
    const showsCounties = geographyType === GeographyType.USACounty || countyId !== undefined
    const counties = useGeoNames(showsCounties ? GeographyType.USACounty : undefined)
    const states = useGeoNames(
        showsCounties || geographyType === GeographyType.USAState
            ? GeographyType.USAState
            : undefined
    )
    const nations = useGeoNames(
        geographyType === GeographyType.World ? GeographyType.World : undefined
    )
    const cities = useGeoNames(
        geographyType === GeographyType.USACity ? GeographyType.USACity : undefined
    )

    const downloadData = () => {
        const csv = data && dataToCsv(geographyType, data, { counties, states, nations, cities })
        if (csv) {
            const blob = new Blob([csv], { type: 'text/plain;charset=utf-8' })
            saveAs(blob, `${getFilename(maps, isNormalized)}.csv`)
        }
    }

    const downloadImageSVG = () => {
        const svg = document.getElementById('map-svg')
        if (svg?.outerHTML) {
            const blob = new Blob([svg.outerHTML], { type: 'text/plain' })
            saveAs(blob, `${getFilename(maps, isNormalized)}.svg`)
        }
    }

    const downloadImagePNG = () => {
        const svg = document.getElementById('map-svg')
        if (svg?.outerHTML) {
            const blob = new Blob([svg.outerHTML], { type: 'image/svg+xml;charset=utf-8' })
            const DOMURL = window.URL || window.webkitURL || window
            const url = DOMURL.createObjectURL(blob)

            const img = new Image()
            img.width = 3525
            img.height = 1830
            img.src = url

            // eslint-disable-next-line func-names
            img.onload = function () {
                const canvas = document.createElement('canvas')
                canvas.width = 3525
                canvas.height = 1830
                const ctx = canvas.getContext('2d')

                ctx?.drawImage(img, 0, 0, 3525, 1830)
                DOMURL.revokeObjectURL(url)

                const imgURL = canvas.toDataURL('image/png')

                triggerImageDownload(imgURL, maps, isNormalized)
            }
        }
    }

    return (
        <>
            <div id={css.countyControls}>
                {countyId && (
                    <div id="report-card-div">
                        <Button
                            id={css.reportCardButton}
                            variant="outlined"
                            onClick={() => window.open(`/report-card/${tabId ?? '8'}/${countyId}`)}
                        >
                            View report card for{' '}
                            {countyAndStateName(countyId, counties, states) ?? 'this county'}
                        </Button>
                        <IconButton
                            onClick={(event) => setAnchorEl(event.currentTarget)}
                            size="small"
                            id={css.reportCardTooltip}
                        >
                            <HelpOutline />
                        </IconButton>
                        <Popover
                            open={Boolean(anchorEl)}
                            anchorEl={anchorEl}
                            onClose={() => setAnchorEl(null)}
                            anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
                            transformOrigin={{ vertical: 'top', horizontal: 'center' }}
                        >
                            <Typography sx={{ p: 2, maxWidth: 300 }}>
                                Shows detailed county information including national and state
                                percentiles for all metrics. Higher percentiles indicate higher
                                risk.
                            </Typography>
                        </Popover>
                    </div>
                )}
            </div>
            <div id={css.mapControls}>
                <div className={css.overlays} id="map-overlays">
                    {region === 'USA' && <OverlayCheckBoxes overlays={overlays} />}
                    {isNormalized && data && (
                        <FormControlLabel
                            control={
                                <Switch
                                    checked={detailedView}
                                    onChange={(_, value) => dispatch(setDetailedView(value))}
                                    name="detailed-view"
                                    color="primary"
                                />
                            }
                            label="Detailed View"
                        />
                    )}
                </div>
                <div id="download-buttons">
                    {data && (
                        <Button variant="outlined" onClick={downloadData}>
                            Download Data
                        </Button>
                    )}
                    {data && (
                        <Button variant="outlined" onClick={downloadImageSVG}>
                            Download Image (SVG)
                        </Button>
                    )}
                    {data && (
                        <Tooltip title="Google Chrome is recommended to download PNG images" arrow>
                            <Button variant="outlined" onClick={downloadImagePNG}>
                                Download Image (PNG)
                            </Button>
                        </Tooltip>
                    )}
                </div>
            </div>
        </>
    )
}

export default MapControls
