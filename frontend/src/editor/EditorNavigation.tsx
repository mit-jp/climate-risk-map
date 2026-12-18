import classNames from 'classnames'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Tab, useCreateTabMutation } from '../MapApi'
import navigationCss from '../Navigation.module.css'
import { isDrafts } from './Editor'
import { Grip } from './MapList'
import css from './Organizer.module.css'
import { Organizer } from './useOrganizer'

function EditorNavigation({
    tabs,
    organizer,
    onTabClick,
    selectedTabId,
    root = '/',
}: {
    tabs: Tab[]
    organizer: Organizer
    onTabClick: (tab: Tab) => void
    selectedTabId?: number
    root?: string
}) {
    const [createTab] = useCreateTabMutation()
    const params = useParams()
    const urlTab = Number(params.tabId)
    const [newTabName, setNewTabName] = useState('')

    useEffect(() => {
        const tab = tabs.find((t) => t.id === urlTab)
        if (tab) {
            onTabClick(tab)
        }
    }, [urlTab, tabs, onTabClick])

    const { tree } = organizer
    const ordered = tree
        ? [
              ...tree.tabs.flatMap(({ id }) => tabs.filter((tab) => tab.id === id)),
              ...tabs.filter(isDrafts),
          ]
        : tabs
    const count = (tab: Tab) => {
        if (isDrafts(tab)) return tree?.drafts.length
        return tree?.tabs
            .find((t) => t.id === tab.id)
            ?.sections.reduce((total, section) => total + section.maps.length, 0)
    }

    return (
        <nav className={css.tabs} aria-label="Tabs">
            {ordered.map((tab) => {
                const mark = organizer.mark(`tab:${tab.id}`)
                return (
                    <div
                        key={tab.id}
                        className={classNames(css.chip, {
                            [css.on]: selectedTabId === tab.id,
                            [css.drafts]: isDrafts(tab),
                            [css.fixed]: isDrafts(tab),
                            [css.dragged]: organizer.isDragged('tab', tab.id),
                            [css.held]: organizer.isHeld('tab', tab.id),
                            [css.before]: mark === 'before',
                            [css.after]: mark === 'after',
                            [css.into]: mark === 'into',
                            [css.bad]: mark === 'bad',
                        })}
                        data-zone={`tab:${tab.id}`}
                        onPointerDown={isDrafts(tab) ? undefined : organizer.grab('tab', tab.id)}
                    >
                        {!isDrafts(tab) && (
                            <Grip
                                organizer={organizer}
                                kind="tab"
                                id={tab.id}
                                name={`the ${tab.name} tab`}
                            />
                        )}
                        <Link
                            to={root + tab.id}
                            draggable={false}
                            aria-current={selectedTabId === tab.id ? 'page' : undefined}
                            onClick={(event) => organizer.justDragged() && event.preventDefault()}
                        >
                            {tab.name}
                            <span className={css.count}>{count(tab)}</span>
                        </Link>
                    </div>
                )
            })}
            <form
                onSubmit={(e) => {
                    createTab({ name: newTabName, normalized: false })
                    setNewTabName('')
                    e.preventDefault()
                }}
            >
                <input
                    type="text"
                    className={navigationCss.newTab}
                    placeholder="New Tab"
                    onChange={(e) => setNewTabName(e.target.value)}
                    value={newTabName}
                />

                <button
                    type="submit"
                    className={navigationCss.createTab}
                    disabled={newTabName.length === 0}
                >
                    create
                </button>
            </form>
        </nav>
    )
}

export default EditorNavigation
