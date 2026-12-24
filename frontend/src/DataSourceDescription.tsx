import { Accordion, AccordionSummary, AccordionDetails } from '@mui/material'
import { ExpandMore } from '@mui/icons-material'
import css from './DataDescription.module.css'
import DescriptionText from './DescriptionText'
import { DataSource } from './MapVisualization'

function DataSourceDescription({ dataSource }: { dataSource: DataSource }) {
    return (
        <div className={css.dataDescription}>
            <Accordion
                sx={{
                    width: 'fit-content',
                    maxWidth: '100%',
                }}
            >
                <AccordionSummary
                    expandIcon={<ExpandMore />}
                    sx={{
                        backgroundColor: 'rgb(238, 238, 238)',
                        fontWeight: '400',
                        minHeight: '40px',
                    }}
                >
                    About the {dataSource.name} dataset
                </AccordionSummary>
                <AccordionDetails>
                    <DescriptionText text={dataSource.description} />
                    <p>
                        <a href={dataSource.link}>{dataSource.name} website</a>
                    </p>
                </AccordionDetails>
            </Accordion>
        </div>
    )
}

export default DataSourceDescription
