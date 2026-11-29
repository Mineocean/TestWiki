import { describe, it, expect } from 'vitest'
import {
  assertValidSidebar,
  collectSidebarSlugs,
  flattenSidebar,
  getAdjacentDocs,
  renderSidebar,
  validateSidebar,
  type MetaEntry,
} from './sidebar'

describe('renderSidebar', () => {
  it('renders a single MetaItem as a sidebar link', () => {
    const entries: MetaEntry[] = [
      { label: '快速开始', slug: 'getting-started' },
    ]

    const html = renderSidebar(entries)

    expect(html).toContain('快速开始')
    expect(html).toContain('href="/docs/getting-started"')
    expect(html).toContain('sidebar-item')
    expect(html).toContain('sidebar-item-standalone')
  })

  it('renders a MetaGroup with collapsible items and slug-based DOM id', () => {
    const entries: MetaEntry[] = [
      {
        label: '开发指南',
        slug: 'dev',
        items: [
          { label: '架构设计', slug: 'dev/architecture' },
          { label: '接口说明', slug: 'dev/api-reference' },
        ],
      },
    ]

    const html = renderSidebar(entries)

    // Group structure
    expect(html).toContain('data-group="dev"')
    expect(html).toContain('id="group-dev"')
    expect(html).toContain('sidebar-group-title')
    expect(html).toContain('sidebar-toggle-icon')

    // Items
    expect(html).toContain('href="/docs/dev/architecture"')
    expect(html).toContain('架构设计')
    expect(html).toContain('href="/docs/dev/api-reference"')
    expect(html).toContain('接口说明')
  })

  it('falls back to slugified label when MetaGroup has no slug', () => {
    const entries: MetaEntry[] = [
      {
        label: '开发 指南',
        items: [
          { label: '架构', slug: 'dev/arch' },
        ],
      },
    ]

    const html = renderSidebar(entries)

    // Whitespace → hyphens
    expect(html).toContain('data-group="开发-指南"')
    expect(html).toContain('id="group-开发-指南"')
  })

  it('returns empty string for empty entries array', () => {
    const html = renderSidebar([])
    expect(html).toBe('')
  })

  it('renders mixed MetaItem and MetaGroup entries', () => {
    const entries: MetaEntry[] = [
      { label: '首页', slug: 'home' },
      {
        label: '指南',
        slug: 'guides',
        items: [{ label: '入门', slug: 'guides/intro' }],
      },
    ]

    const html = renderSidebar(entries)

    expect(html).toContain('href="/docs/home"')
    expect(html).toContain('data-group="guides"')
    expect(html).toContain('href="/docs/guides/intro"')
  })

  it('makes group titles keyboard-operable toggle buttons', () => {
    const entries: MetaEntry[] = [
      { label: '指南', slug: 'guides', items: [{ label: '入门', slug: 'guides/intro' }] },
    ]

    const html = renderSidebar(entries)

    expect(html).toContain('<button type="button" class="sidebar-group-title block-row"')
    expect(html).toContain('aria-expanded="true"')
    expect(html).toContain('aria-controls="group-guides"')
  })

  it('escapes labels and slugs instead of injecting markup', () => {
    const entries: MetaEntry[] = [
      { label: '<script>alert(1)</script>', slug: 'x" onmouseover="alert(1)' },
      {
        label: '<img src=x onerror=alert(1)>',
        slug: 'bad',
        items: [{ label: '</a><b>bold</b>', slug: 'bad/item' }],
      },
    ]

    const html = renderSidebar(entries)

    expect(html).not.toContain('<script>')
    expect(html).not.toContain('<img')
    expect(html).not.toContain('onmouseover="alert(1)"')
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(html).toContain('&quot;')
    expect(html).toContain('&lt;/a&gt;&lt;b&gt;bold&lt;/b&gt;')
  })

  it('gives colliding group slugs distinct DOM ids', () => {
    const entries: MetaEntry[] = [
      { label: 'A', slug: 'same', items: [{ label: 'a', slug: 'a' }] },
      { label: 'B', slug: 'same', items: [{ label: 'b', slug: 'b' }] },
    ]

    const html = renderSidebar(entries)

    expect(html).toContain('id="group-same"')
    expect(html).toContain('id="group-same-2"')
    expect(html).toContain('data-group="same"')
    expect(html).toContain('data-group="same-2"')
  })

  it('keeps generated ids unique when an explicit slug already has the suffix', () => {
    const entries: MetaEntry[] = [
      { label: 'A', slug: 'same', items: [] },
      { label: 'B', slug: 'same-2', items: [] },
      { label: 'C', slug: 'same', items: [] },
    ]

    expect(renderSidebar(entries)).toContain('aria-controls="group-same-3"')
  })

  it('marks only the exact current document as selected', () => {
    const html = renderSidebar([
      { label: 'Guide', slug: 'guide' },
      { label: 'Details', slug: 'guide/details' },
    ], '/docs/guide/details')

    expect(html).toContain('aria-current="page">Details')
    expect(html).not.toContain('aria-current="page">Guide')
  })
})

describe('validateSidebar', () => {
  it('collects slugs from standalone items and groups in order', () => {
    const entries: MetaEntry[] = [
      { label: '快速开始', slug: 'getting-started' },
      {
        label: '开发指南',
        slug: 'dev',
        items: [
          { label: '架构设计', slug: 'dev/architecture' },
          { label: '接口说明', slug: 'dev/api-reference' },
        ],
      },
    ]

    expect(collectSidebarSlugs(entries)).toEqual([
      'getting-started',
      'dev/architecture',
      'dev/api-reference',
    ])
  })

  it('reports missing, duplicate, and unlisted slugs', () => {
    const entries: MetaEntry[] = [
      { label: '快速开始', slug: 'getting-started' },
      { label: '重复项', slug: 'getting-started' },
      { label: '不存在', slug: 'dev/missing' },
    ]

    expect(validateSidebar(entries, ['getting-started', 'dev/orphan'])).toEqual({
      missingSlugs: ['dev/missing'],
      duplicateSlugs: ['getting-started'],
      unlistedSlugs: ['dev/orphan'],
    })
  })

  it('throws on broken or duplicate sidebar entries and passes when valid', () => {
    const valid: MetaEntry[] = [{ label: '快速开始', slug: 'getting-started' }]
    expect(() => assertValidSidebar(valid, ['getting-started', 'dev/unlisted'])).not.toThrow()

    const broken: MetaEntry[] = [{ label: '死链', slug: 'dev/missing' }]
    expect(() => assertValidSidebar(broken, ['getting-started'])).toThrow(/missing docs for slugs: dev\/missing/)

    const duplicate: MetaEntry[] = [
      { label: 'A', slug: 'getting-started' },
      { label: 'B', slug: 'getting-started' },
    ]
    expect(() => assertValidSidebar(duplicate, ['getting-started'])).toThrow(/duplicate slugs: getting-started/)
  })

  it('supports multi-level nested groups for rendering, flattening, and adjacent docs', () => {
    const entries: MetaEntry[] = [
      { label: '快速开始', slug: 'getting-started' },
      {
        label: '开发指南',
        slug: 'dev',
        items: [
          { label: '架构设计', slug: 'dev/architecture' },
          {
            label: '进阶',
            slug: 'advanced',
            items: [
              { label: '接口说明', slug: 'dev/api-reference' },
              { label: '安全规范', slug: 'dev/security' },
            ],
          },
        ],
      },
    ]

    const html = renderSidebar(entries, '/docs/dev/api-reference')
    expect(html).toContain('sidebar-subgroup')
    expect(html).toContain('id="group-advanced"')
    expect(html).toContain('aria-current="page">接口说明')

    expect(flattenSidebar(entries).map((item) => item.slug)).toEqual([
      'getting-started',
      'dev/architecture',
      'dev/api-reference',
      'dev/security',
    ])

    expect(getAdjacentDocs(entries, 'getting-started')).toEqual({
      prev: undefined,
      next: { label: '架构设计', slug: 'dev/architecture' },
    })
    expect(getAdjacentDocs(entries, 'dev/api-reference')).toEqual({
      prev: { label: '架构设计', slug: 'dev/architecture' },
      next: { label: '安全规范', slug: 'dev/security' },
    })
    expect(getAdjacentDocs(entries, 'dev/security')).toEqual({
      prev: { label: '接口说明', slug: 'dev/api-reference' },
      next: undefined,
    })
    expect(getAdjacentDocs(entries, 'nonexistent')).toEqual({})
  })
})
