const T = new Uint8Array(6700),
  D = new Uint32Array(217),
  B =
    "FU%*}0VpSWLHfY1`o\"6N0+r,m}w9#p,|ao5nBdH7b^&=AtmL(WF$ia5w|x2'4568?<*v['bi]MNUdHkF$bQHAL)O?8h}dB/(#eHY/[D?I'`2+C?;#D4!#vaE Xd{1yhCD1Ql-pgWE'EQ QpsGcB{!@!f.U,(-;I`:VhHz3h];SC!Ag_8ov#T&kJUVqt~5Gi}l^'?vF)M`em!cQ5Qo$7#wsOsiLn{4tc4CT9ba3?b,HnT}Hejto!mk2>El96plT(1WUi@&klN$Jm!nS~!&jBE]5@C`*&]JD+2,}<3,cR^HmFM]{|.miQam{]cwLXw%9+>PWeYeSr`![\\b*n%MIX%/@@zOi-B61=dxO*6Yb~v1]X}QGGcewS~4`\"3W:2?nZ'F(`rx[ux$E|>O?MS^3nYv\"r7Y+&|Fln>pM<DjrC-[C{SZDGKz_$z,W15ggBw_rqZGYu\"b 7YwAf$]mykrva$>Fs#ul6YDY9d0F>-?)aimokKh{B+=KNcp@X69T^]{}w_Si-PETkbP(l!fEnFM}6yPK/ndM#T(TY*8iw<-8.?ygUjTZER/Uf[8|iSOQ!'HP{pRXkivd*T0eB,WwJuKB[E}Xyz}>N31)\">uZ?F+|B%K+^F/]uSg^|K&.hK3eh[63}6W'36*hmKJPeP;:ZJ1r]!I<qEI1bJy.h{dyFw9gEa_CAP8uR\"=7R|SR{WGXLJlbKI@%fJ{jg aSAUE 5l+D|v]I98meTr`J0>jIn.rJ/?2[.-z=rKi\"j67P@53)eC3`QcH B6YLRS?#I+aZ:zMw7hDyRfM_#B9HkHa?eK1i)#-z]-@KiMQ@8-KB#B)_Em(}}WALT0P*FUV$pTg/%F1>#LJrLGkDowVdUt>+H0kVkg2`>|3I?0D<:i*,~pRcd/%5VM<,IvdZ)peIbGaX:5f8Lu/(]13B*^jb{eeeg3v1v8(d<hMmiIcUG*3tNk%&AOz`!@b;EHq44QFAppa:ma M8yk94]q_j5uSv-g3c8Y=yVJVVD!3Qt^+\"( dN%L@Lq+DhkvNCYx6Lx=$z6[p3sWQ0Q[Eq%:`*k.M{Vi6/bcg35HYhSaGn*GLNWzC+Q'\\7yula/?KKX$I?0K]C$[4P=>LYAKIzB%GM)KT.-3x49}3up%4 __&wO9lnnNU0!F]>%DDTDVuF1%,E3m^NKe=}IIcd[|m_5<8-x+_T u0HWq=A!4N~mP$<Y,gLP/nL_{}NmG8FZ+8RcD(,p|\"|1{62n~A 6wKFshF,GBVW4P:jLHHU,G HMI{Sv%j7yNi(n=?|lvGieB2~H{hK)!;ZrlbEKDtNNe-<t@6B7BC&WlJIo/Rj=)T";
let x = 42710,
  pos = 0;

function read(i) {
  const p = T[266 + i] || 119,
    q = x >> 8,
    y = (x & 255) < p;
  x -= y ? q * (256 - p) : (q + 1) * p;
  T[266 + i] = p + (((y ? 255 : 3) - p) >> (i < 6 ? 2 : 4));
  if (x < 1792) x = x * 95 + B.charCodeAt(pos++);
  return y || i >= 34 ? +y : 2 * read(i + 1) + read(i + 34);
}

for (let hi = 0, k = 0, p; hi < 22540; ) {
  let v = read(0),
    lo = hi + read(v === p ? 15 : 6) - 1;
  hi = lo + read(24);
  p = v;
  if (lo < 1420) {
    T.fill(lo < 361 ? v : ++k, lo, hi);
    continue;
  }
  for (; lo < hi; lo++) {
    const i = (lo + 4260) >> 2,
      w = D[T[i]] | (v << (lo * 8));
    let j = (w % 211) + 1;
    while (D[j] && D[j] !== w) j++;
    T[i] = j;
    D[j] = w;
  }
}
function prop(c) {
  if (c >> 17 && c >> 12 !== 224) return 0;
  const i = 1420 + T[361 + ((c >> 7) & 2047)] * 32 + ((c >> 2) & 31),
    r = (D[T[i]] >> (c * 8)) & 255;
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
