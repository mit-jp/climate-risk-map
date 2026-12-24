export type Dataset = {
    id: number
    short_name: string
    name: string
    description: string
    units: string
    geography_type: number
}

export type DatasetPatch = {
    id: number
    short_name?: string
    name?: string
    description?: string
    units?: string
}
