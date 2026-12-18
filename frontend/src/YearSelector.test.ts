import { Interval } from 'luxon'
import { needsDates, readable } from './YearSelector'

const interval = (iso: string) => Interval.fromISO(iso)

describe('readable', () => {
    it('labels whole years as before', () => {
        expect(readable(interval('2020-01-01/2020-12-31'))).toBe('2020')
        expect(readable(interval('2020-01-01/2020-01-01'))).toBe('2020')
        expect(readable(interval('2006-01-01/2010-12-31'))).toBe('2006-2010')
        expect(readable(interval('1980-01-01/1999-01-01'))).toBe('1980-1999')
    })

    it('labels whole months', () => {
        expect(readable(interval('2021-03-01/2021-03-31'))).toBe('Mar 2021')
        expect(readable(interval('2021-02-01/2021-02-28'))).toBe('Feb 2021')
        expect(readable(interval('2021-01-01/2021-03-31'))).toBe('Jan–Mar 2021')
        expect(readable(interval('2020-11-01/2021-02-28'))).toBe('Nov 2020–Feb 2021')
    })

    it('labels days', () => {
        expect(readable(interval('2021-03-15/2021-03-15'))).toBe('Mar 15, 2021')
        expect(readable(interval('2021-03-15/2021-06-14'))).toBe('Mar 15–Jun 14, 2021')
        expect(readable(interval('2020-12-15/2021-01-14'))).toBe('Dec 15, 2020–Jan 14, 2021')
    })

    it('labels every interval of a list by its finest one', () => {
        const days = [interval('2021-01-01/2021-01-01'), interval('2021-01-02/2021-01-02')]
        expect(needsDates(days)).toBe(true)
        expect(readable(days[0], needsDates(days))).toBe('Jan 1, 2021')
        const months = [interval('2021-01-01/2021-01-31'), interval('2021-02-01/2021-02-28')]
        expect(readable(months[0], needsDates(months))).toBe('Jan 2021')
        expect(needsDates([interval('2020-01-01/2020-12-31')])).toBe(false)
    })
})
