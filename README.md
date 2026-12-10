# graphemesplit
[![npm version](https://badge.fury.io/js/graphemesplit.svg)](https://badge.fury.io/js/graphemesplit)

A JavaScript implementation of the Unicode 18.0 grapheme cluster breaking algorithm. ([UAX #29](http://www.unicode.org/reports/tr29/#Grapheme_Cluster_Boundaries))

- **Works without `Intl.Segmenter`.** Bundled Unicode 18.0 data keeps grapheme boundaries consistent across JavaScript runtimes.
- **Fast grapheme operations.** Table-driven scans include a fast path for ASCII text. Forward and reverse splitting stop once the requested boundaries are known, and counting skips allocating cluster strings. See [the benchmark](benchmark.js).
- **Compact JavaScript.** The runtime is 8,822 bytes raw and 4,098 bytes gzipped, measured by concatenating the published `automata.js` and `index.js` files and compressing them together at gzip level 9. The generated Unicode property and transition tables use a compact encoding.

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

`split.splitReverse(str, limit)` scans from the right and returns up to the last `limit` grapheme clusters in string order.

`split(str, limit)` returns up to the first `limit` grapheme clusters, stopping once their boundaries are known. `split.count(str)` returns the number of grapheme clusters without creating substrings or an array.

`split.truncateUtf8(str, maxBytes)` returns the longest prefix that fits the UTF-8 byte budget and ends at a grapheme boundary. An isolated surrogate counts as three UTF-8 bytes, matching UTF-8 encoders that replace it with U+FFFD.

```javascript
split('a👩🏽‍✈️é', 2)                // ['a', '👩🏽‍✈️']
split.splitReverse('a👩🏽‍✈️é', 2)   // ['👩🏽‍✈️', 'é']
split.count('a👩🏽‍✈️é')             // 3
split.truncateUtf8('é👩🏽‍✈️a', 5)   // 'é'
```

Omit the cluster limit or pass a negative number to split the whole string. Pass a positive integer to cap the number of clusters. A zero cluster limit returns an empty array, and a non-positive byte budget returns the empty string.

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
