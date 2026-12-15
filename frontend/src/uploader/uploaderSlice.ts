import { createSelector, createSlice } from '@reduxjs/toolkit'
import Papa from 'papaparse'
import { v4 as uuid } from 'uuid'
import { DataSource } from '../MapVisualization'
import { RootState } from '../store'
import { FormData, NewSource } from './UploadData'

export interface Dataset {
    readonly id: string
    readonly name: string
    readonly units: string
    readonly description: string
    readonly column: string
    /** Set when the column adds data to this existing dataset instead of creating one */
    readonly existingId?: number
}

export interface DatasetDiff {
    readonly id: string
    readonly name?: string
    readonly units?: string
    readonly description?: string
}

interface UploaderState {
    readonly csv?: Papa.ParseResult<any>
    readonly geographyType: number
    readonly idColumn: string
    readonly startDateColumn: string
    readonly endDateColumn: string
    readonly datasets: Dataset[]
    readonly source: NewSource | DataSource
}

const emptySource: NewSource = { name: '', description: '', link: '' }

const initialState: UploaderState = {
    datasets: [],
    geographyType: 1,
    idColumn: '',
    startDateColumn: '',
    endDateColumn: '',
    source: emptySource,
}

const findColumn = (
    columns: string[] | undefined,
    preferredNames: string[],
    preferredIndex?: number
): string | undefined => {
    if (!columns) {
        return undefined
    }
    const preferredName = preferredNames.find((n) => columns.includes(n))
    if (preferredName) {
        return preferredName
    }
    if (preferredIndex !== undefined && columns[preferredIndex]) {
        return columns[preferredIndex]
    }
    return undefined
}
const generateDataColumns = (datasets: Dataset[]) => datasets.map((d) => d.column)

const findFreeColumns = (
    idColumn: string,
    dateColumns: string[],
    columns: string[],
    dataColumns: string[]
): string[] => {
    if (columns.length === 0) {
        return []
    }
    const usedColumns: (string | undefined)[] = [idColumn, ...dateColumns, ...dataColumns]
    const freeColumns = columns.filter((c) => !usedColumns.includes(c))
    return freeColumns
}

const generateNextColumn = (state: UploaderState): string | undefined => {
    const { idColumn, startDateColumn, endDateColumn, datasets, csv } = state
    const dataColumns = generateDataColumns(datasets)
    const freeColumns = findFreeColumns(
        idColumn,
        [startDateColumn, endDateColumn],
        csv?.meta?.fields ?? [],
        dataColumns
    )
    if (freeColumns.length === 0) {
        return undefined
    }
    return freeColumns[0]
}

const generateNextDataset = (state: UploaderState): Dataset | undefined => {
    const column = generateNextColumn(state)
    if (!column) {
        return undefined
    }
    return {
        id: uuid(),
        name: column,
        units: '',
        description: '',
        column,
    }
}

const generateMetadata = (
    datasets: Dataset[],
    geographyType: number,
    idColumn: string,
    startDateColumn: string,
    endDateColumn: string,
    source: NewSource | DataSource,
    columns: string[] | undefined
): FormData | undefined => {
    if (columns === undefined) {
        return undefined
    }
    const dataColumns = generateDataColumns(datasets)
    const freeColumns = findFreeColumns(
        idColumn,
        [startDateColumn, endDateColumn],
        columns,
        dataColumns
    )
    return {
        datasets,
        geographyType,
        idColumn,
        startDateColumn,
        endDateColumn,
        source,
        columns,
        freeColumns,
    }
}

export const uploaderSlice = createSlice({
    name: 'uploader',
    initialState,
    reducers: {
        setCsv: (state, { payload }: { payload: Papa.ParseResult<any> }) => {
            state.csv = payload
            state.idColumn =
                findColumn(
                    state.csv.meta.fields,
                    ['id', 'geo_id', 'county_id', 'state_id', 'country_id'],
                    0
                ) ?? ''
            state.startDateColumn =
                findColumn(state.csv.meta.fields, ['start_date', 'start', 'date', 'year'], 1) ?? ''
            state.endDateColumn = findColumn(state.csv.meta.fields, ['end_date', 'end']) ?? ''
            const dataset = generateNextDataset(state)
            if (dataset) {
                state.datasets = [dataset]
            }
        },
        createDataset: (state) => {
            const dataset = generateNextDataset(state)
            if (dataset) {
                state.datasets.push(dataset)
            }
        },
        setGeographyType: (state, { payload }: { payload: number }) => {
            state.geographyType = payload
        },
        setIdColumn: (state, { payload }: { payload: string }) => {
            state.idColumn = payload
        },
        setStartDateColumn: (state, { payload }: { payload: string }) => {
            state.startDateColumn = payload
        },
        setEndDateColumn: (state, { payload }: { payload: string }) => {
            state.endDateColumn = payload
        },
        setSourceName: (state, { payload }: { payload: string }) => {
            state.source.name = payload
        },
        setSourceLink: (state, { payload }: { payload: string }) => {
            state.source.link = payload
        },
        setSourceDescription: (state, { payload }: { payload: string }) => {
            state.source.description = payload
        },
        setExistingSource: (state, { payload }: { payload: DataSource }) => {
            state.source = payload
        },
        onDatasetChange: (state, { payload }: { payload: DatasetDiff }) => {
            const dataset = state.datasets.find((d) => d.id === payload.id)
            if (dataset) {
                Object.assign(dataset, payload)
            }
        },
        selectColumn: (state, { payload }: { payload: { datasetId: string; column: string } }) => {
            const { datasetId, column } = payload
            const dataset = state.datasets.find((d) => d.id === datasetId)
            if (dataset) {
                dataset.column = column
                dataset.name = column
            }
        },
        setExistingDataset: (
            state,
            { payload }: { payload: { datasetId: string; existingId: number | undefined } }
        ) => {
            const dataset = state.datasets.find((d) => d.id === payload.datasetId)
            if (dataset) {
                dataset.existingId = payload.existingId
            }
        },
        deleteDataset: (state, { payload }: { payload: string }) => {
            const datasetIndex = state.datasets.findIndex((d) => d.id === payload)
            if (datasetIndex !== -1) {
                state.datasets.splice(datasetIndex, 1)
            }
        },
        toggleExistingSource: (state, { payload }: { payload: DataSource | undefined }) => {
            if (payload) state.source = payload
            else state.source = emptySource
        },
    },
})
export const {
    setCsv,
    createDataset,
    setGeographyType,
    setIdColumn,
    setStartDateColumn,
    setEndDateColumn,
    setSourceName,
    setSourceLink,
    setSourceDescription,
    setExistingSource,
    onDatasetChange,
    selectColumn,
    setExistingDataset,
    deleteDataset,
    toggleExistingSource,
} = uploaderSlice.actions

export const selectCsv = (state: RootState) => state.uploader.csv

export const selectDataColumns = createSelector(
    (state: RootState) => state.uploader.datasets,
    generateDataColumns
)

export const selectMetadata = createSelector(
    (state: RootState) => state.uploader.datasets,
    (state: RootState) => state.uploader.geographyType,
    (state: RootState) => state.uploader.idColumn,
    (state: RootState) => state.uploader.startDateColumn,
    (state: RootState) => state.uploader.endDateColumn,
    (state: RootState) => state.uploader.source,
    (state: RootState) => state.uploader.csv?.meta?.fields,
    generateMetadata
)

export default uploaderSlice.reducer
