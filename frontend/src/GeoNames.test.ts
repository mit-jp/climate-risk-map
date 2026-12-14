import { displayName } from './GeoNames'
import { GeographyType } from './MapVisualization'

describe('displayName', () => {
    it('adds the state to a county', () => {
        expect(
            displayName(GeographyType.USACounty, { name: 'Essex', parentName: 'Massachusetts' })
        ).toBe('Essex, Massachusetts')
    })

    it("leaves out a state's country and a city's county", () => {
        expect(
            displayName(GeographyType.USAState, {
                name: 'Massachusetts',
                parentName: 'United States of America',
            })
        ).toBe('Massachusetts')
        expect(displayName(GeographyType.USACity, { name: 'Amesbury', parentName: 'Essex' })).toBe(
            'Amesbury'
        )
    })

    it('is undefined for an unknown geography', () => {
        expect(displayName(GeographyType.World, undefined)).toBeUndefined()
    })
})
