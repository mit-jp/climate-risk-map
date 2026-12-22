import { Map } from 'immutable'
import { GeoNames } from './GeoNames'
import { dataToCsv } from './MapControls'
import { GeographyType } from './MapVisualization'

describe('dataToCsv', () => {
    it('names counties and their states', () => {
        const counties: GeoNames = Map([[25009, { name: 'Essex', parentName: 'Massachusetts' }]])
        expect(dataToCsv(GeographyType.USACounty, Map([[25009, 1.5]]), counties)).toBe(
            'id,state,county,value\n25009,Massachusetts,Essex,1.5'
        )
    })

    it('names states, sorted by id', () => {
        const states: GeoNames = Map([
            [6, { name: 'California', parentName: 'United States of America' }],
            [25, { name: 'Massachusetts', parentName: 'United States of America' }],
        ])
        expect(
            dataToCsv(
                GeographyType.USAState,
                Map([
                    [25, 2],
                    [6, 1],
                ]),
                states
            )
        ).toBe('id,state,value\n6,California,1\n25,Massachusetts,2')
    })

    it('names nations', () => {
        const nations: GeoNames = Map([[76, { name: 'Brazil' }]])
        expect(dataToCsv(GeographyType.World, Map([[76, 3]]), nations)).toBe(
            'id,nation,value\n76,Brazil,3'
        )
    })

    it('names cities without their county', () => {
        const cities: GeoNames = Map([[2500901185, { name: 'Amesbury', parentName: 'Essex' }]])
        expect(dataToCsv(GeographyType.USACity, Map([[2500901185, 4]]), cities)).toBe(
            'id,city,value\n2500901185,Amesbury,4'
        )
    })

    it('names world regions and their countries', () => {
        const regions: GeoNames = Map([[1, { name: 'Badakhshan', parentName: 'Afghanistan' }]])
        expect(dataToCsv(GeographyType.WorldAdm1, Map([[1, 5]]), regions)).toBe(
            'id,country,region,value\n1,Afghanistan,Badakhshan,5'
        )
    })

    it('leaves names blank until they load', () => {
        expect(dataToCsv(GeographyType.USACounty, Map([[25009, 1]]), undefined)).toBe(
            'id,state,county,value\n25009,,,1'
        )
    })
})
