import { Subcategory, Tab, TabId } from '../MapApi'
import { MapVisualization, MapVisualizationId } from '../MapVisualization'

export const DRAFTS: TabId = -1

export type Section = { id: number; name: string | null; maps: MapVisualizationId[] }
export type Tree = {
    tabs: { id: TabId; sections: Section[] }[]
    drafts: MapVisualizationId[]
}
export type Dragged =
    | { kind: 'maps'; ids: MapVisualizationId[] }
    | { kind: 'section'; id: number }
    | { kind: 'tab'; id: TabId }
export type Direction = 'up' | 'down' | 'left' | 'right'
export type MapDestination = { section: number; index: number } | { tab: TabId }
export type Names = { map: (id: MapVisualizationId) => string; tab: (id: TabId) => string }
export type Target =
    | { zone: string; edge: 'before' | 'after' | 'into'; ok: true; tree: Tree; spring?: TabId }
    | { zone: string; edge: 'into'; ok: false; hint: string }
export type Op =
    | { type: 'tabOrder'; tabs: TabId[] }
    | { type: 'unpublish'; map: MapVisualizationId }
    | { type: 'publish'; map: MapVisualizationId; tab: TabId }
    | { type: 'mapOrder'; section: number; maps: MapVisualizationId[] }
    | { type: 'deleteSection'; section: number }
    | { type: 'sectionOrder'; tab: TabId; sections: number[] }

// A map dropped on a tab that has no untitled subcategory lands in a section
// the server has yet to create. I give that section the id -tab until then.
export const isUnsaved = (section: Section) => section.id < 0

export const buildTree = (
    tabs: Tab[],
    subcategories: Subcategory[],
    maps: Record<TabId, Record<MapVisualizationId, MapVisualization>>
): Tree => {
    const inOrder = (tab: TabId) =>
        Object.values(maps[tab] ?? {}).sort((a, b) => a.order - b.order || a.id - b.id)
    return {
        tabs: tabs
            .filter((tab) => tab.id !== DRAFTS)
            .map((tab) => ({
                id: tab.id,
                sections: subcategories
                    .filter((subcategory) => subcategory.category === tab.id)
                    .sort((a, b) => a.order - b.order)
                    .map(({ id, name }) => ({
                        id,
                        name,
                        maps: inOrder(tab.id)
                            .filter((map) => map.subcategory === id)
                            .map((map) => map.id),
                    })),
            })),
        drafts: inOrder(DRAFTS).map((map) => map.id),
    }
}

const clone = (tree: Tree): Tree => ({
    tabs: tree.tabs.map((tab) => ({
        id: tab.id,
        sections: tab.sections.map((section) => ({ ...section, maps: [...section.maps] })),
    })),
    drafts: [...tree.drafts],
})

const mapLists = (tree: Tree) => [
    ...tree.tabs.flatMap((tab) => tab.sections.map((section) => section.maps)),
    tree.drafts,
]

const remove = (list: number[], ids: number[]) =>
    list.splice(0, list.length, ...list.filter((id) => !ids.includes(id)))

const same = (a: number[], b: number[]) => a.length === b.length && a.every((x, i) => x === b[i])

export const sameTree = (a: Tree, b: Tree) => JSON.stringify(a) === JSON.stringify(b)

export const findSection = (tree: Tree, id: number) => {
    const tab = tree.tabs.find((t) => t.sections.some((section) => section.id === id))
    if (!tab) return undefined
    const index = tab.sections.findIndex((section) => section.id === id)
    return { tab: tab.id, index, section: tab.sections[index], sections: tab.sections }
}

export const findMap = (tree: Tree, id: MapVisualizationId) => {
    const draft = tree.drafts.indexOf(id)
    if (draft >= 0) return { tab: DRAFTS, index: draft, section: undefined }
    const tab = tree.tabs.find((t) => t.sections.some((section) => section.maps.includes(id)))
    const section = tab?.sections.find((s) => s.maps.includes(id))
    if (!tab || !section) return undefined
    return { tab: tab.id, index: section.maps.indexOf(id), section }
}

export const inTreeOrder = (tree: Tree, ids: MapVisualizationId[]) =>
    mapLists(tree)
        .flat()
        .filter((id) => ids.includes(id))

export const moveMaps = (tree: Tree, ids: MapVisualizationId[], to: MapDestination): Tree => {
    const next = clone(tree)
    const picked = inTreeOrder(tree, ids)
    let list: number[] | undefined
    let index = -1
    if ('section' in to) {
        list = findSection(next, to.section)?.section.maps
        index = to.index
    } else if (to.tab === DRAFTS) {
        list = next.drafts
    } else {
        const tab = next.tabs.find((t) => t.id === to.tab)
        let untitled = tab?.sections.find((section) => section.name === null)
        if (tab && !untitled) {
            untitled = { id: -tab.id, name: null, maps: [] }
            tab.sections.push(untitled)
        }
        list = untitled?.maps
    }
    if (!list) return tree
    let k = index < 0 ? list.length : index
    while (k < list.length && picked.includes(list[k])) k += 1
    const anchor: number | undefined = list[k]
    mapLists(next).forEach((maps) => remove(maps, picked))
    list.splice(anchor === undefined ? list.length : list.indexOf(anchor), 0, ...picked)
    return {
        ...next,
        tabs: next.tabs.map((tab) => ({
            ...tab,
            sections: tab.sections.filter((s) => !isUnsaved(s) || s.maps.length > 0),
        })),
    }
}

export const moveSection = (tree: Tree, id: number, tabId: TabId, index: number): Tree => {
    const next = clone(tree)
    const from = findSection(next, id)
    const sections = next.tabs.find((tab) => tab.id === tabId)?.sections
    if (!from || !sections) return tree
    let k = index < 0 ? sections.length : index
    while (k < sections.length && sections[k].id === id) k += 1
    const anchor: Section | undefined = sections[k]
    from.sections.splice(from.index, 1)
    sections.splice(anchor ? sections.indexOf(anchor) : sections.length, 0, from.section)
    return next
}

export const moveTab = (tree: Tree, id: TabId, index: number): Tree => {
    const tab = tree.tabs.find((t) => t.id === id)
    if (!tab) return tree
    let k = index < 0 ? tree.tabs.length : index
    while (k < tree.tabs.length && tree.tabs[k].id === id) k += 1
    const anchor: Tree['tabs'][number] | undefined = tree.tabs[k]
    const tabs = tree.tabs.filter((t) => t.id !== id)
    tabs.splice(anchor ? tabs.indexOf(anchor) : tabs.length, 0, tab)
    return { ...tree, tabs }
}

/** One keyboard step of a picked-up item. */
export const step = (tree: Tree, item: Dragged, direction: Direction): Tree => {
    const back = direction === 'up' || direction === 'left'
    const sideways = direction === 'left' || direction === 'right'
    if (item.kind === 'tab') {
        const index = tree.tabs.findIndex((tab) => tab.id === item.id)
        const to = index + (back ? -1 : 1)
        return to < 0 || to >= tree.tabs.length ? tree : moveTab(tree, item.id, back ? to : to + 1)
    }
    if (item.kind === 'section') {
        const at = findSection(tree, item.id)
        if (!at) return tree
        if (sideways) {
            const tab = tree.tabs[tree.tabs.findIndex((t) => t.id === at.tab) + (back ? -1 : 1)]
            return tab ? moveSection(tree, item.id, tab.id, -1) : tree
        }
        const to = at.index + (back ? -1 : 1)
        return to < 0 || to >= at.sections.length
            ? tree
            : moveSection(tree, item.id, at.tab, back ? to : to + 1)
    }
    const ids = inTreeOrder(tree, item.ids)
    const at = findMap(tree, ids[0])
    if (!at) return tree
    if (sideways) {
        const order = [...tree.tabs.map((tab) => tab.id), DRAFTS]
        const tab: TabId | undefined = order[order.indexOf(at.tab) + (back ? -1 : 1)]
        return tab === undefined ? tree : moveMaps(tree, ids, { tab })
    }
    if (!at.section) return tree
    const { sections = [], index: sectionIndex = 0 } = findSection(tree, at.section.id) ?? {}
    const list = at.section.maps
    if (back) {
        const previous = sections[sectionIndex - 1]
        if (at.index > 0)
            return moveMaps(tree, ids, { section: at.section.id, index: at.index - 1 })
        return previous
            ? moveMaps(tree, ids, { section: previous.id, index: -1 })
            : moveMaps(tree, ids, { section: at.section.id, index: 0 })
    }
    let j = at.index
    while (j < list.length && ids.includes(list[j])) j += 1
    const following = sections[sectionIndex + 1]
    if (j < list.length) return moveMaps(tree, ids, { section: at.section.id, index: j + 1 })
    return following
        ? moveMaps(tree, ids, { section: following.id, index: 0 })
        : moveMaps(tree, ids, { section: at.section.id, index: -1 })
}

/**
 * What dropping `item` on a drop zone does. `at` is the pointer's position
 * inside the zone, from 0 to 1 on each axis. 'none' means the zone swallows
 * the drop; undefined means the zone's parent decides.
 */
export const targetFor = (
    tree: Tree,
    item: Dragged,
    zone: string,
    at: { x: number; y: number }
): Target | 'none' | undefined => {
    const [kind, rawId] = zone.split(':')
    const id = Number(rawId)
    if (item.kind === 'maps') {
        const into = (to: MapDestination, spring?: TabId): Target => ({
            zone,
            edge: 'into',
            ok: true,
            tree: moveMaps(tree, item.ids, to),
            spring,
        })
        const onlyDrafts = item.ids.every((map) => tree.drafts.includes(map))
        if (kind === 'map') {
            if (item.ids.includes(id)) return 'none'
            const found = findMap(tree, id)
            if (!found?.section) return undefined
            const after = at.y > 0.5
            return {
                zone,
                edge: after ? 'after' : 'before',
                ok: true,
                tree: moveMaps(tree, item.ids, {
                    section: found.section.id,
                    index: found.index + (after ? 1 : 0),
                }),
            }
        }
        if (kind === 'head') return into({ section: id, index: 0 })
        if (kind === 'empty') return into({ section: id, index: -1 })
        if (kind === 'tab') return id === DRAFTS && onlyDrafts ? 'none' : into({ tab: id }, id)
        if (kind === 'list') {
            if (id === DRAFTS) return onlyDrafts ? 'none' : into({ tab: DRAFTS })
            const tab = tree.tabs.find((t) => t.id === id)
            return tab && tab.sections.length === 0 ? into({ tab: id }) : undefined
        }
        return undefined
    }
    if (item.kind === 'section') {
        if (kind === 'tab' && id === DRAFTS) {
            return {
                zone,
                edge: 'into',
                ok: false,
                hint: 'A subcategory has to live in a tab. Drag its maps here instead.',
            }
        }
        if (kind === 'tab') {
            const tab = moveSection(tree, item.id, id, -1)
            return { zone, edge: 'into', ok: true, tree: tab, spring: id }
        }
        if (kind === 'new') {
            return { zone, edge: 'before', ok: true, tree: moveSection(tree, item.id, id, -1) }
        }
        if (kind === 'section') {
            if (id === item.id) return 'none'
            const found = findSection(tree, id)
            if (!found) return undefined
            const after = at.y > 0.5
            return {
                zone,
                edge: after ? 'after' : 'before',
                ok: true,
                tree: moveSection(tree, item.id, found.tab, found.index + (after ? 1 : 0)),
            }
        }
        return undefined
    }
    if (kind !== 'tab') return undefined
    if (id === item.id) return 'none'
    if (id === DRAFTS) return { zone, edge: 'before', ok: true, tree: moveTab(tree, item.id, -1) }
    const after = at.x > 0.5
    const index = tree.tabs.findIndex((tab) => tab.id === id)
    return {
        zone,
        edge: after ? 'after' : 'before',
        ok: true,
        tree: moveTab(tree, item.id, index + (after ? 1 : 0)),
    }
}

const quote = (name: string) => `“${name}”`
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`

export const label = (tree: Tree, item: Dragged, names: Names) => {
    if (item.kind === 'tab') return quote(names.tab(item.id))
    if (item.kind === 'section') {
        return quote(findSection(tree, item.id)?.section.name ?? 'No heading')
    }
    return item.ids.length === 1 ? quote(names.map(item.ids[0])) : `${item.ids.length} maps`
}

const place = (tree: Tree, map: MapVisualizationId, names: Names) => {
    const found = findMap(tree, map)
    if (!found?.section) return 'Drafts'
    const tab = quote(names.tab(found.tab))
    return found.section.name === null ? tab : `${quote(found.section.name)} in ${tab}`
}

/** The move from `before` to `after` as a verb and its object: "move", "“Water” to “land”". */
export const describeMove = (before: Tree, after: Tree, item: Dragged, names: Names) => {
    const name = label(after, item, names)
    if (item.kind === 'tab') return { verb: 'move', rest: `the ${name} tab` }
    if (item.kind === 'section') {
        const from = findSection(before, item.id)
        const to = findSection(after, item.id)
        const tab = quote(names.tab(to?.tab ?? DRAFTS))
        if (from?.tab === to?.tab) return { verb: 'reorder', rest: `${name} in ${tab}` }
        const maps = plural(to?.section.maps.length ?? 0, 'map')
        return { verb: 'move', rest: `${name} and its ${maps} to ${tab}` }
    }
    const from = item.ids.map((map) => findMap(before, map))
    const to = findMap(after, item.ids[0])
    const where = place(after, item.ids[0], names)
    if (to?.tab === DRAFTS) return { verb: 'unpublish', rest: name }
    if (from.every((f) => f?.tab === DRAFTS))
        return { verb: 'publish', rest: `${name} to ${where}` }
    if (from.every((f) => f?.section?.id === to?.section?.id)) {
        return { verb: 'reorder', rest: `${name} in ${where}` }
    }
    return { verb: 'move', rest: `${name} to ${where}` }
}

export const position = (tree: Tree, item: Dragged, names: Names) => {
    if (item.kind === 'tab') {
        const index = tree.tabs.findIndex((tab) => tab.id === item.id)
        return `Tab ${index + 1} of ${tree.tabs.length}.`
    }
    if (item.kind === 'section') {
        const found = findSection(tree, item.id)
        if (!found) return ''
        const tab = quote(names.tab(found.tab))
        return `Subcategory ${found.index + 1} of ${found.sections.length} in ${tab}.`
    }
    const found = findMap(tree, item.ids[0])
    if (!found) return ''
    if (!found.section) return 'In Drafts.'
    const total = found.section.maps.length
    return `Position ${found.index + 1} of ${total} in ${place(tree, item.ids[0], names)}.`
}

const settle = <T>(items: T[], apply: (item: T) => 'done' | 'wait') => {
    const waiting = items.filter((item) => apply(item) === 'wait')
    if (waiting.length > 0 && waiting.length < items.length) settle(waiting, apply)
}

/**
 * The requests that turn `current` into `target`. Each order request must list
 * everything its container holds when it arrives, so a container that takes
 * things in goes before the container that gives them up.
 */
export const planSave = (current: Tree, target: Tree): Op[] => {
    const ops: Op[] = []
    const now = clone(current)
    const take = (ids: number[]) => mapLists(now).forEach((list) => remove(list, ids))
    const nowSections = () => now.tabs.flatMap((tab) => tab.sections)

    const tabIds = (tree: Tree) => tree.tabs.map((tab) => tab.id)
    if (!same(tabIds(current), tabIds(target))) ops.push({ type: 'tabOrder', tabs: tabIds(target) })

    target.drafts
        .filter((map) => !current.drafts.includes(map))
        .forEach((map) => {
            ops.push({ type: 'unpublish', map })
            take([map])
            now.drafts.push(map)
        })

    target.tabs.forEach((tab) =>
        tab.sections.filter(isUnsaved).forEach((section) =>
            section.maps.forEach((map) => {
                ops.push({ type: 'publish', map, tab: tab.id })
                take([map])
            })
        )
    )

    const saved = target.tabs.flatMap((tab) => tab.sections.filter((s) => !isUnsaved(s)))
    settle(saved, (section) => {
        const existing = nowSections().find((s) => s.id === section.id)
        if (!existing || same(existing.maps, section.maps)) return 'done'
        if (!existing.maps.every((map) => section.maps.includes(map))) return 'wait'
        ops.push({ type: 'mapOrder', section: section.id, maps: section.maps })
        take(section.maps)
        existing.maps = [...section.maps]
        return 'done'
    })

    now.tabs.forEach((tab) => {
        const gone = tab.sections.filter(
            (section) =>
                section.name === null &&
                section.maps.length === 0 &&
                !saved.some((s) => s.id === section.id)
        )
        gone.forEach((section) => ops.push({ type: 'deleteSection', section: section.id }))
        tab.sections.splice(
            0,
            tab.sections.length,
            ...tab.sections.filter((section) => !gone.includes(section))
        )
    })

    settle(target.tabs, (tab) => {
        const existing = now.tabs.find((t) => t.id === tab.id)
        if (!existing) return 'done'
        const want = tab.sections.filter((s) => !isUnsaved(s)).map((s) => s.id)
        const have = existing.sections.map((s) => s.id)
        if (same(have, want)) return 'done'
        if (!have.every((section) => want.includes(section))) return 'wait'
        ops.push({ type: 'sectionOrder', tab: tab.id, sections: want })
        const sections = nowSections().filter((s) => want.includes(s.id))
        now.tabs.forEach((t) =>
            t.sections.splice(
                0,
                t.sections.length,
                ...t.sections.filter((s) => !want.includes(s.id))
            )
        )
        existing.sections = want.flatMap((id) => sections.filter((s) => s.id === id))
        return 'done'
    })

    return ops
}
