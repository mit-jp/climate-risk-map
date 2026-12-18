import { Button } from '@mui/material'
import { skipToken } from '@reduxjs/toolkit/dist/query'
import classNames from 'classnames'
import { json } from 'd3'
import { Interval } from 'luxon'
import { useEffect, useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { Link, useNavigate } from 'react-router-dom'
import dataSelectorCss from '../DataSelector.module.css'
import EmptyNavigation from '../EmptyNavigation'
import {
    Tab,
    useCreateMapVisualizationMutation,
    useDeleteSubcategoryMutation,
    useDeleteTabMutation,
    useGetMapVisualizationQuery,
    useGetMapVisualizationsQuery,
    useGetTabsQuery,
} from '../MapApi'
import { MapVisualizationId, getDefaultDateRange, getDefaultSource } from '../MapVisualization'
import { TopoJson } from '../TopoJson'
import YearSelector, { readable } from '../YearSelector'
import { REGION_FOR } from '../appSlice'
import { RootState } from '../store'
import editorCss from './Editor.module.css'
import EditorMap from './EditorMap'
import EditorNavigation from './EditorNavigation'
import MapList from './MapList'
import MapOptions, { EmptyMapOptions } from './MapOptions'
import organizerCss from './Organizer.module.css'
import {
    clickMapVisualization,
    selectSelectedTabAndMapVisualization,
    setMap,
    setTab,
} from './editorSlice'
import useOrganizer, { Organizer } from './useOrganizer'

export const isDrafts = (tab: Tab | undefined) => tab?.id === -1

function Status({ organizer }: { organizer: Organizer }) {
    const { status, hint, picked } = organizer
    const quiet = hint === undefined
    return (
        <>
            <div className={organizerCss.status}>
                {picked.length > 1 && (
                    <span className={organizerCss.muted}>
                        {picked.length} maps selected. Drag any one of them to move them all.
                    </span>
                )}
                <div role="status" className={organizerCss.statusRight}>
                    {hint !== undefined && (
                        <span
                            className={classNames(organizerCss.hint, {
                                [organizerCss.refused]: organizer.refused,
                            })}
                        >
                            {hint}
                        </span>
                    )}
                    {quiet && status.state === 'idle' && (
                        <span className={organizerCss.muted}>
                            Drag a tab, a heading or a map to move it. Every drop saves.
                        </span>
                    )}
                    {quiet && status.state === 'saving' && (
                        <>
                            <span className={organizerCss.spinner} />
                            <span className={organizerCss.saving}>Saving…</span>
                        </>
                    )}
                    {quiet && status.state === 'saved' && (
                        <span
                            className={classNames(organizerCss.saved, {
                                [organizerCss.plain]: !status.undo,
                            })}
                        >
                            <span>Saved: {status.message}</span>
                            {status.undo && (
                                <button
                                    type="button"
                                    className={organizerCss.undo}
                                    onClick={organizer.undo}
                                >
                                    Undo
                                </button>
                            )}
                        </span>
                    )}
                    {quiet && status.state === 'error' && (
                        <span className={organizerCss.notSaved}>Not saved</span>
                    )}
                </div>
            </div>
            <div className={organizerCss.sr} aria-live="polite">
                {organizer.live}
            </div>
            {quiet && status.state === 'error' && (
                <div role="alert" className={organizerCss.alert}>
                    <div>
                        <strong>Couldn’t save.</strong> {status.message}
                    </div>
                    <button
                        type="button"
                        className={organizerCss.dismiss}
                        onClick={organizer.dismiss}
                    >
                        Dismiss
                    </button>
                </div>
            )}
        </>
    )
}

function Editor() {
    const dispatch = useDispatch()
    const navigate = useNavigate()
    const { data: allMapVisualizations } = useGetMapVisualizationsQuery({ includeDrafts: true })
    const { data: tabs } = useGetTabsQuery(true)
    const [createMap] = useCreateMapVisualizationMutation()
    const [deleteTab] = useDeleteTabMutation()
    const [deleteSubcategory] = useDeleteSubcategoryMutation()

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
    const organizer = useOrganizer(tab?.id, (id) => navigate(`/editor/${id}`))
    const sections = organizer.tree?.tabs.find((t) => t.id === tab?.id)?.sections
    const selection = isUninitialized ? undefined : selectedMapVisualization

    const [chosenYear, setChosenYear] = useState<{ mapId: number; year: Interval }>()
    const years = selection
        ? selection.date_ranges_by_source[getDefaultSource(selection)] ?? []
        : []
    const chosen = chosenYear?.mapId === selection?.id ? chosenYear?.year : undefined
    const year =
        chosen && years.some((y) => y.equals(chosen))
            ? chosen
            : selection && getDefaultDateRange(selection)

    const label = (id: MapVisualizationId) =>
        id === selection?.id && year && years.length === 1 ? (
            <>
                <span>{organizer.names.map(id)}</span>
                <span className={dataSelectorCss.year}>{readable(year)}</span>
            </>
        ) : (
            organizer.names.map(id)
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
        <div
            className={classNames(organizerCss.root, {
                [organizerCss.dragging]: organizer.dragging,
            })}
            // eslint-disable-next-line react/jsx-props-no-spreading
            {...organizer.rootProps}
        >
            {tabs ? (
                <EditorNavigation
                    tabs={tabs}
                    organizer={organizer}
                    selectedTabId={tab?.id}
                    onTabClick={(tab) => dispatch(setTab(tab))}
                    root="/editor/"
                />
            ) : (
                <EmptyNavigation />
            )}
            <Status organizer={organizer} />
            <div id={editorCss.editor}>
                <div id={editorCss.mapVisualizationList}>
                    {tab && (
                        <MapList
                            organizer={organizer}
                            tab={tab.id}
                            currentMap={mapId}
                            onOpen={(id) => {
                                const clicked = maps?.find((m) => m.id === id)
                                if (clicked) dispatch(clickMapVisualization(clicked))
                            }}
                            label={label}
                            currentDetail={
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
                        >
                            {!isDrafts(tab) && sections?.every((s) => s.maps.length === 0) && (
                                <div className={editorCss.actions}>
                                    <Link to="/editor/-1" className={editorCss.publishLink}>
                                        Publish a draft
                                    </Link>

                                    <button
                                        type="button"
                                        className={editorCss.deleteTab}
                                        onClick={() =>
                                            organizer.run(`Deleted the “${tab.name}” tab`, () =>
                                                Promise.all(
                                                    sections.map((s) =>
                                                        deleteSubcategory(s.id).unwrap()
                                                    )
                                                ).then(() => deleteTab(tab.id).unwrap())
                                            )
                                        }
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
                        </MapList>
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
            {organizer.ghost && (
                <div
                    className={organizerCss.ghost}
                    ref={organizer.ghost.ref}
                    style={organizer.ghost.style}
                >
                    {organizer.ghost.text}
                </div>
            )}
        </div>
    )
}

export default Editor
