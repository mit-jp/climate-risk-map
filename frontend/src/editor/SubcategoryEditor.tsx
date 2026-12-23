import { LoadingButton } from '@mui/lab'
import { TextField } from '@mui/material'
import { FetchBaseQueryError } from '@reduxjs/toolkit/query'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
    Subcategory,
    Tab,
    conflictingSubcategory,
    useDeleteSubcategoryMutation,
    useGetMapVisualizationsQuery,
    useGetSubcategoriesQuery,
    useGetTabsQuery,
    useRenameSubcategoryMutation,
} from '../MapApi'
import { MapVisualization } from '../MapVisualization'
import SelectorList, { EmptySelectorList } from '../SelectorList'
import css from './DatasetEditor.module.css'

type MapInTab = { tab: Tab; map: MapVisualization }

function MapsInSubcategory({ maps }: { maps: MapInTab[] }) {
    return (
        <div className={css.mapVisualizations}>
            <p>
                You can&apos;t delete a subcategory that has maps in it. Move these to another
                subcategory if you want to delete it:
            </p>
            <ul>
                {maps.map(({ tab, map }) => (
                    <li key={`${tab.id} ${map.id}`}>
                        <p>
                            <Link to={`/editor/${tab.id}`}>{tab.name}</Link>
                            {' > '}
                            {map.displayName}
                        </p>
                    </li>
                ))}
            </ul>
        </div>
    )
}

function SubcategoryOptions({
    subcategory,
    maps,
}: {
    subcategory: Subcategory
    maps: MapInTab[] | undefined
}) {
    const [renameSubcategory, { isLoading: isRenaming }] = useRenameSubcategoryMutation()
    const [deleteSubcategory, { isLoading: isDeleting }] = useDeleteSubcategoryMutation()
    const [name, setName] = useState(subcategory.name)
    const [error, setError] = useState<string>()

    useEffect(() => {
        setName(subcategory.name)
        setError(undefined)
    }, [subcategory])

    const newName = name.trim()

    return (
        <form
            className={css.datasetOptions}
            onSubmit={async (e) => {
                e.preventDefault()
                setError(undefined)
                const result = await renameSubcategory({ id: subcategory.id, name: newName })
                const existing = conflictingSubcategory(result)
                if (existing) {
                    setError(`There's already a subcategory called "${existing.name}"`)
                } else if ('error' in result) {
                    setError("Couldn't rename it")
                }
            }}
        >
            <TextField
                value={name}
                onChange={(e) => setName(e.target.value)}
                label="name"
                error={error !== undefined}
                helperText={error}
            />
            <LoadingButton
                variant="contained"
                type="submit"
                loading={isRenaming}
                disabled={!newName || newName === subcategory.name}
            >
                Save
            </LoadingButton>
            <LoadingButton
                type="button"
                variant="contained"
                loading={isDeleting}
                color="error"
                onClick={async () => {
                    setError(undefined)
                    const result = await deleteSubcategory(subcategory.id)
                    if ('error' in result) {
                        const { status } = result.error as FetchBaseQueryError
                        setError(status === 409 ? 'It still has maps in it' : "Couldn't delete it")
                    }
                }}
                disabled={!maps || maps.length > 0}
            >
                Delete
            </LoadingButton>
            {!maps && <p>loading maps...</p>}
            {maps && maps.length > 0 && <MapsInSubcategory maps={maps} />}
        </form>
    )
}

function EmptySubcategoryOptions() {
    return <p>select a subcategory</p>
}

export default function SubcategoryEditor() {
    const { data: subcategories } = useGetSubcategoriesQuery(undefined)
    const { data: mapsByTab } = useGetMapVisualizationsQuery({ includeDrafts: true })
    const { data: tabs } = useGetTabsQuery(true)
    const [subcategoryId, setSubcategoryId] = useState<number>()
    const subcategory = subcategories?.find((s) => s.id === subcategoryId)

    const maps =
        mapsByTab && tabs && subcategory
            ? tabs.flatMap((tab) =>
                  Object.values(mapsByTab[tab.id] ?? {})
                      .filter((map) => map.subcategory === subcategory.id)
                      .map((map) => ({ tab, map }))
              )
            : undefined

    return (
        <div className={css.datasetEditor}>
            {subcategories ? (
                <SelectorList
                    items={subcategories}
                    selectedId={subcategoryId}
                    onClick={(s) => setSubcategoryId(s.id)}
                    id={(s) => s.id}
                    label={(s) => s.name}
                />
            ) : (
                <EmptySelectorList />
            )}
            {subcategory ? (
                <SubcategoryOptions subcategory={subcategory} maps={maps} />
            ) : (
                <EmptySubcategoryOptions />
            )}
        </div>
    )
}
