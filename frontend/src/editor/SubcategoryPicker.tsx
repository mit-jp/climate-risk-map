import { DeleteOutline } from '@mui/icons-material'
import {
    Autocomplete,
    Box,
    Button,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    IconButton,
    TextField,
    Tooltip,
    createFilterOptions,
} from '@mui/material'
import { FetchBaseQueryError } from '@reduxjs/toolkit/query'
import { useState } from 'react'
import {
    Subcategory,
    useCreateSubcategoryMutation,
    useDeleteSubcategoryMutation,
    useGetMapVisualizationsQuery,
    useGetSubcategoriesQuery,
    useRenameSubcategoryMutation,
} from '../MapApi'

const INPUT_MARGIN = { margin: '0.5em 0' }

type SubcategoryOption = { id: number | undefined; name: string } | { newName: string }
const NONE: SubcategoryOption = { id: undefined, name: 'None' }
const filterSubcategories = createFilterOptions<SubcategoryOption>()

type MutationResult<T> = { data: T } | { error: unknown }

/** The subcategory a 409 response names: the one that already has the name asked for. */
function conflicting(result: MutationResult<unknown>): Subcategory | undefined {
    if ('data' in result) return undefined
    const error = result.error as FetchBaseQueryError
    return error.status === 409 ? (error.data as Subcategory) : undefined
}

/** How many maps are in each subcategory, drafts included. */
function useMapCounts({ skip }: { skip: boolean }): Map<number, number> {
    const { data: mapsByTab } = useGetMapVisualizationsQuery({ includeDrafts: true }, { skip })
    const counts = new Map<number, number>()
    // A map can be in several tabs, so count each map once
    const maps = new Map(
        Object.values(mapsByTab ?? {}).flatMap((mapsById) =>
            Object.values(mapsById).map((map) => [map.id, map])
        )
    )
    maps.forEach(({ subcategory }) => {
        if (subcategory != null) counts.set(subcategory, (counts.get(subcategory) ?? 0) + 1)
    })
    return counts
}

function SubcategoryRow({ subcategory, mapCount }: { subcategory: Subcategory; mapCount: number }) {
    const [renameSubcategory, { isLoading: isRenaming }] = useRenameSubcategoryMutation()
    const [deleteSubcategory, { isLoading: isDeleting }] = useDeleteSubcategoryMutation()
    const [name, setName] = useState(subcategory.name)
    const [error, setError] = useState<string>()

    const rename = async () => {
        const newName = name.trim()
        if (newName === subcategory.name) return
        if (!newName) {
            setName(subcategory.name)
            return
        }
        setError(undefined)
        const result = await renameSubcategory({ id: subcategory.id, name: newName })
        const existing = conflicting(result)
        if (existing) {
            setError(`"${existing.name}" already exists`)
        } else if ('error' in result) {
            setError("Couldn't rename it")
        } else {
            setName(result.data.name)
        }
    }

    const remove = async () => {
        setError(undefined)
        const result = await deleteSubcategory(subcategory.id)
        if ('error' in result) {
            const { status } = result.error as FetchBaseQueryError
            setError(status === 409 ? 'It still has maps in it' : "Couldn't delete it")
        }
    }

    const mapsLabel = `${mapCount} ${mapCount === 1 ? 'map' : 'maps'}`

    return (
        <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1, ...INPUT_MARGIN }}>
            <TextField
                fullWidth
                size="small"
                value={name}
                disabled={isRenaming || isDeleting}
                inputProps={{ 'aria-label': `Name of ${subcategory.name}` }}
                error={error !== undefined}
                helperText={error ?? mapsLabel}
                onChange={(e) => setName(e.target.value)}
                onBlur={rename}
                onKeyDown={(e) => {
                    if (e.key === 'Enter') rename()
                }}
            />
            <Tooltip
                title={
                    mapCount > 0
                        ? `Move its ${mapsLabel} to another subcategory before deleting it`
                        : 'Delete'
                }
            >
                {/* a disabled button doesn't fire the events the tooltip needs */}
                <span>
                    <IconButton
                        aria-label={`Delete ${subcategory.name}`}
                        disabled={mapCount > 0 || isDeleting}
                        onClick={remove}
                    >
                        <DeleteOutline />
                    </IconButton>
                </span>
            </Tooltip>
        </Box>
    )
}

function SubcategoryDialog({
    subcategories,
    open,
    onClose,
}: {
    subcategories: Subcategory[]
    open: boolean
    onClose: () => void
}) {
    const mapCounts = useMapCounts({ skip: !open })

    return (
        <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs">
            <DialogTitle>Subcategories</DialogTitle>
            <DialogContent>
                {subcategories.map((subcategory) => (
                    <SubcategoryRow
                        key={subcategory.id}
                        subcategory={subcategory}
                        mapCount={mapCounts.get(subcategory.id) ?? 0}
                    />
                ))}
            </DialogContent>
            <DialogActions>
                <Button onClick={onClose}>Done</Button>
            </DialogActions>
        </Dialog>
    )
}

/** Picks a subcategory, or creates one from whatever name is typed in. */
export default function SubcategoryPicker({
    value,
    onChange,
}: {
    value: number | undefined
    onChange: (subcategory: number | undefined) => void
}) {
    const { data: subcategories } = useGetSubcategoriesQuery(undefined)
    const [createSubcategory, { isLoading: isCreating }] = useCreateSubcategoryMutation()
    const [error, setError] = useState<string>()
    const [isEditing, setIsEditing] = useState(false)

    if (!subcategories) return null
    const options: SubcategoryOption[] = [NONE, ...subcategories]

    const create = async (name: string) => {
        setError(undefined)
        const result = await createSubcategory({ name })
        // 409 means it already exists (another editor just added it): use that one
        const created = 'data' in result ? result.data : conflicting(result)
        if (created) {
            onChange(created.id)
        } else {
            setError(`Couldn't add "${name}"`)
        }
    }

    return (
        <>
            <Autocomplete
                disablePortal
                selectOnFocus
                clearOnBlur
                handleHomeEndKeys
                disabled={isCreating}
                value={options.find((o) => 'id' in o && o.id === value) ?? null}
                options={options}
                filterOptions={(opts, params) => {
                    const filtered = filterSubcategories(opts, params)
                    const name = params.inputValue.trim()
                    const exists = subcategories.some(
                        (s) => s.name.toLowerCase() === name.toLowerCase()
                    )
                    if (name && !exists) filtered.push({ newName: name })
                    return filtered
                }}
                getOptionLabel={(option) =>
                    'newName' in option ? `Add "${option.newName}"` : option.name
                }
                isOptionEqualToValue={(option, selected) =>
                    'id' in option && 'id' in selected && option.id === selected.id
                }
                sx={INPUT_MARGIN}
                renderInput={(params) => (
                    <TextField
                        {...params}
                        label="Subcategory"
                        error={error !== undefined}
                        helperText={error ?? (isCreating ? 'Adding…' : 'Type a name to add one')}
                    />
                )}
                onChange={(_, option) => {
                    if (option && 'newName' in option) {
                        create(option.newName)
                    } else {
                        setError(undefined)
                        onChange(option?.id)
                    }
                }}
            />
            <Button size="small" onClick={() => setIsEditing(true)} sx={{ alignSelf: 'start' }}>
                Rename or delete subcategories
            </Button>
            <SubcategoryDialog
                subcategories={subcategories}
                open={isEditing}
                onClose={() => setIsEditing(false)}
            />
        </>
    )
}
