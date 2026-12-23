import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import {
    Accordion,
    AccordionDetails,
    AccordionSummary,
    Checkbox,
    FormControlLabel,
} from '@mui/material'
import Slider from '@mui/material/Slider'
import { Map } from 'immutable'
import { ChangeEvent } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { MapSelection } from './DataSelector'
import css from './DataSelector.module.css'
import { useGetSubcategoriesQuery } from './MapApi'
import {
    MapVisualization,
    MapVisualizationId,
    getDefaultDateRange,
    getDefaultSource,
} from './MapVisualization'
import { changeWeight, selectSelectedTab, selectSelections, setMapSelections } from './appSlice'
import { RootState, store } from './store'
import { readable } from './YearSelector'

const multipleChecked = (selections: MapSelection[]) => {
    return selections.length > 1
}

const marks = [
    { value: 0.1, label: 'min' },
    { value: 1, label: 'max' },
]

const checkBox = (
    map: MapVisualization,
    shouldBeChecked: (mapId: MapVisualizationId) => boolean,
    onSelectionToggled: (event: ChangeEvent<HTMLInputElement>) => void,
    selections: MapSelection[],
    dataWeights: Record<MapVisualizationId, number>,
    dispatch: typeof store.dispatch
) => {
    const selection = selections.find((s) => s.mapVisualization === map.id)

    return (
        <div
            key={map.id}
            className={shouldBeChecked(map.id) ? `${css.selectedGroup} ${css.padded}` : css.padded}
        >
            <FormControlLabel
                id={map.id.toString()}
                control={
                    <Checkbox
                        checked={shouldBeChecked(map.id)}
                        value={map.id}
                        onChange={onSelectionToggled}
                        name="mapId"
                        color="primary"
                    />
                }
                label={
                    <div className={css.labelMulti}>
                        {map.displayName}
                        {selection && (
                            <div className={css.year}>{readable(selection.dateRange)}</div>
                        )}
                    </div>
                }
                sx={{
                    width: '100%',
                    '& .MuiFormControlLabel-label': {
                        width: '100%',
                    },
                }}
            />
            {shouldBeChecked(map.id) && multipleChecked(selections) && (
                <div className={css.weight}>
                    <div className={css.weightLabel}>Weight</div>
                    <Slider
                        size="small"
                        className={css.weightSlider}
                        min={0.1}
                        max={1}
                        step={0.1}
                        marks={marks}
                        valueLabelDisplay="auto"
                        onChange={(_, weight) =>
                            dispatch(
                                changeWeight({
                                    mapVisualizationId: map.id,
                                    weight: weight as number,
                                })
                            )
                        }
                        value={dataWeights[map.id] ?? 1}
                    />
                </div>
            )}
        </div>
    )
}

function MultiDataSelector({ maps }: { maps: Record<MapVisualizationId, MapVisualization> }) {
    const dispatch = useDispatch()
    const dataWeights = useSelector((state: RootState) => state.app.dataWeights)
    const selections = useSelector(selectSelections)
    const tab = useSelector(selectSelectedTab)
    const { data: subcategories } = useGetSubcategoriesQuery(tab?.id)
    const selectionMap = Map(selections.map((selection) => [selection.mapVisualization, selection]))

    const onSelectionToggled = (event: ChangeEvent<HTMLInputElement>) => {
        const map = maps[parseInt(event.target.value, 10)]
        const { checked } = event.target
        let changedSelections
        if (checked) {
            changedSelections = selectionMap.set(map.id, {
                mapVisualization: map.id,
                dataSource: getDefaultSource(map),
                dateRange: getDefaultDateRange(map),
            })
        } else {
            changedSelections = selectionMap.delete(map.id)
        }
        dispatch(setMapSelections(Array.from(changedSelections.values())))
    }

    const shouldBeChecked = (mapId: MapVisualizationId) => {
        return selectionMap.has(mapId)
    }

    const mapsIn = (subcategoryId: number) =>
        Object.values(maps)
            .filter((map) => map.subcategory === subcategoryId)
            .sort((a, b) => a.order - b.order)
            .map((map) =>
                checkBox(
                    map,
                    shouldBeChecked,
                    onSelectionToggled,
                    selections,
                    dataWeights,
                    dispatch
                )
            )

    const isEmpty = (subcategoryId: number) =>
        Object.values(maps).filter((map) => map.subcategory === subcategoryId).length === 0

    return (
        <form id={css.dataSelector}>
            {subcategories
                ?.filter((subcategory) => !isEmpty(subcategory.id))
                .map((subcategory) =>
                    subcategory.name === null ? (
                        <div key={subcategory.id}>{mapsIn(subcategory.id)}</div>
                    ) : (
                        <Accordion key={subcategory.id} defaultExpanded={false}>
                            <AccordionSummary
                                aria-controls={`subcategory-${subcategory.id}-content`}
                                id={`subcategory-${subcategory.id}-header`}
                                expandIcon={<ExpandMoreIcon />}
                            >
                                <div className={css.subcategoryTitle}>{subcategory.name}</div>
                            </AccordionSummary>
                            <AccordionDetails style={{ padding: 0 }}>
                                {mapsIn(subcategory.id)}
                            </AccordionDetails>
                        </Accordion>
                    )
                )}
        </form>
    )
}

export default MultiDataSelector
