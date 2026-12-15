import {
    Autocomplete,
    Button,
    Checkbox,
    FormControlLabel,
    MenuItem,
    Select,
    TextField,
} from '@mui/material'
import { useDispatch } from 'react-redux'
import { GeographyType } from '../MapApi'
import { DataSource } from '../MapVisualization'
import DatasetEditor from './DatasetEditor'
import geographyName from './geographyName'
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

export const INPUT_MARGIN = { margin: '0.5em 0' }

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
                {geographyTypes.map((type) => {
                    const name = geographyName(type.id, geographyTypes) ?? type.name
                    return (
                        <MenuItem value={type.id} key={type.id}>
                            {name.charAt(0).toUpperCase() + name.slice(1)}
                        </MenuItem>
                    )
                })}
            </Select>
            <Select
                required
                label="Geographic id column"
                onChange={(e) => dispatch(setIdColumn(e.target.value))}
                value={idColumn}
            >
                {columns.map((column) => (
                    <MenuItem value={column} key={column}>
                        {column}
                    </MenuItem>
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
            <TextField
                select
                required
                sx={INPUT_MARGIN}
                label="Start date column"
                onChange={(e) => dispatch(setStartDateColumn(e.target.value))}
                value={startDateColumn}
            >
                {columns.map((column) => (
                    <MenuItem value={column} key={column}>
                        {column}
                    </MenuItem>
                ))}
            </TextField>
            <TextField
                select
                sx={INPUT_MARGIN}
                label="End date column"
                SelectProps={{ displayEmpty: true }}
                InputLabelProps={{ shrink: true }}
                onChange={(e) => dispatch(setEndDateColumn(e.target.value))}
                value={endDateColumn}
            >
                <MenuItem value="">No end date column</MenuItem>
                {columns.map((column) => (
                    <MenuItem value={column} key={column}>
                        {column}
                    </MenuItem>
                ))}
            </TextField>

            <h2>Source</h2>
            <FormControlLabel
                control={
                    <Checkbox
                        name="Use Existing Source"
                        value={'id' in source}
                        onChange={(_, value) =>
                            dispatch(toggleExistingSource(value ? dataSources[0] : undefined))
                        }
                    />
                }
                label="Use Existing Source"
            />

            {'id' in source && (
                <Autocomplete
                    sx={INPUT_MARGIN}
                    value={source}
                    getOptionLabel={(option) => option.name}
                    isOptionEqualToValue={(option, value) => option.id === value.id}
                    onChange={(_, value) => {
                        if (value) dispatch(setExistingSource(value))
                    }}
                    options={dataSources}
                    renderInput={(params) => <TextField {...params} label="Name" />}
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
                    geographyType={geographyType}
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
