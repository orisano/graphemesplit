const {
  symbolOf,
  nonSimpleUnit,
  symbolCount,
  forward,
  reversePair,
  reverseStep,
  reverseFinish,
  riOdd,
  riRun,
} = require("./automata");

function codePointBefore(str, end) {
  const low = str.charCodeAt(end - 1);
  if (low >= 0xdc00 && low <= 0xdfff && end >= 2) {
    const high = str.charCodeAt(end - 2);
    if (high >= 0xd800 && high <= 0xdbff) {
      return 0x10000 + (high - 0xd800) * 0x400 + (low - 0xdc00);
    }
  }
  return low;
}

function splitSimple(str) {
  return str.includes("\r\n") ? str.match(/\r\n|[\s\S]/g) : str.split("");
}

function split(str, limit = -1) {
  const end = str.length;
  if (end === 0 || limit === 0) return [];
  if ((limit < 0 || limit >= end) && !nonSimpleUnit.test(str)) {
    return splitSimple(str);
  }
  const clusters = [];

  const first = str.codePointAt(0);
  let row = forward[symbolOf(first)] >>> 1;
  let start = 0;
  for (let offset = first > 0xffff ? 2 : 1; offset < end; ) {
    const code = str.codePointAt(offset);
    const entry = forward[row + symbolOf(code)];
    if (entry & 1) {
      clusters.push(str.slice(start, offset));
      if (clusters.length === limit) return clusters;
      start = offset;
    }
    row = entry >>> 1;
    offset += code > 0xffff ? 2 : 1;
  }
  clusters.push(str.slice(start));
  return clusters;
}

function count(str) {
  const end = str.length;
  if (!nonSimpleUnit.test(str)) {
    let total = end;
    for (
      let crlf = str.indexOf("\r\n");
      crlf !== -1;
      crlf = str.indexOf("\r\n", crlf + 2)
    ) {
      total--;
    }
    return total;
  }

  let row = 0;
  let total = 0;
  for (let offset = 0; offset < end; ) {
    const code = str.codePointAt(offset);
    const entry = forward[row + symbolOf(code)];
    total += entry & 1;
    row = entry >>> 1;
    offset += code > 0xffff ? 2 : 1;
  }
  return total;
}

function utf8Width(code) {
  if (code <= 0x7f) return 1;
  if (code <= 0x7ff) return 2;
  // Lone surrogates encode as the three-byte replacement character.
  return code <= 0xffff ? 3 : 4;
}

const nonAscii = /[^\x00-\x7f]/;

function truncateUtf8(str, maxBytes) {
  if (maxBytes <= 0) return "";
  const end = str.length;
  if (maxBytes >= end * 3) return str;
  // A full ASCII check examines at most twice the budget on this path.
  if (maxBytes >= end / 2 && !nonAscii.test(str)) {
    if (maxBytes >= end) return str;
    const offset = Math.floor(maxBytes);
    const crlf =
      str.charCodeAt(offset - 1) === 13 && str.charCodeAt(offset) === 10;
    return str.slice(0, offset - (crlf ? 1 : 0));
  }

  let row = 0;
  let lastBoundary = 0;
  let remaining = maxBytes;
  for (let offset = 0; offset < end; ) {
    const code = str.codePointAt(offset);
    const entry = forward[row + symbolOf(code)];
    if (entry & 1) lastBoundary = offset;
    remaining -= utf8Width(code);
    if (remaining < 0) return str.slice(0, lastBoundary);
    row = entry >>> 1;
    offset += code > 0xffff ? 2 : 1;
  }
  return str;
}

function resolveReverse(str, offset, state) {
  while (offset > 0 && state > 1) {
    const code = codePointBefore(str, offset);
    state = reverseStep[state * symbolCount + symbolOf(code)];
    offset -= code > 0xffff ? 2 : 1;
  }
  return reverseFinish[state];
}

function splitReverse(str, limit = -1) {
  let end = str.length;
  if (end === 0 || limit === 0) return [];
  if ((limit < 0 || limit >= end) && !nonSimpleUnit.test(str)) {
    return splitSimple(str);
  }
  const clusters = [];

  const last = codePointBefore(str, end);
  let right = symbolOf(last);
  let offset = end - (last > 0xffff ? 2 : 1);
  let riStart = end;
  let riBreak = 0;

  while (offset > 0) {
    const code = codePointBefore(str, offset);
    const left = symbolOf(code);
    const leftOffset = offset - (code > 0xffff ? 2 : 1);
    let boundary = reversePair[right * symbolCount + left];
    if (boundary === riOdd) {
      // Discover the left end of this RI run once. Each subsequent RI
      // pair in the run removes one RI from the prefix and flips parity.
      if (offset <= riStart) {
        const run = riRun(str, leftOffset, codePointBefore);
        riStart = Math.floor(run / 2);
        riBreak = run & 1;
      }
      boundary = riBreak;
      riBreak ^= 1;
    } else if (boundary > 1) {
      boundary = resolveReverse(str, leftOffset, boundary);
    }
    if (boundary) {
      clusters.push(
        end === offset + 1 ? str.charAt(offset) : str.slice(offset, end)
      );
      if (clusters.length === limit) return clusters.reverse();
      end = offset;
    }
    right = left;
    offset = leftOffset;
  }
  clusters.push(str.slice(0, end));
  return clusters.reverse();
}

module.exports = split;
module.exports.splitReverse = splitReverse;
module.exports.count = count;
module.exports.truncateUtf8 = truncateUtf8;
