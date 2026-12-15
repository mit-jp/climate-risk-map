import usa from '../public/usa.json'
import { TopoJson } from './TopoJson'
import { mismatchedCounties, USACounties } from './USACounties'

const map = usa as unknown as TopoJson
const countyIds = (data: number[]) =>
    USACounties(map, new Set(data)).map((county) => county.id as string)

const CT_COUNTIES = ['09001', '09003', '09005', '09007', '09009', '09011', '09013', '09015']
const CT_REGIONS = ['09110', '09120', '09130', '09140', '09150', '09160', '09170', '09180', '09190']
const UNCHANGED = 3214

describe('USACounties', () => {
    it('draws the counties from before a change for data that has them', () => {
        const ids = countyIds([9001, 2261, 25009])
        expect(ids).toEqual(expect.arrayContaining([...CT_COUNTIES, '02261', '25009']))
        expect(ids).toHaveLength(UNCHANGED + CT_COUNTIES.length + 1)
    })

    it("picks each state's version on its own", () => {
        // the 2019–2021 vintages: Alaska has changed, Connecticut hasn't yet
        const ids = countyIds([9001, 2063])
        expect(ids).toEqual(expect.arrayContaining([...CT_COUNTIES, '02063', '02066']))
        expect(ids).toHaveLength(UNCHANGED + CT_COUNTIES.length + 2)
    })

    it('draws the newest counties of a state that the data has none of', () => {
        const ids = countyIds([25009])
        expect(ids).toEqual(expect.arrayContaining([...CT_REGIONS, '02063', '02066']))
        expect(ids).toHaveLength(UNCHANGED + CT_REGIONS.length + 2)
    })

    it('draws each county once', () => {
        const ids = countyIds([9110, 2063])
        expect(new Set(ids).size).toBe(ids.length)
    })
})

describe('mismatchedCounties', () => {
    it('finds the counties that the datasets have different versions of', () => {
        const mismatched = mismatchedCounties(map, [
            [
                [9001, 1],
                [2063, 1],
                [25009, 1],
            ],
            [
                [9110, 1],
                [2066, 1],
                [25009, 1],
            ],
        ])
        expect([...mismatched.keys()]).toEqual([9])
        expect([...mismatched.get(9)!].sort()).toEqual([...CT_COUNTIES, ...CT_REGIONS].map(Number))
    })

    it('finds none when a dataset has no data for the state', () => {
        expect(mismatchedCounties(map, [[[9001, 1]], [[25009, 1]]]).size).toBe(0)
    })
})
