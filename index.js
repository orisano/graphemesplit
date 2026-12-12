const T = new Uint8Array(6700);
const D = new Uint32Array(191);
const B =
  "qf'#zPW(>aY^UzJ[ti3l%?d>5LbrMPHoxrbg<Ta/k;pa2QB\\g~PnnIMN-SF5PgBA9^H:WMmA>liB8h&fY:I8gUx6b({iQpSE?p@*44P0sa%R_ZI*|V}(/uB{|oTs-IF@5OafCpL1-+V@M'Y>Y`eKKFO_up&z21$d:pZl*.)CRKd*ZJOM_3%hK)ZAPh.:6gpy$6C)EN:DQaduU0z{(kKX&<I2+zjOU=sJGxmrAqXghI}bf.g^7gm6;2bcU)fbQYA4`?&Q,-R@a48syr344h>K~kHa|>*FQ++.*brZ3gJM~h?lo8q4q^T)=a&_sc`~/T*=t21wHuKE?=HTn[7_fdT*Xh+<3G;@dY|?qw_ahHN*&nXxM*QywCqM8*-S6?u8Ty{/3oW~OYe0aRl://T%i3{J9=pdAb=$5RYt_iXY^_1m*'x::pktieq#rtd^Pzk^_BzZVTy-V-%VS`6T(#ISz4a12)~@,=hWyPNC5I,b~b>nZGxGGetDLbO$[~}i/Gcb5jlV%)anl@%IQ&Gr|^IX2RC9[TIOwn->l9sB`d<srW*}2l#UHVLnJ9OfU2E9vzbF=--L^z]icw[}Gf/-UgA}{cV2)V^jV($;~C~RA4rbq=arhcWYu4o*Qab&j3hw(E,eIV,?3V>R:TQ9S>tNma;,AW7iEDM52-)=52~Qv4a;`3RM)/zy5KjpUcz6H~h~K}j~iMZ^rHUi&NaI`)$D.D]/yy$ctpLz[>GY+~%OA4sF4.3sQd5=p+ELnx4W$s3?hxJnd(2<'}.<<r;%`[n]R)&a5n4a7&O0qkn,KSjn-BNF2i|zurZKgv.xi#o^S7qPmy'IJ.N3kE3f'YK?X8M%ZqyjT~8s,_RInbHsxnn`?bKf]Pi$.Q[w4f_Pj8Fx-NjkQ}f~-99nKSZFq$ZBp4)O<,Ss|[W3n5gy]Dd=_iSl%ZLa%|Itm01C*w1N`o5=x}q&/3IOHV^c:iph<xASLDnz6<vi-@\\xYkOl_($:HM$}aNuw7-VNf[j`MR2(=Z%OWE4>IlUv}T>:xXc1(CHk_JsAGVP3h'I^A~~bp@la%'AP7(rog#%QV-gnh9gKTj]G,)43^z1E<`a$1?I3:*b#oTm7,x<wruQ%<9Z7J:yx5RJ%KG^nLt(c-zi{xuM^G/7|bs7%[r>Sb$h4C*37jch_F<.I0qsH5pMHq;H,)FtyofDcx<~*iv_^U=70^ZHw54HD@{UvSqB$rx*D,<pyO)yj#Tbd\\&V|WRD(DK40kc=-|zl$`bq`QIW];>%ka&*-e|,6*+7ULnok6ff5&(dgZkxMFI02ZS/9FFtabry;#WMOaN|t_T::}|N%HSQz70BK17";
let x = 13000,
  pos = 0;

function bit(i) {
  const p = T[266 + i] || 129,
    q = x >> 8,
    y = (x & 255) < p;
  x -= y ? q * (256 - p) : (q + 1) * p;
  T[266 + i] = p + (((y ? 255 : 3) - p) >> (i < 6 ? 2 : 4));
  if (x < 1792) x = x * 92 + B.charCodeAt(pos++) - 35;
  return y;
}
const read = (i) => (bit(i) ? 1 : 2 * read(i + 1) + bit(i + 34));

for (let hi = 0, k = 0, p; hi < 22540; ) {
  const v = read(0);
  let lo = hi + read(v === p ? 15 : 6) - 1;
  hi = lo + read(24);
  p = v;
  if (lo < 1420) {
    T.fill(lo < 361 ? v : ++k, lo, hi);
    continue;
  }
  while (lo < hi) {
    const i = (lo + 4260) >> 2;
    let w = D[T[i]];
    do w |= v << ((lo & 3) * 5);
    while (++lo < hi && lo & 3);
    let j = (w % 189) + 1;
    while (D[j] && D[j] !== w) j++;
    T[i] = j;
    D[j] = w;
  }
}
function prop(c) {
  if (c >> 17 && c >> 12 !== 224) return 0;
  const i = 1420 + T[361 + ((c >> 7) & 2047)] * 32 + ((c >> 2) & 31),
    r = (D[T[i]] >> ((c & 3) * 5)) & 31;
  return r + (r === 17 && c % 28 !== 16);
}
function scan(s, a, m) {
  let lo = 0,
    n = 0;
  for (let i = 0, r = 19; i < s.length; ) {
    const c = s.codePointAt(i),
      id = prop(c),
      e = T[r + id];
    if (e & 1) {
      if (n++ && a && a.push(s.slice(lo, i)) === m) return a;
      lo = i;
    }
    i += 1 + (c > 65535);
    if (a === 0 && (m -= (c > 127) + (c > 2047)) < i) return s.slice(0, lo);
    r = (e >> 1 || T[id] & 15) * 19;
  }
  if (a && n) a.push(s.slice(lo));
  return a || (a === 0 ? s : n);
}

function split(s, m = -1) {
  if (m < 0 && !/\r\n|[^\0-\u02ff]/.test(s)) return s.split("");
  return m === 0 ? [] : scan(s, [], m);
}

split.count = (s) => scan(s);
split.truncateUtf8 = (s, n) => scan(s, 0, n);

split.splitReverse = (s, m) => {
  if (!(m >= 1)) return split(s, m);
  let i = s.length;
  for (let r = 62, n = m; i; ) {
    const c = s.codePointAt(i - 2),
      id = prop(c > 65535 ? c : s.charCodeAt(i - 1));
    if (T[T[id] * 19 + r] & 1 && !--n) break;
    r = id;
    i -= 1 + (c > 65535);
  }
  return split(s.slice(i)).slice(-m);
};

module.exports = split;
