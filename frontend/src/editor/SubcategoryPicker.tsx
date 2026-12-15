import { Autocomplete, TextField, createFilterOptions } from '@mui/material'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
    conflictingSubcategory,
    useCreateSubcategoryMutation,
    useGetSubcategoriesQuery,
} from '../MapApi'

const INPUT_MARGIN = { margin: '0.5em 0' }

type SubcategoryOption = { id: number | undefined; name: string } | { newName: string }
const NONE: SubcategoryOption = { id: undefined, name: 'None' }
const filterSubcategories = createFilterOptions<SubcategoryOption>()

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

    if (!subcategories) return null
    const options: SubcategoryOption[] = [NONE, ...subcategories]

    const create = async (name: string) => {
        setError(undefined)
        const result = await createSubcategory({ name })
        // 409 means it already exists (another editor just added it): use that one
        const created = 'data' in result ? result.data : conflictingSubcategory(result)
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
            <Link to="/subcategory-editor">Rename or delete subcategories</Link>
        </>
    )
}
