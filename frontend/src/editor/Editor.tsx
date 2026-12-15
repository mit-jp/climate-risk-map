import { Button } from '@mui/material'
import { skipToken } from '@reduxjs/toolkit/dist/query'
import { json } from 'd3'
import { Interval } from 'luxon'
import { useEffect, useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { Link } from 'react-router-dom'
import dataSelectorCss from '../DataSelector.module.css'
import EmptyNavigation from '../EmptyNavigation'
import {
    Tab,
    useCreateMapVisualizationMutation,
    useDeleteTabMutation,
    useGetMapVisualizationQuery,
    useGetMapVisualizationsQuery,
    useGetTabsQuery,
} from '../MapApi'
import { MapVisualization, getDefaultDateRange, getDefaultSource } from '../MapVisualization'
import SelectorList, { EmptySelectorList } from '../SelectorList'
import { TopoJson } from '../TopoJson'
import YearSelector, { readable } from '../YearSelector'
import { REGION_FOR } from '../appSlice'
import { RootState } from '../store'
import editorCss from './Editor.module.css'
import EditorMap from './EditorMap'
import EditorNavigation from './EditorNavigation'
import MapOptions, { EmptyMapOptions } from './MapOptions'
import {
    clickMapVisualization,
    selectSelectedTabAndMapVisualization,
    setMap,
    setTab,
} from './editorSlice'

export const isDrafts = (tab: Tab | undefined) => tab?.id === -1

// comment
function Editor() {
    const dispatch = useDispatch()
    const { data: allMapVisualizations } = useGetMapVisualizationsQuery({ includeDrafts: true })
    const { data: tabs } = useGetTabsQuery(true)
    const [createMap] = useCreateMapVisualizationMutation()
    const [deleteTab] = useDeleteTabMutation()

    const { selectedTab: tab, selectedMapVisualizationId: maybeMapId } = useSelector(
        selectSelectedTabAndMapVisualization
    )
    const maps =
        allMapVisualizations && tab !== undefined
            ? Object.values(allMapVisualizations[tab.id] ?? []).sort((a, b) => a.order - b.order)
            : undefined
    const mapId = maps?.find((m) => m.id === maybeMapId) ? maybeMapId : undefined
    const { data: selectedMapVisualization, isUninitialized } = useGetMapVisualizationQuery(
        mapId ?? skipToken
    )
    const map = useSelector((state: RootState) => state.editor.map)
    const selection = isUninitialized ? undefined : selectedMapVisualization

    // Choosing a year only previews that year's data; it doesn't change the map's default year.
    const [chosenYear, setChosenYear] = useState<{ mapId: number; year: Interval }>()
    const years = selection
        ? selection.date_ranges_by_source[getDefaultSource(selection)] ?? []
        : []
    const chosen = chosenYear?.mapId === selection?.id ? chosenYear?.year : undefined
    const year =
        chosen && years.some((y) => y.equals(chosen))
            ? chosen
            : selection && getDefaultDateRange(selection)

    // Show the year the same way the public map's list does: beside the name when there's
    // only one, and as a picker below the name when there are several.
    const label = (item: MapVisualization) =>
        item.id === selection?.id && year && years.length === 1 ? (
            <>
                <span>{item.displayName}</span>
                <span className={dataSelectorCss.year}>{readable(year)}</span>
            </>
        ) : (
            item.displayName
        )

    useEffect(() => {
        const region =
            selectedMapVisualization?.geography_type !== undefined
                ? REGION_FOR[selectedMapVisualization?.geography_type]
                : 'World'
        const file = {
            USA: '/usa.json',
            World: '/world.json',
            EssexMassachusetts: '/essex-ma-towns.json',
            WorldAdm1: '/adm1-topo.json',
        }[region]
        json<TopoJson>(file).then((topoJson) => {
            if (topoJson) {
                dispatch(setMap({ topoJson, region }))
            }
        })
    }, [dispatch, selectedMapVisualization])

    const isNormalized = tab?.normalized ?? false

    return (
        <>
            {tabs ? (
                <EditorNavigation
                    tabs={tabs}
                    selectedTabId={tab?.id}
                    onTabClick={(tab) => dispatch(setTab(tab))}
                    root="/editor/"
                />
            ) : (
                <EmptyNavigation />
            )}
            <div id={editorCss.editor}>
                <div id={editorCss.mapVisualizationList}>
                    {maps && maps.length > 0 ? (
                        <SelectorList
                            items={maps}
                            selectedId={mapId}
                            onClick={(clickedMap) => dispatch(clickMapVisualization(clickedMap))}
                            id={(map) => map.id}
                            label={label}
                            selectedDetail={
                                selection &&
                                year &&
                                years.length > 1 && (
                                    <YearSelector
                                        id={selection.id.toString()}
                                        years={years}
                                        selectedYear={year}
                                        onChange={(newYear) =>
                                            setChosenYear({ mapId: selection.id, year: newYear })
                                        }
                                    />
                                )
                            }
                        />
                    ) : (
                        <EmptySelectorList />
                    )}

                    {!isDrafts(tab) && maps && maps.length === 0 && tab && (
                        <div className={editorCss.actions}>
                            <Link to="/editor/-1" className={editorCss.publishLink}>
                                Publish a draft
                            </Link>

                            <button
                                type="button"
                                className={editorCss.deleteTab}
                                onClick={() => deleteTab(tab.id)}
                            >
                                delete this tab
                            </button>
                        </div>
                    )}
                    {isDrafts(tab) && (
                        <Button
                            id={editorCss.createMap}
                            onClick={() => createMap(undefined)}
                            variant="contained"
                        >
                            Create new map
                        </Button>
                    )}
                </div>
                {map && tab && tabs && (
                    <EditorMap
                        map={map}
                        selection={selection}
                        year={year}
                        detailedView
                        isNormalized={isNormalized}
                        tab={tab}
                        tabs={tabs.filter((tab) => !isDrafts(tab))}
                    />
                )}
                {!isUninitialized && selectedMapVisualization && !isNormalized ? (
                    <MapOptions mapVisualization={selectedMapVisualization} />
                ) : (
                    <EmptyMapOptions />
                )}
            </div>
        </>
    )
}

export default Editor
