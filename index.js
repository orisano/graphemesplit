const symbols = new Uint8Array(29030);
const data =
  "&wt[2&p7~8ZBy-aGtHNqHdLx->`9:4r5oGZ5/l1PQM`lnz$PH2>dv2}1%7?NLB;Tr'+?L1uoa?j9;ORPG,ddaFS.@\\mptJ.B#<gdq),nvEtqYaWz%LD.v(;K_bbg1-|RWxJ\\yxto\\#;<r,QTs^_oPO38uF0yOb},7&n=jed<:IOM>H+c6Guq^co5*ftXK%(nMYyIepw'G~|/iHOxX4Fz<X?j<`Gp&p`ncSk=D'%$B9OIcOuN@*R^`2s^CbkA4^W5{W^mXc@b(|Y7K*P\\+`|BjNyHn'J}L0V~lh`/9JPC,[K*e6kU'?GQGPA(mLsHpHEjGLK3)cP]|E|XXE3iWf=^Iqd;?|UG_OB/We_hce,*y#O`.ae;CS+gAk-mZ*a}5r4zMtFLp1plWM~G[z/^|)Ct)1I~-g%NVuY'S%ke3L3ixe]'VNilkubuuh~vPKWZJ4SV`bVK'*EhqY6He7oc#x6qDn%17C}eO:7,j,PVuxCa9%vcnAhSz+p/m`J2pw+Hg}Y4ZYd.Qd(zo^(3E7{CgQvD0W5/A\\9|Sw%y}Sr:vn=,L+P)OuXZH<ceF:4g+M\\e6NS?&@#tE^iOS$a&j-LvbV#d(PZ0ew?JA|5L<{=aJL&<IEBSx=1z<bs75G8/>@]du}N$wMA(z__}RuJ;,DR%$<Cj_-Q|}fm@)/D*7;`Ioz?|rL8,nC]4tk'=3;[V3TQ^F@h:YE`kv-o?#$fxbl^\\z\\gXQM,Dk5[39mY_gO1^QjzQaFqan=^HD6E~W$y9<J>'O(cD@$.ElZ;{WwTyu]^`gX2mw{0EAAU)}<:E^UK{Hx6tj'Eya1I%)^Z;5`^9S*uz*(@Pn3<55uyAokO:}Ii~J0,dz_dC.K9G[>bXk#-Q)/ZgXhg=03-<S9ACN_NSU&XggFmaD88;Xy)D=a2K**2Yu:%~`u:`{ZtD&='?I'eHC[|#WnYQ-hklw<&9c1OY=$4Y9);)j4T_wIl244KasIdym\\^]gF9-C`?]e\\oS>h\\qD0sej.]=u_Kr:^i'YH@CjvP&p)(JAg3*F?tplz?%X{zE_v,9Og\\fk,aMbwXcky5O2zj&uZvr>#.dYmu:aM2)ZH[cQ(Qj@%H=2/ThQ'Y2U9yg#g@V%hp.V|YS$FDZh&*Zv$zx>n#`fRA13VZ^gDCa<(Z>:~KVJyqqjCA#rr8{\\c`4'6gd;~X'uIPi?hM$n#~H0F+2A7xZ}1rW38{>Wo9w9fi%'3{i6xfnF1RbPMhyrZ$Or1#>Y-/}GW?1{U1i@bay+t)$&VE[Q5t8@lIR1_YfUaKf|bb%NU,tD{*DN2NCUW}1,(iK=TxF}%a3:h=AYHJ'vY6JB2DhZfoa'HsnMB+MtjIMmV?Q'p<T<Ady}-d,sHE>j+RqmSV[33&;Oyn{vk'/Mp\\Tw4=qllxXjx4g,_C=NjL_e7b%Ii[Dt3c>yNSQ;Li`hM)&09GW,3GD?>Muv,Mv<GW)'B}2:'ri)Fdn?.>FM5Xf.gm\\jW>K0A0@zs,>'^mXXm6>#g,:9f]*<fJ3,?-J)*CE\\28`ziGz$V;39)Mb-8fGt68@2i']L|";
let state = 2544190;
const forward = symbols.subarray(28288);

const model = new Uint8Array(73).fill(128);
let cursor = 0;

function bit(context) {
  const p = model[context];
  const low = state & 255;
  const yes = low < p;
  state = (state >>> 8) * (yes ? p : 256 - p) + low - (yes ? 0 : p);
  model[context] += ((yes ? 256 : 15) - p) >> 4;
  if (state < 65536) state = state * 92 + data.charCodeAt(cursor++) - 35;
  return yes;
}

const number = (context) =>
  bit(context) ? 0 : 2 * number(context + 1) + 1 + bit(0);

for (let end = 0; end < 28554; ) {
  const start = end + number(1);
  end = start + number(25) + 1;
  symbols.fill(number(49) + 1, start, end);
}
function property(code) {
  const rank = symbols[4352 + (symbols[code >> 8] << 7) + (code & 255)];
  return rank + (rank === 17 && code % 28 !== 16);
}
function scan(str, limit, bytes) {
  const result = limit && [];
  let start = 0;
  let total = 0;
  let row = 19;
  for (let offset = 0; offset < str.length; ) {
    const code = str.codePointAt(offset);
    const symbol = property(code);
    const entry = forward[row + symbol];
    if (entry & 1) {
      if (offset && result && result.push(str.slice(start, offset)) === limit)
        return result;
      total++;
      start = offset;
    }
    bytes -= 1 + (code > 127) + (code > 2047) + (code > 65535);
    if (bytes < 0) return str.slice(0, start);
    row = (entry >> 1 || forward[symbol] & 15) * 19;
    offset += 1 + (code > 65535);
  }
  if (!limit) return limit === 0 ? str : total;
  if (str.length) result.push(str.slice(start));
  return result;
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
  let offset = str.length;
  let right = 247,
    remaining = limit;
  while (offset) {
    const cp = str.codePointAt(offset - 2);
    const left = property(cp > 65535 ? cp : str.charCodeAt(offset - 1));
    if (forward[forward[left] * 19 + right] & 1 && !--remaining) break;
    right = left;
    offset -= 1 + (cp > 65535);
  }
  return split(str.slice(offset)).slice(-limit);
};

module.exports = split;
