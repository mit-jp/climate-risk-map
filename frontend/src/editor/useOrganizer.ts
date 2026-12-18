import {
    KeyboardEvent,
    MouseEvent,
    PointerEvent,
    useEffect,
    useMemo,
    useRef,
    useState,
} from 'react'
import { useStore } from 'react-redux'
import {
    TabId,
    mapApi,
    useDeleteSubcategoryMutation,
    useGetMapVisualizationsQuery,
    useGetSubcategoriesQuery,
    useGetTabsQuery,
    useOrderMapVisualizationsMutation,
    useOrderSubcategoriesMutation,
    useOrderTabsMutation,
    usePublishMapVisualizationMutation,
    useUnpublishMapVisualizationMutation,
} from '../MapApi'
import { MapVisualizationId } from '../MapVisualization'
import { RootState } from '../store'
import {
    DRAFTS,
    Direction,
    Dragged,
    Names,
    Op,
    Target,
    Tree,
    buildTree,
    describeMove,
    findMap,
    findSection,
    inTreeOrder,
    label,
    planSave,
    position,
    step,
    targetFor,
} from './organize'

export type Kind = Dragged['kind']
export type Status =
    | { state: 'idle' }
    | { state: 'saving' }
    | { state: 'saved'; message: string; undo?: Tree }
    | { state: 'error'; message: string }

const DRAG_THRESHOLD = 6
const SPRING_DELAY = 650
const SCROLL_EDGE = 56
const SCROLL_SPEED = 16
const KEYS: Record<string, Direction> = {
    ArrowUp: 'up',
    ArrowDown: 'down',
    ArrowLeft: 'left',
    ArrowRight: 'right',
}

export const gripId = (kind: Kind, id: number) => `grip-${kind}-${id}`

const serverMessage = (error: unknown) => {
    const data = (error as { data?: unknown } | undefined)?.data
    return typeof data === 'string' && data.length > 0
        ? data
        : 'The server did not save this change. Reload and try again.'
}

const past = (verb: string) =>
    `${verb[0].toUpperCase()}${verb.slice(1)}${verb.endsWith('e') ? 'd' : 'ed'}`

const targetKey = (target: Target | undefined) =>
    target ? `${target.zone}|${target.edge}|${target.ok}` : ''

const scrollNear = (x: number, y: number) => {
    const pull = (low: number, high: number, value: number) => {
        if (value < low + SCROLL_EDGE) return -(1 - Math.max(0, value - low) / SCROLL_EDGE)
        if (value > high - SCROLL_EDGE) return 1 - Math.max(0, high - value) / SCROLL_EDGE
        return 0
    }
    let element = document.elementFromPoint(x, y)
    while (element && element !== document.body && element !== document.documentElement) {
        const scrolls = /(auto|scroll)/.test(getComputedStyle(element).overflowY)
        if (scrolls && element.scrollHeight > element.clientHeight + 1) {
            const { top, bottom } = element.getBoundingClientRect()
            const before = element.scrollTop
            element.scrollTop = before + pull(top, bottom, y) * SCROLL_SPEED
            if (element.scrollTop !== before) return true
        }
        element = element.parentElement
    }
    const before = window.scrollY
    if (y < 40) window.scrollBy(0, -12)
    if (y > window.innerHeight - 40) window.scrollBy(0, 12)
    return window.scrollY !== before
}

/**
 * Drag-and-drop for the editor's tabs, subcategories and maps: pointer drags,
 * keyboard drags, multi-select, saving and undo. Drop zones are elements with
 * a `data-zone` attribute inside the element that gets `rootProps`.
 */
export default function useOrganizer(viewedTab: TabId | undefined, showTab: (tab: TabId) => void) {
    const store = useStore<RootState>()
    const tabsQuery = useGetTabsQuery(true)
    const subcategoriesQuery = useGetSubcategoriesQuery(undefined)
    const mapsQuery = useGetMapVisualizationsQuery({ includeDrafts: true })
    const [orderTabs] = useOrderTabsMutation()
    const [orderSubcategories] = useOrderSubcategoriesMutation()
    const [orderMaps] = useOrderMapVisualizationsMutation()
    const [publish] = usePublishMapVisualizationMutation()
    const [unpublish] = useUnpublishMapVisualizationMutation()
    const [deleteSubcategory] = useDeleteSubcategoryMutation()

    const { data: tabs } = tabsQuery
    const { data: subcategories } = subcategoriesQuery
    const { data: maps } = mapsQuery
    const saved = useMemo(
        () => (tabs && subcategories && maps ? buildTree(tabs, subcategories, maps) : undefined),
        [tabs, subcategories, maps]
    )
    const names = useMemo<Names>(() => {
        const mapNames = new Map(
            Object.values(maps ?? {})
                .flatMap((byId) => Object.values(byId))
                .map((map) => [map.id, map.displayName])
        )
        return {
            map: (id) => mapNames.get(id) ?? 'Untitled map',
            tab: (id) => tabs?.find((tab) => tab.id === id)?.name ?? '',
        }
    }, [maps, tabs])

    const [optimistic, setOptimistic] = useState<Tree>()
    const [held, setHeld] = useState<{ item: Dragged; tree: Tree; grip: string; from?: TabId }>()
    const [drag, setDrag] = useState<{ item: Dragged; text: string }>()
    const [over, setOver] = useState<Target>()
    const [picked, setPicked] = useState<MapVisualizationId[]>([])
    const [status, setStatus] = useState<Status>({ state: 'idle' })
    const [live, setLive] = useState('')
    const tree = held?.tree ?? optimistic ?? saved

    const root = useRef<HTMLDivElement>(null)
    const ghost = useRef<HTMLDivElement>(null)
    const pointer = useRef<{
        kind: Kind
        id: number
        x: number
        y: number
        pointerId: number
        started: boolean
    }>()
    const at = useRef({ x: 0, y: 0 })
    const dragging = useRef<Dragged>()
    const overRef = useRef<Target>()
    const frame = useRef(0)
    const spring = useRef(0)
    const endedAt = useRef(0)
    const anchor = useRef<MapVisualizationId>()
    const refocus = useRef<string>()
    const latest = useRef({ tree, saved, viewedTab, held, showTab })
    latest.current = { tree, saved, viewedTab, held, showTab }

    // A refetch() promise resolves at once when the query is already loading,
    // so I watch the store to learn when the fresh lists have arrived.
    const refetch = () => {
        const loading = () =>
            [
                mapApi.endpoints.getTabs.select(true),
                mapApi.endpoints.getSubcategories.select(undefined),
                mapApi.endpoints.getMapVisualizations.select({ includeDrafts: true }),
            ].some((select) => select(store.getState()).isLoading)
        tabsQuery.refetch()
        subcategoriesQuery.refetch()
        mapsQuery.refetch()
        return new Promise<void>((resolve) => {
            const unsubscribe = store.subscribe(() => {
                if (loading()) return
                unsubscribe()
                resolve()
            })
            if (!loading()) {
                unsubscribe()
                resolve()
            }
        })
    }

    const run = async (
        message: string,
        action: () => Promise<unknown>,
        change?: { undo?: Tree; target: Tree }
    ) => {
        setStatus({ state: 'saving' })
        setOptimistic(change?.target)
        setLive(`${message}. Saving.`)
        try {
            await action()
            await refetch()
            setStatus({ state: 'saved', message, undo: change?.undo })
            setLive(`${message}. Saved.`)
        } catch (error) {
            await refetch()
            setStatus({ state: 'error', message: serverMessage(error) })
            setLive('Not saved. Everything is back where it was.')
        } finally {
            setOptimistic(undefined)
        }
    }

    const send = (op: Op): Promise<unknown> => {
        switch (op.type) {
            case 'tabOrder':
                return orderTabs(op.tabs).unwrap()
            case 'unpublish':
                return unpublish(op.map).unwrap()
            case 'publish':
                return publish({ mapVisualization: op.map, category: op.tab }).unwrap()
            case 'mapOrder':
                return orderMaps({ subcategory: op.section, mapVisualizations: op.maps }).unwrap()
            case 'deleteSection':
                return deleteSubcategory(op.section).unwrap()
            default:
                return orderSubcategories({ tab: op.tab, subcategories: op.sections }).unwrap()
        }
    }

    const save = (message: string, target: Tree, undoable: boolean) => {
        const base = latest.current.saved
        if (!base) return false
        const ops = planSave(base, target)
        if (ops.length === 0) return false
        run(
            message,
            () =>
                ops.reduce<Promise<unknown>>(
                    (done, op) => done.then(() => send(op)),
                    Promise.resolve()
                ),
            { undo: undoable ? base : undefined, target }
        )
        return true
    }

    const commit = (item: Dragged, target: Tree) => {
        const base = latest.current.saved
        if (!base) return
        const { verb, rest } = describeMove(base, target, item, names)
        if (!save(`${past(verb)} ${rest}`, target, true)) {
            setLive(`${label(base, item, names)} is back where it started.`)
        }
    }

    const undo = () => {
        if (
            status.state === 'saved' &&
            status.undo &&
            !save('Undid the last move', status.undo, false)
        ) {
            setStatus({ state: 'idle' })
        }
    }

    const pick = (kind: Kind, id: number): Dragged => {
        if (kind !== 'maps') return { kind, id }
        if (!picked.includes(id)) {
            setPicked([id])
            anchor.current = id
            return { kind, ids: [id] }
        }
        return { kind, ids: tree ? inTreeOrder(tree, picked) : picked }
    }

    const ghostText = (item: Dragged) => {
        if (item.kind === 'tab') return `${names.tab(item.id)} · tab`
        if (item.kind === 'maps') {
            return item.ids.length === 1 ? names.map(item.ids[0]) : `${item.ids.length} maps`
        }
        const section = tree && findSection(tree, item.id)?.section
        const count = section?.maps.length ?? 0
        return `${section?.name ?? 'No heading'} · ${count} map${count === 1 ? '' : 's'}`
    }

    const hit = (item: Dragged, current: Tree) => {
        const { x, y } = at.current
        let zone = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-zone]')
        while (zone) {
            const { left, top, width, height } = zone.getBoundingClientRect()
            const target = targetFor(current, item, zone.dataset.zone ?? '', {
                x: (x - left) / width,
                y: (y - top) / height,
            })
            if (target === 'none') return undefined
            if (target) return target
            zone = zone.parentElement?.closest<HTMLElement>('[data-zone]')
        }
        return undefined
    }

    const track = () => {
        const item = dragging.current
        const current = latest.current.saved
        if (!item || !current) return
        if (ghost.current) {
            ghost.current.style.transform = `translate(${at.current.x + 14}px, ${
                at.current.y + 12
            }px)`
        }
        const target = hit(item, current)
        const changed = targetKey(target) !== targetKey(overRef.current)
        overRef.current = target
        if (!changed) return
        setOver(target)
        window.clearTimeout(spring.current)
        if (target?.ok && target.spring !== undefined) {
            const tab = target.spring
            spring.current = window.setTimeout(() => {
                const still = targetKey(overRef.current) === targetKey(target)
                if (dragging.current && still && latest.current.viewedTab !== tab) {
                    latest.current.showTab(tab)
                }
            }, SPRING_DELAY)
        }
    }

    const end = (apply: boolean, pointerId: number) => {
        const item = dragging.current
        const target = overRef.current
        cancelAnimationFrame(frame.current)
        window.clearTimeout(spring.current)
        if (root.current?.hasPointerCapture(pointerId)) {
            root.current.releasePointerCapture(pointerId)
        }
        dragging.current = undefined
        overRef.current = undefined
        endedAt.current = Date.now()
        setDrag(undefined)
        setOver(undefined)
        if (!item) return
        if (apply && target?.ok) commit(item, target.tree)
        else setLive('Move cancelled.')
    }

    const cancel = () => {
        const pointerId = pointer.current?.pointerId
        if (dragging.current && pointerId !== undefined) {
            pointer.current = undefined
            end(false, pointerId)
        }
        const { held: holding, viewedTab: viewing } = latest.current
        if (holding) {
            setHeld(undefined)
            setLive('Move cancelled.')
            if (holding.from !== undefined && holding.from !== viewing) showTab(holding.from)
        }
    }
    const cancelRef = useRef(cancel)
    cancelRef.current = cancel

    const dragActive = drag !== undefined
    useEffect(() => {
        if (!dragActive) return undefined
        const onKey = (event: { key: string }) => {
            if (event.key === 'Escape') cancelRef.current()
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
    }, [dragActive])

    useEffect(
        () => () => {
            cancelAnimationFrame(frame.current)
            window.clearTimeout(spring.current)
        },
        []
    )

    useEffect(() => {
        if (!dragging.current && !latest.current.held) setPicked([])
    }, [viewedTab])

    // A row that moves to another section is a new element, and a new element
    // doesn't keep the keyboard focus its predecessor had.
    useEffect(() => {
        if (!refocus.current) return
        const active = document.activeElement
        if (held || !active || active === document.body) {
            document.getElementById(refocus.current)?.focus()
        }
        if (!held && status.state !== 'saving') refocus.current = undefined
    })

    const grab = (kind: Kind, id: number) => (event: PointerEvent) => {
        const element = event.target as Element
        if (held || dragging.current || status.state === 'saving' || !saved) return
        if (event.pointerType === 'mouse' && event.button !== 0) return
        if (event.pointerType !== 'mouse' && !element.closest('[data-grip]')) return
        if (element.closest('input, [data-no-drag]')) return
        pointer.current = {
            kind,
            id,
            x: event.clientX,
            y: event.clientY,
            pointerId: event.pointerId,
            started: false,
        }
    }

    const onPointerMove = (event: PointerEvent) => {
        const down = pointer.current
        if (!down || event.pointerId !== down.pointerId) return
        if (event.pointerType === 'mouse' && event.buttons === 0) {
            pointer.current = undefined
            if (down.started) end(false, down.pointerId)
            return
        }
        at.current = { x: event.clientX, y: event.clientY }
        if (!down.started) {
            const moved = Math.abs(event.clientX - down.x) + Math.abs(event.clientY - down.y)
            if (moved < DRAG_THRESHOLD) return
            down.started = true
            root.current?.setPointerCapture(down.pointerId)
            window.getSelection()?.removeAllRanges()
            const item = pick(down.kind, down.id)
            dragging.current = item
            setDrag({ item, text: ghostText(item) })
            setStatus({ state: 'idle' })
            const tick = () => {
                if (scrollNear(at.current.x, at.current.y)) track()
                frame.current = requestAnimationFrame(tick)
            }
            frame.current = requestAnimationFrame(tick)
        }
        track()
    }

    const onPointerUp = (event: PointerEvent) => {
        const down = pointer.current
        if (!down || event.pointerId !== down.pointerId) return
        pointer.current = undefined
        if (!down.started) return
        at.current = { x: event.clientX, y: event.clientY }
        track()
        end(true, down.pointerId)
    }

    const onPointerCancel = () => {
        const down = pointer.current
        pointer.current = undefined
        if (down?.started) end(false, down.pointerId)
    }

    const gripKey = (kind: Kind, id: number) => (event: KeyboardEvent) => {
        const grip = gripId(kind, id)
        const mine = held?.grip === grip
        if (event.key === ' ' || event.key === 'Enter') {
            event.preventDefault()
            if (held && mine) {
                setHeld(undefined)
                commit(held.item, held.tree)
            } else if (!held && !dragging.current && status.state !== 'saving' && saved) {
                const item = pick(kind, id)
                refocus.current = grip
                setHeld({ item, tree: saved, grip, from: viewedTab })
                setStatus({ state: 'idle' })
                setLive(
                    `${label(saved, item, names)} picked up. ` +
                        'Arrow keys move it, Space drops, Escape cancels.'
                )
            }
            return
        }
        if (!held || !mine) return
        if (event.key === 'Escape') {
            event.preventDefault()
            cancel()
            return
        }
        const direction = KEYS[event.key]
        if (!direction) return
        event.preventDefault()
        const next = step(held.tree, held.item, direction)
        setHeld({ ...held, tree: next })
        setLive(position(next, held.item, names))
        const home =
            held.item.kind === 'maps'
                ? findMap(next, held.item.ids[0])?.tab
                : held.item.kind === 'section' && findSection(next, held.item.id)?.tab
        if (typeof home === 'number' && home !== viewedTab) showTab(home)
    }

    /** Returns whether this was a plain click, the kind that opens the map. */
    const clickMap = (id: MapVisualizationId, event: MouseEvent) => {
        if (Date.now() - endedAt.current < 80 || held) return false
        if (event.metaKey || event.ctrlKey) {
            setPicked(picked.includes(id) ? picked.filter((p) => p !== id) : [...picked, id])
            anchor.current = id
            return false
        }
        if (event.shiftKey && anchor.current !== undefined && tree) {
            const visible =
                viewedTab === DRAFTS
                    ? tree.drafts
                    : tree.tabs
                          .find((tab) => tab.id === viewedTab)
                          ?.sections.flatMap((section) => section.maps) ?? []
            const from = visible.indexOf(anchor.current)
            const to = visible.indexOf(id)
            setPicked(
                from >= 0 && to >= 0
                    ? visible.slice(Math.min(from, to), Math.max(from, to) + 1)
                    : [id]
            )
            return false
        }
        setPicked([id])
        anchor.current = id
        return true
    }

    let hint: string | undefined
    if (drag && saved) {
        if (over && !over.ok) hint = over.hint
        else if (over) {
            const { verb, rest } = describeMove(saved, over.tree, drag.item, names)
            hint = `Drop to ${verb} ${rest}.`
        } else hint = `Dragging ${label(saved, drag.item, names)}. Press Escape to cancel.`
    } else if (held) {
        hint =
            `${label(held.tree, held.item, names)} is picked up. ` +
            'Arrow keys move it, Space drops, Escape cancels.'
    }

    const moving = drag?.item ?? held?.item
    const isMoving = (kind: Kind, id: number) => {
        if (!moving || moving.kind !== kind) return false
        return moving.kind === 'maps' ? moving.ids.includes(id) : moving.id === id
    }

    return {
        tree,
        names,
        picked,
        status,
        live,
        hint,
        refused: drag !== undefined && over !== undefined && !over.ok,
        dragging: drag !== undefined,
        holding: held !== undefined,
        ghost: drag && {
            ref: ghost,
            text: drag.text,
            style: { transform: `translate(${at.current.x + 14}px, ${at.current.y + 12}px)` },
        },
        rootProps: {
            ref: root,
            onPointerMove,
            onPointerUp,
            onPointerCancel,
            onKeyDown: (event: KeyboardEvent) => {
                if (event.key === 'Escape' && held) cancel()
            },
        },
        grab,
        gripKey,
        clickMap,
        /** True right after a drag, when the browser may still fire a click. */
        justDragged: () => Date.now() - endedAt.current < 80,
        /** 'before', 'after' or 'into' when the drop would land on this zone; 'bad' when refused. */
        mark: (zone: string) => {
            if (over?.zone !== zone) return undefined
            return over.ok ? over.edge : 'bad'
        },
        isDragged: (kind: Kind, id: number) => drag !== undefined && isMoving(kind, id),
        isHeld: (kind: Kind, id: number) => held !== undefined && isMoving(kind, id),
        run: (message: string, action: () => Promise<unknown>) => run(message, action),
        undo,
        dismiss: () => setStatus({ state: 'idle' }),
    }
}

export type Organizer = ReturnType<typeof useOrganizer>
