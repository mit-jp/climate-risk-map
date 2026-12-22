import { ReactNode } from 'react'
import css from './DataSelector.module.css'

function SelectorList<Item, Id extends string | number>({
    items,
    selectedId,
    onClick,
    id,
    label,
    selectedDetail,
}: {
    items: Item[]
    selectedId: Id | undefined
    onClick: (item: Item) => void
    id: (item: Item) => Id
    label: (item: Item) => ReactNode
    /** Shown below the selected item */
    selectedDetail?: ReactNode
}) {
    return (
        <form id={css.dataSelector}>
            {items.map((item) => (
                <div key={id(item)}>
                    <input
                        className={css.input}
                        id={id(item).toString()}
                        checked={selectedId === id(item)}
                        type="radio"
                        value={id(item)}
                        onChange={() => onClick(item)}
                        name="dataGroup"
                    />
                    <label className={css.label} htmlFor={id(item).toString()}>
                        {label(item)}
                    </label>
                    {selectedId === id(item) && selectedDetail}
                </div>
            ))}
        </form>
    )
}
export function EmptySelectorList() {
    return <div id={css.dataSelector} />
}

export default SelectorList
