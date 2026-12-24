import { json } from 'd3'
import { useEffect } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import RegionNavigation from './CountryNavigation'
import DataSelector from './DataSelector'
import EmptyDataSelector from './EmptyDataSelector'
import EmptyNavigation from './EmptyNavigation'
import Header from './Header'
import css from './Home.module.css'
import Loading from './LoadingScreen'
import { useGetMapVisualizationsQuery, useGetTabsQuery } from './MapApi'
import { GeographyType } from './MapVisualization'
import MapWrapper from './MapWrapper'
import mapCss from './MapWrapper.module.css'
import Navigation from './Navigation'
import { TopoJson } from './TopoJson'
import { OverlayName, Region, setMap, setOverlay, setTab } from './appSlice'
import { RootState } from './store'
import TourPlanner from './tour/TourPlanner'
import ViewTourButton from './tour/ViewTourButton'

// Map overlays
type TopoJsonFile =
    | 'usa.json'
    | 'world.json'
    | 'essex-ma-towns.json'
    | 'adm1-topo.json'
    | 'roads-topo.json'
    | 'railroads-topo.json'
    | 'waterways-topo.json'
    | 'transmission-lines-topo.json'
    | 'critical-habitats-topo.json'
    | 'endangered-species-topo.json'

type OverlayMap = Record<OverlayName, TopoJsonFile>

const overlayToFile: OverlayMap = {
    Highways: 'roads-topo.json',
    'Major railroads': 'railroads-topo.json',
    'Transmission lines': 'transmission-lines-topo.json',
    'Marine highways': 'waterways-topo.json',
    'Critical water habitats': 'critical-habitats-topo.json',
    'Endangered species': 'endangered-species-topo.json',
}
const FILE_FOR: Record<Region, TopoJsonFile> = {
    USA: 'usa.json',
    World: 'world.json',
    EssexMassachusetts: 'essex-ma-towns.json',
    WorldAdm1: 'adm1-topo.json',
}

function Home() {
    const dispatch = useDispatch()
    const region = useSelector((state: RootState) => state.app.region)
    const { data: tabs, isLoading: tabsLoading } = useGetTabsQuery(false)
    const tabId = useSelector((state: RootState) => state.app.tabId)
    const tab = tabs?.find(({ id }) => id === tabId)
    const { data: mapVisualizations, isLoading: mapVisualizationsLoading } =
        useGetMapVisualizationsQuery({
            geographyType: {
                USA: GeographyType.USACounty,
                World: GeographyType.World,
                EssexMassachusetts: GeographyType.USACity,
                WorldAdm1: GeographyType.WorldAdm1,
            }[region],
        })

    const isNormalized = tab?.normalized ?? false
    const displayedTabs =
        mapVisualizations != null && tabs != null
            ? tabs.filter((tab) => tab.id in mapVisualizations)
            : []

    useEffect(() => {
        const file = FILE_FOR[region]
        json<TopoJson>(file).then((topoJson) => {
            dispatch(setMap(topoJson ? { topoJson, region } : undefined))
        })

        Object.entries(overlayToFile).forEach(([name, file]) => {
            json<TopoJson>(file).then((topoJson) =>
                dispatch(setOverlay({ name: name as OverlayName, topoJson }))
            )
        })
    }, [dispatch, region])

    return (
        <>
            <TourPlanner />
            <Header />
            <div className={css.navDiv} id="navdiv">
                {tabs ? (
                    <Navigation
                        tabs={displayedTabs}
                        onTabClick={(tab) => dispatch(setTab(tab.id))}
                        selectedTabId={tab?.id}
                    />
                ) : (
                    <EmptyNavigation />
                )}
                <RegionNavigation />
            </div>
            {isNormalized && (
                <aside className={css.siteOverview}>
                    <p>
                        Select multiple metrics and adjust their relative importance to view the
                        combined impact. To see additional and supporting data, select the other
                        categories.
                    </p>
                </aside>
            )}
            <main className={css.content}>
                {tabs && mapVisualizations && tab ? (
                    <DataSelector
                        isNormalized={isNormalized}
                        maps={mapVisualizations[tab.id] ?? {}}
                    />
                ) : (
                    <EmptyDataSelector />
                )}

                {(tabsLoading || mapVisualizationsLoading) && <Loading />}
                {!tabsLoading && !mapVisualizationsLoading && tabs && mapVisualizations && tab && (
                    <MapWrapper
                        isNormalized={isNormalized}
                        allMapVisualizations={mapVisualizations[tab.id] ?? {}}
                        tabName={tab.name}
                    />
                )}
                {!tabsLoading &&
                    !mapVisualizationsLoading &&
                    !(tabs && mapVisualizations && tab) && <p className={mapCss.map}>No Map</p>}
            </main>
            <ViewTourButton />
        </>
    )
}

export default Home
