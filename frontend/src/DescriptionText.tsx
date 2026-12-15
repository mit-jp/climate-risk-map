import { ReactNode } from 'react'

// Captures a markdown link's text and URL, as in [text](https://example.com).
// Only http and https are allowed, so a description can't link to javascript: or data: URLs.
const MARKDOWN_LINK = /\[([^\]\n]+)\]\((https?:\/\/[^\s()]+)\)/

/**
 * A description paragraph, with its markdown links turned into links.
 * It builds React elements rather than HTML, so any other markup in the text is shown as typed.
 */
function DescriptionText({ text }: { text: string }) {
    // Splitting on a pattern with two capture groups gives [text, linkText, url, text, …]
    const pieces = text.split(MARKDOWN_LINK)
    const parts: ReactNode[] = [pieces[0]]
    for (let i = 1; i < pieces.length; i += 3) {
        const [linkText, url, after] = pieces.slice(i, i + 3)
        parts.push(
            <a key={i} href={url} target="_blank" rel="noopener noreferrer">
                {linkText}
            </a>,
            after
        )
    }
    return <p>{parts}</p>
}

export const LINK_HINT = 'To add a link, write [link text](https://…)'

export default DescriptionText
