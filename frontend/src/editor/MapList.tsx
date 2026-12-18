import classNames from 'classnames'
import { ReactNode, useEffect, useRef, useState } from 'react'
import {
    TabId,
    useCreateSubcategoryMutation,
    useDeleteSubcategoryMutation,
    useRenameSubcategoryMutation,
} from '../MapApi'
import { MapVisualizationId } from '../MapVisualization'
import css from './Organizer.module.css'
import { DRAFTS, Section, isUnsaved } from './organize'
import { Kind, Organizer, gripId } from './useOrganizer'

export function Grip({
    organizer,
    kind,
    id,
    name,
}: {
    organizer: Organizer
    kind: Kind
    id: number
    name: string
}) {
    return (
        <button
            type="button"
            id={gripId(kind, id)}
            data-grip
            className={css.grip}
            aria-label={`Move ${name}. Space picks up, arrow keys move, Space drops, Escape cancels.`}
            aria-pressed={organizer.isHeld(kind, id)}
            onKeyDown={organizer.gripKey(kind, id)}
        >
            <svg aria-hidden="true" width="10" height="16" viewBox="0 0 10 16" fill="currentColor">
                {[2, 8, 14].map((y) => (
                    <g key={y}>
                        <circle cx="2" cy={y} r="1.6" />
                        <circle cx="8" cy={y} r="1.6" />
                    </g>
                ))}
            </svg>
        </button>
    )
}

function NameInput({
    label,
    initial,
    placeholder,
    onDone,
}: {
    label: string
    initial: string
    placeholder?: string
    /** Gets the trimmed name, or undefined when the user pressed Escape. */
    onDone: (name: string | undefined) => void
}) {
    const [value, setValue] = useState(initial)
    const cancelled = useRef(false)
    return (
        <input
            className={css.edit}
            type="text"
            aria-label={label}
            placeholder={placeholder}
            // eslint-disable-next-line jsx-a11y/no-autofocus
            autoFocus
            value={value}
            onFocus={(event) => event.currentTarget.select()}
            onChange={(event) => setValue(event.target.value)}
            onKeyDown={(event) => {
                event.stopPropagation()
                if (event.key === 'Escape') cancelled.current = true
                if (event.key === 'Escape' || event.key === 'Enter') event.currentTarget.blur()
            }}
            onBlur={() => onDone(cancelled.current ? undefined : value.trim())}
        />
    )
}

const edgeClasses = (mark: string | undefined) => ({
    [css.before]: mark === 'before',
    [css.after]: mark === 'after',
    [css.into]: mark === 'into',
})

type Props = {
    organizer: Organizer
    tab: TabId
    currentMap: MapVisualizationId | undefined
    onOpen: (map: MapVisualizationId) => void
    label: (map: MapVisualizationId) => ReactNode
    /** Shown below the current map */
    currentDetail?: ReactNode
    children?: ReactNode
}

function MapList({ organizer, tab, currentMap, onOpen, label, currentDetail, children }: Props) {
    const [createSubcategory] = useCreateSubcategoryMutation()
    const [renameSubcategory] = useRenameSubcategoryMutation()
    const [deleteSubcategory] = useDeleteSubcategoryMutation()
    const [renaming, setRenaming] = useState<number>()
    const [adding, setAdding] = useState(false)
    const { tree, names } = organizer
    const sections = tree?.tabs.find((t) => t.id === tab)?.sections ?? []
    const busy = organizer.dragging || organizer.holding

    const [collapsed, setCollapsed] = useState<number[]>([])
    const isOpen = (section: Section) =>
        !collapsed.includes(section.id) || section.maps.some((map) => organizer.isHeld('maps', map))
    const expand = (id: number) => setCollapsed((ids) => ids.filter((other) => other !== id))
    const hovered = collapsed.find((id) => organizer.mark(`closed:${id}`) === 'into')
    useEffect(() => {
        if (hovered === undefined) return undefined
        const timer = window.setTimeout(() => expand(hovered), 650)
        return () => window.clearTimeout(timer)
    }, [hovered])
    const entered = sections.find((section) => collapsed.includes(section.id) && isOpen(section))
    useEffect(() => {
        if (entered) expand(entered.id)
    }, [entered])

    const mapRow = (map: MapVisualizationId) => (
        <div key={map}>
            <div
                className={classNames(css.row, css.map, edgeClasses(organizer.mark(`map:${map}`)), {
                    [css.picked]: organizer.picked.length > 1 && organizer.picked.includes(map),
                    [css.current]: map === currentMap,
                    [css.dragged]: organizer.isDragged('maps', map),
                    [css.held]: organizer.isHeld('maps', map),
                })}
                data-zone={`map:${map}`}
                onPointerDown={organizer.grab('maps', map)}
            >
                <Grip organizer={organizer} kind="maps" id={map} name={names.map(map)} />
                <button
                    type="button"
                    className={css.name}
                    aria-current={map === currentMap}
                    onClick={(event) => organizer.clickMap(map, event) && onOpen(map)}
                >
                    {label(map)}
                </button>
            </div>
            {map === currentMap && currentDetail}
        </div>
    )

    const heading = (section: Section) => {
        const name = section.name ?? 'No heading'
        const open = isOpen(section)
        const zone = `${open ? 'head' : 'closed'}:${section.id}`
        const toggle = () =>
            open ? setCollapsed((ids) => [...ids, section.id]) : expand(section.id)
        return (
            <div
                className={classNames(css.row, css.heading, edgeClasses(organizer.mark(zone)), {
                    [css.held]: organizer.isHeld('section', section.id),
                })}
                data-zone={zone}
                onPointerDown={
                    isUnsaved(section) ? undefined : organizer.grab('section', section.id)
                }
            >
                {!isUnsaved(section) && (
                    <Grip organizer={organizer} kind="section" id={section.id} name={name} />
                )}
                <button
                    type="button"
                    className={css.toggle}
                    data-no-drag
                    aria-label={`${open ? 'Collapse' : 'Expand'} ${name}`}
                    aria-expanded={open}
                    onClick={toggle}
                >
                    <svg
                        aria-hidden="true"
                        width="16"
                        height="16"
                        viewBox="0 0 16 16"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                    >
                        <path d={open ? 'M3 6l5 5 5-5' : 'M6 3l5 5-5 5'} />
                    </svg>
                </button>
                {renaming === section.id ? (
                    <NameInput
                        label={`Rename ${name}`}
                        initial={section.name ?? ''}
                        onDone={(newName) => {
                            setRenaming(undefined)
                            if (newName && newName !== section.name) {
                                organizer.run(`Renamed “${name}” to “${newName}”`, () =>
                                    renameSubcategory({ id: section.id, name: newName }).unwrap()
                                )
                            }
                        }}
                    />
                ) : (
                    <button
                        type="button"
                        className={classNames(css.name, { [css.untitled]: section.name === null })}
                        title="Double-click to rename"
                        onClick={() => !organizer.justDragged() && toggle()}
                        onDoubleClick={() =>
                            !busy && !isUnsaved(section) && setRenaming(section.id)
                        }
                    >
                        {name}
                    </button>
                )}
                <span className={css.count}>
                    {section.maps.length} map{section.maps.length === 1 ? '' : 's'}
                </span>
                {!isUnsaved(section) && (
                    <button
                        type="button"
                        className={css.icon}
                        data-no-drag
                        aria-label={`Delete subcategory ${name}`}
                        title="Delete subcategory"
                        onClick={() =>
                            organizer.run(`Deleted subcategory “${name}”`, () =>
                                deleteSubcategory(section.id).unwrap()
                            )
                        }
                    >
                        <svg
                            aria-hidden="true"
                            width="16"
                            height="16"
                            viewBox="0 0 16 16"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                        >
                            <path d="M4 4l8 8M12 4l-8 8" />
                        </svg>
                    </button>
                )}
            </div>
        )
    }

    return (
        <div
            className={classNames(css.list, edgeClasses(organizer.mark(`list:${tab}`)))}
            data-zone={`list:${tab}`}
        >
            {tab === DRAFTS && tree?.drafts.map(mapRow)}
            {tab === DRAFTS && tree?.drafts.length === 0 && (
                <div className={classNames(css.row, css.empty)}>
                    No drafts. Drop a map here to unpublish it.
                </div>
            )}
            {tab !== DRAFTS &&
                sections.map((section) => (
                    <section
                        key={section.id}
                        aria-label={section.name ?? 'No heading'}
                        className={classNames(
                            css.section,
                            edgeClasses(organizer.mark(`section:${section.id}`)),
                            { [css.dragged]: organizer.isDragged('section', section.id) }
                        )}
                        data-zone={`section:${section.id}`}
                    >
                        {heading(section)}
                        {isOpen(section) && (
                            <div className={css.maps}>
                                {section.maps.map(mapRow)}
                                {section.maps.length === 0 && (
                                    <div
                                        className={classNames(
                                            css.row,
                                            css.empty,
                                            edgeClasses(organizer.mark(`empty:${section.id}`))
                                        )}
                                        data-zone={`empty:${section.id}`}
                                    >
                                        Empty. Drop maps here.
                                    </div>
                                )}
                            </div>
                        )}
                    </section>
                ))}
            {tab !== DRAFTS && tree && sections.length === 0 && (
                <div className={classNames(css.row, css.empty)}>
                    No maps in this tab yet. Drop maps here.
                </div>
            )}
            {tab !== DRAFTS && tree && (
                <div
                    className={classNames(css.row, edgeClasses(organizer.mark(`new:${tab}`)))}
                    data-zone={`new:${tab}`}
                >
                    {adding ? (
                        <NameInput
                            label="Name of the new subcategory"
                            initial=""
                            placeholder="Subcategory name, then Enter"
                            onDone={(name) => {
                                setAdding(false)
                                if (name) {
                                    organizer.run(`Added subcategory “${name}”`, () =>
                                        createSubcategory({ category: tab, name }).unwrap()
                                    )
                                }
                            }}
                        />
                    ) : (
                        <button
                            type="button"
                            className={css.add}
                            onClick={() => !busy && setAdding(true)}
                        >
                            <svg
                                aria-hidden="true"
                                width="16"
                                height="16"
                                viewBox="0 0 16 16"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                                strokeLinecap="round"
                            >
                                <path d="M8 3v10M3 8h10" />
                            </svg>
                            New subcategory
                        </button>
                    )}
                </div>
            )}
            {children}
        </div>
    )
}

export default MapList
