import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import { Accordion, AccordionDetails, AccordionSummary } from '@mui/material'
import { useDispatch, useSelector } from 'react-redux'
import css from './DataSelector.module.css'
import DataSourceSelector from './DatasetSelector'
import { MapVisualization, MapVisualizationId, GeographyType } from './MapVisualization'
import YearSelector, { readable } from './YearSelector'
import { changeDataSource, changeDateRange, changeMapSelection, selectSelections } from './appSlice'
import { RootState } from './store'
import { useGetSubcategoriesQuery } from './MapApi'

function SingleDataSelector({ maps }: { maps: Record<MapVisualizationId, MapVisualization> }) {
    const selection = useSelector((state: RootState) =>
        selectSelections(state).length > 0 ? selectSelections(state)[0] : undefined
    )

    const dispatch = useDispatch()
    const { data: subcategories } = useGetSubcategoriesQuery(undefined)

    const isEmpty = (subcategoryId: number) =>
        Object.values(maps).filter((map) => map.subcategory === subcategoryId).length === 0

    // only show subcategory grouping when there is at least one map and all maps are GeographyType.World
    const shouldShowSubcategories =
        Object.values(maps).length > 0 &&
        Object.values(maps).every((m) => m.geography_type === GeographyType.World)

    const renderMapEntry = (map: MapVisualization) => {
        const selected = selection?.mapVisualization === map.id ? selection : undefined
        const years = (selected && map.date_ranges_by_source[selected.dataSource]) ?? []
        const dataSources = Object.values(map.sources)
        return (
            <div key={map.id}>
                <input
                    className={css.input}
                    id={map.id.toString()}
                    checked={selected !== undefined}
                    type="radio"
                    value={map.id}
                    onChange={() => dispatch(changeMapSelection(map))}
                    name="dataGroup"
                />
                <label className={css.label} htmlFor={map.id.toString()}>
                    <div className={css.name}>{map.displayName}</div>
                    {selected && years.length === 1 && (
                        <div className={css.year}>{readable(selected.dateRange)}</div>
                    )}
                </label>
                {selected && years.length > 1 && (
                    <YearSelector
                        id={map.id.toString()}
                        years={years}
                        selectedYear={selected.dateRange}
                        onChange={(dateRange) =>
                            dispatch(changeDateRange({ mapVisualization: map.id, dateRange }))
                        }
                    />
                )}
                {selected && dataSources.length > 1 && (
                    <DataSourceSelector
                        id={map.id.toString()}
                        dataSources={dataSources}
                        selectedDataSource={selected.dataSource}
                        onSelectionChange={(dataSource) =>
                            dispatch(
                                changeDataSource({
                                    mapVisualization: map.id,
                                    dataSource: dataSource.id,
                                })
                            )
                        }
                    />
                )}
            </div>
        )
    }

    const getDataList = (filterFn: (map: MapVisualization) => boolean) =>
        Object.values(maps)
            .sort((a, b) => a.order - b.order)
            .filter((map) => filterFn(map))
            .map((map) => renderMapEntry(map))

    return (
        <form id={css.dataSelector}>
            {shouldShowSubcategories &&
                subcategories &&
                subcategories
                    .filter((subcategory) => !isEmpty(subcategory.id))
                    .map((subcategory) => (
                        <Accordion key={subcategory.id} defaultExpanded={false}>
                            <AccordionSummary
                                aria-controls={`subcategory-${subcategory.id}-content`}
                                id={`subcategory-${subcategory.id}-header`}
                                expandIcon={<ExpandMoreIcon />}
                            >
                                <div className={css.subcategoryTitle}>{subcategory.name}</div>
                            </AccordionSummary>
                            <AccordionDetails style={{ padding: 0 }}>
                                {getDataList((map) => map.subcategory === subcategory.id)}
                            </AccordionDetails>
                        </Accordion>
                    ))}
            {getDataList((map) => map.subcategory == null)}
            {!shouldShowSubcategories && getDataList((map) => map.subcategory != null)}
        </form>
    )
}

export default SingleDataSelector
