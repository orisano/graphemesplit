const graphemesplit = require("./");

// Test cases from GraphemeBreakTest.txt with actual characters
const testCases = [
	{ input: "A", expected: ["A"], description: "single char" },
	{ input: "AB", expected: ["A", "B"], description: "two chars" },
	{ 
		input: "\u{1F468}\u200D\u{1F469}\u200D\u{1F467}\u200D\u{1F466}", 
		expected: ["\u{1F468}\u200D\u{1F469}\u200D\u{1F467}\u200D\u{1F466}"], 
		description: "family emoji" 
	},
	{ 
		input: "e\u0301", 
		expected: ["e\u0301"], 
		description: "e with combining acute accent" 
	},
	{ 
		input: "\r\n", 
		expected: ["\r\n"], 
		description: "CRLF" 
	},
	{ 
		input: "a\r\nb", 
		expected: ["a", "\r\n", "b"], 
		description: "text with CRLF" 
	},
	{ 
		input: "👨🏽‍🤝‍👨🏿", 
		expected: ["👨🏽‍🤝‍👨🏿"], 
		description: "men holding hands" 
	},
	{ 
		input: "ᛮᚱ᛫", 
		expected: ["ᛮ", "ᚱ", "᛫"], 
		description: "runic characters" 
	},
];

console.log("Testing split function...");

let passed = 0;
for (const { input, expected, description } of testCases) {
	try {
		const got = graphemesplit(input);
		if (JSON.stringify(got) !== JSON.stringify(expected)) {
			console.error(`✗ ${description}: expected ${JSON.stringify(expected)}, but got ${JSON.stringify(got)}`);
			process.exit(1);
		}
		console.log(`✓ ${description}`);
		passed++;
	} catch (error) {
		console.error(`✗ ${description}:`, error.message);
		process.exit(1);
	}
}

console.log(`\nAll ${passed} tests passed!`);

// Test splitReverse function
console.log("\nTesting splitReverse function...");

for (const { input, expected, description } of testCases) {
	try {
		const got = graphemesplit.splitReverse(input);
		if (JSON.stringify(got) !== JSON.stringify(expected)) {
			console.error(`✗ reverse - ${description}: expected ${JSON.stringify(expected)}, but got ${JSON.stringify(got)}`);
			process.exit(1);
		}
		console.log(`✓ reverse - ${description}`);
		passed++;
	} catch (error) {
		console.error(`✗ reverse - ${description}:`, error.message);
		process.exit(1);
	}
}

console.log(`\nAll ${passed} tests passed including reverse!`);

const { performance } = require("perf_hooks");
const assert = require("assert").strict;
const corpus = [
  ["Short ASCII", "Hello, world! "],
  ["ASCII", "Hello, world! 123. ".repeat(256)],
  ["Latin", "L'été à Montréal et un détour par Łódź. ".repeat(100)],
  ["CRLF", "Hello, world!\r\n".repeat(256)],
  ["Japanese", "日本語の文字を処理します。濁点が反復されます。".repeat(160)],
  ["Combining", "Cafe\u0301 nai\u0308ve क्क ".repeat(150)],
  ["Emoji", "👩🏽‍✈️🧑‍💻👨🏾‍🦱🇦🇧🦾🦊".repeat(220)],
  ["Mixed", "👨‍👩‍👧‍👦".repeat(200) + "Hello World ".repeat(200)],
  ["RI run", "🇦".repeat(2049)],
];

const segmenter =
  typeof Intl !== "undefined" && typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter("en", { granularity: "grapheme" })
    : null;

function splitIntl(input) {
  const clusters = [];
  for (const { segment } of segmenter.segment(input)) clusters.push(segment);
  return clusters;
}

let clustersSeen = 0;
function measure(implementations, inputs) {
  const samples = implementations.map(() => []);
  const rounds = 7;
  const iterations = Math.min(
    4000,
    Math.max(80, Math.ceil(300000 / inputs[0].length))
  );

  for (const split of implementations) {
    for (let i = 0; i < Math.min(iterations, 256); i++) {
      clustersSeen += split(inputs[i % inputs.length]).length;
    }
  }
  for (let round = 0; round < rounds; round++) {
    for (let i = 0; i < implementations.length; i++) {
      const index = (round + i) % implementations.length;
      const split = implementations[index];
      const start = performance.now();
      for (let j = 0; j < iterations; j++) {
        clustersSeen += split(inputs[j % inputs.length]).length;
      }
      samples[index].push(((performance.now() - start) * 1000) / iterations);
    }
  }

  return samples.map(
    (times) => times.sort((a, b) => a - b)[Math.floor(rounds / 2)]
  );
}

console.log(
  `Node ${process.version}, ICU ${process.versions.icu}, Unicode ${process.versions.unicode}`
);
console.log(
  "Median µs per call to produce a string[]. Intl.Segmenter is reused."
);
const rows = [];
for (const [name, input] of corpus) {
  const inputs = Array.from(
    { length: 64 },
    (_, i) => input + String(i).padStart(2, "0")
  );
  let comparable = Boolean(segmenter);
  for (const text of inputs) {
    const expected = graphemesplit(text);
    assert.deepStrictEqual(graphemesplit.splitReverse(text), expected);
    if (comparable) {
      const native = splitIntl(text);
      comparable =
        expected.length === native.length &&
        expected.every((value, i) => value === native[i]);
    }
  }
  const methods = [graphemesplit, graphemesplit.splitReverse];
  if (comparable) methods.push(splitIntl);
  const [forward, reverse, native] = measure(methods, inputs);
  rows.push({
    input: name,
    "UTF-16 units": inputs[0].length,
    forward: forward.toFixed(2),
    reverse: reverse.toFixed(2),
    "Intl.Segmenter": comparable
      ? native.toFixed(2)
      : segmenter
      ? "different boundaries"
      : "unavailable",
    "Intl / forward": comparable ? (native / forward).toFixed(1) + "×" : "",
    "Intl / reverse": comparable ? (native / reverse).toFixed(1) + "×" : "",
  });
}
assert(clustersSeen > 0);
console.table(rows);
