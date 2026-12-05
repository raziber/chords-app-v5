/**
 * Parse an sfnt font (.ttf or .otf) into the tables needed for Latin
 * advance width. Outlines are never read.
 *
 * The selected script is `latn`, or `DFLT` / `dflt` when Latin is absent.
 * Only that script's default language system is used.
 */

import { coverageGlyphs, readClassDef, readCoverage } from "./coverage.js"
import { FontWidthError } from "./errors.js"
import { readI16, readU16, readU32, readXAdvance, tagAt, valueSize } from "./reader.js"

const DEFAULT_FEATURES = new Set([
  "ccmp",
  "locl",
  "rlig",
  "liga",
  "clig",
  "calt",
  "rclt",
  "dist",
  "kern",
  "curs",
])

export function parseFontBytes(data) {
  const tables = readTableDirectory(data)
  const head = requireTable(tables, "head")
  const hhea = requireTable(tables, "hhea")
  const hmtx = requireTable(tables, "hmtx")
  const maxp = requireTable(tables, "maxp")
  const cmap = requireTable(tables, "cmap")
  const unitsPerEm = readU16(head, 18)
  const numGlyphs = readU16(maxp, 4)
  if (!unitsPerEm || !numGlyphs) throw new FontWidthError("Font has no units per em or no glyphs")

  const gdef = parseGdef(tables.get("GDEF"), numGlyphs)
  const gsub = parseLayout(tables.get("GSUB"), "GSUB")
  const gpos = parseLayout(tables.get("GPOS"), "GPOS")
  const gsubPlan = planLayout(gsub)
  const gposPlan = planLayout(gpos)

  return {
    unitsPerEm,
    advances: parseAdvances(hmtx, hhea, numGlyphs),
    cmap: parseCmap(cmap),
    glyphClass: gdef.glyphClass,
    markAttach: gdef.markAttach,
    markSets: gdef.markSets,
    gsubLookups: gsub?.lookups ?? [],
    gsubEnabled: gsubPlan.enabled,
    gposLookups: gpos?.lookups ?? [],
    gposEnabled: gposPlan.enabled,
    gposKern: gposPlan.kern,
    kernSubtables: parseKern(tables.get("kern")),
  }
}

function readTableDirectory(data) {
  if (!data || data.length < 12) throw new FontWidthError("Font data is too small")
  const scaler = readU32(data, 0)
  if (scaler === 0x74746366) throw new FontWidthError("Font collections are not supported")
  if (scaler === 0x774f4646) throw new FontWidthError("WOFF fonts are not supported; use a .ttf or .otf file")
  if (scaler === 0x774f4632) throw new FontWidthError("WOFF2 fonts are not supported; use a .ttf or .otf file")
  if (scaler !== 0x00010000 && scaler !== 0x4f54544f) {
    throw new FontWidthError("Not a TrueType or OpenType font")
  }
  const count = readU16(data, 4)
  const tables = new Map()
  for (let index = 0; index < count; index++) {
    const record = 12 + index * 16
    const tag = tagAt(data, record)
    const offset = readU32(data, record + 8)
    const length = readU32(data, record + 12)
    if (offset + length > data.length) throw new FontWidthError(`Font table ${tag} is outside the file`)
    tables.set(tag, data.subarray(offset, offset + length))
  }
  return tables
}

function requireTable(tables, tag) {
  const table = tables.get(tag)
  if (!table) throw new FontWidthError(`Font is missing the ${tag} table`)
  return table
}

function parseAdvances(hmtx, hhea, numGlyphs) {
  const metrics = readU16(hhea, 34)
  if (!metrics) throw new FontWidthError("Font has no horizontal metrics")
  const advances = new Uint16Array(numGlyphs)
  const counted = Math.min(metrics, numGlyphs)
  for (let index = 0; index < counted; index++) advances[index] = readU16(hmtx, index * 4)
  const last = advances[counted - 1]
  for (let index = counted; index < numGlyphs; index++) advances[index] = last
  return advances
}

function parseCmap(data) {
  const count = readU16(data, 2)
  let best = null
  let bestScore = -1
  for (let index = 0; index < count; index++) {
    const record = 4 + index * 8
    const platform = readU16(data, record)
    const encoding = readU16(data, record + 2)
    const offset = readU32(data, record + 4)
    const format = readU16(data, offset)
    let score = -1
    if (platform === 3 && encoding === 10) score = 40
    else if (platform === 0 && (encoding === 4 || encoding === 6)) score = 30
    else if (platform === 3 && encoding === 1) score = 20
    else if (platform === 0 && encoding === 3) score = 10
    else continue
    if (format === 12) score += 3
    else if (format === 4) score += 2
    else if (format === 6 || format === 0) score += 1
    else continue
    if (score > bestScore) {
      best = { offset, format }
      bestScore = score
    }
  }
  if (!best) throw new FontWidthError("Font has no supported Unicode character map")
  if (best.format === 12) return parseCmap12(data, best.offset)
  if (best.format === 4) return parseCmap4(data, best.offset)
  if (best.format === 6) return parseCmap6(data, best.offset)
  return parseCmap0(data, best.offset)
}

function parseCmap12(data, offset) {
  const count = readU32(data, offset + 12)
  const groups = []
  let cursor = offset + 16
  for (let index = 0; index < count; index++) {
    groups.push({
      start: readU32(data, cursor),
      end: readU32(data, cursor + 4),
      glyph: readU32(data, cursor + 8),
    })
    cursor += 12
  }
  return (code) => {
    let low = 0
    let high = groups.length - 1
    while (low <= high) {
      const mid = (low + high) >> 1
      const group = groups[mid]
      if (code < group.start) high = mid - 1
      else if (code > group.end) low = mid + 1
      else return group.glyph + (code - group.start)
    }
    return 0
  }
}

function parseCmap4(data, offset) {
  const segCount = readU16(data, offset + 6) >> 1
  const endBase = offset + 14
  const startBase = endBase + segCount * 2 + 2
  const deltaBase = startBase + segCount * 2
  const rangeBase = deltaBase + segCount * 2
  const ends = []
  const starts = []
  const deltas = []
  const ranges = []
  for (let index = 0; index < segCount; index++) {
    ends.push(readU16(data, endBase + index * 2))
    starts.push(readU16(data, startBase + index * 2))
    deltas.push(readI16(data, deltaBase + index * 2))
    ranges.push(readU16(data, rangeBase + index * 2))
  }
  return (code) => {
    let low = 0
    let high = segCount - 1
    while (low < high) {
      const mid = (low + high) >> 1
      if (code > ends[mid]) low = mid + 1
      else high = mid
    }
    if (code < starts[low] || code > ends[low]) return 0
    const range = ranges[low]
    if (range === 0) return (code + deltas[low]) & 0xffff
    const glyph = readU16(data, rangeBase + low * 2 + range + (code - starts[low]) * 2)
    if (glyph === 0) return 0
    return (glyph + deltas[low]) & 0xffff
  }
}

function parseCmap6(data, offset) {
  const first = readU16(data, offset + 6)
  const count = readU16(data, offset + 8)
  return (code) => {
    const index = code - first
    if (index < 0 || index >= count) return 0
    return readU16(data, offset + 10 + index * 2)
  }
}

function parseCmap0(data, offset) {
  return (code) => (code >= 0 && code <= 255 ? data[offset + 6 + code] : 0)
}

function parseGdef(data, numGlyphs) {
  const glyphClass = new Uint16Array(numGlyphs)
  const markAttach = new Uint16Array(numGlyphs)
  if (!data) return { glyphClass, markAttach, markSets: [] }
  const major = readU16(data, 0)
  const minor = readU16(data, 2)
  if (major !== 1) throw new FontWidthError(`Unsupported GDEF version ${major}.${minor}`)
  const classOffset = readU16(data, 4)
  const markAttachOffset = readU16(data, 10)
  if (classOffset) fillClass(glyphClass, readClassDef(data, classOffset))
  if (markAttachOffset) fillClass(markAttach, readClassDef(data, markAttachOffset))
  let markSets = []
  if (minor >= 2) {
    const setsOffset = readU16(data, 12)
    if (setsOffset) markSets = parseMarkSets(data, setsOffset)
  }
  return { glyphClass, markAttach, markSets }
}

function fillClass(target, classOf) {
  for (let glyphId = 0; glyphId < target.length; glyphId++) target[glyphId] = classOf(glyphId)
}

function parseMarkSets(data, offset) {
  const format = readU16(data, offset)
  if (format !== 1) throw new FontWidthError(`Unsupported mark glyph set format ${format}`)
  const count = readU16(data, offset + 2)
  const sets = []
  for (let index = 0; index < count; index++) {
    const coverageOffset = readU32(data, offset + 4 + index * 4)
    sets.push(new Set(coverageGlyphs(data, offset + coverageOffset)))
  }
  return sets
}

function parseLayout(data, tableKind) {
  if (!data) return null
  const major = readU16(data, 0)
  const minor = readU16(data, 2)
  if (major !== 1) throw new FontWidthError(`Unsupported ${tableKind} version ${major}.${minor}`)
  return {
    features: parseFeatureList(data, readU16(data, 6)),
    scripts: parseScriptList(data, readU16(data, 4)),
    lookups: parseLookupList(data, readU16(data, 8), tableKind),
  }
}

function parseFeatureList(data, offset) {
  const count = readU16(data, offset)
  const features = []
  for (let index = 0; index < count; index++) {
    const record = offset + 2 + index * 6
    const feature = offset + readU16(data, record + 4)
    const lookupCount = readU16(data, feature + 2)
    const lookups = []
    for (let lookup = 0; lookup < lookupCount; lookup++) {
      lookups.push(readU16(data, feature + 4 + lookup * 2))
    }
    features.push({ tag: tagAt(data, record), lookups })
  }
  return features
}

function parseScriptList(data, offset) {
  const count = readU16(data, offset)
  const scripts = new Map()
  for (let index = 0; index < count; index++) {
    const record = offset + 2 + index * 6
    const script = offset + readU16(data, record + 4)
    const defaultOffset = readU16(data, script)
    const langCount = readU16(data, script + 2)
    const langs = new Map()
    for (let lang = 0; lang < langCount; lang++) {
      const langRecord = script + 4 + lang * 6
      langs.set(tagAt(data, langRecord), parseLangSys(data, script + readU16(data, langRecord + 4)))
    }
    scripts.set(tagAt(data, record), {
      defaultLang: defaultOffset ? parseLangSys(data, script + defaultOffset) : null,
      langs,
    })
  }
  return scripts
}

function parseLangSys(data, offset) {
  const required = readU16(data, offset + 2)
  const count = readU16(data, offset + 4)
  const featureIndices = []
  for (let index = 0; index < count; index++) featureIndices.push(readU16(data, offset + 6 + index * 2))
  return { required, featureIndices }
}

function parseLookupList(data, offset, tableKind) {
  const count = readU16(data, offset)
  const lookups = []
  for (let index = 0; index < count; index++) {
    lookups.push(parseLookup(data, offset + readU16(data, offset + 2 + index * 2), tableKind))
  }
  return lookups
}

function parseLookup(data, offset, tableKind) {
  const type = readU16(data, offset)
  const flag = readU16(data, offset + 2)
  const count = readU16(data, offset + 4)
  const subtables = []
  for (let index = 0; index < count; index++) {
    const subtable = offset + readU16(data, offset + 6 + index * 2)
    subtables.push(parseSubtable(data, subtable, type, tableKind))
  }
  const markSet = flag & 0x10 ? readU16(data, offset + 6 + count * 2) : 0
  return { type, flag, markSet, subtables }
}

function parseSubtable(data, offset, type, tableKind) {
  const extension = tableKind === "GSUB" ? 7 : 9
  if (type === extension) {
    const format = readU16(data, offset)
    if (format !== 1) throw new FontWidthError(`Unsupported extension format ${format}`)
    const innerType = readU16(data, offset + 2)
    const inner = readU32(data, offset + 4)
    return parseSubtable(data, offset + inner, innerType, tableKind)
  }
  if (tableKind === "GSUB") return parseGsubSubtable(data, offset, type)
  return parseGposSubtable(data, offset, type)
}

function parseGsubSubtable(data, offset, type) {
  if (type === 1) return parseSingleSubst(data, offset)
  if (type === 2) return parseMultipleSubst(data, offset)
  if (type === 4) return parseLigatureSubst(data, offset)
  if (type === 5 || type === 6) return parseContext(data, offset, type === 6)
  return {
    kind: "unsupported",
    detail: `Unsupported GSUB lookup type ${type}`,
  }
}

function parseGposSubtable(data, offset, type) {
  if (type === 1) return parseSinglePos(data, offset)
  if (type === 2) return parsePairPos(data, offset)
  if (type === 4 || type === 5 || type === 6) return { kind: "noop" }
  if (type === 7 || type === 8) return parseContext(data, offset, type === 8)
  return {
    kind: "unsupported",
    detail: `Unsupported GPOS lookup type ${type}`,
  }
}

function parseSingleSubst(data, offset) {
  const format = readU16(data, offset)
  const glyphs = coverageGlyphs(data, offset + readU16(data, offset + 2))
  const map = new Map()
  if (format === 1) {
    const delta = readI16(data, offset + 4)
    for (const glyphId of glyphs) map.set(glyphId, (glyphId + delta) & 0xffff)
  } else if (format === 2) {
    for (let index = 0; index < glyphs.length; index++) {
      map.set(glyphs[index], readU16(data, offset + 6 + index * 2))
    }
  } else {
    throw new FontWidthError(`Unsupported single substitution format ${format}`)
  }
  return { kind: "single", map }
}

function parseMultipleSubst(data, offset) {
  const format = readU16(data, offset)
  if (format !== 1) throw new FontWidthError(`Unsupported multiple substitution format ${format}`)
  const glyphs = coverageGlyphs(data, offset + readU16(data, offset + 2))
  const count = readU16(data, offset + 4)
  const map = new Map()
  for (let index = 0; index < count; index++) {
    const sequence = offset + readU16(data, offset + 6 + index * 2)
    const glyphCount = readU16(data, sequence)
    const ids = []
    for (let glyph = 0; glyph < glyphCount; glyph++) ids.push(readU16(data, sequence + 2 + glyph * 2))
    map.set(glyphs[index], ids)
  }
  return { kind: "multiple", map }
}

function parseLigatureSubst(data, offset) {
  const format = readU16(data, offset)
  if (format !== 1) throw new FontWidthError(`Unsupported ligature substitution format ${format}`)
  const glyphs = coverageGlyphs(data, offset + readU16(data, offset + 2))
  const count = readU16(data, offset + 4)
  const byFirst = new Map()
  for (let index = 0; index < count; index++) {
    const set = offset + readU16(data, offset + 6 + index * 2)
    const ligatureCount = readU16(data, set)
    const ligatures = []
    for (let ligature = 0; ligature < ligatureCount; ligature++) {
      const record = set + readU16(data, set + 2 + ligature * 2)
      const glyph = readU16(data, record)
      const componentCount = readU16(data, record + 2)
      const components = []
      for (let component = 0; component < componentCount - 1; component++) {
        components.push(readU16(data, record + 4 + component * 2))
      }
      ligatures.push({ glyph, components })
    }
    byFirst.set(glyphs[index], ligatures)
  }
  return { kind: "ligature", byFirst }
}

function parseContext(data, offset, chaining) {
  const format = readU16(data, offset)
  if (!chaining && format === 1) return { kind: "chain", rules: parseContextFormat1(data, offset) }
  if (!chaining && format === 2) return { kind: "chain", rules: parseContextFormat2(data, offset) }
  if (!chaining && format === 3) return { kind: "chain", rules: [parseContextFormat3(data, offset)] }
  if (chaining && format === 1) return { kind: "chain", rules: parseChainFormat1(data, offset) }
  if (chaining && format === 2) return { kind: "chain", rules: parseChainFormat2(data, offset) }
  if (chaining && format === 3) return { kind: "chain", rules: [parseChainFormat3(data, offset)] }
  throw new FontWidthError(`Unsupported contextual lookup format ${format}`)
}

function parseContextFormat1(data, offset) {
  const glyphs = coverageGlyphs(data, offset + readU16(data, offset + 2))
  const count = readU16(data, offset + 4)
  const rules = []
  for (let index = 0; index < count; index++) {
    const relative = readU16(data, offset + 6 + index * 2)
    if (!relative) continue
    const set = offset + relative
    const ruleCount = readU16(data, set)
    const first = glyphs[index]
    for (let rule = 0; rule < ruleCount; rule++) {
      rules.push(parseInputRule(data, set + readU16(data, set + 2 + rule * 2), (glyphId) => glyphId === first))
    }
  }
  return rules
}

function parseContextFormat2(data, offset) {
  const coverage = readCoverage(data, offset + readU16(data, offset + 2))
  const classDef = classDefAt(data, offset, readU16(data, offset + 4))
  const count = readU16(data, offset + 6)
  const rules = []
  for (let classIndex = 0; classIndex < count; classIndex++) {
    const relative = readU16(data, offset + 8 + classIndex * 2)
    if (!relative) continue
    const set = offset + relative
    const ruleCount = readU16(data, set)
    for (let rule = 0; rule < ruleCount; rule++) {
      rules.push(
        parseInputRule(
          data,
          set + readU16(data, set + 2 + rule * 2),
          (glyphId) => coverage.get(glyphId) >= 0 && classDef(glyphId) === classIndex,
          classDef,
        ),
      )
    }
  }
  return rules
}

function parseContextFormat3(data, offset) {
  const glyphCount = readU16(data, offset + 2)
  const recordCount = readU16(data, offset + 4)
  const input = []
  for (let index = 0; index < glyphCount; index++) {
    const coverage = readCoverage(data, offset + readU16(data, offset + 6 + index * 2))
    input.push((glyphId) => coverage.get(glyphId) >= 0)
  }
  return {
    backtrack: [],
    input,
    lookahead: [],
    records: readRecords(data, offset + 6 + glyphCount * 2, recordCount),
  }
}

function parseInputRule(data, offset, first, classDef = null) {
  let cursor = offset
  const glyphCount = readU16(data, cursor)
  cursor += 2
  const recordCount = readU16(data, cursor)
  cursor += 2
  const input = [first]
  for (let index = 0; index < glyphCount - 1; index++) {
    const value = readU16(data, cursor)
    cursor += 2
    input.push(classDef ? (glyphId) => classDef(glyphId) === value : (glyphId) => glyphId === value)
  }
  return { backtrack: [], input, lookahead: [], records: readRecords(data, cursor, recordCount) }
}

function parseChainFormat1(data, offset) {
  const glyphs = coverageGlyphs(data, offset + readU16(data, offset + 2))
  const count = readU16(data, offset + 4)
  const rules = []
  for (let index = 0; index < count; index++) {
    const relative = readU16(data, offset + 6 + index * 2)
    if (!relative) continue
    const set = offset + relative
    const ruleCount = readU16(data, set)
    const first = glyphs[index]
    for (let rule = 0; rule < ruleCount; rule++) {
      rules.push(parseChainRule(data, set + readU16(data, set + 2 + rule * 2), (glyphId) => glyphId === first))
    }
  }
  return rules
}

function parseChainFormat2(data, offset) {
  const coverage = readCoverage(data, offset + readU16(data, offset + 2))
  const backtrackClass = classDefAt(data, offset, readU16(data, offset + 4))
  const inputClass = classDefAt(data, offset, readU16(data, offset + 6))
  const lookaheadClass = classDefAt(data, offset, readU16(data, offset + 8))
  const count = readU16(data, offset + 10)
  const rules = []
  for (let classIndex = 0; classIndex < count; classIndex++) {
    const relative = readU16(data, offset + 12 + classIndex * 2)
    if (!relative) continue
    const set = offset + relative
    const ruleCount = readU16(data, set)
    for (let rule = 0; rule < ruleCount; rule++) {
      rules.push(
        parseChainRule(
          data,
          set + readU16(data, set + 2 + rule * 2),
          (glyphId) => coverage.get(glyphId) >= 0 && inputClass(glyphId) === classIndex,
          { backtrackClass, inputClass, lookaheadClass },
        ),
      )
    }
  }
  return rules
}

function parseChainFormat3(data, offset) {
  let cursor = offset + 2
  const readList = () => {
    const count = readU16(data, cursor)
    cursor += 2
    const predicates = []
    for (let index = 0; index < count; index++) {
      const coverage = readCoverage(data, offset + readU16(data, cursor))
      cursor += 2
      predicates.push((glyphId) => coverage.get(glyphId) >= 0)
    }
    return predicates
  }
  const backtrack = readList()
  const input = readList()
  const lookahead = readList()
  const recordCount = readU16(data, cursor)
  return { backtrack, input, lookahead, records: readRecords(data, cursor + 2, recordCount) }
}

function parseChainRule(data, offset, first, classes = null) {
  let cursor = offset
  const readSequence = (classDef) => {
    const count = readU16(data, cursor)
    cursor += 2
    const predicates = []
    for (let index = 0; index < count; index++) {
      const value = readU16(data, cursor)
      cursor += 2
      predicates.push(classDef ? (glyphId) => classDef(glyphId) === value : (glyphId) => glyphId === value)
    }
    return predicates
  }
  const backtrack = readSequence(classes?.backtrackClass)
  const inputCount = readU16(data, cursor)
  cursor += 2
  const input = [first]
  for (let index = 0; index < inputCount - 1; index++) {
    const value = readU16(data, cursor)
    cursor += 2
    const classDef = classes?.inputClass
    input.push(classDef ? (glyphId) => classDef(glyphId) === value : (glyphId) => glyphId === value)
  }
  const lookahead = readSequence(classes?.lookaheadClass)
  const recordCount = readU16(data, cursor)
  return { backtrack, input, lookahead, records: readRecords(data, cursor + 2, recordCount) }
}

function classDefAt(data, base, relative) {
  return relative ? readClassDef(data, base + relative) : () => 0
}

function readRecords(data, offset, count) {
  const records = []
  for (let index = 0; index < count; index++) {
    records.push({
      sequenceIndex: readU16(data, offset + index * 4),
      lookupIndex: readU16(data, offset + index * 4 + 2),
    })
  }
  return records
}

function parseSinglePos(data, offset) {
  const format = readU16(data, offset)
  const coverage = readCoverage(data, offset + readU16(data, offset + 2))
  const formatFlags = readU16(data, offset + 4)
  if (format === 1) {
    return { kind: "single-pos", coverage, values: null, x: readXAdvance(data, offset + 6, formatFlags) }
  }
  if (format === 2) {
    const glyphs = coverageGlyphs(data, offset + readU16(data, offset + 2))
    const count = readU16(data, offset + 6)
    const values = new Map()
    let cursor = offset + 8
    const size = valueSize(formatFlags)
    for (let index = 0; index < count; index++) {
      values.set(glyphs[index], readXAdvance(data, cursor, formatFlags))
      cursor += size
    }
    return { kind: "single-pos", coverage, values, x: 0 }
  }
  throw new FontWidthError(`Unsupported single positioning format ${format}`)
}

function parsePairPos(data, offset) {
  const format = readU16(data, offset)
  const coverage = readCoverage(data, offset + readU16(data, offset + 2))
  const firstFormat = readU16(data, offset + 4)
  const secondFormat = readU16(data, offset + 6)
  if (format === 1) {
    const count = readU16(data, offset + 8)
    const pairSets = []
    const firstSize = valueSize(firstFormat)
    const secondSize = valueSize(secondFormat)
    for (let index = 0; index < count; index++) {
      const set = offset + readU16(data, offset + 10 + index * 2)
      const pairs = readU16(data, set)
      const map = new Map()
      let cursor = set + 2
      for (let pair = 0; pair < pairs; pair++) {
        const second = readU16(data, cursor)
        cursor += 2
        const x1 = readXAdvance(data, cursor, firstFormat)
        cursor += firstSize
        const x2 = readXAdvance(data, cursor, secondFormat)
        cursor += secondSize
        map.set(second, [x1, x2])
      }
      pairSets.push(map)
    }
    return { kind: "pair", format, coverage, pairSets, secondFormat }
  }
  if (format === 2) {
    const class1 = classDefAt(data, offset, readU16(data, offset + 8))
    const class2 = classDefAt(data, offset, readU16(data, offset + 10))
    const class1Count = readU16(data, offset + 12)
    const class2Count = readU16(data, offset + 14)
    const x1 = new Int16Array(class1Count * class2Count)
    const x2 = new Int16Array(class1Count * class2Count)
    let cursor = offset + 16
    const firstSize = valueSize(firstFormat)
    const secondSize = valueSize(secondFormat)
    for (let index = 0; index < x1.length; index++) {
      x1[index] = readXAdvance(data, cursor, firstFormat)
      cursor += firstSize
      x2[index] = readXAdvance(data, cursor, secondFormat)
      cursor += secondSize
    }
    return { kind: "pair", format, coverage, class1, class2, class1Count, class2Count, x1, x2, secondFormat }
  }
  throw new FontWidthError(`Unsupported pair positioning format ${format}`)
}

function parseKern(data) {
  if (!data) return []
  const version = readU16(data, 0)
  if (version !== 0) throw new FontWidthError(`Unsupported kern table version ${version}`)
  const count = readU16(data, 2)
  const subtables = []
  let cursor = 4
  for (let index = 0; index < count; index++) {
    const start = cursor
    const length = readU16(data, cursor + 2)
    const coverage = readU16(data, cursor + 4)
    const format = coverage >> 8
    const flags = coverage & 0xff
    const horizontal = flags & 0x1
    const minimum = flags & 0x2
    const crossStream = flags & 0x4
    if (horizontal && !minimum && !crossStream) {
      if (format !== 0) throw new FontWidthError(`Unsupported kern subtable format ${format}`)
      const pairs = readU16(data, cursor + 6)
      const map = new Map()
      let pair = cursor + 14
      for (let index = 0; index < pairs; index++) {
        const left = readU16(data, pair)
        const right = readU16(data, pair + 2)
        const value = readI16(data, pair + 4)
        let seconds = map.get(left)
        if (!seconds) {
          seconds = new Map()
          map.set(left, seconds)
        }
        seconds.set(right, value)
        pair += 6
      }
      subtables.push({ pairs: map, override: Boolean(flags & 0x8) })
    }
    if (!length) throw new FontWidthError("Kern subtable has no length")
    cursor = start + length
  }
  return subtables
}

function planLayout(layout) {
  if (!layout) return { enabled: [], kern: false }
  const script = layout.scripts.get("latn") || layout.scripts.get("DFLT") || layout.scripts.get("dflt")
  const lang = script?.defaultLang
  if (!lang) return { enabled: [], kern: false }
  const enabled = new Set()
  const addFeature = (feature) => {
    if (!feature) return
    for (const index of feature.lookups) enabled.add(index)
  }
  if (lang.required !== 0xffff) addFeature(layout.features[lang.required])
  let kern = false
  for (const index of lang.featureIndices) {
    const feature = layout.features[index]
    if (!feature) continue
    if (feature.tag === "kern") kern = true
    if (DEFAULT_FEATURES.has(feature.tag)) addFeature(feature)
  }
  if (lang.required !== 0xffff && layout.features[lang.required]?.tag === "kern") kern = true
  const indices = [...enabled].sort((a, b) => a - b)
  assertSupported(layout.lookups, indices)
  return { enabled: indices.map((index) => layout.lookups[index]), kern }
}

function assertSupported(lookups, indices) {
  const seen = new Set()
  const stack = [...indices]
  while (stack.length) {
    const index = stack.pop()
    if (seen.has(index)) continue
    seen.add(index)
    const lookup = lookups[index]
    if (!lookup) throw new FontWidthError(`Layout lookup ${index} is missing`)
    if (lookup.flag & 0x1) {
      throw new FontWidthError("Right-to-left layout lookups are not supported")
    }
    for (const subtable of lookup.subtables) {
      if (subtable.kind === "unsupported") throw new FontWidthError(subtable.detail)
      if (subtable.kind === "chain") {
        for (const rule of subtable.rules) {
          for (const record of rule.records) stack.push(record.lookupIndex)
        }
      }
    }
  }
}
