import { LoadingButton } from '@mui/lab'
import Papa from 'papaparse'
import React, { FormEvent, useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import {
    CountyVintageRange,
    GeographyType,
    UploadError,
    useGetDataSourcesQuery,
    useGetGeographyTypesQuery,
    useUploadMutation,
} from '../MapApi'
import CsvPreview from './CsvPreview'
import MetadataForm from './MetadataForm'
import UploadData, { FormData, uploadDataFromForm } from './UploadData'
import css from './Uploader.module.css'
import { selectCsv, selectDataColumns, selectMetadata, setCsv } from './uploaderSlice'

function stopPropagation(e: React.DragEvent) {
    e.stopPropagation()
    e.preventDefault()
}

const valid = (metadata: FormData, file: File, csv: Papa.ParseResult<any>) => {
    const validColumns = csv.meta?.fields ?? []
    return (
        validColumns.includes(metadata.idColumn) &&
        validColumns.includes(metadata.startDateColumn) &&
        (metadata.endDateColumn === '' || validColumns.includes(metadata.endDateColumn)) &&
        metadata.datasets.length > 0 &&
        (typeof metadata.source === 'number' ||
            (metadata.source.description.length > 0 &&
                metadata.source.link.length > 0 &&
                metadata.source.name.length > 0)) &&
        metadata.datasets.every(
            (d) =>
                (d.existingId !== undefined || d.name.length > 0) && validColumns.includes(d.column)
        )
    )
}

const pretty = (any: object): string => JSON.stringify(any, null, 2)

/** Plain English for the database's geography type names */
const PLAIN_GEOGRAPHY_NAMES: Record<string, string> = {
    'usa-county': 'US county',
    country: 'country',
    'usa-state': 'US state',
    'usa-city': 'Massachusetts city or town',
    'world-adm1': 'world state or province',
}

function Error({
    e,
    geographyTypes,
    geographyType,
}: {
    e: UploadError
    geographyTypes?: GeographyType[]
    geographyType?: number
}) {
    const nameOf = (id: number | undefined) => geographyTypes?.find((g) => g.id === id)?.name
    const uploadGeography = nameOf(geographyType)
    const idName = uploadGeography ? `${uploadGeography} ID` : 'Geo ID'
    const details = (e: UploadError) => {
        switch (e.name) {
            case 'InvalidCsv':
                return <p>Invalid csv file: {e}</p>
            case 'MissingColumn':
                return (
                    <p>
                        Missing column {e.info.column} at row {e.info.row}:{pretty(e.info.record)}
                    </p>
                )
            case 'GeoIdNotNumeric':
                return (
                    <p>
                        {idName} {e.info.geo_id} at row {e.info.row} is not valid
                    </p>
                )
            case 'InvalidGeoIds':
                return (
                    <>
                        <p>These {idName}s are invalid:</p>
                        <ul>
                            {e.info.map((geoId) => (
                                <li key={`${geoId.id} ${geoId.geography_type}`}>{geoId.id}</li>
                            ))}
                        </ul>
                    </>
                )
            case 'DuplicateDataInCsv':
                return (
                    <p>
                        Row {e.info.row} has the same dataset, date, and {idName} as a previous row:
                        {pretty(e.info.parsed_data)}.
                    </p>
                )
            case 'DuplicateDatasets':
                return (
                    <>
                        <p>Duplicate dataset{e.info.length > 1 ? 's' : ''}</p>
                        <ul>
                            {e.info.map((dataset) => (
                                <li key={`${dataset.short_name} ${dataset.name}`}>
                                    name: {dataset.name}, short_name: {dataset.short_name}
                                </li>
                            ))}
                        </ul>
                    </>
                )
            case 'DatasetsNotFound':
                return <p>These datasets no longer exist: {e.info.join(', ')}</p>
            case 'DatasetChosenTwice':
                return <p>More than one column adds data to {e.info.name}. Pick it once.</p>
            case 'DatasetGeographyTypeMismatch': {
                const needed = nameOf(e.info.geography_type)
                return (
                    <p>
                        {e.info.name} has data by {needed}, but this upload&apos;s geography type is{' '}
                        {uploadGeography}. Set the geography type to {needed}, or add this column to
                        a dataset with data by {uploadGeography}.
                    </p>
                )
            }
            case 'DataAlreadyExists':
                return (
                    <>
                        <p>
                            Some of this data would overwrite data that&apos;s already saved in the
                            database. The upload is blocked so you don&apos;t accidentally overwrite
                            something you didn&apos;t intend to. Either delete the existing data, or
                            remove the overlapping data from your csv.
                        </p>
                        <p>How much of your csv is already saved:</p>
                        <ul>
                            {e.info.map((overlap) => (
                                <li
                                    key={`${overlap.dataset_name} ${overlap.start_date} ${overlap.end_date}`}
                                >
                                    {overlap.dataset_name}, {overlap.start_date} to{' '}
                                    {overlap.end_date}: {overlap.rows}{' '}
                                    {overlap.rows === 1 ? 'row' : 'rows'}
                                </li>
                            ))}
                        </ul>
                    </>
                )
            case 'DataNonNumeric':
                return (
                    <>
                        <p>At least one value must be numeric.</p>
                        <p>
                            Make sure values do not have symbols attached in csv (e.g. $, %, etc.)
                        </p>
                    </>
                )
            case 'DuplicateDataSource':
                return <p>Duplicate data source: {e.info.name}</p>
            case 'DataSourceIncomplete':
                return <p>Data source incomplete</p>
            case 'DataSourceLinkInvalid':
                return <p>Data source link is invalid: {e.info}</p>
            case 'MissingMetadata':
                return <p>Missing metadata</p>
            case 'InvalidMetadata':
                return <p>Invalid metadata: {e.info}</p>
            case 'MissingFile':
                return <p>Missing file</p>
            case 'FileTooLarge':
                return <p>The file is too large. The limit is 50 MB.</p>
            case 'Internal':
                return <p>Something went wrong on the server. Contact an admin.</p>
            case 'InvalidDate':
                return (
                    <p>
                        Invalid date &quot;{e.info.value}&quot; in column {e.info.column} on row{' '}
                        {e.info.row}. Use a year (2021), a month (2021-03), or a date (2021-03-15),
                        without a time of day.
                    </p>
                )
            case 'EndBeforeStart':
                return (
                    <p>
                        End date {e.info.end_date} is before start date {e.info.start_date} on row{' '}
                        {e.info.row}
                    </p>
                )
            case 'MixedCountyVintages':
                return (
                    <>
                        <p>
                            Counties change over time, and column {e.info.dataset} has both an old
                            county and a newer one for {e.info.start_date} to {e.info.end_date}:
                        </p>
                        <ul>
                            <li>
                                {e.info.earlier.name} ({e.info.earlier.id}), which was a county
                                until {e.info.earlier.until}
                            </li>
                            <li>
                                {e.info.later.name} ({e.info.later.id}), which has been a county
                                since {e.info.later.since}
                            </li>
                        </ul>
                    </>
                )
            case 'CountyVintagesDifferFromStored': {
                /** The Census vintages a county is in, like "a county until 2021" */
                const countyYears = ({ since, until }: CountyVintageRange) => {
                    if (since !== null && until !== null)
                        return `a county from ${since} to ${until}`
                    if (until !== null) return `a county until ${until}`
                    if (since !== null) return `a county since ${since}`
                    return 'a county'
                }
                return (
                    <>
                        <p>
                            Counties change over time, and no Census vintage has both of these
                            counties, so they can&apos;t share {e.info.start_date} to{' '}
                            {e.info.end_date} in {e.info.dataset}:
                        </p>
                        <ul>
                            <li>
                                {e.info.stored.name} ({e.info.stored.id}),{' '}
                                {countyYears(e.info.stored)}, which {e.info.dataset} already has
                            </li>
                            <li>
                                {e.info.uploaded.name} ({e.info.uploaded.id}),{' '}
                                {countyYears(e.info.uploaded)}, which this file adds
                            </li>
                        </ul>
                    </>
                )
            }
            default: {
                const exhaustiveCheck: never = e
                return exhaustiveCheck
            }
        }
    }
    return <div className={css.error}>{details(e)}</div>
}

function Uploader() {
    const [file, setFile] = useState<File>()
    const dispatch = useDispatch()
    const dataColumns = useSelector(selectDataColumns)
    const csv = useSelector(selectCsv)
    const metadata = useSelector(selectMetadata)
    const [upload, { error, isLoading, isSuccess, isError }] = useUploadMutation()
    const { data: dataSources } = useGetDataSourcesQuery(undefined)
    const { data: storedGeographyTypes } = useGetGeographyTypesQuery(undefined)
    const geographyTypes = storedGeographyTypes?.map((type) => ({
        ...type,
        name: PLAIN_GEOGRAPHY_NAMES[type.name] ?? type.name,
    }))

    const handleFiles = (files: FileList) => {
        const loadedFile = files[0]
        setFile(loadedFile)
        Papa.parse(loadedFile, {
            header: true,
            preview: 10,
            complete(data) {
                dispatch(setCsv(data))
            },
        })
    }

    const onDrop = (e: React.DragEvent) => {
        e.stopPropagation()
        e.preventDefault()

        const { files } = e.dataTransfer
        handleFiles(files)
    }
    const submitUpload = (e: FormEvent) => {
        e.preventDefault()
        if (!metadata || !file || !csv || !valid(metadata, file, csv)) {
            return
        }
        const uploadData: UploadData = uploadDataFromForm(metadata, file)
        upload(uploadData)
    }

    return (
        <div
            id={css.uploader}
            onDragEnter={stopPropagation}
            onDragOver={stopPropagation}
            onDrop={onDrop}
        >
            <form onSubmit={submitUpload}>
                {!file && <h1>Drag and drop a csv file</h1>}
                <input
                    name="file"
                    type="file"
                    accept="text/csv"
                    onChange={(event) => {
                        const { files } = event.target
                        if (files) {
                            handleFiles(files)
                        }
                    }}
                />
                {file && (!metadata || !dataSources) && <p>loading...</p>}
                {csv && metadata && (
                    <>
                        <h2>Preview of the first ten rows</h2>

                        <CsvPreview
                            csv={csv}
                            idColumn={metadata.idColumn}
                            dateColumns={[metadata.startDateColumn, metadata.endDateColumn]}
                            dataColumns={dataColumns}
                        />
                    </>
                )}
                {metadata && dataSources && geographyTypes && (
                    <MetadataForm
                        freeColumns={metadata.freeColumns}
                        geographyType={metadata.geographyType}
                        idColumn={metadata.idColumn}
                        startDateColumn={metadata.startDateColumn}
                        endDateColumn={metadata.endDateColumn}
                        source={metadata.source}
                        datasets={metadata.datasets}
                        geographyTypes={geographyTypes}
                        columns={metadata.columns}
                        dataSources={dataSources}
                    />
                )}
                {metadata && dataSources && (
                    <LoadingButton
                        variant="contained"
                        id={css.submit}
                        type="submit"
                        loading={isLoading}
                    >
                        Submit
                    </LoadingButton>
                )}
                {isSuccess && (
                    <div className={css.success}>
                        <p>Upload successful</p>
                        <p>
                            View your datasets in the <a href="/dataset-editor">dataset editor</a>
                        </p>
                        <p>
                            Edit the data sources in the{' '}
                            <a href="/data-source-editor">data source editor</a>
                        </p>
                        <p>
                            Create maps in the <a href="/editor/-1">map editor</a>
                        </p>
                    </div>
                )}
                {isError && error && (
                    <Error
                        e={error as UploadError}
                        geographyTypes={geographyTypes}
                        geographyType={metadata?.geographyType}
                    />
                )}
            </form>
        </div>
    )
}
export default Uploader
