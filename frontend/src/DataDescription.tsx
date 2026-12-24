import css from './DataDescription.module.css'
import DescriptionText from './DescriptionText'
import { DataSource } from './MapVisualization'

function DataDescription({
    name,
    description,
    dataSource,
}: {
    name?: string
    description: string
    dataSource?: DataSource
}) {
    return (
        <details className={css.dataDescription}>
            <summary>{name ? `About the ${name} data` : 'About the data'}</summary>
            <DescriptionText text={description} />
            {dataSource && (
                <>
                    <h4>Source: {dataSource.name}</h4>
                    <DescriptionText text={dataSource.description} />
                    <p>
                        <a href={dataSource.link}>{dataSource.name} website</a>
                    </p>
                </>
            )}
        </details>
    )
}

export default DataDescription
