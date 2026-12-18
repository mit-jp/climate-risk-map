import { useDispatch } from 'react-redux'
import { GeographyType } from '../MapApi'
import { DataSource } from '../MapVisualization'
import { Button, Combobox, Select } from '../ui'
import DatasetEditor from './DatasetEditor'
import NewSourceInput from './NewSourceInput'
import { FormData } from './UploadData'
import css from './Uploader.module.css'
import {
    Dataset,
    createDataset,
    setEndDateColumn,
    setExistingSource,
    setGeographyType,
    setIdColumn,
    setStartDateColumn,
    toggleExistingSource,
} from './uploaderSlice'

function getPossibleColumns(
    columns: string[],
    datasets: Dataset[],
    idColumn: string | undefined,
    dateColumns: string[],
    datasetId: string
): string[] {
    const otherDatasetColumns = datasets
        .filter((dataset) => dataset.id !== datasetId)
        .map((dataset) => dataset.column)

    return (
        columns.filter(
            (column) =>
                column !== idColumn &&
                !dateColumns.includes(column) &&
                !otherDatasetColumns.includes(column)
        ) ?? []
    )
}

export default function MetadataForm({
    geographyType,
    idColumn,
    startDateColumn,
    endDateColumn,
    source,
    datasets,
    geographyTypes,
    columns,
    freeColumns,
    dataSources,
}: FormData & { dataSources: DataSource[]; geographyTypes: GeographyType[] }) {
    const dispatch = useDispatch()

    return (
        <>
            <h2>
                Select <span className={css.idColumn}>geographic ID column</span>
            </h2>
            <Select
                required
                label="Geography type"
                onChange={(e) => dispatch(setGeographyType(Number(e.target.value)))}
                value={geographyType}
            >
                {geographyTypes.map((type) => (
                    <option value={type.id} key={type.id}>
                        {type.name}
                    </option>
                ))}
            </Select>
            <Select
                required
                label="Geographic id column"
                onChange={(e) => dispatch(setIdColumn(e.target.value))}
                value={idColumn}
            >
                {columns.map((column) => (
                    <option value={column} key={column}>
                        {column}
                    </option>
                ))}
            </Select>

            <h2>
                Select <span className={css.dateColumn}>date columns</span>
            </h2>
            <p>
                Dates can be a year (2021), a month (2021-03), or a date (2021-03-15). If you supply
                only a start year, month, or date, the end-date will automatically be filled in as
                the end of that year, month, or day.
            </p>
            <Select
                required
                label="Start date column"
                onChange={(e) => dispatch(setStartDateColumn(e.target.value))}
                value={startDateColumn}
            >
                {columns.map((column) => (
                    <option value={column} key={column}>
                        {column}
                    </option>
                ))}
            </Select>
            <Select
                label="End date column"
                onChange={(e) => dispatch(setEndDateColumn(e.target.value))}
                value={endDateColumn}
            >
                <option value="">No end date column</option>
                {columns.map((column) => (
                    <option value={column} key={column}>
                        {column}
                    </option>
                ))}
            </Select>

            <h2>Source</h2>
            <label>
                <input
                    type="checkbox"
                    name="Use Existing Source"
                    checked={'id' in source}
                    onChange={(event) =>
                        dispatch(
                            toggleExistingSource(event.target.checked ? dataSources[0] : undefined)
                        )
                    }
                />
                Use Existing Source
            </label>

            {'id' in source && (
                <Combobox
                    label="Name"
                    value={source}
                    getLabel={(option) => option.name}
                    onChange={(value) => dispatch(setExistingSource(value))}
                    options={dataSources}
                />
            )}
            {!('id' in source) && <NewSourceInput source={source} />}
            <h2>
                Select <span className={css.dataColumn}>data columns</span>
            </h2>
            {datasets.map((dataset) => (
                <DatasetEditor
                    dataset={dataset}
                    key={dataset.id}
                    possibleColumns={getPossibleColumns(
                        columns,
                        datasets,
                        idColumn,
                        [startDateColumn, endDateColumn],
                        dataset.id
                    )}
                    deletable={datasets.length > 1}
                />
            ))}

            <Button
                onClick={() => dispatch(createDataset())}
                disabled={freeColumns.length === 0}
                variant="outlined"
            >
                Add dataset
            </Button>
        </>
    )
}
