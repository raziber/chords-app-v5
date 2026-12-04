/**
 * Shape one left-to-right run and sum horizontal advances.
 *
 * Glyph substitution runs before positioning. Enabled lookups are already
 * limited to the default Latin features. Pair positioning follows HarfBuzz:
 * a covered class pair matches even when its adjustment is zero, and a
 * second value record skips the second glyph for the rest of that lookup.
 * Legacy `kern` pairs are used only when GPOS has no kern feature.
 * The returned width is the sum of advances, not the ink bounds.
 */

import { FontWidthError } from "./errors.js"

const MARK = 3
const LIGATURE = 2

export function measureGlyphs(font, text) {
  const glyphs = []
  const codePoints = []
  let cluster = 0
  let utf16 = 0
  for (const character of text) {
    const glyphId = font.cmap(character.codePointAt(0))
    if (glyphId < 0 || glyphId >= font.advances.length) {
      throw new FontWidthError(`Character map points at glyph ${glyphId}, which has no advance`)
    }
    glyphs.push({ id: glyphId, x: 0, cluster, clusterEnd: cluster + 1 })
    codePoints.push({ index: utf16, mark: /^\p{M}$/u.test(character), character })
    cluster += 1
    utf16 += character.length
  }
  runLookups(font, glyphs, font.gsubEnabled, font.gsubLookups)
  runLookups(font, glyphs, font.gposEnabled, font.gposLookups)
  if (!font.gposKern) applyKernTable(font, glyphs)
  let width = 0
  const advances = []
  for (const glyph of glyphs) {
    const advance = font.advances[glyph.id] + glyph.x
    advances.push(advance)
    width += advance
  }
  return { width, advances, characters: characterSpans(font, glyphs, codePoints) }
}

/**
 * One entry per input code point. `start` and `end` are design-unit pen
 * positions in the shaped line. A ligature's advance is shared by the base
 * characters it came from. Combining marks keep a zero-width slot.
 */
function characterSpans(font, glyphs, codePoints) {
  const widths = new Array(codePoints.length).fill(0)
  for (const glyph of glyphs) {
    const advance = font.advances[glyph.id] + glyph.x
    const owners = []
    for (let index = glyph.cluster; index < glyph.clusterEnd; index++) {
      if (!codePoints[index]?.mark) owners.push(index)
    }
    const targets = owners.length ? owners : range(glyph.cluster, glyph.clusterEnd)
    if (!targets.length) continue
    const share = advance / targets.length
    for (const target of targets) widths[target] += share
  }
  let pen = 0
  return codePoints.map((codePoint, index) => {
    const start = pen
    pen += widths[index]
    return { index: codePoint.index, character: codePoint.character, start, end: pen }
  })
}

function range(start, end) {
  const values = []
  for (let index = start; index < end; index++) values.push(index)
  return values
}

function runLookups(font, glyphs, enabled, lookups) {
  for (const lookup of enabled) {
    let index = 0
    let steps = 0
    const limit = Math.max(64, glyphs.length * 8 + enabled.length)
    while (index < glyphs.length) {
      if (++steps > limit) throw new FontWidthError("Layout lookup did not advance")
      if (isSkipped(font, glyphs[index].id, lookup)) {
        index++
        continue
      }
      const result = applyLookupOnce(font, glyphs, index, lookup, lookups, 0)
      index = result.matched ? Math.max(result.nextIndex, index + 1) : index + 1
    }
  }
}

function applyLookupOnce(font, glyphs, index, lookup, lookups, depth) {
  if (isSkipped(font, glyphs[index].id, lookup)) return { matched: false }
  for (const subtable of lookup.subtables) {
    const result = applySubtable(font, glyphs, index, lookup, subtable, lookups, depth)
    if (result.matched) return result
  }
  return { matched: false }
}

function applySubtable(font, glyphs, index, lookup, subtable, lookups, depth) {
  if (subtable.kind === "single") return applySingle(glyphs, index, subtable)
  if (subtable.kind === "multiple") return applyMultiple(glyphs, index, subtable)
  if (subtable.kind === "ligature") return applyLigature(font, glyphs, index, lookup, subtable)
  if (subtable.kind === "chain") return applyChain(font, glyphs, index, lookup, subtable, lookups, depth)
  if (subtable.kind === "pair") return applyPair(font, glyphs, index, lookup, subtable)
  if (subtable.kind === "single-pos") return applySinglePos(glyphs, index, subtable)
  if (subtable.kind === "noop") return { matched: false }
  if (subtable.kind === "unsupported") throw new FontWidthError(subtable.detail)
  throw new FontWidthError(`Unknown layout action ${subtable.kind}`)
}

function applySingle(glyphs, index, subtable) {
  const replacement = subtable.map.get(glyphs[index].id)
  if (replacement == null) return { matched: false }
  glyphs[index] = { ...glyphs[index], id: replacement, x: 0 }
  return { matched: true, nextIndex: index + 1 }
}

function applyMultiple(glyphs, index, subtable) {
  const sequence = subtable.map.get(glyphs[index].id)
  if (!sequence) return { matched: false }
  const source = glyphs[index]
  const map = mapAfterReplace(glyphs.length, index, sequence.length)
  glyphs.splice(
    index,
    1,
    ...sequence.map((id) => ({ id, x: 0, cluster: source.cluster, clusterEnd: source.clusterEnd })),
  )
  return { matched: true, nextIndex: index + 1, map }
}

function applyLigature(font, glyphs, index, lookup, subtable) {
  const ligatures = subtable.byFirst.get(glyphs[index].id)
  if (!ligatures) return { matched: false }
  for (const ligature of ligatures) {
    const indices = [index]
    let cursor = index
    let matched = true
    for (const component of ligature.components) {
      cursor = nextUnskipped(font, glyphs, cursor + 1, 1, lookup)
      if (cursor < 0 || glyphs[cursor].id !== component) {
        matched = false
        break
      }
      indices.push(cursor)
    }
    if (!matched) continue
    const map = mapAfterDelete(glyphs.length, indices.slice(1))
    const last = glyphs[indices[indices.length - 1]]
    glyphs[index] = {
      id: ligature.glyph,
      x: 0,
      cluster: glyphs[index].cluster,
      clusterEnd: last.clusterEnd,
    }
    for (let remove = indices.length - 1; remove >= 1; remove--) glyphs.splice(indices[remove], 1)
    return { matched: true, nextIndex: index + 1, map }
  }
  return { matched: false }
}

function applyChain(font, glyphs, index, lookup, subtable, lookups, depth) {
  if (depth > 32) throw new FontWidthError("OpenType lookup recursion is too deep")
  for (const rule of subtable.rules) {
    const input = matchRule(font, glyphs, index, lookup, rule)
    if (!input) continue
    let positions = input.slice()
    let map = null
    for (const record of rule.records) {
      const at = positions[record.sequenceIndex]
      if (at == null || at < 0 || at >= glyphs.length) continue
      const nested = lookups[record.lookupIndex]
      if (!nested) throw new FontWidthError(`Layout lookup ${record.lookupIndex} is missing`)
      const result = applyLookupOnce(font, glyphs, at, nested, lookups, depth + 1)
      if (!result.map) continue
      positions = positions.map((position) => (position == null ? null : result.map[position] ?? null))
      map = composeMap(map, result.map)
    }
    return { matched: true, nextIndex: index + 1, map }
  }
  return { matched: false }
}

function applyPair(font, glyphs, index, lookup, subtable) {
  const secondIndex = nextUnskipped(font, glyphs, index + 1, 1, lookup)
  if (secondIndex < 0) return { matched: false }
  const first = glyphs[index].id
  const second = glyphs[secondIndex].id
  let adjustment = null
  if (subtable.format === 1) {
    const coverageIndex = subtable.coverage.get(first)
    if (coverageIndex < 0) return { matched: false }
    adjustment = subtable.pairSets[coverageIndex].get(second) || null
  } else if (subtable.coverage.get(first) >= 0) {
    const class1 = subtable.class1(first)
    const class2 = subtable.class2(second)
    if (class1 < subtable.class1Count && class2 < subtable.class2Count) {
      const slot = class1 * subtable.class2Count + class2
      adjustment = [subtable.x1[slot], subtable.x2[slot]]
    }
  }
  if (!adjustment) return { matched: false }
  glyphs[index].x += adjustment[0]
  glyphs[secondIndex].x += adjustment[1]
  return { matched: true, nextIndex: subtable.secondFormat ? secondIndex + 1 : secondIndex }
}

function applySinglePos(glyphs, index, subtable) {
  if (subtable.coverage.get(glyphs[index].id) < 0) return { matched: false }
  const delta = subtable.values ? subtable.values.get(glyphs[index].id) || 0 : subtable.x
  glyphs[index].x += delta
  return { matched: true, nextIndex: index + 1 }
}

function matchRule(font, glyphs, index, lookup, rule) {
  if (!rule.input.length || !rule.input[0](glyphs[index].id)) return null
  const input = [index]
  let cursor = index
  for (let slot = 1; slot < rule.input.length; slot++) {
    cursor = nextUnskipped(font, glyphs, cursor + 1, 1, lookup)
    if (cursor < 0 || !rule.input[slot](glyphs[cursor].id)) return null
    input.push(cursor)
  }
  let ahead = cursor
  for (const predicate of rule.lookahead) {
    ahead = nextUnskipped(font, glyphs, ahead + 1, 1, lookup)
    if (ahead < 0 || !predicate(glyphs[ahead].id)) return null
  }
  let behind = index
  for (const predicate of rule.backtrack) {
    behind = nextUnskipped(font, glyphs, behind - 1, -1, lookup)
    if (behind < 0 || !predicate(glyphs[behind].id)) return null
  }
  return input
}

function applyKernTable(font, glyphs) {
  for (const subtable of font.kernSubtables) {
    for (let index = 0; index < glyphs.length - 1; index++) {
      const value = subtable.pairs.get(glyphs[index].id)?.get(glyphs[index + 1].id)
      if (value == null) continue
      if (subtable.override) glyphs[index].x = value - font.advances[glyphs[index].id]
      else glyphs[index].x += value
    }
  }
}

function isSkipped(font, glyphId, lookup) {
  const klass = glyphId >= 0 && glyphId < font.glyphClass.length ? font.glyphClass[glyphId] : 0
  const flag = lookup.flag
  if (klass === MARK) {
    if (flag & 0x10) {
      const set = font.markSets[lookup.markSet]
      return !set || !set.has(glyphId)
    }
    const attachment = (flag >> 8) & 0xff
    if (attachment) {
      const have = glyphId < font.markAttach.length ? font.markAttach[glyphId] : 0
      return have !== attachment
    }
    if (flag & 0x8) return true
  } else if (klass === LIGATURE && flag & 0x4) return true
  else if ((klass === 0 || klass === 1) && flag & 0x2) return true
  return false
}

function nextUnskipped(font, glyphs, start, step, lookup) {
  for (let index = start; step > 0 ? index < glyphs.length : index >= 0; index += step) {
    if (!isSkipped(font, glyphs[index].id, lookup)) return index
  }
  return -1
}

function mapAfterDelete(length, deleted) {
  const remove = new Set(deleted)
  const map = new Array(length)
  let next = 0
  for (let index = 0; index < length; index++) {
    if (remove.has(index)) map[index] = null
    else map[index] = next++
  }
  return map
}

function mapAfterReplace(length, index, insertCount) {
  const map = new Array(length)
  const growth = insertCount - 1
  for (let cursor = 0; cursor < length; cursor++) {
    if (cursor < index) map[cursor] = cursor
    else if (cursor === index) map[cursor] = index
    else map[cursor] = cursor + growth
  }
  return map
}

function composeMap(previous, next) {
  if (!next) return previous
  if (!previous) return next
  return previous.map((index) => (index == null ? null : next[index] ?? null))
}
