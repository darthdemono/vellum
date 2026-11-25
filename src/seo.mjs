// Search and structured data: schema.org JSON-LD (WebSite, Dataset, BreadcrumbList, WebPage, Legislation) and the microdata that goes with it.
import { esc, hrefOf, folderLabel } from './util.mjs'

const FORCE = { repealed: 'NotInForce', 'in force': 'InForce', 'partially in force': 'PartiallyInForce' }
const iso = (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null)
const clean = (o) => JSON.parse(JSON.stringify(o, (k, v) => (v === '' || v == null || (Array.isArray(v) && !v.length) ? undefined : v)))

/** A description a search result can show: no leading symbols, no half-sentence "WHEREAS" run-on, whitespace collapsed. */
export function cleanDesc(s) {
  return String(s ?? '').replace(/^[^\p{L}\p{N}"'(\[]+/u, '').replace(/\s+/g, ' ').trim()
}

/** What a search result shows for an act: name, citation, jurisdiction, the long title, and the status when it is not in force. */
export function legDesc(p, site) {
  const fm = p.fm ?? {}
  const long = String(fm.description ?? '').replace(/\s+/g, ' ').split(/\s+(?=WHEREAS\b|Whereas\b|It is hereby\b|It is enacted\b|Preamble\b)/)[0].replace(/^[^\p{L}\p{N}"'(\[]+/u, '').trim()
  const parts = [`${p.title}${fm.act_citation && !String(p.title).includes(fm.act_citation) ? ` (${fm.act_citation})` : ''}${site?.jurisdiction ? `, ${site.jurisdiction}` : ''}.`]
  if (long && !long.startsWith(p.title)) parts.push(long.endsWith('.') ? long : long + '.')
  if (String(fm.status ?? '').toLowerCase() === 'repealed') parts.push('Status: repealed.')
  const out = parts.join(' ')
  return out.length > 200 ? out.slice(0, 197).replace(/\s+\S*$/, '') + '...' : out
}

export function isLegislation(p) {
  const fm = p.fm ?? {}
  return Boolean(fm.act_citation || fm.act_kind)
}

/** Name and URL of every crumb above the page (only the ones that really exist), then the page itself. */
export function crumbList(ctx, p, base) {
  const segs = p.slug.split('/').slice(0, -1), out = [{ name: 'Home', url: base + '/' }]
  segs.forEach((seg, i, a) => {
    const folder = a.slice(0, i + 1).join('/')
    if (ctx.slugs.has(folder + '/index') || ctx.folders.has(folder)) out.push({ name: folderLabel(seg), url: `${base}/${folder}/` })
  })
  out.push({ name: p.title, url: base + encodeURI(hrefOf(p.slug)) })
  return out
}

export function legislationNode(ctx, p, url, desc) {
  const { site } = ctx, fm = p.fm ?? {}
  const status = String(fm.status ?? '').toLowerCase()
  const vol = Number(fm.volume)
  return clean({
    '@type': 'Legislation',
    '@id': url + '#legislation',
    name: p.title,
    url,
    description: desc,
    legislationIdentifier: fm.act_citation,
    identifier: fm.citation_id ?? p.slug.split('/').pop(),
    legislationType: fm.act_kind,
    legislationDate: iso(fm.enacted_at),
    legislationRepeals: (ctx.repeals?.get(p.slug) ?? []).map((s) => ({ '@id': ctx.baseUrl + encodeURI(hrefOf(s)) + '#legislation' })),
    legislationJurisdiction: { '@type': 'Country', name: fm.jurisdiction ?? site.jurisdiction ?? undefined },
    legislationLegalForce: FORCE[status] ? 'https://schema.org/' + FORCE[status] : undefined,
    inLanguage: fm.language,
    isBasedOn: typeof fm.source_url === 'string' && /^https?:\/\//.test(fm.source_url) ? fm.source_url : undefined,
    isPartOf: vol ? { '@type': 'Book', name: site.volumeTitle ?? 'Laws of Bangladesh', volumeNumber: String(vol) } : undefined,
  })
}

export function jsonLd(ctx, p, { url, desc, base, lastmod }) {
  const { site } = ctx, home = p.slug === 'index'
  const author = site.author ? { '@type': 'Person', name: site.author, url: site.authorUrl ?? undefined, sameAs: site.authorSameAs } : undefined
  const graph = []
  graph.push({ '@type': 'WebSite', '@id': base + '/#website', url: base + '/', name: site.title, description: site.description, inLanguage: site.lang || 'en', publisher: author })
  if (home && ctx.vaultZip) {
    graph.push({
      '@type': 'Dataset', '@id': base + '/#dataset', name: `${site.title}: Markdown vault`, description: site.description, url: base + '/',
      creator: author, isAccessibleForFree: true, inLanguage: site.lang || 'en', keywords: site.keywords,
      distribution: [{ '@type': 'DataDownload', encodingFormat: 'application/zip', contentUrl: base + ctx.vaultZip }, { '@type': 'DataDownload', encodingFormat: 'text/markdown', contentUrl: base + '/llms-full.txt' }],
    })
  }
  if (!home) {
    const crumbs = crumbList(ctx, p, base)
    graph.push({ '@type': 'BreadcrumbList', '@id': url + '#breadcrumb', itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: c.url })) })
    const leg = isLegislation(p)
    graph.push({
      '@type': 'WebPage', '@id': url + '#webpage', url, name: p.title, description: desc, isPartOf: { '@id': base + '/#website' }, breadcrumb: { '@id': url + '#breadcrumb' },
      inLanguage: p.fm?.language, dateModified: lastmod, primaryImageOfPage: { '@type': 'ImageObject', url: `${base}/og/${p.slug}.png`, width: 1200, height: 630 },
      mainEntity: leg ? { '@id': url + '#legislation' } : undefined,
    })
    if (leg) graph.push(legislationNode(ctx, p, url, desc))
  }
  return '<script type="application/ld+json">' + JSON.stringify(clean({ '@context': 'https://schema.org', '@graph': graph })).replace(/</g, '\\u003c') + '</script>'
}

/** itemprop for a front matter field shown in the information table. */
export const ITEMPROP = { act_citation: 'legislationIdentifier', act_kind: 'legislationType', enacted_at: 'legislationDate', language: 'inLanguage', source_url: 'isBasedOn' }

export function legislationMicrodata(p, url) {
  const status = String(p.fm?.status ?? '').toLowerCase()
  return { attrs: ` itemscope itemtype="https://schema.org/Legislation" itemid="${esc(url)}#legislation"`, force: FORCE[status] ? `<link itemprop="legislationLegalForce" href="https://schema.org/${FORCE[status]}">` : '' }
}
