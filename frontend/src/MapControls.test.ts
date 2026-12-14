import { Map } from 'immutable'
import { dataToCsv } from './MapControls'
import { GeographyType } from './MapVisualization'

const names = {
    counties: Map([[25009, 'Essex']]),
    states: Map([
        [6, 'California'],
        [25, 'Massachusetts'],
    ]),
    nations: Map([[76, 'Brazil']]),
    cities: Map([[2500901185, 'Amesbury']]),
}

describe('dataToCsv', () => {
    it('names counties and their states', () => {
        expect(dataToCsv(GeographyType.USACounty, Map([[25009, 1.5]]), names)).toBe(
            'id,state,county,value\n25009,Massachusetts,Essex,1.5'
        )
    })

    it('names states by their own id', () => {
        expect(
            dataToCsv(
                GeographyType.USAState,
                Map([
                    [25, 2],
                    [6, 1],
                ]),
                names
            )
        ).toBe('id,state,value\n6,California,1\n25,Massachusetts,2')
    })

    it('names nations', () => {
        expect(dataToCsv(GeographyType.World, Map([[76, 3]]), names)).toBe(
            'id,nation,value\n76,Brazil,3'
        )
    })

    it('names cities', () => {
        expect(dataToCsv(GeographyType.USACity, Map([[2500901185, 4]]), names)).toBe(
            'id,city,value\n2500901185,Amesbury,4'
        )
    })

    it('leaves names blank until they load', () => {
        expect(dataToCsv(GeographyType.USAState, Map([[6, 1]]), {})).toBe('id,state,value\n6,,1')
    })
})
