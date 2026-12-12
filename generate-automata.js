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
const pageSize = 128;
const blockSize = 4;
// Hash into the first 211 nonzero slots. The remaining slots absorb collisions.
const hashMod = 211;
const radix = 95;
const digitStart = 32;
const scale = 256;
const lowerBound = 1792;
const modelStart = 266;
const modelSize = 68;

// Exp-Golomb prefix contexts are 0–5 for values, 6–14 and 15–23 for
// gaps, and 24–33 for lengths. The recursive reader consumes one payload
// bit per prefix zero as it returns, using the contexts in reverse plus 34.
// read() decodes an integer for contexts 0–33 and one bit for 34–67.
// The integer is value + 1, so only the gap needs an adjustment.
function packRuns(values, directoryStart, poolStart) {
  const model = new Uint8Array(modelSize).fill(119);
  const bits = [];
  function writeBit(context, one) {
    const probability = model[context];
    bits.push([probability, one]);
    // The values (page markers, symbols and transitions) change distribution
    // across sections. Adapt faster for their prefix bits.
    model[context] += ((one ? 255 : 3) - probability) >> (context < 6 ? 2 : 4);
  }
  function writeNumber(value, context, capacity) {
    const binary = (value + 1).toString(2);
    const width = binary.length - 1;
    if (width >= capacity)
      throw new Error("Value exceeds the available coding contexts");
    for (let i = 0; i < width; i++) writeBit(context + i, false);
    writeBit(context + width, true);
    for (let i = 1; i <= width; i++)
      writeBit(context + 34 + width - i, binary[i] === "1");
  }

  let end = 0;
  let previous;
  for (let start = 0; start < values.length; ) {
    const value = values[start];
    let next = start + 1;
    while (values[next] === value) next++;
    if (value) {
      // Each nonzero directory run introduces the next page. Keep its
      // boundaries but encode a constant in place of the page number.
      const symbol = start >= directoryStart && start < poolStart ? 1 : value;
      writeNumber(symbol - 1, 0, 6);
      // Equal properties tend to recur across a gap. Different properties
      // often touch. Decode the symbol first so both sides know the context.
      writeNumber(start - end, symbol === previous ? 15 : 6, 9);
      writeNumber(next - start - 1, 24, 10);
      previous = symbol;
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
    // Use printable character codes as the digits themselves. Moving the
    // bias here removes a subtraction from each decoded character.
    const ceiling = radix * (lowerBound / scale) * frequency;
    if (state - digitStart >= ceiling) {
      state -= digitStart;
      if (state >= radix * lowerBound)
        throw new Error("Decoder would skip a required digit");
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
    0, 7, 3, 16, 4, 5, 1, 2, 14, 15, 8, 10, 13, 11, 6, 9, 12, 17, 18,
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
  // After excluding the other high planes, masking the page number to
  // 11 bits maps U+E0000..U+E0FFF immediately after planes 0 and 1.
  if (
    values.subarray(0x20000, 0xe0000).some(Boolean) ||
    values.subarray(0xe1000).some(Boolean)
  )
    throw new Error("A non-default Unicode page would be omitted");
  const active = Buffer.concat([
    values.subarray(0, 0x20000),
    values.subarray(0xe0000, 0xe1000),
  ]);
  active.fill(alphabetSize - 2, hangulStart, hangulEnd);

  // Only consecutive equal pages share an ID. This lets the decoder
  // number nonempty runs in order without a list of page offsets.
  const directory = new Uint8Array(active.length / pageSize);
  const pages = [Buffer.alloc(pageSize)];
  for (let i = 0; i < directory.length; i++) {
    const page = active.subarray(i * pageSize, (i + 1) * pageSize);
    if (page.equals(pages[0])) continue;
    const previous = directory[i - 1];
    if (previous && page.equals(pages[previous])) {
      directory[i] = previous;
    } else {
      if (pages.length >= 256) throw new Error("Page index exceeds one byte");
      directory[i] = pages.length;
      pages.push(page);
    }
  }
  return { directory, pool: Buffer.concat(pages) };
}

// Each word stores four properties in byte order from least to most significant.
// JS shifts use only the low five bits of the count, so lo * 8 and c * 8
// select the same byte as (offset % 4) * 8 on every platform. The runtime
// interns partial words as it decodes each nonzero code point.
// Slot zero represents four default properties. Linear probing never wraps.
function packBlocks(pool) {
  const words = [0];
  const indices = Buffer.alloc(pool.length / blockSize);
  for (let i = 0; i < pool.length; i += blockSize) {
    let word = 0;
    for (let j = 0; j < blockSize; j++) {
      const v = pool[i + j];
      if (!v) continue;
      word |= v << (8 * j);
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
    source + "\n({ prop, table: T, dict: D, pos, data: B, x });",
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
  // Reserve a zero-filled row for each unsafe predecessor. The decoder's
  // probability model fits between the real rows and those empty rows.
  const predecessors = transitions.slice(0, alphabetSize);
  const directoryStart = (Math.max(...predecessors) + 1) * alphabetSize;
  const modelEnd = modelStart + modelSize;
  if (modelStart < transitions.length || modelEnd > directoryStart)
    throw new Error("Decoder model must fit in transition padding");
  for (const id of predecessors) {
    const row = id * alphabetSize;
    if (row < modelEnd && row + alphabetSize > modelStart)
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
  // The first reverse step must consume the last code point. Find an
  // offset with a clear boundary bit for every predecessor, avoiding the
  // decoder's scratch bytes and reusing bytes already in the prefix.
  const sentinel = prefix.findIndex((_, offset) =>
    predecessors.every((id) => {
      const at = id * alphabetSize + offset;
      return (
        at < prefix.length &&
        (at < modelStart || at >= modelEnd) &&
        !(prefix[at] & 1)
      );
    })
  );
  if (sentinel < 0) throw new Error("No safe reverse sentinel");
  // Encode runs of properties directly. Only the generator materializes
  // this stream. The runtime writes block indices as it decodes the runs.
  const { end, data, state } = packRuns(
    Buffer.concat([prefix, pool]),
    directoryStart,
    poolStart
  );
  const { indices, words } = packBlocks(pool);
  const packed = Buffer.concat([prefix, indices]);
  const runtime = path.join(__dirname, "index.js");
  const template = readFileSync(runtime, "utf8");
  const headerEnd = template.indexOf("\n\n");
  if (headerEnd < 0 || !template.startsWith("const T = new Uint8Array("))
    throw new Error("Cannot find the generated header in index.js");
  // T holds transitions, page numbers and indices into the block dictionary
  // D. B is the encoded stream. Fold the two pool offsets in the decoder's
  // poolStart + floor((lo - poolStart) / blockSize) into a single addition.
  const bias = poolStart * (blockSize - 1);
  const constants = [
    [/T\[\d+ \+ i\]/g, `T[${modelStart} + i]`],
    [/hi < \d+;/, `hi < ${end};`],
    [/if \(lo < \d+\)/, `if (lo < ${poolStart})`],
    [/lo < \d+ \? v/, `lo < ${directoryStart} ? v`],
    [/\(lo \+ \d+\) >> 2/, `(lo + ${bias}) >> 2`],
    [/w % \d+/, `w % ${hashMod}`],
    [
      /\d+ \+ T\[\d+ \+ \(\(c >> 7\)/,
      `${poolStart} + T[${directoryStart} + ((c >> 7)`,
    ],
    [/for \(let r = \d+,/, `for (let r = ${sentinel},`],
  ];
  let body = template.slice(headerEnd);
  for (const [pattern, replacement] of constants) {
    if (!pattern.test(body))
      throw new Error(`Cannot find runtime constant matching ${pattern}`);
    body = body.replace(pattern, replacement);
  }
  const source =
    `const T = new Uint8Array(${packed.length}),\n` +
    `  D = new Uint32Array(${words.length}),\n` +
    `  B =\n    ${JSON.stringify(data)};\n` +
    `let x = ${state},\n  pos = 0;` +
    body;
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
