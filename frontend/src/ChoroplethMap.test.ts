import { Map } from 'immutable'
import usa from '../public/usa.json'
import { USACounties } from './ChoroplethMap'
import { TopoJson } from './TopoJson'

const countyIds = (data?: Map<number, number>) =>
    USACounties(usa as unknown as TopoJson, data).map((county) => county.id as string)

const CT_2018 = ['09001', '09003', '09005', '09007', '09009', '09011', '09013', '09015']
const CT_2022 = ['09110', '09120', '09130', '09140', '09150', '09160', '09170', '09180', '09190']

describe('USACounties', () => {
    it('draws the 2018 Connecticut and Alaska counties for data that uses them', () => {
        const ids = countyIds(
            Map([
                [9001, 1],
                [2261, 1],
                [25009, 1],
            ])
        )
        expect(ids).toEqual(expect.arrayContaining([...CT_2018, '02261', '25009']))
        expect(ids).not.toEqual(expect.arrayContaining(['09110']))
        expect(ids).not.toEqual(expect.arrayContaining(['02063']))
    })

    it('draws the 2022 counties of each state whose data uses them', () => {
        const ids = countyIds(
            Map([
                [9110, 1],
                [2261, 1],
            ])
        )
        expect(ids).toEqual(expect.arrayContaining([...CT_2022, '02261']))
        expect(ids.filter((id) => CT_2018.includes(id) || ['02063', '02066'].includes(id))).toEqual(
            []
        )
    })

    it('draws each county once', () => {
        const ids = countyIds(Map([[2063, 1]]))
        expect(new Set(ids).size).toBe(ids.length)
        expect(ids.length).toBe(3214 + CT_2018.length + 2)
    })
})
