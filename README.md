# graphemesplit
[![npm version](https://badge.fury.io/js/graphemesplit.svg)](https://badge.fury.io/js/graphemesplit)

A JavaScript implementation of the Unicode 18.0 grapheme cluster breaking algorithm. ([UAX #29](http://www.unicode.org/reports/tr29/#Grapheme_Cluster_Boundaries))

- **Works without `Intl.Segmenter`.** Bundled Unicode 18.0 data keeps grapheme boundaries consistent across JavaScript runtimes, regardless of the engine's Unicode version.
- **Table-driven grapheme operations.** Split in either direction, count clusters without allocating substrings, or truncate to a UTF-8 byte budget at a grapheme boundary.
- **Compact JavaScript.** The Prettier-formatted `index.js` includes the Unicode property data and transition table in 3,414 bytes.

## Installation

The package has no runtime dependencies.

```bash
npm install graphemesplit
```

## How to use

```javascript
const split = require('graphemesplit')

split('Z͑ͫ̓ͪ̂ͫ̽͏̴̙̤̞͉͚̯̞̠͍A̴̵̜̰͔ͫ͗͢L̠ͨͧͩ͘G̴̻͈͍͔̹̑͗̎̅͛́Ǫ̵̹̻̝̳͂̌̌͘!͖̬̰̙̗̿̋ͥͥ̂ͣ̐́́͜͞') // => ['Z͑ͫ̓ͪ̂ͫ̽͏̴̙̤̞͉͚̯̞̠͍','A̴̵̜̰͔ͫ͗͢','L̠ͨͧͩ͘','G̴̻͈͍͔̹̑͗̎̅͛́','Ǫ̵̹̻̝̳͂̌̌͘','!͖̬̰̙̗̿̋ͥͥ̂ͣ̐́́͜͞']
```

- `split(str, limit)` returns up to the first `limit` grapheme clusters and stops once their boundaries are known.
- `split.splitReverse(str, limit)` returns up to the last `limit` grapheme clusters in their original order.
- `split.count(str)` returns the number of grapheme clusters without creating substrings or an array.
- `split.truncateUtf8(str, maxBytes)` returns the longest prefix that fits the UTF-8 byte budget and ends at a grapheme boundary. An isolated surrogate counts as three UTF-8 bytes, matching UTF-8 encoders that replace it with U+FFFD.

```javascript
split('a👩🏽‍✈️é', 2)                // ['a', '👩🏽‍✈️']
split.splitReverse('a👩🏽‍✈️é', 2)   // ['👩🏽‍✈️', 'é']
split.count('a👩🏽‍✈️é')             // 3
split.truncateUtf8('é👩🏽‍✈️a', 5)   // 'é'
```

Omit the cluster limit or pass a negative number to split the whole string. Pass a positive integer to cap the number of clusters. A zero cluster limit returns an empty array, and a non-positive byte budget returns the empty string.

## Size and performance

| Measurement | Bytes |
| --- | ---: |
| Published `index.js` before minification, including Unicode data | 3,414 |
| Embedded data within `index.js`, including escapes and excluding quotes | 1,331 |
| `index.js` compressed with gzip level 9 | 2,200 |
| Transition table, page directory, block indices and decoder model | 6,700 |
| Dictionary of packed property blocks | 868 |
| **Total typed-array backing storage** | **7,568** |

The directory covers planes 0 and 1 and U+E0000 through U+E0FFF in pages of 128 code points. All other code points have the default property. Consecutive identical pages share an entry. The decoder assigns page numbers in order, so the compressed data only needs to mark where each run of pages starts and how long it lasts.

The encoder uses separate probability models for gaps between runs of the same property and gaps between different properties. The decoder builds the dictionary one code point at a time. Each 32-bit word holds four one-byte properties. A code point’s low two bits select the byte within the word, and a one-byte index selects the word. The decoder needs no intermediate property array.

Unbounded splitting uses a fast path for text through U+02FF with no CRLF pair. The regular expression checks only a fixed UTF-16 range and CRLF. It uses no Unicode property escapes. With a positive limit, reverse splitting scans back to a boundary guaranteed to hold for every possible preceding state. It then splits that suffix and returns the requested tail. Context-sensitive runs, such as consecutive regional indicators, can require scanning a longer suffix.

### Benchmark against `Intl.Segmenter`

Measured on an Apple M4 with Node.js 26.12.0 and ICU 78.3. Times are medians in microseconds per call to produce a complete array of grapheme clusters. The same `Intl.Segmenter` instance is reused, and the benchmark checks that all three methods return the same clusters for each reported input.

| Input | UTF-16 units | `split` (µs) | `splitReverse` (µs) | `Intl.Segmenter` (µs) | Intl / `split` |
| --- | ---: | ---: | ---: | ---: | ---: |
| Short ASCII | 16 | 0.10 | 0.07 | 1.88 | 18.1× |
| ASCII | 4,866 | 2.80 | 3.30 | 186.43 | 66.6× |
| Latin | 4,002 | 12.76 | 12.27 | 163.08 | 12.8× |
| CRLF | 3,842 | 43.98 | 44.02 | 137.34 | 3.1× |
| Japanese | 3,842 | 48.19 | 46.36 | 198.25 | 4.1× |
| Combining marks | 2,552 | 28.03 | 28.28 | 89.42 | 3.2× |
| Emoji | 5,942 | 31.30 | 31.37 | 83.82 | 2.7× |
| Mixed | 4,602 | 37.17 | 36.37 | 108.80 | 2.9× |
| Regional indicator run | 4,100 | 18.91 | 19.79 | 63.30 | 3.3× |

Run `node benchmark.js` to reproduce the comparison.

## Regenerating the tables

Run `pnpm run generate:automata` with the Lean toolchain pinned in [`lean-toolchain`](lean-toolchain). The generator uses the checked-in Unicode property ranges, verifies the packed tables, and checks the source and memory budgets before writing `index.js`. Run `node test.js` to check the generated runtime against the Unicode conformance tests. Pass a local `GraphemeBreakTest.txt` path as the first argument to use a local copy.

## Author
Nao Yonashiro(@orisano)

## License
MIT

## References
[foliojs/grapheme-breaker](https://github.com/foliojs/grapheme-breaker)

[Unicode® Standard Annex #29](https://unicode.org/reports/tr29/)

[GraphemeBreakProperty.txt](https://www.unicode.org/Public/18.0.0/ucd/auxiliary/GraphemeBreakProperty.txt)

[GraphemeBreakTest.txt](https://www.unicode.org/Public/18.0.0/ucd/auxiliary/GraphemeBreakTest.txt)

[DerivedCoreProperties.txt](https://www.unicode.org/Public/18.0.0/ucd/DerivedCoreProperties.txt)

[emoji-data.txt](https://www.unicode.org/Public/18.0.0/ucd/emoji/emoji-data.txt)
