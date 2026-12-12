const assert = require("assert").strict;
const fs = require("fs");
const https = require("https");
const readline = require("readline");
const split = require("./");

const testURL =
  "https://www.unicode.org/Public/18.0.0/ucd/auxiliary/GraphemeBreakTest.txt";

function check(input, expected, description) {
  assert.deepStrictEqual(split(input), expected, `forward: ${description}`);
  assert.deepStrictEqual(
    split.splitReverse(input),
    expected,
    `reverse: ${description}`
  );
}

function checkBoundedAPIs(input, expected, description) {
  assert.strictEqual(
    split.count(input),
    expected.length,
    `count: ${description}`
  );
  assert.deepStrictEqual(split(input, 0), [], `zero clusters: ${description}`);
  assert.deepStrictEqual(
    split.splitReverse(input, 0),
    [],
    `zero reverse clusters: ${description}`
  );
  assert.strictEqual(
    split.truncateUtf8(input, 0),
    "",
    `zero bytes: ${description}`
  );

  let bytes = 0;
  let prefix = "";
  for (let i = 0; i < expected.length; i++) {
    const nextBytes = bytes + Buffer.byteLength(expected[i], "utf8");
    assert.strictEqual(
      split.truncateUtf8(input, nextBytes - 1),
      prefix,
      `UTF-8 budget bisects cluster ${i}: ${description}`
    );
    bytes = nextBytes;
    prefix += expected[i];
    assert.strictEqual(
      split.truncateUtf8(input, bytes),
      prefix,
      `UTF-8 exact fit: ${description}`
    );
    assert.deepStrictEqual(
      split(input, i + 1),
      expected.slice(0, i + 1),
      `cluster limit: ${description}`
    );
    assert.deepStrictEqual(
      split.splitReverse(input, i + 1),
      expected.slice(-i - 1),
      `reverse cluster limit: ${description}`
    );
  }
  assert.deepStrictEqual(
    split(input, expected.length + 1),
    expected,
    `excess cluster limit: ${description}`
  );
  assert.deepStrictEqual(
    split.splitReverse(input, expected.length + 1),
    expected,
    `excess reverse cluster limit: ${description}`
  );
  assert.strictEqual(
    split.truncateUtf8(input, bytes + 1),
    input,
    `excess UTF-8 budget: ${description}`
  );
}

function checkRegressions() {
  assert.strictEqual(split.truncateUtf8("ab\r\ncd", 3), "ab");
  assert.strictEqual(split.truncateUtf8("ab\r\ncd", 4), "ab\r\n");
  assert.strictEqual(split.truncateUtf8("ab\r\ncd", 6), "ab\r\ncd");

  checkBoundedAPIs("", [], "empty string");
  checkBoundedAPIs(
    "aé\r\n👩🏽‍✈️e\u0301\uD800x\uDC00",
    ["a", "é", "\r\n", "👩🏽‍✈️", "e\u0301", "\uD800", "x", "\uDC00"],
    "mixed UTF-8 widths, clusters, and lone surrogates"
  );
  const simple = "xé\r\nŁ";
  checkBoundedAPIs(simple, ["x", "é", "\r\n", "Ł"], "simple-range CRLF");
  // Check both edges of the relocated pages and the omitted ranges.
  const planes = [
    "\u{1ffff}\u{e0020}",
    "\u{20000}\u0300",
    "\u{dffff}",
    "\u{e0000}",
    "\u0300",
    "\u{e0fff}",
    "\u{e1000}\u0300",
    "\u{100000}\u{e0100}",
    "\u{10ffff}\u0300",
  ];
  check(planes.join(""), planes, "compact page directory");
  checkBoundedAPIs(planes.join(""), planes, "compact page directory");
  // Masking the page index alone would alias U+0300, U+E0000 and U+E0100.
  const aliases = [
    "a",
    "\u{40300}\u0300",
    "\u{60000}\u0300",
    "\u{a0100}\u{e0100}",
  ];
  check(aliases.join(""), aliases, "omitted planes with matching low bits");
  checkBoundedAPIs(
    aliases.join(""),
    aliases,
    "omitted planes with matching low bits"
  );
  // The run of identical Hangul pages ends in a partially filled page.
  const hangul = [
    "\uac00\u11a8",
    "\uac80\u11a8",
    "\ud77f\u11a8",
    "\ud780\u11a8",
    "\ud7a3\u11a8",
    "\ud7a4",
    "\u11a8",
  ];
  check(hangul.join(""), hangul, "consecutive Hangul pages");
  checkBoundedAPIs(hangul.join(""), hangul, "consecutive Hangul pages");
  // All four bytes of one dictionary word contain different properties.
  const block = ["a\u{113d0}", "\u{113d1}\u{113d2}", "\u{113d3}", "b"];
  check(block.join(""), block, "dictionary byte order");
  checkBoundedAPIs(block.join(""), block, "dictionary byte order");
  // The four slots in this block are filled by three different runs.
  checkBoundedAPIs(
    "a\u200c\u200d\u200e\u200f\u0300",
    ["a\u200c\u200d", "\u200e", "\u200f", "\u0300"],
    "mixed properties in a dictionary block"
  );
  // Unicode 18 changed the linker rule and several grapheme properties.
  for (const clusters of [
    ["a\u05c8\u{10ecb}"],
    ["\u{1f1ae}\u200d", "👩"],
    ["\u1cf5\u0300\u{11b0a}"],
    ["\u{11a3a}\u{11df1}"],
    ["\u094d\u200c", "क"],
    ["👩\u094d\u200c\u200d👩"],
    ["👩\u094dक\u200d", "👩"],
  ]) {
    const input = clusters.join("");
    check(input, clusters, "Unicode 18 property and linker changes");
    checkBoundedAPIs(input, clusters, "Unicode 18 property and linker changes");
  }
  for (const limit of [-1, -2]) {
    assert.deepStrictEqual(split(simple, limit), split(simple));
    assert.deepStrictEqual(split("a👩🏽‍✈️", limit), ["a", "👩🏽‍✈️"]);
    assert.deepStrictEqual(split.splitReverse(simple, limit), split(simple));
    assert.deepStrictEqual(split.splitReverse("a👩🏽‍✈️", limit), ["a", "👩🏽‍✈️"]);
  }

  const ri = "\u{1F1E6}";
  const pair = ri + ri;
  assert.deepStrictEqual(split.splitReverse("x" + pair.repeat(2048) + ri, 2), [
    pair,
    ri,
  ]);
  const extendsEmoji = "\u0300".repeat(1024);
  const conjunct = "\u094d" + extendsEmoji + "\u0915";

  check(
    "é\r\nŁ\r\r\n\n",
    ["é", "\r\n", "Ł", "\r", "\r\n", "\n"],
    "CRLF in the simple range"
  );
  check("\0éŁ\u02ff", ["\0", "é", "Ł", "\u02ff"], "single-unit fast path");
  const ascii = "abc ".repeat(1024);
  const units = ascii.split("");
  check(ascii, units, "long ASCII fast path");
  check(ascii + "\r\n", [...units, "\r\n"], "CRLF after long ASCII");
  check(
    ascii + "\u0300",
    [...units.slice(0, -1), " \u0300"],
    "combining mark after long ASCII"
  );
  check(
    "\u02ff\u0300x\r\né",
    ["\u02ff\u0300", "x", "\r\n", "é"],
    "combining mark and CRLF fall back to the automata"
  );
  check("", [], "empty input");
  check("\uDC00x\uD800", ["\uDC00", "x", "\uD800"], "unpaired surrogates");
  check(
    "\uD800\u0300",
    ["\uD800\u0300"],
    "combining mark after an unpaired surrogate"
  );
  check(conjunct, [conjunct], "Unicode 18 GB9c without a preceding consonant");
  check(
    "x\u200D👩",
    ["x\u200D", "👩"],
    "GB11 without a pictograph on the left"
  );
  const emoji = "👩" + extendsEmoji + "\u200D👩";
  check(emoji, [emoji], "GB11 across a long Extend sequence");
  check(
    pair.repeat(2048) + ri + "\u0300x" + pair.repeat(2048),
    [...Array(2048).fill(pair), ri + "\u0300", "x", ...Array(2048).fill(pair)],
    "separate odd and even RI runs"
  );
  const lastRI = "\u{1F1FF}";
  for (const other of ["\u{1F1E5}", "\u{1F200}", "\u{1F5E6}", "\uDDE6"]) {
    check(
      other + ri + lastRI + ri,
      [other, ri + lastRI, ri],
      "RI run stops at a non-RI with a similar UTF-16 encoding"
    );
  }
}

function downloadTests() {
  return new Promise((resolve, reject) => {
    https
      .get(testURL, (response) => {
        if (response.statusCode !== 200) {
          response.resume();
          reject(
            new Error(
              `Unicode test download returned HTTP ${response.statusCode}`
            )
          );
          return;
        }
        resolve(response);
      })
      .on("error", reject);
  });
}

async function main() {
  checkRegressions();
  const filename = process.argv[2];
  const input = filename
    ? fs.createReadStream(filename)
    : await downloadTests();
  let count = 0;
  for await (const line of readline.createInterface({
    input,
    crlfDelay: Infinity,
  })) {
    const body = line.split("#")[0].trim();
    if (!body) continue;
    const expected = body
      .split("÷")
      .map((cluster) => cluster.trim())
      .filter(Boolean)
      .map((cluster) =>
        cluster
          .split("×")
          .map((code) => String.fromCodePoint(parseInt(code.trim(), 16)))
          .join("")
      );
    const text = expected.join("");
    check(text, expected, line);
    checkBoundedAPIs(text, expected, line);
    count++;
  }
  assert(count > 0, "Unicode test corpus was empty");
  console.log(
    `Passed ${count} Unicode cases and regression tests in both directions`
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
