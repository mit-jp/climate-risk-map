import { DataSource } from '../MapVisualization'
import { Dataset } from './uploaderSlice'

export interface NewSource {
    readonly name: string
    readonly description: string
    readonly link: string
}

/** A csv column and the dataset its values go into */
interface DataColumn {
    readonly column: string
    readonly dataset:
        | { ExistingId: number }
        | { New: { name: string; units: string; description: string } }
}

export default interface UploadData {
    readonly file: File
    readonly id_column: string
    readonly geography_type: number
    readonly start_date_column: string
    readonly end_date_column: string | null
    readonly source: { ExistingId: number } | { New: NewSource }
    readonly datasets: DataColumn[]
}

export interface FormData {
    geographyType: number
    idColumn: string
    startDateColumn: string
    endDateColumn: string
    source: NewSource | DataSource
    datasets: Dataset[]
    columns: string[]
    freeColumns: string[]
}

export const uploadDataFromForm = (formData: FormData, file: File): UploadData => {
    const { idColumn, startDateColumn, endDateColumn, geographyType, source, datasets } = formData

    return {
        file,
        id_column: idColumn,
        start_date_column: startDateColumn,
        end_date_column: endDateColumn || null,
        geography_type: geographyType,
        source: 'id' in source ? { ExistingId: source.id } : { New: source },
        datasets: datasets.map(({ column, existingId, name, units, description }) => ({
            column,
            dataset:
                existingId !== undefined
                    ? { ExistingId: existingId }
                    : { New: { name, units, description } },
        })),
    }
}
