const symbols = new Uint8Array(28774);
const data =
  "KFmJ^2YCz70=sHhr.ET6|O7)IHfH+8y|h2v|Eo`8&:,GI,>hgQtD:4c(S5%(Rto^Dn,u?n**@jDl(Rt#:|&MOVdJrJQEa@a+S)2}hnR*J3HXtOql2xv;Nyqq.Km3Oyvej%,FU|.qBo3LSC?g>l4yKJp'JvmyJ{zrtd6$j:y|4G&7'},@7}t/cwQk%*TqH`+tccYRvpq9LeuR<]5,3SC-'VK,DF/$l1CVlYGOH$s5xi82C2#wy<`{YpS%_la$R6R^6Br:|kOz'&kAdCy^:1XKJ/cd@+y#9$L;#6RIr)7\\'&uWPQNiSJsgO=<fb2$Hw=:H{o'UNm=C\\G.r<07ag$r.9'+^+%Bx+.uo@*z];SA7~$/L//%{2)qGmCZa'zVyuB++^x-)HTMZ[}Np]`B)TOVqzM1M_hgsu?foKli/2poI2#,$c~A7JsnbX^pf;,9)|4RH}s$GwS%<~2%F+iDN?XuXkDABA:yFGr__$nN|i0F&kic2fBJ%5NEW0lkSSG{x`kX5F~(yq#p;JI1+KU};8t)HWn`=dH6Q/7sS#;x3Ia(+u0]}p}o`{C=h@67%)bp%~$T?'#kOk)TVT4eDSRH[wm?QiRTL$V[Gb3n'hJHM*[hK5]SSzb0*`)C)I&{\\atkT-Ta;bS2egjn8MdE`UwMNK-a,q8Xm~i&3?Y1;Tp6xrmGC$Y}L#2.+{0>2^{|Jhp?k>[x{V=q=M-H3aUw3x&|2J_naw,h~(|f_/G3ic2}0r:5`HW:LM{I>SwSDD,S9IV37T=X1t+6*P|tw4]|GJWMI%8-urr%N'Y>1#[;kY^Nu-`6Inl*g]bd.v7J<oV0FitNl]P,L%+'jzgMKYCigE>5PtuLct~2zO[)j+27o)7:9IhPn/Y&(Ud1F%-=QV7K5%J]y-IT.14D,9@_fyoxCnhv'r')-+=`h`wC4A^-4$[a=1*p`/:SGnl$?aV._SsdiuK-Qr}'F#UDS2$JyMe2G%KQ$MBz}(#Uk'|`B@%Th(8'mWI/~4:s;-*@DP<'DO1O<&6M_bi6PD[)w8Q~h*#qTgk?O#hiK^k%AHUy%K5-l'+t1{#U&?c}ZEh*9Lkr{iG.<;%I|AAO7_jSGE-KL`3X?E3W.4h`m~]_}2`JS2YiOT05%UaP/547?x2_`pxOnr;k;BH7f.hZi=UC[/U}fTOJJWNGL6:}Wud]QWdLL>@e:w-Q|)e4agdG668`TQI]-MR4ukV_E*x*WkX=.qAVW}o}IaG6ysfomA0e}<R(j-j<.EK;@BM'4,EiplI6#;YE=dz3_`:cZ)O+T:cGV_<I?D{\\vnU;-+R3na0^|)>VU5_u-3J2LnaOD|Z4(?nL8ifUuNn2PI)>w04`ltI(FoaMOCizmUjdLm+@m,pXIc=\\:f:vgJQ~V^^D4i:K'uJ}.T;KQ0]:IJfk[hy9~>.wR1;XP#Y<}6=m7d0setY9g<xRw:Ai.HZ#eY9ys=84RyxfdsH9cRfr1ehi)4{V01/?h'/K.r2=)xmAl)";
let state = 409666;

const model = new Uint8Array(73).fill(112);
let cursor = 0;
function bit(ctx) {
  const p = model[ctx];
  const q = state >>> 8;
  const yes = (state & 255) < p;
  state -= yes ? q * (256 - p) : (q + 1) * p;
  model[ctx] += ((yes ? 255 : 7) - p) >> (ctx < 8 ? 2 : 4);
  if (state < 5120) state = state * 92 + data.charCodeAt(cursor++) - 35;
  return yes;
}
const read = (ctx) => (bit(ctx) ? 0 : 2 * read(ctx + 1) + 1 + bit(ctx + 36));

for (let end = 0; end < 28774; ) {
  const start = end + read(10);
  end = start + read(24) + 1;
  symbols.fill(read(0) + 1, start, end);
}
function property(cp) {
  const rank = symbols[4838 + (symbols[742 + (cp >> 8)] << 7) + (cp & 255)];
  return rank + (rank === 17 && cp % 28 !== 16);
}
function scan(str, limit, bytes) {
  const out = limit && [];
  let start = 0;
  let total = 0;
  let row = 19;
  for (let i = 0; i < str.length; ) {
    const cp = str.codePointAt(i);
    const id = property(cp);
    const entry = symbols[row + id];
    if (entry & 1) {
      if (i && out && out.push(str.slice(start, i)) === limit) return out;
      total++;
      start = i;
    }
    bytes -= 1 + (cp > 127) + (cp > 2047) + (cp > 65535);
    if (bytes < 0) return str.slice(0, start);
    row = (entry >> 1 || symbols[id] & 15) * 19;
    i += 1 + (cp > 65535);
  }
  if (!limit) return limit === 0 ? str : total;
  if (str.length) out.push(str.slice(start));
  return out;
}

function split(str, limit = -1) {
  if (limit < 0 && !/\r\n|[\u0300-\uffff]/.test(str)) return str.split("");
  return limit === 0 ? [] : scan(str, limit || -1);
}

split.count = (str) => scan(str);
split.truncateUtf8 = (str, bytes) => scan(str, 0, bytes);

split.splitReverse = (str, limit) => {
  if (!Number.isInteger(limit) || limit < 1)
    return split(str, limit === 0 ? 0 : -1);
  let i = str.length;
  let right = 247,
    n = limit;
  while (i) {
    const cp = str.codePointAt(i - 2);
    const left = property(cp > 65535 ? cp : str.charCodeAt(i - 1));
    if (symbols[symbols[left] * 19 + right] & 1 && !--n) break;
    right = left;
    i -= 1 + (cp > 65535);
  }
  return split(str.slice(i)).slice(-limit);
};

module.exports = split;
