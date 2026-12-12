const { execFileSync } = require("child_process");
const { readFileSync, writeFileSync } = require("fs");
const path = require("path");
const { runInNewContext } = require("vm");
const { LV, LVT } = require("./types");

const unicodeSize = 0x110000;
const hangulStart = 0xac00;
const hangulEnd = 0xd7a4;
const syllableGroup = 28;
const alphabetSize = 19;
const pageSize = 256;
const pageAlignment = pageSize / 2;
const blockSize = 4;
const hashMod = 181;
const radix = 92;
const digitStart = 35;
const scale = 256;
const lowerBound = 1536;
const modelStart = 448;
const modelSize = 72;

// Exp-Golomb prefix contexts are 0–7 for values, 10–23 for gaps and
// 24–35 for lengths. The recursive reader consumes one payload bit per
// prefix zero as it returns, using the same contexts in reverse plus 36.
// It returns value + 1, so only the gap needs an adjustment at decode time.
function packRuns(values) {
  const model = new Uint8Array(modelSize).fill(112);
  const bits = [];
  function writeBit(context, one) {
    const probability = model[context];
    bits.push([probability, one]);
    // The values (page IDs, symbols and transitions) change distribution
    // across sections. Adapt faster for their prefix bits.
    model[context] += ((one ? 255 : 7) - probability) >> (context < 8 ? 2 : 4);
  }
  function writeNumber(value, context, capacity) {
    const binary = (value + 1).toString(2);
    const width = binary.length - 1;
    if (width >= capacity)
      throw new Error("Value exceeds the available coding contexts");
    for (let i = 0; i < width; i++) writeBit(context + i, false);
    writeBit(context + width, true);
    for (let i = 1; i <= width; i++)
      writeBit(context + 36 + width - i, binary[i] === "1");
  }

  let end = 0;
  for (let start = 0; start < values.length; ) {
    const value = values[start];
    let next = start + 1;
    while (values[next] === value) next++;
    if (value) {
      writeNumber(start - end, 10, 14);
      writeNumber(next - start - 1, 24, 12);
      writeNumber(value - 1, 0, 8);
      end = next;
    }
    start = next;
  }

  // Binary range asymmetric numeral systems encode in reverse order so the
  // decoder can consume the recorded probabilities in forward order.
  let state = lowerBound;
  const digits = [];
  for (let i = bits.length - 1; i >= 0; i--) {
    const [probability, one] = bits[i];
    const frequency = one ? probability : scale - probability;
    const ceiling = radix * (lowerBound / scale) * frequency;
    while (state >= ceiling) {
      digits.push((state % radix) + digitStart);
      state = Math.floor(state / radix);
    }
    state =
      Math.floor(state / frequency) * scale +
      (state % frequency) +
      (one ? 0 : probability);
  }
  return { end, state, data: String.fromCharCode(...digits.reverse()) };
}

function symbolsFor(ranges, tableMasks) {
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
    for (let code = start; code <= end; code++) masks[code] |= mask;
  }

  const ids = new Map(tableMasks.map((mask, index) => [mask, index]));
  const values = masks.map((mask, code) => {
    if (!ids.has(mask)) {
      throw new Error(`Unknown property mask at U+${code.toString(16)}`);
    }
    return ids.get(mask);
  });

  // Hangul syllables alternate one LV with 27 LVTs. They are filled
  // arithmetically in the runtime and excluded from the compressed ranges.
  for (let code = hangulStart; code < hangulEnd; code++) {
    const mask = (code - hangulStart) % syllableGroup === 0 ? LV : LVT;
    if (tableMasks[values[code]] !== mask)
      throw new Error("Hangul syllables do not match the runtime pattern");
  }

  const frequencies = new Map();
  for (let code = 0, last; code < values.length; code++) {
    const symbol = values[code];
    if (symbol !== last) {
      frequencies.set(symbol, (frequencies.get(symbol) || 0) + 1);
      last = symbol;
    }
  }
  const special = [ids.get(0), ids.get(LV), ids.get(LVT)];
  const alphabet = [
    special[0],
    ...[...frequencies.keys()]
      .filter((symbol) => !special.includes(symbol))
      .sort((a, b) => frequencies.get(b) - frequencies.get(a)),
    ...special.slice(1),
  ];
  if (alphabet.length !== alphabetSize)
    throw new Error("The runtime expects 19 Unicode property symbols");
  // Range frequency supplies the initial ordering. This permutation puts
  // symbols with similar encoded runs near each other in the packed stream.
  const order = [
    0, 3, 2, 1, 15, 14, 5, 4, 10, 8, 9, 6, 13, 12, 11, 7, 16, 17, 18,
  ];
  const ranked = order.map((index) => alphabet[index]);
  const ranks = new Map(ranked.map((symbol, rank) => [symbol, rank]));
  return {
    alphabet: ranked,
    values: Uint8Array.from(values, (symbol) => ranks.get(symbol)),
  };
}

function checkSimpleRange(states, alphabet, values) {
  const limit = 0x300;
  const cr = values[13];
  const lf = values[10];
  const symbols = new Set(values.subarray(0, limit));
  for (let code = 0; code < limit; code++) {
    if (
      (values[code] === cr) !== (code === 13) ||
      (values[code] === lf) !== (code === 10)
    ) {
      throw new Error("The simple range requires distinct CR and LF symbols");
    }
  }
  const pending = [[0, false]];
  const seen = new Set([0]);
  for (const [state, afterCR] of pending) {
    for (const symbol of symbols) {
      const [next, boundary] = states[state][alphabet[symbol]];
      if (boundary !== !(afterCR && symbol === lf))
        throw new Error("The simple range allows only CRLF to join");
      const nextAfterCR = symbol === cr;
      const key = next * 2 + Number(nextAfterCR);
      if (!seen.has(key)) {
        seen.add(key);
        pending.push([next, nextAfterCR]);
      }
    }
  }
}

function transitionsFor(states, alphabet) {
  if (states.length > 15) throw new Error("Forward states no longer fit");
  const initial = states[0];
  const transitions = alphabet.map((symbol) => {
    const next = initial[symbol][0];
    // A reverse scan can restart at a break only if every possible
    // predecessor agrees. Extra joins just make the scan look farther back.
    const safe = states[next].every(
      ([, boundary], right) =>
        !boundary || states.every((row) => states[row[symbol][0]][right][1])
    );
    // The low nibble holds the forward destination. Bit 4 redirects
    // unsafe reverse lookups to a zero-filled row.
    return next + 1 + (safe ? 0 : 16);
  });

  // The remaining rows store a boundary bit and a destination override.
  // State IDs are one-based so zero can mean "use the default".
  for (const row of states) {
    for (const symbol of alphabet) {
      const [next, boundary] = row[symbol];
      const isDefault = next === initial[symbol][0];
      if (boundary && !isDefault) {
        throw new Error(
          "A break must reset the scan to the initial destination"
        );
      }
      transitions.push((isDefault ? 0 : next + 1) * 2 + Number(boundary));
    }
  }
  return transitions;
}

function packProperties(values) {
  const directory = new Uint8Array(unicodeSize / pageSize);
  const seed = Buffer.alloc(pageSize);
  const pages = [seed];
  const ids = new Map([[seed.toString("latin1"), 0]]);

  for (let page = 0; page < directory.length; page++) {
    const start = page * pageSize;
    const bytes = Buffer.from(values.subarray(start, start + pageSize));
    for (
      let code = Math.max(start, hangulStart);
      code < Math.min(start + pageSize, hangulEnd);
      code++
    ) {
      bytes[code - start] = alphabetSize - 2;
    }
    const contents = bytes.toString("latin1");
    if (!ids.has(contents)) {
      ids.set(contents, pages.length);
      pages.push(bytes);
    }
    directory[page] = ids.get(contents);
  }

  // This order keeps suffix/prefix matches consecutive and helps the
  // entropy coder. Unknown pages can be appended when Unicode changes.
  const preferred = [
    0, 96, 16, 43, 44, 25, 24, 103, 102, 104, 1, 99, 93, 91, 101, 98, 100, 95,
    92, 81, 90, 97, 94, 30, 31, 27, 89, 32, 29, 33, 28, 26, 37, 36, 86, 39, 12,
    68, 66, 48, 58, 70, 42, 67, 40, 15, 21, 41, 11, 9, 8, 51, 10, 18, 22, 56,
    59, 20, 60, 63, 69, 61, 23, 65, 64, 55, 19, 14, 13, 62, 34, 72, 83, 57, 79,
    7, 78, 3, 71, 53, 46, 5, 6, 82, 38, 45, 4, 17, 87, 54, 50, 85, 74, 84, 35,
    2, 49, 52, 77, 75, 73, 88, 47, 76, 80,
  ];
  const order = preferred.filter((id) => id < pages.length);
  for (let id = preferred.length; id < pages.length; id++) order.push(id);
  if (pages.length > 256) throw new Error("Too many distinct Unicode pages");

  let pool = Buffer.alloc(0);
  const offsets = [];
  for (const id of order) {
    const page = pages[id];
    // Reuse any already-stored aligned page. Otherwise overlap the tail
    // with the page's prefix when the two halves have the same contents.
    let start = pool.indexOf(page);
    while (start >= 0 && start % pageAlignment) {
      start = pool.indexOf(page, start + 1);
    }
    if (start < 0) {
      const overlap =
        pool.length &&
        pool
          .subarray(pool.length - pageAlignment)
          .equals(page.subarray(0, pageAlignment))
          ? pageAlignment
          : 0;
      start = pool.length - overlap;
      pool = Buffer.concat([pool, page.subarray(overlap)]);
    }
    const offset = start / pageAlignment;
    if (offset > 255) throw new Error("Unicode page offsets no longer fit");
    offsets[id] = offset;
  }
  // Above planes 0 and 1, only U+E0000..U+E0FFF has non-default
  // properties. The runtime maps these 16 pages just after plane 1.
  if (
    directory.subarray(0x200, 0xe00).some(Boolean) ||
    directory.subarray(0xe10).some(Boolean)
  )
    throw new Error("A non-default Unicode page would be omitted");
  const compact = Buffer.concat([
    directory.subarray(0, 0x200),
    directory.subarray(0xe00, 0xe10),
  ]);
  return { directory: compact.map((id) => offsets[id]), pool };
}

// Each index selects four 5-bit properties. The runtime interns a word
// after each nonzero run, so its dictionary must also fit partial words.
// Slot zero represents four default properties. Linear probing never wraps.
function packBlocks(pool) {
  const words = [0];
  const indices = Buffer.alloc(pool.length / blockSize);
  for (let i = 0; i < pool.length; i += blockSize) {
    let word = 0;
    for (let j = 0; j < blockSize; j++) {
      const v = pool[i + j];
      if (!v) continue;
      word |= v << (5 * j);
      if (j + 1 < blockSize && v === pool[i + j + 1]) continue;
      let id = (word % hashMod) + 1;
      while (words[id] && words[id] !== word) id++;
      if (id > 255) throw new Error("Block dictionary index exceeds one byte");
      words[id] = word;
      indices[i / blockSize] = id;
    }
  }
  return { indices, words: Uint32Array.from(words) };
}

function verify(source, values, packed, words) {
  const { prop, table, dict, pos, data, x } = runInNewContext(
    source + "\n({ prop, table, dict, pos, data, x });",
    { module: { exports: {} } },
    { timeout: 5000 }
  );
  if (pos !== data.length || x !== lowerBound)
    throw new Error("Decoder did not consume the packed stream exactly");
  if (table.byteLength + dict.byteLength > 8192)
    throw new Error("Decoded tables must fit in 8 KiB");
  for (let code = 0; code < values.length; code++) {
    if (prop(code) !== values[code])
      throw new Error(`Property mismatch at U+${code.toString(16)}`);
  }
  // Compare the tables after testing the same bytes that the runtime uses.
  table.fill(0, modelStart, modelStart + modelSize);
  if (
    !packed.equals(table) ||
    dict.length !== words.length ||
    words.some((word, i) => word !== dict[i])
  )
    throw new Error("Decoded tables differ from the packed tables");
}

function generate(ranges) {
  const tables = JSON.parse(
    execFileSync(process.env.LEAN || "lean", ["--run", "lean/Grapheme.lean"], {
      cwd: __dirname,
      encoding: "utf8",
    })
  );
  const { alphabet, values } = symbolsFor(ranges, tables.masks);
  checkSimpleRange(tables.forward, alphabet, values);
  const transitions = transitionsFor(tables.forward, alphabet);
  const { directory, pool } = packProperties(values);
  // The largest predecessor index must still be in bounds when the right
  // symbol is the initial sentinel. These extra cells default to zero.
  const sentinel = transitions.length - alphabetSize;
  const maxPredecessor = Math.max(...transitions.slice(0, alphabetSize));
  const directoryStart = maxPredecessor * alphabetSize + sentinel + 1;
  // Store the decoder's probability model in unused padding. The reverse
  // scan reads each predecessor row at a symbol offset or at the sentinel.
  const modelEnd = modelStart + modelSize;
  if (modelStart < transitions.length || modelEnd > directoryStart)
    throw new Error("Decoder model must fit in transition padding");
  for (const id of transitions.slice(0, alphabetSize)) {
    const row = id * alphabetSize;
    if (
      (row < modelEnd && row + alphabetSize > modelStart) ||
      (row + sentinel >= modelStart && row + sentinel < modelEnd)
    )
      throw new Error("Reverse lookup overlaps the decoder model");
  }
  // Keep the first block aligned so the decoder can use the low two
  // bits of the stream offset as the position within the word.
  const directoryEnd = directoryStart + directory.length;
  const poolStart = Math.ceil(directoryEnd / blockSize) * blockSize;
  const prefix = Buffer.concat([
    Buffer.from(transitions),
    Buffer.alloc(directoryStart - transitions.length),
    directory,
    Buffer.alloc(poolStart - directoryEnd),
  ]);
  // Encode runs of properties directly. Only the generator materializes
  // this stream. The runtime writes block indices as it decodes the runs.
  const { end, data, state } = packRuns(Buffer.concat([prefix, pool]));
  const { indices, words } = packBlocks(pool);
  const packed = Buffer.concat([prefix, indices]);
  const runtime = path.join(__dirname, "index.js");
  const template = readFileSync(runtime, "utf8");
  const headerEnd = template.indexOf("\n\n");
  if (headerEnd < 0 || !template.startsWith("const table = new Uint8Array("))
    throw new Error("Cannot find the generated header in index.js");
  const body = template.slice(headerEnd);
  const lookup = /table\[\d+ \+ \(cp >> 8\)\]/;
  const hash = /w % \d+/;
  const model = /table\[\d+ \+ i\]/g;
  if (
    !lookup.test(body) ||
    !hash.test(body) ||
    (body.match(model) || []).length !== 2 ||
    !/for \(let end = 0; end < \d+;/.test(body) ||
    !/right = \d+,/.test(body)
  ) {
    throw new Error("Cannot find table bounds in index.js");
  }
  const source =
    `const table = new Uint8Array(${packed.length});\n` +
    `const dict = new Uint32Array(${words.length});\n` +
    `const base = ${poolStart};\n` +
    `const data =\n  ${JSON.stringify(data)};\n` +
    `let x = ${state};` +
    body
      .replace(model, `table[${modelStart} + i]`)
      .replace(lookup, `table[${directoryStart} + (cp >> 8)]`)
      .replace(hash, `w % ${hashMod}`)
      .replace(
        /for \(let end = 0; end < \d+;/,
        `for (let end = 0; end < ${end};`
      )
      .replace(/right = \d+,/, `right = ${sentinel},`);
  verify(source, values, packed, words);
  if (Buffer.byteLength(source) >= 4000) {
    throw new Error(
      "index.js must stay below 4,000 bytes including Unicode data"
    );
  }
  writeFileSync(runtime, source);
}

module.exports = generate;
if (require.main === module) generate(require("./unicode-properties.json"));
