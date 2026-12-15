// Captures a markdown link like [text](https://example.com), or a bare http(s) URL.
// Only http and https are allowed, so a description can't link to javascript: or data: URLs.
const LINK_PATTERN = /(\[[^\]\n]+\]\(https?:\/\/[^\s()]+\)|https?:\/\/[^\s<>"]+)/
const MARKDOWN_LINK = /^\[(.+)\]\((.+)\)$/

// Punctuation that more likely ends the sentence than the URL,
// as in "(see https://example.com/data)." or "from https://example.com, and".
const TRAILING_PUNCTUATION = '.,;:!?\'"'

const count = (text: string, char: string) => text.split(char).length - 1

function trimUrl(url: string): string {
    const last = url[url.length - 1]
    if (TRAILING_PUNCTUATION.includes(last)) {
        return trimUrl(url.slice(0, -1))
    }
    // Drop an unbalanced closing paren, but keep the one in
    // https://en.wikipedia.org/wiki/Mercury_(planet)
    if (last === ')' && count(url, ')') > count(url, '(')) {
        return trimUrl(url.slice(0, -1))
    }
    return url
}

function Link({ href, text }: { href: string; text: string }) {
    return (
        <a href={href} target="_blank" rel="noopener noreferrer">
            {text}
        </a>
    )
}

function renderLink(match: string, key: number) {
    const markdown = MARKDOWN_LINK.exec(match)
    if (markdown) {
        return <Link key={key} href={markdown[2]} text={markdown[1]} />
    }
    const url = trimUrl(match)
    return [<Link key={key} href={url} text={url} />, match.slice(url.length)]
}

/**
 * A description paragraph, with its bare URLs and markdown links turned into links.
 * It builds React elements rather than HTML, so any other markup in the text is shown as typed.
 */
function DescriptionText({ text }: { text: string }) {
    // Splitting on a pattern with one capture group alternates text and links
    const pieces = text.split(LINK_PATTERN)
    return <p>{pieces.map((piece, i) => (i % 2 === 1 ? renderLink(piece, i) : piece))}</p>
}

export const LINK_HINT = 'To add a link, paste a URL or write [link text](https://…)'

export default DescriptionText
