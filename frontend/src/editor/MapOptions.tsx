import { ascending, quantize } from 'd3'
import { useEffect, useState } from 'react'
import { paletteInterpolator } from '../Color'
import {
    useGetColorPalettesQuery,
    useGetScaleTypesQuery,
    useUpdateMapVisualizationMutation,
    useGetSubcategoriesQuery,
} from '../MapApi'
import { ColorPalette, FormatterType, MapType, MapVisualization } from '../MapVisualization'
import { Combobox, Select, TextField } from '../ui'
import css from './Editor.module.css'

type UpdateMap = (mapVisualization: MapVisualization) => void

function Radio({
    name,
    value,
    current,
    onChange,
    label,
}: {
    name: string
    value: number
    current: number | undefined
    onChange: (value: number) => void
    label: string
}) {
    return (
        <label>
            <input
                type="radio"
                name={name}
                value={value}
                checked={current === value}
                onChange={(event) => onChange(parseInt(event.target.value, 10))}
            />
            {label}
        </label>
    )
}

/** Comma-separated numbers, committed when the field loses focus */
function DomainInput({
    mapVisualization,
    updateMap,
}: {
    mapVisualization: MapVisualization
    updateMap: UpdateMap
}) {
    const domain = mapVisualization.color_domain.join(', ')
    const [text, setText] = useState(domain)
    useEffect(() => setText(domain), [domain])

    return (
        <TextField
            label="Domain"
            placeholder="e.g. 0, 50, 100"
            value={text}
            onChange={(event) => setText(event.target.value)}
            onBlur={() =>
                updateMap({
                    ...mapVisualization,
                    color_domain: text
                        .split(',')
                        .map((value) => value.trim())
                        .filter((value) => value !== '')
                        .map(Number)
                        .filter(Number.isFinite)
                        .sort(ascending),
                })
            }
        />
    )
}

const BUBBLE_COLORS = [
    { name: 'Black', value: '#000000' },
    { name: 'Green', value: 'rgb(34, 139, 69)' },
    { name: 'Blue', value: 'rgb(33, 113, 181)' },
    { name: 'Red', value: 'rgb(203, 24, 29)' },
    { name: 'Orange', value: 'rgb(217, 72, 1)' },
    { name: 'Purple', value: 'rgb(106, 81, 163)' },
]

function ColorSwatch({ color }: { color: string }) {
    return <span className={css.swatch} style={{ backgroundColor: color }} />
}

function PaletteSwatch({ palette, reversed }: { palette: ColorPalette; reversed: boolean }) {
    const colors = quantize(paletteInterpolator(palette, reversed), 16)
    return (
        <span
            className={css.paletteSwatch}
            style={{ backgroundImage: `linear-gradient(to right, ${colors.join(', ')})` }}
        />
    )
}

function InvertNormalizedCheckbox({ mapVisualization }: { mapVisualization: MapVisualization }) {
    const [updateMap] = useUpdateMapVisualizationMutation()

    return (
        <label>
            <input
                type="checkbox"
                checked={mapVisualization.invert_normalized}
                onChange={(event) =>
                    updateMap({ ...mapVisualization, invert_normalized: event.target.checked })
                }
            />
            Lower values mean higher risk
        </label>
    )
}

function MapOptions({ mapVisualization }: { mapVisualization: MapVisualization }) {
    const { data: colorPalettes } = useGetColorPalettesQuery(undefined)
    const { data: scales } = useGetScaleTypesQuery(undefined)
    const { data: subcategories } = useGetSubcategoriesQuery(undefined)
    const [updateMap] = useUpdateMapVisualizationMutation()
    const [customLegendFormat, setCustomLegendFormat] = useState<boolean>(false)

    const subcategoryOptions: { id: number | null; name: string }[] = [
        { id: null, name: 'None' },
        ...(subcategories ?? []),
    ]

    return (
        <form id={css.mapOptions}>
            <fieldset>
                <legend>Map Type</legend>
                <Radio
                    name="map-type"
                    value={MapType.Choropleth}
                    current={mapVisualization.map_type}
                    onChange={(mapType) => updateMap({ ...mapVisualization, map_type: mapType })}
                    label="Choropleth"
                />
                <Radio
                    name="map-type"
                    value={MapType.Bubble}
                    current={mapVisualization.map_type}
                    onChange={(mapType) => updateMap({ ...mapVisualization, map_type: mapType })}
                    label="Bubble"
                />
            </fieldset>
            {mapVisualization.map_type === MapType.Bubble && (
                <div className={css.withSwatch}>
                    <Select
                        label="Bubble Color"
                        value={mapVisualization.bubble_color}
                        onChange={(e) =>
                            updateMap({ ...mapVisualization, bubble_color: e.target.value })
                        }
                    >
                        {BUBBLE_COLORS.some((c) => c.value === mapVisualization.bubble_color) || (
                            <option value={mapVisualization.bubble_color}>
                                {mapVisualization.bubble_color}
                            </option>
                        )}
                        {BUBBLE_COLORS.map(({ name, value }) => (
                            <option key={value} value={value}>
                                {name}
                            </option>
                        ))}
                    </Select>
                    <ColorSwatch color={mapVisualization.bubble_color} />
                </div>
            )}
            {mapVisualization.map_type === MapType.Choropleth && (
                <>
                    <fieldset>
                        <legend>Color Scheme</legend>
                        {scales && (
                            <Combobox
                                label="Scale"
                                value={mapVisualization.scale_type}
                                options={scales}
                                getLabel={(option) => option.name}
                                onChange={(scaleType) =>
                                    updateMap({ ...mapVisualization, scale_type: scaleType })
                                }
                            />
                        )}
                        {colorPalettes && (
                            <div className={css.withSwatch}>
                                <Combobox
                                    label="Color Palette"
                                    value={mapVisualization.color_palette}
                                    options={colorPalettes}
                                    getLabel={(option) => option.name}
                                    renderIcon={(option) => (
                                        <PaletteSwatch
                                            palette={option}
                                            reversed={mapVisualization.reverse_scale}
                                        />
                                    )}
                                    onChange={(colorPalette) =>
                                        updateMap({
                                            ...mapVisualization,
                                            color_palette: colorPalette,
                                        })
                                    }
                                />
                                <PaletteSwatch
                                    palette={mapVisualization.color_palette}
                                    reversed={mapVisualization.reverse_scale}
                                />
                            </div>
                        )}

                        <DomainInput mapVisualization={mapVisualization} updateMap={updateMap} />

                        <label>
                            <input
                                type="checkbox"
                                checked={mapVisualization.reverse_scale}
                                onChange={(event) =>
                                    updateMap({
                                        ...mapVisualization,
                                        reverse_scale: event.target.checked,
                                    })
                                }
                            />
                            Reverse colors
                        </label>
                    </fieldset>

                    <label>
                        <input
                            type="checkbox"
                            checked={mapVisualization.show_pdf}
                            onChange={(event) =>
                                updateMap({ ...mapVisualization, show_pdf: event.target.checked })
                            }
                        />
                        Show Probability Density
                    </label>
                </>
            )}

            <InvertNormalizedCheckbox mapVisualization={mapVisualization} />

            <fieldset>
                <legend>Formatter</legend>
                <Radio
                    name="formatter"
                    value={FormatterType.DEFAULT}
                    current={mapVisualization.formatter_type}
                    onChange={(formatterType) =>
                        updateMap({ ...mapVisualization, formatter_type: formatterType })
                    }
                    label="Default"
                />
                <Radio
                    name="formatter"
                    value={FormatterType.MONEY}
                    current={mapVisualization.formatter_type}
                    onChange={(formatterType) =>
                        updateMap({ ...mapVisualization, formatter_type: formatterType })
                    }
                    label="Money"
                />
                <Radio
                    name="formatter"
                    value={FormatterType.NEAREST_SI_UNIT}
                    current={mapVisualization.formatter_type}
                    onChange={(formatterType) =>
                        updateMap({ ...mapVisualization, formatter_type: formatterType })
                    }
                    label="Nearest SI Unit"
                />
                <Radio
                    name="formatter"
                    value={FormatterType.PERCENT}
                    current={mapVisualization.formatter_type}
                    onChange={(formatterType) =>
                        updateMap({ ...mapVisualization, formatter_type: formatterType })
                    }
                    label="Percent"
                />
                <TextField
                    label="Decimal places"
                    type="number"
                    value={mapVisualization.decimals ?? ''}
                    onChange={(e) => {
                        const decimals = parseInt(e.target.value, 10)
                        if (Number.isInteger(decimals) && decimals >= 0) {
                            updateMap({ ...mapVisualization, decimals })
                        }
                    }}
                />
            </fieldset>

            {mapVisualization.map_type === MapType.Choropleth && (
                <fieldset>
                    <legend>Combinatory Metrics</legend>
                    {subcategories && (
                        <Combobox
                            label="Subcategory"
                            value={
                                subcategoryOptions.find(
                                    (option) => option.id === mapVisualization.subcategory
                                ) ?? null
                            }
                            options={subcategoryOptions}
                            getLabel={(option) => option.name}
                            onChange={(subcategory) =>
                                updateMap({
                                    ...mapVisualization,
                                    // null (not undefined) so the server clears the subcategory
                                    subcategory: subcategory.id as number | undefined,
                                })
                            }
                        />
                    )}
                </fieldset>
            )}

            <fieldset>
                <legend>Legend</legend>
                <TextField
                    label="Custom Legend Tick Count"
                    type="number"
                    value={mapVisualization.legend_ticks ?? ''}
                    onChange={(e) => {
                        let legendTicks: number | undefined = parseInt(e.target.value, 10)
                        if (Number.isNaN(legendTicks) || legendTicks < 0) {
                            legendTicks = undefined
                        } else if (Number.isInteger(legendTicks) && legendTicks >= 0) {
                            updateMap({ ...mapVisualization, legend_ticks: legendTicks })
                        }
                    }}
                />
                <TextField
                    label="Decimal places"
                    type="number"
                    value={mapVisualization.legend_decimals ?? mapVisualization.decimals}
                    onChange={(e) => {
                        let legendDecimals: number | undefined = parseInt(e.target.value, 10)
                        if (Number.isNaN(legendDecimals) || legendDecimals < 0) {
                            legendDecimals = undefined
                        } else if (Number.isInteger(legendDecimals) && legendDecimals >= 0) {
                            updateMap({ ...mapVisualization, legend_decimals: legendDecimals })
                        }
                    }}
                />

                <label>
                    <input
                        type="checkbox"
                        checked={
                            mapVisualization.legend_formatter_type !== undefined ||
                            customLegendFormat
                        }
                        onChange={(event) => {
                            const shouldCustomize = event.target.checked
                            setCustomLegendFormat(shouldCustomize)
                            shouldCustomize
                                ? updateMap({
                                      ...mapVisualization,
                                      legend_formatter_type: mapVisualization.legend_formatter_type,
                                  })
                                : updateMap({
                                      ...mapVisualization,
                                      legend_formatter_type: undefined,
                                  })
                        }}
                    />
                    Custom legend format
                </label>
                {(customLegendFormat || mapVisualization.legend_formatter_type) && (
                    <>
                        <Radio
                            name="legend-formatter"
                            value={FormatterType.DEFAULT}
                            current={mapVisualization.legend_formatter_type}
                            onChange={(legendFormatterType) =>
                                updateMap({
                                    ...mapVisualization,
                                    legend_formatter_type: legendFormatterType,
                                })
                            }
                            label="Default"
                        />
                        <Radio
                            name="legend-formatter"
                            value={FormatterType.MONEY}
                            current={mapVisualization.legend_formatter_type}
                            onChange={(legendFormatterType) =>
                                updateMap({
                                    ...mapVisualization,
                                    legend_formatter_type: legendFormatterType,
                                })
                            }
                            label="Money"
                        />
                        <Radio
                            name="legend-formatter"
                            value={FormatterType.NEAREST_SI_UNIT}
                            current={mapVisualization.legend_formatter_type}
                            onChange={(legendFormatterType) =>
                                updateMap({
                                    ...mapVisualization,
                                    legend_formatter_type: legendFormatterType,
                                })
                            }
                            label="Nearest SI Unit"
                        />
                    </>
                )}
            </fieldset>
        </form>
    )
}

export function NormalizedMapOptions({ mapVisualization }: { mapVisualization: MapVisualization }) {
    return (
        <form id={css.mapOptions}>
            <InvertNormalizedCheckbox mapVisualization={mapVisualization} />
        </form>
    )
}

export function EmptyMapOptions() {
    return <form id={css.mapOptions} />
}
export default MapOptions
