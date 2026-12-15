import { Delete } from '@mui/icons-material'
import {
    Autocomplete,
    Button,
    Card,
    CardActions,
    CardContent,
    Checkbox,
    FormControlLabel,
    TextField,
} from '@mui/material'
import { useDispatch } from 'react-redux'
import { useGetDatasetsQuery, useGetGeographyTypesQuery } from '../MapApi'
import ColumnEditor from './ColumnEditor'
import plainGeography from './plainGeography'
import css from './Uploader.module.css'
import { Dataset, deleteDataset, onDatasetChange, setExistingDataset } from './uploaderSlice'

const INPUT_MARGIN = { margin: '0.5em 0' }

export default function DatasetEditor({
    dataset,
    possibleColumns,
    deletable,
    geographyType,
}: {
    dataset: Dataset
    possibleColumns: string[]
    deletable: boolean
    geographyType: number
}) {
    const dispatch = useDispatch()
    const { data: allDatasets = [] } = useGetDatasetsQuery(undefined)
    const options = allDatasets.filter((d) => d.geography_type === geographyType)
    const existing = allDatasets.find((d) => d.id === dataset.existingId) ?? null
    const wrongGeography = existing !== null && existing.geography_type !== geographyType
    const { data: geographyTypes = [] } = useGetGeographyTypesQuery(undefined)
    const neededName = geographyTypes.find((g) => g.id === existing?.geography_type)?.name

    return (
        <Card className={css.datasetEditor}>
            <CardContent>
                <h3>Column</h3>
                <div>
                    <ColumnEditor
                        column={dataset.column}
                        possibleColumns={possibleColumns}
                        datasetId={dataset.id}
                    />
                </div>
                <FormControlLabel
                    control={
                        <Checkbox
                            checked={dataset.existingId !== undefined}
                            disabled={options.length === 0}
                            onChange={(_, checked) =>
                                dispatch(
                                    setExistingDataset({
                                        datasetId: dataset.id,
                                        existingId: checked ? options[0]?.id : undefined,
                                    })
                                )
                            }
                        />
                    }
                    label="Add to an existing dataset"
                />
                {dataset.existingId !== undefined && (
                    <Autocomplete
                        sx={INPUT_MARGIN}
                        value={existing}
                        options={options}
                        getOptionLabel={(option) => option.name}
                        isOptionEqualToValue={(option, value) => option.id === value.id}
                        onChange={(_, value) => {
                            if (value)
                                dispatch(
                                    setExistingDataset({
                                        datasetId: dataset.id,
                                        existingId: value.id,
                                    })
                                )
                        }}
                        renderInput={(params) => (
                            <TextField
                                {...params}
                                required
                                label="Dataset"
                                error={wrongGeography}
                                helperText={
                                    wrongGeography
                                        ? `${existing.name} has data by ${
                                              plainGeography(existing.geography_type) ?? neededName
                                          }. Set the geography type to ${
                                              neededName ?? plainGeography(existing.geography_type)
                                          }.`
                                        : undefined
                                }
                            />
                        )}
                    />
                )}
                {dataset.existingId === undefined && (
                    <>
                        <TextField
                            required
                            sx={INPUT_MARGIN}
                            label="Name"
                            value={dataset.name}
                            onChange={(e) =>
                                dispatch(onDatasetChange({ id: dataset.id, name: e.target.value }))
                            }
                        />
                        <TextField
                            sx={INPUT_MARGIN}
                            label="Units"
                            value={dataset.units}
                            onChange={(e) =>
                                dispatch(onDatasetChange({ id: dataset.id, units: e.target.value }))
                            }
                        />
                        <TextField
                            sx={INPUT_MARGIN}
                            multiline
                            fullWidth
                            label="Description"
                            value={dataset.description}
                            onChange={(e) =>
                                dispatch(
                                    onDatasetChange({ id: dataset.id, description: e.target.value })
                                )
                            }
                        />
                    </>
                )}
            </CardContent>
            {deletable && (
                <CardActions>
                    <Button
                        variant="outlined"
                        startIcon={<Delete />}
                        onClick={() => dispatch(deleteDataset(dataset.id))}
                        className={css.deleteButton}
                    >
                        Delete
                    </Button>
                </CardActions>
            )}
        </Card>
    )
}
