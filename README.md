# graphemesplit
[![npm version](https://badge.fury.io/js/graphemesplit.svg)](https://badge.fury.io/js/graphemesplit)

A JavaScript implementation of the Unicode 18.0 grapheme cluster breaking algorithm. ([UAX #29](http://www.unicode.org/reports/tr29/#Grapheme_Cluster_Boundaries))

- **Works without `Intl.Segmenter`.** Bundled Unicode 18.0 data keeps grapheme boundaries consistent across JavaScript runtimes.
- **Table-driven grapheme operations.** Split in either direction, count clusters without allocating substrings, or truncate to a UTF-8 byte budget at a grapheme boundary.
- **Compact JavaScript.** The published `index.js` includes the Unicode property data and transition table in 3,731 bytes before minification.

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
| Published `index.js` before minification, including Unicode data | 3,731 |
| `index.js` compressed with gzip level 9 | 2,319 |
| Decoded property and transition tables | 28,774 |
| Total typed-array backing storage, including the decoder's probability model | 28,847 |

Identical Unicode pages and matching halves of adjacent pages share storage. The default page reuses the last 256 zero bytes of the page directory. Reverse lookups use zero-padded transition rows and reuse the decoded code point for surrogate pairs.

Unbounded splitting uses a fast path for text through U+02FF when it contains no CRLF pair. With a positive limit, reverse splitting scans back to a boundary where it can restart the forward scanner, then returns the requested tail. Context-sensitive runs, such as consecutive regional indicators, can require scanning a longer suffix.

### Benchmark against `Intl.Segmenter`

Measured on an Apple M4 with Node.js 26.12.0 and ICU 78.3. Times are medians in microseconds per call to produce a complete array of grapheme clusters. The same `Intl.Segmenter` instance is reused, and the benchmark checks that all three methods return the same clusters for each reported input.

| Input | UTF-16 units | `split` (µs) | `splitReverse` (µs) | `Intl.Segmenter` (µs) | Intl / `split` |
| --- | ---: | ---: | ---: | ---: | ---: |
| Short ASCII | 16 | 0.07 | 0.06 | 1.40 | 20.0× |
| ASCII | 4,866 | 3.09 | 3.12 | 184.74 | 59.9× |
| Latin | 4,002 | 11.76 | 11.65 | 148.03 | 12.6× |
| CRLF | 3,842 | 45.98 | 44.36 | 134.43 | 2.9× |
| Japanese | 3,842 | 46.43 | 46.57 | 200.00 | 4.3× |
| Combining marks | 2,552 | 26.88 | 26.44 | 87.39 | 3.3× |
| Emoji | 5,942 | 29.50 | 29.63 | 81.58 | 2.8× |
| Mixed | 4,602 | 34.27 | 35.84 | 98.21 | 2.9× |
| Regional indicator run | 4,100 | 18.09 | 18.44 | 60.23 | 3.3× |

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
