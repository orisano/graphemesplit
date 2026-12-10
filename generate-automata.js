const { execFileSync } = require("child_process");
const { writeFileSync } = require("fs");
const { runInNewContext } = require("vm");
const path = require("path");
const { Regional_Indicator } = require("./types");

// The 92 printable ASCII characters from # through ~ fit in a quoted string.
const digitStart = 35;
const radix = 127 - digitStart;
const unicodeSize = 0x110000;
const introducePages = -1;
// The low seven bits of a rule hold its exclusive upper token bound (<= 92).
const boundBits = 7;
const boundMask = (1 << boundBits) - 1;
const pageShift = 7;
const blockShift = 4;
const pageSize = 1 << pageShift;
const blockSize = 1 << blockShift;

// Merge any two chains at the longest remaining suffix/prefix overlap. ASCII
// stays at the front for direct lookup and can absorb chains on its right.
function packBlocks(blocks, ascii) {
  const prefix = ascii.toString("latin1");
  const chains = [
    prefix,
    ...[...new Set(blocks)].filter((b) => !prefix.includes(b)),
  ];
  for (let overlap = blockSize - 1; overlap > 0; overlap--) {
    for (let i = 0; i < chains.length; i++) {
      while (chains[i]) {
        const suffix = chains[i].slice(-overlap);
        const next = chains.findIndex(
          (chain, j) => j > 0 && j !== i && chain.startsWith(suffix)
        );
        if (next === -1) break;
        chains[i] += chains[next].slice(overlap);
        chains[next] = "";
      }
    }
  }
  const packed = chains.join("");
  return {
    data: Buffer.from(packed, "latin1"),
    offsets: blocks.map((block) => packed.indexOf(block)),
  };
}

function packProperties(values, other) {
  const uniformPages = [];
  for (let i = 0; i < values.length; i += pageSize) {
    const page = values.subarray(i, i + pageSize);
    uniformPages.push(page.every((value) => value === page[0]) ? page[0] : -1);
  }
  let limit = uniformPages.length;
  while (limit > 0 && uniformPages[limit - 1] === other) limit--;
  // Omit the longest all-Other gap, as well as the trailing all-Other pages.
  let gapStart = 0;
  let gapEnd = 0;
  let runStart = 0;
  for (let i = 0; i < limit; i++) {
    if (uniformPages[i] !== other) {
      if (i - runStart > gapEnd - gapStart) {
        gapStart = runStart;
        gapEnd = i;
      }
      runStart = i + 1;
    }
  }

  const pages = [];
  const blocks = [];
  const pageIds = new Map();
  for (let i = 0; i < limit; i++) {
    if (i >= gapStart && i < gapEnd) continue;
    const page = values
      .subarray(i * pageSize, (i + 1) * pageSize)
      .toString("latin1");
    if (!pageIds.has(page)) {
      pageIds.set(page, pageIds.size);
      for (let j = 0; j < page.length; j += blockSize) {
        blocks.push(page.slice(j, j + blockSize));
      }
    }
    pages.push(pageIds.get(page));
  }

  return {
    ...packBlocks(blocks, values.subarray(0, 128)),
    pages,
    gapStart: gapStart * pageSize,
    gapEnd: gapEnd * pageSize,
    limit: limit * pageSize,
  };
}

function digit(value) {
  return String.fromCharCode(digitStart + value);
}

// A range of k tokens emits 1..k copies of a value. Negative items are
// instructions: -1 introduces page IDs, and -1-distance copies earlier output.
function allocateRunCodes(runs, literal, wide) {
  const lengths = new Map();
  for (const [item, length] of runs) {
    if (!lengths.has(item)) lengths.set(item, []);
    lengths.get(item).push(length);
  }
  const entries = [...lengths].sort((a, b) => b[1].length - a[1].length);
  const capacity = radix - literal;
  const choices = [];
  let costs = new Array(capacity + 1).fill(0);
  for (let i = entries.length - 1; i >= 0; i--) {
    const [item, counts] = entries[i];
    const choice = new Uint8Array(capacity + 1);
    choices[i] = choice;
    const sizeCosts = [
      item < 0
        ? Infinity
        : counts.reduce((sum, n) => sum + n * (wide ? 2 : 1), 0),
    ];
    // Even the cheapest rule needs a comma, a digit and one token per run.
    if (sizeCosts[0] <= counts.length + 2) continue;
    const longest = counts.reduce((max, n) => Math.max(max, n), 0);
    for (let size = 1; size <= Math.min(longest, capacity); size++) {
      sizeCosts.push(counts.reduce((sum, n) => sum + Math.ceil(n / size), 0));
    }
    // A rule adds a comma and a decimal integer to the generated array.
    const ruleCosts = Array.from({ length: radix + 1 }, (_, bound) =>
      1 + String((item << boundBits) | bound).length
    );
    costs = costs.map((future, available) => {
      let best = sizeCosts[0] + future;
      for (let size = 1; size < sizeCosts.length && size <= available; size++) {
        const bound = radix - available + size;
        const cost =
          sizeCosts[size] + ruleCosts[bound] + costs[available - size];
        if (cost < best) {
          best = cost;
          choice[available] = size;
        }
      }
      return best;
    });
  }
  if (!Number.isFinite(costs[capacity])) return;
  const codes = new Map();
  let available = capacity;
  const rules = [literal];
  for (let i = 0; i < entries.length; i++) {
    const size = choices[i][available];
    if (!size) continue;
    const item = entries[i][0];
    codes.set(item, { start: radix - available, size });
    available -= size;
    rules.push((item << boundBits) | (radix - available));
  }
  return { codes, rules };
}

function copyCandidates(values, items, repeats) {
  const n = values.length;
  // Rank distances by coverage, ignoring matches contained in a constant run.
  const candidates = [];
  const window = Math.min(n - 1, 127);
  for (let distance = 1; distance <= window; distance++) {
    const matches = new Uint32Array(n + 1);
    for (let i = n - 1; i >= distance; i--) {
      if (items[i] >= 0 && values[i] === values[i - distance]) {
        matches[i] = 1 + matches[i + 1];
      }
    }
    let score = 0;
    for (let i = distance; i < n; i++) {
      if (matches[i] > repeats[i]) {
        score += matches[i] - 1;
        i += matches[i] - 1;
      }
    }
    if (score) candidates.push({ item: -1 - distance, matches, score });
  }
  return candidates.sort((a, b) => b.score - a.score).slice(0, 16);
}

// A shorter match can end exactly where a more profitable match begins.
function encodeMatches(items, literals, repeats, copies, codes) {
  const n = items.length;
  const sizes = new Uint32Array(n + 1);
  const spans = new Uint8Array(n);
  const used = new Int32Array(n);
  const tokens = new Array(n);
  for (let i = n - 1; i >= 0; i--) {
    const text = literals[i];
    let best = text ? sizes[i + 1] + JSON.stringify(text).length - 2 : Infinity;
    spans[i] = 1;
    tokens[i] = text;
    used[i] = items[i];
    function tryRun(item, length) {
      const range = codes.get(item);
      if (!range) return;
      for (let k = 1; k <= Math.min(length, range.size); k++) {
        const token = digit(range.start + range.size - k);
        const cost = sizes[i + k] + (token === "\\" ? 2 : 1);
        if (cost < best) {
          best = cost;
          spans[i] = k;
          tokens[i] = token;
          used[i] = item;
        }
      }
    }
    tryRun(items[i], repeats[i]);
    for (const copy of copies) tryRun(copy.item, copy.matches[i]);
    sizes[i] = best;
  }
  let text = "";
  const runs = [];
  for (let i = 0; i < n; i += spans[i]) {
    text += tokens[i];
    const last = runs[runs.length - 1];
    if (last && last[0] === used[i]) last[1] += spans[i];
    else runs.push([used[i], spans[i]]);
  }
  return { text, runs };
}

function table(values, introduce = false) {
  const max = values.reduce((largest, value) => Math.max(largest, value), 0);
  if (max > 0xffff) throw new Error("Value exceeds the table's 16-bit limit");
  const wide = max >= radix;
  const literal = wide ? Math.floor(max / radix) + 1 : max + 1;
  const type = max > 255 ? "Uint16Array" : "Uint8Array";
  if (literal > radix) return `new ${type}([${values.join(",")}])`;

  let next = 0;
  const items = Array.from(values, (value) => {
    if (introduce && literal < radix && value === next) {
      next++;
      return introducePages;
    }
    return value;
  });
  const literals = items.map((value) =>
    value < 0
      ? ""
      : wide
      ? digit(Math.floor(value / radix)) + digit(value % radix)
      : digit(value)
  );
  const n = values.length;
  const repeats = new Uint32Array(n + 1);
  for (let i = n - 1; i >= 0; i--) {
    repeats[i] = 1 + (items[i] === items[i + 1] ? repeats[i + 1] : 0);
  }

  function encode(copies) {
    let runs = [];
    for (let i = 0; i < n; ) {
      let item = items[i];
      let length = repeats[i];
      for (const copy of copies) {
        if (copy.matches[i] > length) {
          item = copy.item;
          length = copy.matches[i];
        }
      }
      runs.push([item, length]);
      i += length;
    }
    let shortest;
    // Reallocate once using the matches selected by the shortest parse.
    for (let pass = 0; pass < 2; pass++) {
      const allocation = allocateRunCodes(runs, literal, wide);
      if (!allocation) break;
      const packed = encodeMatches(
        items,
        literals,
        repeats,
        copies,
        allocation.codes
      );
      const args = [
        JSON.stringify(packed.text),
        n,
        JSON.stringify(allocation.rules),
      ];
      if (wide) args.push(type);
      const code = `decode(${args.join(", ")})`;
      if (shortest && code.length >= shortest.length) break;
      shortest = code;
      runs = packed.runs;
    }
    return shortest;
  }

  let best = encode([]);
  const copies = [];
  const remaining = new Set(copyCandidates(values, items, repeats));
  while (remaining.size) {
    let winner;
    for (const candidate of remaining) {
      const code = encode([...copies, candidate]);
      if (code && code.length < best.length) {
        best = code;
        winner = candidate;
      }
    }
    if (!winner) break;
    copies.push(winner);
    remaining.delete(winner);
  }
  return best;
}

// Check the same language accepted by the shortcut against the Lean table.
function emitSingleUnitGuard(values, forward) {
  const limit = 0x300;
  const cr = values[0x0d];
  const lf = values[0x0a];
  const symbols = new Set();
  for (let code = 0; code < limit; code++) {
    const symbol = values[code];
    if (
      (symbol === cr) !== (code === 0x0d) ||
      (symbol === lf) !== (code === 0x0a)
    ) {
      throw new Error(
        "CR and LF must each have their own class in the fast path"
      );
    }
    symbols.add(symbol);
  }

  const states = [[0, false]];
  const seen = new Set([0]);
  for (const [state, afterCR] of states) {
    for (const symbol of symbols) {
      const [next, boundary] = forward[state][symbol];
      const expected = !(afterCR && symbol === lf);
      if (boundary !== expected) {
        throw new Error(
          "Simple-range grapheme boundaries do not match the fast path"
        );
      }
      const nextAfterCR = symbol === cr;
      const key = next * 2 + Number(nextAfterCR);
      if (!seen.has(key)) {
        seen.add(key);
        states.push([next, nextAfterCR]);
      }
    }
  }
  const last = (limit - 1).toString(16).padStart(4, "0");
  return `/[^\\x00-\\u${last}]/`;
}

// The fixed RI interval permits scanning UTF-16 without a property lookup.
function emitRiRun(values, tables, riSymbol) {
  const first = values.indexOf(riSymbol);
  const last = values.lastIndexOf(riSymbol);
  const odd = tables.riOdd;
  const even = tables.reverseStep[odd][riSymbol];
  const hasParityTransitions =
    !tables.reverseFinish[odd] &&
    tables.reverseFinish[even] &&
    tables.reverseStep[even][riSymbol] === odd &&
    tables.masks.every(
      (_, symbol) =>
        symbol === riSymbol ||
        (tables.reverseStep[odd][symbol] === 0 &&
          tables.reverseStep[even][symbol] === 1)
    );

  if (
    first >= 0x10000 &&
    first >>> 10 === last >>> 10 &&
    values.subarray(first, last + 1).every((symbol) => symbol === riSymbol) &&
    hasParityTransitions
  ) {
    const high = 0xd800 + ((first - 0x10000) >>> 10);
    const lowFirst = 0xdc00 + (first & 0x3ff);
    const lowLast = 0xdc00 + (last & 0x3ff);
    return `  riRun(str, offset) {
    let start = offset;
    while (start >= 2) {
      const low = str.charCodeAt(start - 1);
      if (low < ${lowFirst} || low > ${lowLast} || str.charCodeAt(start - 2) !== ${high}) break;
      start -= 2;
    }
    return start * 2 + (((offset - start) >>> 1) & 1);
  },`;
  }

  return `  riRun(str, start, codePointBefore) {
    let state = ${odd};
    while (start > 0) {
      const code = codePointBefore(str, start);
      const next = module.exports.reverseStep[state * ${tables.masks.length} + symbolOf(code)];
      if (next <= 1) break;
      state = next;
      start -= code > 0xffff ? 2 : 1;
    }
    return start * 2 + module.exports.reverseFinish[state];
  },`;
}

function generate(ranges) {
  const tables = JSON.parse(
    execFileSync(process.env.LEAN || "lean", ["--run", "lean/Grapheme.lean"], {
      cwd: __dirname,
      encoding: "utf8",
    })
  );

  const symbols = new Map(tables.masks.map((mask, index) => [mask, index]));
  if (symbols.size > 256)
    throw new Error("The property alphabet no longer fits in a byte");
  const masks = new Uint32Array(unicodeSize);
  for (const [start, end, mask] of ranges) {
    if (
      !Number.isInteger(start) ||
      !Number.isInteger(end) ||
      start < 0 ||
      end < start ||
      end >= unicodeSize
    ) {
      throw new Error(`Invalid Unicode property range: ${start}..${end}`);
    }
    for (let i = start; i <= end; i++) masks[i] |= mask;
  }
  const values = Buffer.alloc(unicodeSize);
  for (let code = 0; code < values.length; code++) {
    const symbol = symbols.get(masks[code]);
    if (symbol === undefined) {
      throw new Error(
        `U+${code.toString(16).toUpperCase()} has unknown property mask ${
          masks[code]
        }`
      );
    }
    values[code] = symbol;
  }

  const other = symbols.get(0);
  const { pages, offsets, data, gapStart, gapEnd, limit } = packProperties(
    values,
    other
  );
  const forward = tables.forward.flatMap((row) =>
    row.map(([next, boundary]) => next * symbols.size * 2 + Number(boundary))
  );

  const transitions = {
    forward,
    reverseStep: tables.reverseStep.flat(),
    reversePair: tables.reversePair.flat(),
  };

  const nonSimpleUnit = emitSingleUnitGuard(values, tables.forward);
  const riRun = emitRiRun(values, tables, symbols.get(Regional_Indicator));
  const output = [
    "// Generated by pnpm run generate:automata from Lean and the Unicode property ranges.",
    `const pageTable = ${table(pages, true)};`,
    `const blockOffsets = ${table(offsets)};`,
    `const classes = ${table(data)};`,
    "",
    `function symbolOf(code) {
  if (code < 128) return classes[code];
  if (code >= ${gapStart}) {
    if (code < ${gapEnd} || code >= ${limit}) return ${other};
    code -= ${gapEnd - gapStart};
  }
  const page = pageTable[code >>> ${pageShift}];
  const block = (page << ${
    pageShift - blockShift
  }) + ((code >>> ${blockShift}) & ${pageSize / blockSize - 1});
  return classes[blockOffsets[block] + (code & ${blockSize - 1})];
}`,
    "",
    "module.exports = {",
    `  nonSimpleUnit: ${nonSimpleUnit},`,
    `  symbolCount: ${symbols.size},`,
    `  riOdd: ${tables.riOdd},`,
    `  reverseFinish: Uint8Array.of(${tables.reverseFinish
      .map(Number)
      .join(", ")}),`,
    ...Object.entries(transitions).map(
      ([name, values]) => `  ${name}: ${table(values)},`
    ),
    "  symbolOf,",
    riRun,
    "};",
    "",
    // Within a rule's range, the distance to the exclusive bound is the
    // number of outputs. The same word supplies both the bound and the value.
    `function decode(text, length, rules, Wide) {
  const table = new (Wide || Uint8Array)(length);
  let cursor = 0;
  let next = 0;
  for (let i = 0; i < length;) {
    const token = text.charCodeAt(cursor++) - ${digitStart};
    let rule = 0;
    while (token >= (rules[rule] & ${boundMask})) rule++;
    const value = rule ? rules[rule] >> ${boundBits}
      : Wide ? token * ${radix} + text.charCodeAt(cursor++) - ${digitStart} : token;
    const end = i + (rule ? (rules[rule] & ${boundMask}) - token : 1);
    for (; i < end; i++) {
      table[i] = value >= 0 ? value : value === ${introducePages} ? next++ : table[i + value + 1];
    }
  }
  return table;
}`,
    "",
  ].join("\n");
  const generatedModule = { exports: {} };
  runInNewContext(output, { module: generatedModule });
  const generated = generatedModule.exports;
  for (const [name, expected] of Object.entries(transitions)) {
    const actual = generated[name];
    if (
      actual.length !== expected.length ||
      !expected.every((entry, index) => actual[index] === entry)
    ) {
      throw new Error(`Packed ${name} transitions do not match Lean`);
    }
  }
  for (let code = 0; code < values.length; code++) {
    if (generated.symbolOf(code) !== values[code]) {
      throw new Error(
        `Property table mismatch at U+${code.toString(16).toUpperCase()}`
      );
    }
  }
  writeFileSync(path.join(__dirname, "automata.js"), output);
}

module.exports = generate;
if (require.main === module) generate(require("./unicode-properties.json"));
