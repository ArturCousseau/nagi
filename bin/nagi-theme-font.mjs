// What `nagi theme preview` needs of a font file: its weight, a glyph's width, and a copy that
// holds only the characters used (a TrueType font: the other glyphs are emptied, their numbers
// stay). A Japanese font goes from 8 MB to some 100 KB. No tool needed. CFF and variable
// fonts are not cut: the caller takes them whole, or not at all.

// tables a preview does without: kerning, ligatures, vertical text, signatures
const DROP = new Set(["GSUB", "GPOS", "GDEF", "kern", "BASE", "JSTF", "DSIG", "LTSH", "VDMX", "hdmx", "vhea", "vmtx", "VORG", "meta", "morx", "mort", "feat", "prop", "FFTM", "PCLT"])

export function parse(buf) {
  if (buf.length < 12) return null
  const version = buf.readUInt32BE(0)
  if (version !== 0x00010000 && version !== 0x4f54544f && version !== 0x74727565) return null
  const tables = new Map()
  for (let i = 0; i < buf.readUInt16BE(4); i++) {
    const at = 12 + 16 * i
    const offset = buf.readUInt32BE(at + 8), length = buf.readUInt32BE(at + 12)
    if (offset + length > buf.length) return null
    tables.set(buf.toString("latin1", at, at + 4), buf.subarray(offset, offset + length))
  }
  return { version, tables }
}

export function weight(buf) {
  const os2 = parse(buf)?.tables.get("OS/2")
  return os2 && os2.length >= 6 ? os2.readUInt16BE(4) : 400
}

// code point → glyph number, from the cmap's format 12 or 4
function lookup(cmap) {
  let best = null
  for (let i = 0; i < cmap.readUInt16BE(2); i++) {
    const at = cmap.readUInt32BE(8 + 8 * i)
    const format = cmap.readUInt16BE(at)
    if (format === 12) best = { at, format }
    else if (format === 4 && !best) best = { at, format }
  }
  if (!best) return null
  const { at, format } = best
  return code => {
    if (format === 12) {
      for (let i = 0; i < cmap.readUInt32BE(at + 12); i++) {
        const g = at + 16 + 12 * i
        const from = cmap.readUInt32BE(g)
        if (code >= from && code <= cmap.readUInt32BE(g + 4)) return cmap.readUInt32BE(g + 8) + code - from
      }
      return 0
    }
    if (code > 0xffff) return 0
    const count = cmap.readUInt16BE(at + 6) / 2
    for (let i = 0; i < count; i++) {
      if (code > cmap.readUInt16BE(at + 14 + 2 * i)) continue
      const start = cmap.readUInt16BE(at + 16 + 2 * count + 2 * i)
      if (code < start) return 0
      const delta = cmap.readInt16BE(at + 16 + 4 * count + 2 * i)
      const rangeAt = at + 16 + 6 * count + 2 * i
      const range = cmap.readUInt16BE(rangeAt)
      if (!range) return (code + delta) & 0xffff
      const glyph = cmap.readUInt16BE(rangeAt + range + 2 * (code - start))
      return glyph ? (glyph + delta) & 0xffff : 0
    }
    return 0
  }
}

// a character's width as a part of the font size; `fallback` when the font can't say
export function advance(buf, char, fallback) {
  try {
    const { tables } = parse(buf)
    const glyph = lookup(tables.get("cmap"))(char.codePointAt(0))
    const long = tables.get("hhea").readUInt16BE(34)
    return tables.get("hmtx").readUInt16BE(4 * Math.min(glyph, long - 1)) / tables.get("head").readUInt16BE(18)
  } catch (e) {
    return fallback
  }
}

function cmapOf(pairs) {
  const table = Buffer.alloc(12 + 16 + 12 * pairs.length)
  table.writeUInt16BE(1, 2)
  table.writeUInt16BE(3, 4)
  table.writeUInt16BE(10, 6)
  table.writeUInt32BE(12, 8)
  table.writeUInt16BE(12, 12)
  table.writeUInt32BE(16 + 12 * pairs.length, 16)
  table.writeUInt32BE(pairs.length, 24)
  pairs.forEach(([code, glyph], i) => {
    table.writeUInt32BE(code, 28 + 12 * i)
    table.writeUInt32BE(code, 32 + 12 * i)
    table.writeUInt32BE(glyph, 36 + 12 * i)
  })
  return table
}

function build(version, tables) {
  const tags = [...tables.keys()].sort()
  const head = Buffer.alloc(12 + 16 * tags.length)
  head.writeUInt32BE(version, 0)
  head.writeUInt16BE(tags.length, 4)
  const log = Math.floor(Math.log2(tags.length))
  head.writeUInt16BE(16 << log, 6)
  head.writeUInt16BE(log, 8)
  head.writeUInt16BE(16 * tags.length - (16 << log), 10)
  const parts = [head]
  let offset = head.length
  tags.forEach((tag, i) => {
    const data = tables.get(tag)
    const padded = Buffer.alloc((data.length + 3) & ~3)
    data.copy(padded)
    let sum = 0
    for (let p = 0; p < padded.length; p += 4) sum = (sum + padded.readUInt32BE(p)) >>> 0
    head.write(tag, 12 + 16 * i, "latin1")
    head.writeUInt32BE(sum, 16 + 16 * i)
    head.writeUInt32BE(offset, 20 + 16 * i)
    head.writeUInt32BE(data.length, 24 + 16 * i)
    parts.push(padded)
    offset += padded.length
  })
  return Buffer.concat(parts)
}

// the font with only `text`'s glyphs, or null when it can't be cut
export function subset(buf, text) {
  try {
    const font = parse(buf)
    if (!font) return null
    const t = font.tables
    if (!t.has("glyf") || !t.has("loca") || t.has("gvar")) return null
    const find = lookup(t.get("cmap"))
    const count = t.get("maxp").readUInt16BE(4)
    const long = t.get("head").readInt16BE(50) === 1
    const loca = t.get("loca"), glyf = t.get("glyf")
    const range = g => long ? [loca.readUInt32BE(4 * g), loca.readUInt32BE(4 * g + 4)] : [2 * loca.readUInt16BE(2 * g), 2 * loca.readUInt16BE(2 * g + 2)]

    const pairs = []
    const keep = new Set([0])
    for (const code of [...new Set([...text].map(c => c.codePointAt(0)))].sort((a, b) => a - b)) {
      const g = find(code)
      if (!g || g >= count) continue
      pairs.push([code, g])
      keep.add(g)
    }
    // a composite glyph is made of others: keep them too (the set grows while it is walked)
    for (const g of keep) {
      const [from, to] = range(g)
      if (to - from < 10 || glyf.readInt16BE(from) >= 0) continue
      let p = from + 10, flags
      do {
        flags = glyf.readUInt16BE(p)
        const part = glyf.readUInt16BE(p + 2)
        if (part < count) keep.add(part)
        p += 4 + (flags & 1 ? 4 : 2) + (flags & 8 ? 2 : flags & 64 ? 4 : flags & 128 ? 8 : 0)
      } while (flags & 32)
    }

    const newLoca = Buffer.alloc(4 * (count + 1))
    const glyphs = []
    let size = 0
    for (let g = 0; g < count; g++) {
      newLoca.writeUInt32BE(size, 4 * g)
      if (!keep.has(g)) continue
      const [from, to] = range(g)
      const data = Buffer.alloc((to - from + 3) & ~3)
      glyf.copy(data, 0, from, to)
      glyphs.push(data)
      size += data.length
    }
    newLoca.writeUInt32BE(size, 4 * count)

    const out = new Map([...t].filter(([tag]) => !DROP.has(tag)))
    const head = Buffer.from(t.get("head"))
    head.writeInt16BE(1, 50)
    head.writeUInt32BE(0, 8)
    const post = Buffer.alloc(32)
    if (t.has("post")) t.get("post").copy(post, 0, 0, 32)
    post.writeUInt32BE(0x00030000, 0)
    out.set("head", head).set("loca", newLoca).set("glyf", Buffer.concat(glyphs)).set("cmap", cmapOf(pairs)).set("post", post)
    return build(font.version, out)
  } catch (e) {
    return null
  }
}
