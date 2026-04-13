import type { Env } from '../index'

/** Known bot/crawler user agents that want OG/meta previews. Real browsers
 *  don't match, so they fall through to the plain SPA and get their title
 *  updated client-side. */
const BOT_UA_RE = /discordbot|slackbot|slack-imgproxy|slack-linkexpanding|facebookexternalhit|twitterbot|telegrambot|linkedinbot|whatsapp|mastodon|applebot|skypeuripreview|pinterestbot|redditbot|embedly|bingbot|googlebot|yandex|baidu/i

export function isCrawler(userAgent: string | null | undefined): boolean {
  return !!userAgent && BOT_UA_RE.test(userAgent)
}

export interface OgMeta {
  title: string
  description: string
  image?: string
  url?: string
  type?: string
}

/** Escape a string for safe use inside an HTML attribute value. */
function escapeAttr(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

/** Fetch the static index.html from the assets binding and rewrite its
 *  <title> and OG/Twitter meta tags with the provided values. Uses
 *  HTMLRewriter (streaming) for correctness over fragile regex substitution. */
export async function renderWithMeta(env: Env, request: Request, meta: OgMeta): Promise<Response> {
  // Fetch the SPA shell. We always request "/" so the assets handler serves
  // index.html regardless of what the original URL was, which matters because
  // /v/:villageId isn't a literal file on disk and would otherwise go through
  // the not_found_handling fallback (we don't want to rely on that flow here).
  const shellUrl = new URL('/', request.url)
  const shellResponse = await env.ASSETS.fetch(new Request(shellUrl.toString(), { method: 'GET' }))
  if (!shellResponse.ok) return shellResponse

  const title = escapeAttr(meta.title)
  const description = escapeAttr(meta.description)
  const image = escapeAttr(meta.image ?? 'https://actracker.khloeleclair.dev/petal.png')
  const url = escapeAttr(meta.url ?? request.url)
  const type = escapeAttr(meta.type ?? 'website')

  // HTMLRewriter rewrites tags in place. We set title, then swap attributes on
  // the existing meta tags that match og:* / twitter:* / name=description.
  const rewriter = new HTMLRewriter()
    .on('title', {
      element(el) {
        el.setInnerContent(title)
      },
    })
    .on('meta', {
      element(el) {
        const name = el.getAttribute('name')
        const property = el.getAttribute('property')

        if (name === 'description') el.setAttribute('content', description)
        else if (name === 'twitter:title') el.setAttribute('content', title)
        else if (name === 'twitter:description') el.setAttribute('content', description)
        else if (name === 'twitter:image') el.setAttribute('content', image)
        else if (property === 'og:title') el.setAttribute('content', title)
        else if (property === 'og:description') el.setAttribute('content', description)
        else if (property === 'og:image') el.setAttribute('content', image)
        else if (property === 'og:url') el.setAttribute('content', url)
        else if (property === 'og:type') el.setAttribute('content', type)
      },
    })

  return rewriter.transform(shellResponse)
}
