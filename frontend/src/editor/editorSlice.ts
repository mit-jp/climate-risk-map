import { createSlice, PayloadAction } from '@reduxjs/toolkit'
import { GeoMap } from '../appSlice'
import { TabId } from '../MapApi'
import { MapVisualizationId } from '../MapVisualization'

interface EditorState {
    readonly selectedTabId?: TabId
    readonly selectedMapVisualizationByTab: Record<TabId, MapVisualizationId>
    readonly map?: GeoMap
}

const initialState: EditorState = { selectedMapVisualizationByTab: {} }

export const editorSlice = createSlice({
    name: 'editor',
    initialState,
    reducers: {
        setTab(state, { payload }: PayloadAction<TabId>) {
            state.selectedTabId = payload
        },
        setMap(state, { payload }: PayloadAction<GeoMap>) {
            state.map = payload
        },
        clickMapVisualization(
            state,
            { payload }: PayloadAction<{ tabId: TabId; mapVisualization: MapVisualizationId }>
        ) {
            state.selectedMapVisualizationByTab[payload.tabId] = payload.mapVisualization
        },
    },
})

export const { setTab, setMap, clickMapVisualization } = editorSlice.actions

export default editorSlice.reducer
