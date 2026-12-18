import {
    DRAFTS,
    Names,
    Tree,
    buildTree,
    describeMove,
    moveMaps,
    moveSection,
    moveTab,
    planSave,
    step,
    targetFor,
} from './organize'

// water (tab 1): untitled section 10 [1, 2, 3], "Rivers" section 11 [4, 5]
// land (tab 2): "Forests" section 20 [6]
// empty (tab 3)
// drafts: [7, 8]
const tree = (): Tree => ({
    tabs: [
        {
            id: 1,
            sections: [
                { id: 10, name: null, maps: [1, 2, 3] },
                { id: 11, name: 'Rivers', maps: [4, 5] },
            ],
        },
        { id: 2, sections: [{ id: 20, name: 'Forests', maps: [6] }] },
        { id: 3, sections: [] },
    ],
    drafts: [7, 8],
})

const names: Names = {
    map: (id) => `map ${id}`,
    tab: (id) => ({ 1: 'water', 2: 'land', 3: 'empty' }[id] ?? ''),
}

const maps = (t: Tree, section: number) =>
    t.tabs.flatMap((tab) => tab.sections).find((s) => s.id === section)?.maps

describe('buildTree', () => {
    it('groups maps under their subcategories in order and leaves the Drafts tab out', () => {
        const map = (id: number, subcategory: number | undefined, order: number) =>
            ({ id, subcategory, order } as never)
        const built = buildTree(
            [
                { id: 1, name: 'water', normalized: false, order: 1 },
                { id: DRAFTS, name: 'drafts', normalized: false, order: 0 },
            ],
            [
                { id: 11, category: 1, name: 'Rivers', order: 2 },
                { id: 10, category: 1, name: null, order: 1 },
            ],
            {
                1: { 1: map(1, 10, 2), 2: map(2, 10, 1), 4: map(4, 11, 3) },
                [DRAFTS]: { 7: map(7, undefined, 0) },
            }
        )
        expect(built).toEqual({
            tabs: [
                {
                    id: 1,
                    sections: [
                        { id: 10, name: null, maps: [2, 1] },
                        { id: 11, name: 'Rivers', maps: [4] },
                    ],
                },
            ],
            drafts: [7],
        })
    })
})

describe('moveMaps', () => {
    it('reorders within a section', () => {
        expect(maps(moveMaps(tree(), [1], { section: 10, index: 3 }), 10)).toEqual([2, 3, 1])
        expect(maps(moveMaps(tree(), [3], { section: 10, index: 0 }), 10)).toEqual([3, 1, 2])
    })

    it('leaves a map where it is when dropped on either side of itself', () => {
        expect(moveMaps(tree(), [2], { section: 10, index: 1 })).toEqual(tree())
        expect(moveMaps(tree(), [2], { section: 10, index: 2 })).toEqual(tree())
    })

    it('moves a stack from several places in list order', () => {
        const moved = moveMaps(tree(), [7, 4, 1], { section: 20, index: 0 })
        expect(maps(moved, 20)).toEqual([1, 4, 7, 6])
        expect(maps(moved, 10)).toEqual([2, 3])
        expect(moved.drafts).toEqual([8])
    })

    it('puts a map dropped on a tab at the end of its untitled section', () => {
        expect(maps(moveMaps(tree(), [6], { tab: 1 }), 10)).toEqual([1, 2, 3, 6])
    })

    it('makes an unsaved untitled section in a tab that has none', () => {
        const moved = moveMaps(tree(), [7], { tab: 2 })
        expect(moved.tabs[1].sections).toEqual([
            { id: 20, name: 'Forests', maps: [6] },
            { id: -2, name: null, maps: [7] },
        ])
        expect(moveMaps(moved, [7], { tab: DRAFTS })).toEqual({ ...tree(), drafts: [8, 7] })
    })

    it('unpublishes onto drafts', () => {
        expect(moveMaps(tree(), [4, 5], { tab: DRAFTS }).drafts).toEqual([7, 8, 4, 5])
    })
})

describe('moveSection and moveTab', () => {
    it('reorders sections and carries maps to another tab', () => {
        expect(moveSection(tree(), 11, 1, 0).tabs[0].sections.map((s) => s.id)).toEqual([11, 10])
        const moved = moveSection(tree(), 11, 2, -1)
        expect(moved.tabs[0].sections.map((s) => s.id)).toEqual([10])
        expect(moved.tabs[1].sections).toEqual([
            { id: 20, name: 'Forests', maps: [6] },
            { id: 11, name: 'Rivers', maps: [4, 5] },
        ])
    })

    it('reorders tabs', () => {
        expect(moveTab(tree(), 3, 0).tabs.map((t) => t.id)).toEqual([3, 1, 2])
        expect(moveTab(tree(), 1, -1).tabs.map((t) => t.id)).toEqual([2, 3, 1])
        expect(moveTab(tree(), 2, 1)).toEqual(tree())
    })
})

describe('step', () => {
    it('walks a map down through its section and into the next one', () => {
        const item = { kind: 'maps' as const, ids: [3] }
        const next = step(tree(), item, 'down')
        expect(maps(next, 10)).toEqual([1, 2])
        expect(maps(next, 11)).toEqual([3, 4, 5])
        expect(step(next, item, 'up')).toEqual(tree())
    })

    it('stops at the ends of a tab', () => {
        expect(step(tree(), { kind: 'maps', ids: [1] }, 'up')).toEqual(tree())
        expect(step(tree(), { kind: 'maps', ids: [5] }, 'down')).toEqual(tree())
    })

    it('sends maps to the next tab and on to Drafts', () => {
        const item = { kind: 'maps' as const, ids: [6] }
        const inEmpty = step(tree(), item, 'right')
        expect(inEmpty.tabs[2].sections).toEqual([{ id: -3, name: null, maps: [6] }])
        const drafted = step(inEmpty, item, 'right')
        expect(drafted.drafts).toEqual([7, 8, 6])
        expect(drafted.tabs[2].sections).toEqual([])
        expect(step(drafted, item, 'right')).toEqual(drafted)
    })

    it('moves sections and tabs one place', () => {
        const section = { kind: 'section' as const, id: 10 }
        expect(step(tree(), section, 'down').tabs[0].sections.map((s) => s.id)).toEqual([11, 10])
        expect(step(tree(), section, 'up')).toEqual(tree())
        expect(step(tree(), section, 'right').tabs[1].sections.map((s) => s.id)).toEqual([20, 10])
        const tab = { kind: 'tab' as const, id: 1 }
        expect(step(tree(), tab, 'right').tabs.map((t) => t.id)).toEqual([2, 1, 3])
        expect(step(tree(), tab, 'left')).toEqual(tree())
    })
})

describe('targetFor', () => {
    const middle = { x: 0.5, y: 0.5 }
    const low = { x: 0.9, y: 0.9 }

    it('drops a map before or after the row under the pointer', () => {
        const item = { kind: 'maps' as const, ids: [1] }
        const before = targetFor(tree(), item, 'map:5', middle)
        const after = targetFor(tree(), item, 'map:5', low)
        expect(before).toMatchObject({ edge: 'before', ok: true })
        expect(after).toMatchObject({ edge: 'after', ok: true })
        expect(before && before !== 'none' && before.ok && maps(before.tree, 11)).toEqual([4, 1, 5])
        expect(after && after !== 'none' && after.ok && maps(after.tree, 11)).toEqual([4, 5, 1])
        expect(targetFor(tree(), item, 'map:1', middle)).toBe('none')
    })

    it('opens a tab the pointer rests on, and refuses a section on Drafts', () => {
        expect(targetFor(tree(), { kind: 'maps', ids: [1] }, 'tab:2', middle)).toMatchObject({
            edge: 'into',
            spring: 2,
        })
        expect(targetFor(tree(), { kind: 'maps', ids: [7] }, `tab:${DRAFTS}`, middle)).toBe('none')
        expect(
            targetFor(tree(), { kind: 'section', id: 11 }, `tab:${DRAFTS}`, middle)
        ).toMatchObject({ ok: false })
    })

    it('lets a section pass over map rows to the section around them', () => {
        const item = { kind: 'section' as const, id: 11 }
        expect(targetFor(tree(), item, 'map:1', middle)).toBeUndefined()
        expect(targetFor(tree(), item, 'section:10', middle)).toMatchObject({ edge: 'before' })
    })

    it('keeps Drafts at the end of the tabs', () => {
        const target = targetFor(tree(), { kind: 'tab', id: 1 }, `tab:${DRAFTS}`, middle)
        expect(
            target && target !== 'none' && target.ok && target.tree.tabs.map((t) => t.id)
        ).toEqual([2, 3, 1])
    })
})

describe('describeMove', () => {
    it('names the kind of move', () => {
        const say = (after: Tree, ids: number[]) =>
            describeMove(tree(), after, { kind: 'maps', ids }, names)
        expect(say(moveMaps(tree(), [1], { section: 10, index: 3 }), [1])).toEqual({
            verb: 'reorder',
            rest: '“map 1” in “water”',
        })
        expect(say(moveMaps(tree(), [1, 2], { section: 11, index: 0 }), [1, 2])).toEqual({
            verb: 'move',
            rest: '2 maps to “Rivers” in “water”',
        })
        expect(say(moveMaps(tree(), [7], { tab: 2 }), [7])).toEqual({
            verb: 'publish',
            rest: '“map 7” to “land”',
        })
        expect(say(moveMaps(tree(), [1], { tab: DRAFTS }), [1])).toEqual({
            verb: 'unpublish',
            rest: '“map 1”',
        })
        expect(
            describeMove(tree(), moveSection(tree(), 11, 2, -1), { kind: 'section', id: 11 }, names)
        ).toEqual({ verb: 'move', rest: '“Rivers” and its 2 maps to “land”' })
    })
})

describe('planSave', () => {
    it('sends nothing when nothing moved', () => {
        expect(planSave(tree(), tree())).toEqual([])
    })

    it('sends one order for a move between sections', () => {
        expect(planSave(tree(), moveMaps(tree(), [1], { section: 11, index: 1 }))).toEqual([
            { type: 'mapOrder', section: 11, maps: [4, 1, 5] },
        ])
    })

    it('sends one order when a stack from several places lands in one section', () => {
        expect(planSave(tree(), moveMaps(tree(), [1, 6, 7], { section: 11, index: -1 }))).toEqual([
            { type: 'mapOrder', section: 11, maps: [4, 5, 1, 6, 7] },
        ])
    })

    it('publishes into a tab that has no untitled section, and unpublishes', () => {
        expect(planSave(tree(), moveMaps(tree(), [7, 8], { tab: 3 }))).toEqual([
            { type: 'publish', map: 7, tab: 3 },
            { type: 'publish', map: 8, tab: 3 },
        ])
        expect(planSave(tree(), moveMaps(tree(), [4], { tab: DRAFTS }))).toEqual([
            { type: 'unpublish', map: 4 },
        ])
    })

    it('orders tabs and sections', () => {
        expect(planSave(tree(), moveTab(tree(), 3, 0))).toEqual([
            { type: 'tabOrder', tabs: [3, 1, 2] },
        ])
        expect(planSave(tree(), moveSection(tree(), 11, 2, 0))).toEqual([
            { type: 'sectionOrder', tab: 2, sections: [11, 20] },
        ])
        expect(planSave(tree(), moveSection(tree(), 11, 1, 0))).toEqual([
            { type: 'sectionOrder', tab: 1, sections: [11, 10] },
        ])
    })

    it('undoes a stack move by refilling each source before the section that gives maps up', () => {
        const moved = moveMaps(tree(), [1, 6, 7], { section: 11, index: 0 })
        expect(planSave(moved, tree())).toEqual([
            { type: 'unpublish', map: 7 },
            { type: 'mapOrder', section: 10, maps: [1, 2, 3] },
            { type: 'mapOrder', section: 20, maps: [6] },
        ])
    })

    it('undoes a publish that made a section by emptying and deleting it', () => {
        const published: Tree = {
            ...tree(),
            tabs: [
                tree().tabs[0],
                tree().tabs[1],
                { id: 3, sections: [{ id: 30, name: null, maps: [7, 3] }] },
            ],
            drafts: [8],
        }
        published.tabs[0].sections[0].maps = [1, 2]
        expect(planSave(published, tree())).toEqual([
            { type: 'unpublish', map: 7 },
            { type: 'mapOrder', section: 10, maps: [1, 2, 3] },
            { type: 'deleteSection', section: 30 },
        ])
    })

    it('undoes a section move between tabs', () => {
        const moved = moveSection(tree(), 11, 2, 0)
        expect(planSave(moved, tree())).toEqual([
            { type: 'sectionOrder', tab: 1, sections: [10, 11] },
        ])
    })
})
