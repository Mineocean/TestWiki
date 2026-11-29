import { readdirSync, readFileSync } from 'node:fs'
import { join, posix, relative } from 'node:path'

export function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function parseScalar(raw) {
  const trimmed = raw.trim()
  if (!trimmed) return ''

  if (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) {
    return trimmed
      .slice(1, -1)
      .replace(/\\(["\\])/g, '$1')
      .replace(/\\n/g, '\n')
  }

  if (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2) {
    return trimmed.slice(1, -1).replace(/''/g, "'")
  }

  const withoutComment = trimmed.replace(/\s+#.*$/, '').trim()
  if (withoutComment === 'true') return true
  if (withoutComment === 'false') return false
  return withoutComment
}

function foldBlockLines(lines, folded) {
  if (!folded) return lines.join('\n')
  let out = ''
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (i === 0) {
      out = line
    } else if (line === '' || lines[i - 1] === '') {
      out += '\n' + line
    } else {
      out += ' ' + line
    }
  }
  return out
}

export function parseFrontmatter(source) {
  const normalized = source.replace(/^\uFEFF/, '')
  const match = normalized.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)
  if (!match) {
    return {
      data: { title: '', description: '', protected: false },
      body: normalized,
    }
  }

  const rawFrontmatter = match[1]
  const body = normalized.slice(match[0].length)
  const fields = {}
  const lines = rawFrontmatter.split(/\r?\n/)

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (!line.trim() || /^\s*#/.test(line)) continue
    const entry = line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/)
    if (!entry) continue
    const [, key, rawValue] = entry
    const trimmedValue = rawValue.trim()

    if (/^[|>][+-]?$/.test(trimmedValue)) {
      const folded = trimmedValue.startsWith('>')
      const blockLines = []
      let baseIndent = null

      while (i + 1 < lines.length) {
        const nextLine = lines[i + 1]
        if (!nextLine.trim()) {
          blockLines.push('')
          i++
          continue
        }
        const indentMatch = nextLine.match(/^(\s+)/)
        if (!indentMatch) break
        const indent = indentMatch[1].length
        if (baseIndent === null) baseIndent = indent
        if (indent < baseIndent) break
        blockLines.push(nextLine.slice(baseIndent))
        i++
      }

      while (blockLines.length > 0 && blockLines[blockLines.length - 1] === '') {
        blockLines.pop()
      }
      fields[key] = foldBlockLines(blockLines, folded).trim()
    } else {
      fields[key] = parseScalar(rawValue)
    }
  }

  return {
    data: {
      title: typeof fields.title === 'string' ? fields.title : '',
      description: typeof fields.description === 'string' ? fields.description : '',
      protected: fields.protected === true,
    },
    body,
  }
}

export function readSiteMeta(configPath = 'src/site.config.ts') {
  try {
    const source = readFileSync(configPath, 'utf8')
    const nameMatch = source.match(/\bname:\s*['"]([^'"]+)['"]/)
    const langMatch = source.match(/\blang:\s*['"]([^'"]+)['"]/)
    return {
      name: nameMatch?.[1] || 'Sage',
      lang: langMatch?.[1] || 'zh-CN',
    }
  } catch {
    return { name: 'Sage', lang: 'zh-CN' }
  }
}

export function buildRenderedTemplate(
  templatePath = 'src/staticrypt-template.html',
  cssPath = 'src/styles/sage.css',
  configPath = 'src/site.config.ts',
) {
  const { name, lang } = readSiteMeta(configPath)
  const css = readFileSync(cssPath, 'utf8').replace(/<\/style/gi, '<\\/style')
  return readFileSync(templatePath, 'utf8')
    .replaceAll('{{SITE_NAME}}', escapeHtml(name))
    .replaceAll('{{SITE_LANG}}', escapeHtml(lang))
    .replace('/*{{SITE_CSS}}*/', () => css)
}

export function extractPlaintextProbe(body) {
  let inCodeFence = false

  for (const rawLine of body.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (/^(`{3,}|~{3,})/.test(line)) {
      inCodeFence = !inCodeFence
      continue
    }
    if (inCodeFence || !line) continue
    if (/^(import|export)\s/.test(line)) continue
    if (/^[-*_]{3,}$/.test(line)) continue
    if (/^<!--[\s\S]*-->$/.test(line)) continue
    if (/^<\/?[A-Z][A-Za-z0-9]*\b[^>]*>$/.test(line)) continue

    const cleaned = line
      .replace(/^#{1,6}\s+/, '')
      .replace(/^>\s*/, '')
      .replace(/^(?:[-*+]|\d+\.)\s+/, '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/[*_`~]/g, '')
      .trim()

    if (cleaned.length >= 2) return cleaned
  }

  return ''
}

function walkDocs(dir) {
  const results = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name)
    if (entry.isDirectory()) {
      results.push(...walkDocs(fullPath))
    } else if (entry.isFile() && /\.mdx?$/i.test(entry.name)) {
      results.push(fullPath)
    }
  }
  return results
}

export function collectDocs(docsDir = 'src/content/docs', distDir = 'dist') {
  const files = walkDocs(docsDir)
  return files
    .map((filePath) => {
      const rel = relative(docsDir, filePath).split('\\').join('/')
      const slug = rel.replace(/\.mdx?$/i, '')
      const source = readFileSync(filePath, 'utf8')
      const { data, body } = parseFrontmatter(source)
      return {
        slug,
        route: `/docs/${slug}`,
        distHtml: posix.join(distDir, 'docs', slug, 'index.html'),
        filePath,
        title: data.title,
        description: data.description,
        protected: data.protected,
        body,
        plaintextProbe: extractPlaintextProbe(body),
      }
    })
    .sort((a, b) => a.slug.localeCompare(b.slug))
}
