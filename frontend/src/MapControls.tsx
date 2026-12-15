import { csvFormat } from 'd3'
import { saveAs } from 'file-saver'
import { Map } from 'immutable'
import { useDispatch, useSelector } from 'react-redux'
import { getLegendTitle } from './FullMap'
import { GeoNames, useGeoNames } from './GeoNames'
import css from './MapControls.module.css'
import { GeographyType, MapVisualization } from './MapVisualization'
import waterwayTypes, { WaterwayValue } from './WaterwayType'
import {
    GeoId,
    Overlay,
    OverlayName,
    REGION_FOR,
    TransmissionLineType,
    clickMap,
    setDetailedView,
    setShowOverlay,
    setTransmissionLineType,
    setWaterwayValue,
} from './appSlice'
import { RootState } from './store'
import TOUR_TARGET from './tour/tourTargets'
import { Button, Select } from './ui'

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
            <Select
                label="Type"
                value={transmissionLineType}
                className={css.overlayOptions}
                onChange={(event) =>
                    dispatch(setTransmissionLineType(event.target.value as TransmissionLineType))
                }
            >
                {transmissionLinesTypes.map((value) => (
                    <option key={value} value={value}>
                        {value}
                    </option>
                ))}
            </Select>
        )
    }
    if (name === 'Marine highways') {
        return (
            <Select
                label="Tonnage"
                value={waterwayValue}
                className={css.overlayOptions}
                onChange={(event) =>
                    dispatch(setWaterwayValue(event.target.value as WaterwayValue))
                }
            >
                {waterwayTypes.map(({ name, value }) => (
                    <option key={value} value={value}>
                        {name}
                    </option>
                ))}
            </Select>
        )
    }
    return null
}

function OverlayCheckBoxes({ overlays }: { overlays: Record<OverlayName, Overlay> }) {
    const dispatch = useDispatch()

    return (
        <>
            {Object.entries(overlays).map(([overlayName, overlay]) => (
                <div key={overlayName} className={css.overlay}>
                    <label>
                        <input
                            type="checkbox"
                            onChange={(event) =>
                                dispatch(
                                    setShowOverlay({
                                        name: overlayName as OverlayName,
                                        shouldShow: event.target.checked,
                                    })
                                )
                            }
                            title={overlayName}
                        />
                        {overlayName}
                    </label>
                    {overlay.shouldShow && <OverlaySubControl name={overlayName as OverlayName} />}
                </div>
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

/**
 * The CSV column that names each geography type, and its parent's column for types whose parent
 * is named too. Cities have a parent (their county), but the city map covers a single county.
 */
const NAME_COLUMNS: Record<GeographyType, { column: string; parentColumn?: string }> = {
    [GeographyType.USACounty]: { column: 'county', parentColumn: 'state' },
    [GeographyType.World]: { column: 'nation' },
    [GeographyType.USAState]: { column: 'state' },
    [GeographyType.USACity]: { column: 'city' },
    [GeographyType.WorldAdm1]: { column: 'region', parentColumn: 'country' },
}

/** The map's data as CSV, sorted by id, with columns naming each geography and its parent. */
export const dataToCsv = (
    geographyType: GeographyType,
    data: Map<GeoId, number>,
    names: GeoNames | undefined
): string => {
    const { column, parentColumn } = NAME_COLUMNS[geographyType]
    return csvFormat(
        data
            .sortBy((_, id) => id)
            .map((value, id): Record<string, string | number | undefined> => {
                const geoName = names?.get(id)
                return {
                    id,
                    ...(parentColumn && { [parentColumn]: geoName?.parentName }),
                    [column]: geoName?.name,
                    value,
                }
            })
            .valueSeq()
            .toArray(),
        ['id', ...(parentColumn ? [parentColumn, column] : [column]), 'value']
    )
}

function MapControls({ data, isNormalized, maps }: Props) {
    const dispatch = useDispatch()
    const overlays = useSelector((state: RootState) => state.app.overlays)
    const detailedView = useSelector((state: RootState) => state.app.detailedView)
    const activeOverlayCount = Object.values(overlays).filter(
        (overlay) => overlay.shouldShow
    ).length

    const zoomTo = useSelector((state: RootState) => state.app.zoomTo)
    const geographyType = maps[0]?.geography_type
    const region = REGION_FOR[geographyType]
    const names = useGeoNames(geographyType)

    const downloadData = () => {
        const csv = data && dataToCsv(geographyType, data, names)
        if (csv) {
            const blob = new Blob([csv], { type: 'text/plain;charset=utf-8' })
            saveAs(blob, `${getFilename(maps, isNormalized)}.csv`)
        }
    }

    const downloadImageSVG = () => {
        const svg = document.getElementById(TOUR_TARGET.map)
        if (svg?.outerHTML) {
            const blob = new Blob([svg.outerHTML], { type: 'text/plain' })
            saveAs(blob, `${getFilename(maps, isNormalized)}.svg`)
        }
    }

    const downloadImagePNG = () => {
        const svg = document.getElementById(TOUR_TARGET.map)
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
        <div id={css.mapControls}>
            {region === 'USA' && (
                <>
                    <Button
                        variant="outlined"
                        id={TOUR_TARGET.overlays}
                        popovertarget="map-layers-panel"
                    >
                        Map layers
                        {activeOverlayCount > 0 && ` · ${activeOverlayCount}`} ▾
                    </Button>
                    <div id="map-layers-panel" popover="auto">
                        <OverlayCheckBoxes overlays={overlays} />
                    </div>
                </>
            )}
            {isNormalized && data && (
                <label>
                    <input
                        type="checkbox"
                        className="ui-switch"
                        checked={detailedView}
                        onChange={(event) => dispatch(setDetailedView(event.target.checked))}
                        name="detailed-view"
                    />
                    Detailed View
                </label>
            )}
            {data && (
                <>
                    <Button
                        variant="outlined"
                        id={TOUR_TARGET.downloads}
                        popovertarget="download-panel"
                    >
                        Download ▾
                    </Button>
                    <div id="download-panel" popover="auto">
                        <Button
                            onClick={downloadData}
                            popovertarget="download-panel"
                            popovertargetaction="hide"
                        >
                            Data (CSV)
                        </Button>
                        <Button
                            onClick={downloadImageSVG}
                            popovertarget="download-panel"
                            popovertargetaction="hide"
                        >
                            Image (SVG)
                        </Button>
                        <Button
                            onClick={downloadImagePNG}
                            popovertarget="download-panel"
                            popovertargetaction="hide"
                        >
                            Image (PNG)
                        </Button>
                    </div>
                </>
            )}
            {zoomTo && (
                <Button variant="outlined" onClick={() => dispatch(clickMap(-1))}>
                    Zoom Out
                </Button>
            )}
        </div>
    )
}

export default MapControls
