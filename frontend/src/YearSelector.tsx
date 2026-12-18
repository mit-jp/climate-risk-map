import { MenuItem, Select } from '@mui/material'
import { Interval } from 'luxon'
import { Fragment } from 'react'
import css from './SubSelector.module.css'

type Props = {
    years: Interval[]
    selectedYear: Interval
    onChange: (date: Interval) => void
    id: string
}

/**
 * Whether an interval stands for whole years. Older uploads store a year as
 * Jan 1 to Dec 31, Jan 1 to Jan 1 of a later year, or the single day Jan 1.
 */
const coversYears = ({ start, end }: Interval) =>
    start.month === 1 &&
    start.day === 1 &&
    ((end.month === 12 && end.day === 31) || (end.month === 1 && end.day === 1))

const coversMonths = ({ start, end }: Interval) => start.day === 1 && end.day === end.daysInMonth

const readableYears = (interval: Interval) => {
    if (interval.length('year') < 2) {
        return interval.start.year.toString()
    }
    return `${interval.start.year.toString()}-${interval.end.year.toString()}`
}

/** "Mar 2021", "Jan–Mar 2021", "Mar 15, 2021", "Mar 15–Jun 14, 2021", and so on */
const readableDates = (interval: Interval) => {
    const { start, end } = interval
    const sameYear = start.year === end.year
    if (coversMonths(interval)) {
        if (start.hasSame(end, 'month')) {
            return start.toFormat('LLL yyyy')
        }
        return sameYear
            ? `${start.toFormat('LLL')}–${end.toFormat('LLL yyyy')}`
            : `${start.toFormat('LLL yyyy')}–${end.toFormat('LLL yyyy')}`
    }
    if (start.hasSame(end, 'day')) {
        return start.toFormat('LLL d, yyyy')
    }
    return sameYear
        ? `${start.toFormat('LLL d')}–${end.toFormat('LLL d, yyyy')}`
        : `${start.toFormat('LLL d, yyyy')}–${end.toFormat('LLL d, yyyy')}`
}

/** Whether these intervals need month or day labels, not just years */
export const needsDates = (intervals: Interval[]) => intervals.some((i) => !coversYears(i))

export const readable = (interval: Interval, dates = needsDates([interval])) =>
    dates ? readableDates(interval) : readableYears(interval)

function DropdownYearSelector({ years, selectedYear, onChange, id }: Props) {
    const dates = needsDates(years)
    return (
        <div className={css.subSelector}>
            <p>{dates ? 'Date' : 'Year'}:</p>
            <Select
                className={css.yearDropdown}
                value={selectedYear.toISODate()}
                onChange={(e) => onChange(Interval.fromISO(e.target.value))}
                id={id}
            >
                {years.map((year) => (
                    <MenuItem key={year.toISODate()} value={year.toISODate()}>
                        {readable(year, dates)}
                    </MenuItem>
                ))}
            </Select>
        </div>
    )
}

function ButtonsYearSelector({ years, selectedYear, onChange, id }: Props) {
    const dates = needsDates(years)
    const getYears = () => {
        return years.map((year) => (
            <Fragment key={year.toISODate()}>
                <input
                    type="radio"
                    value={year.toISODate()}
                    id={id + year.toISODate()}
                    onChange={(e) => onChange(Interval.fromISO(e.target.value))}
                    checked={year.equals(selectedYear)}
                />
                <label htmlFor={id + year.toISODate()}>{readable(year, dates)}</label>
            </Fragment>
        ))
    }
    return (
        <div className={css.subSelector}>
            <p>{dates ? 'Date' : 'Year'}:</p>
            {getYears()}
        </div>
    )
}

function YearSelector({ years, selectedYear, onChange, id }: Props) {
    if (years.length > 5) {
        return (
            <DropdownYearSelector
                years={years}
                selectedYear={selectedYear}
                onChange={onChange}
                id={id}
            />
        )
    }
    return (
        <ButtonsYearSelector
            years={years}
            selectedYear={selectedYear}
            onChange={onChange}
            id={id}
        />
    )
}

export default YearSelector
