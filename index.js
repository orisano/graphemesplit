const table = new Uint8Array(7072);
const dict = new Uint32Array(187);
const base = 1120;
const data =
  "G?SCww$OD(3xFABt9$av[>@F1vV6R*V?7HrIwn/MXdT4nEs)oEZ*8TAbBh+]\\xb[Y$0'6[njEu.V\\S6-Hqn[tTmyh*x9m5,=2E&wx;~Skwncih,d[F5&v&^Or6t:+uC^Gelics&H@y3#2jS-0mZ<Up];7R*MC,L3L(,Jv^Vi%IcS\\}iqXhi:8lu2:PK2c~F;}NE75$,xoqi`3&Vyu$L5MG8`y+BH&^<;I'1sd[-O2XVTHjy&e(\\)^g$Q?M3{9XUg,=w)oSe7.0nUxCe1sii%w#yR$9iY5(f>;rhE&>p]h?jeL]NV<>ocu9A172F:T)jpc^Bt5N/:p~iQPiz>Q$X3ThH`$>HcF(3bsOCdFSxQgcj1tYL:gI-$8GeKZcnS4t(Bf.#5~|QxP/3f^3H3SQTkmP;,fVJB<x5XuUjq>1LS:E{&x_^kMwzJR9g9fG?f|(=49&plml&$#_iLFhLtB_:iXC~)).t0RX(yWW@_$d}}^/h'uJ5Ji#37n,Y:Rb0UBikspav3g\\}w=1?o=s([Jq9)`jl0eiRtK1nZH|XfMEL3^\\0lFEGyw[zBS+1DEN#*8jJxiMpr8UoPQ7q;XQq1`nIpz3}N*h#LG^e'ZZH[W`\\ZdmSI*'NX#AA*1:}R-X\\Z={}yTFUE47(Tu&tD[ZJ^c-|>EWc84A]rQNh<cH'@0{<5Lera=(V;+QeyRy{JL\\hz4&4lP:M5:j$qcMAEA[+sDNU.,{7enZ*%u>_a[Yzy{G%IFSj\\Tf0nZn\\djesVwqRfnrbB)qqG@v&a;0>=/+}Ssf6/u|cn`?'h3{S5aapy]anQ~erWJql96LrGifh$77gDqv|,VQt.nCrX~G[gEq]fr'5Q?NA+x]4EN0i(C8L;txpHhggqmaE5|)vQSYu`]=j{6/lsg1WfN,lMaA9,ftmsmvNE][\\`KP[IIWR-v]F{;3Mw=)fW:``H).l54F*.I{b=>v{SjPXsVK;(az6$%%$V8gk/M}9\\)wejiK5+ooL87/8)-iK}ZDG)%;3e^Pmlvx9;mvMnhCPr$.dCzpv}TtI*)C*L$'o|P-HB;pjR0?w)tMo)>x<$knpRgi&\\\\s(dH94;'?KTK9XUL%oj^bjjTqg=t1'o6dT{JqDE{oljRgTc^.ghy[x;>dP;a,c=hfPgpb+~~{aer]<D'I);CZ\\l+g7jSEt;a*urML8tj~:T/;nowU;ECJ4J[{6|s(/_Jn6'xV0>UB~[c&eZMFEaysl%<A~.#{@UbuE.8$:6k\\,7}Sd{GXTIY){_RR5NayUhd5>|KvO2@/ur@rN)+P(c&>P}UeiP/\\8?|\\Ac0oslwT^=<@XDv~GJh_tYCPE~a[aEvwwMS7n>r?N}=KqD;J)B?(wfZKQd|DAl,J}&Ll\\Gf1yg]x)KNRU&G#O~BhK=7#mX&da03";
let x = 46190;

let pos = 0;
function bit(i) {
  const p = table[448 + i] || 112;
  const q = x >>> 8;
  const yes = (x & 255) < p;
  x -= yes ? q * (256 - p) : (q + 1) * p;
  table[448 + i] = p + (((yes ? 255 : 7) - p) >> (i < 8 ? 2 : 4));
  if (x < 1536) x = x * 92 + data.charCodeAt(pos++) - 35;
  return yes;
}
const read = (i) => (bit(i) ? 1 : 2 * read(i + 1) + bit(i + 36));

for (let end = 0; end < 24802; ) {
  let lo = end + read(10) - 1;
  end = lo + read(24);
  const v = read(0);
  if (lo < base) {
    table.fill(v, lo, end);
    continue;
  }
  while (lo < end) {
    const i = base + ((lo - base) >> 2);
    let w = dict[table[i]];
    do w |= v << ((lo & 3) * 5);
    while (++lo < end && lo & 3);
    let id = (w % 181) + 1;
    while (dict[id] && dict[id] !== w) id++;
    table[i] = id;
    dict[id] = w;
  }
}
function prop(cp) {
  if (cp >= 0x20000) {
    if (cp >> 12 !== 0xe0) return 0;
    cp -= 0xc0000;
  }
  const id = table[base + (table[590 + (cp >> 8)] << 5) + ((cp >> 2) & 63)];
  const rank = (dict[id] >> ((cp & 3) * 5)) & 31;
  return rank + (rank === 17 && cp % 28 !== 16);
}
function scan(s, out, max) {
  let lo = 0,
    n = 0,
    row = 19;
  for (let i = 0; i < s.length; ) {
    const cp = s.codePointAt(i);
    const id = prop(cp);
    const edge = table[row + id];
    if (edge & 1) {
      if (n++ && out && out.push(s.slice(lo, i)) === max) return out;
      lo = i;
    }
    i += 1 + (cp > 65535);
    if (out === 0 && (max -= (cp > 127) + (cp > 2047)) < i)
      return s.slice(0, lo);
    row = (edge >> 1 || table[id] & 15) * 19;
  }
  if (out && n) out.push(s.slice(lo));
  return out || (out === 0 ? s : n);
}

function split(s, max = -1) {
  if (max < 0 && !/\r\n|[^\0-\u02ff]/.test(s)) return s.split("");
  return max === 0 ? [] : scan(s, [], max);
}

split.count = (s) => scan(s);
split.truncateUtf8 = (s, bytes) => scan(s, 0, bytes);

split.splitReverse = (s, max) => {
  if (!Number.isInteger(max) || max < 1) return max === 0 ? [] : split(s);
  let i = s.length,
    right = 247,
    n = max;
  while (i) {
    const cp = s.codePointAt(i - 2);
    const left = prop(cp > 65535 ? cp : s.charCodeAt(i - 1));
    if (table[table[left] * 19 + right] & 1 && !--n) break;
    right = left;
    i -= 1 + (cp > 65535);
  }
  return split(s.slice(i)).slice(-max);
};

module.exports = split;
