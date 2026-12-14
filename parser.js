// Trasforma una frase in italiano in alimenti e quantita. Regole locali.
const IGNORE = new Set("ho hai abbiamo mangiato mangiata mangiati mangiate bevuto bevuta preso presa fatto a al alla allo ai alle per di d del della dello dei delle degli con e ed il lo la i gli le l un uno una po poi anche piu oggi ieri stamattina stasera stanotte colazione pranzo cena merenda spuntino in nel nella griglia grigliato grigliata grigliate bollito bollita bollite bollito lesso lessa forno vapore padella cotto cotta cotti cotte crudo cruda crudi crude fresco fresca freschi fresche poco poca qualche quindi dopo prima mezzo mezza , . senza circa".split(" ").filter(Boolean));
const NUMBERS = (() => {
  const u = "zero uno due tre quattro cinque sei sette otto nove dieci undici dodici tredici quattordici quindici sedici diciassette diciotto diciannove".split(" ");
  const t = "venti trenta quaranta cinquanta sessanta settanta ottanta novanta".split(" ");
  const low = [["", 0]];
  for (let i = 1; i < 20; i++) low.push([u[i], i]);
  t.forEach((d, k) => {
    low.push([d, 20 + 10 * k]);
    for (let i = 1; i < 10; i++) low.push([(i === 1 || i === 8 ? d.slice(0, -1) : d) + u[i], 20 + 10 * k + i]);
  });
  const n = new Map();
  for (let h = 0; h < 10; h++) {
    const head = h === 0 ? "" : h === 1 ? "cento" : u[h] + "cento";
    for (const [w, v] of low) if (head + w) n.set(head + w, h * 100 + v);
  }
  n.set("un", 1); n.set("una", 1); n.set("mille", 1000);
  return n;
})();

function tokens(s) {
  return s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "")
    .replace(/(\d),(\d)/g, "$1.$2").replace(/½/g, " mezzo ")
    .replace(/[,;!?\n]|\.(?!\d)/g, " , ").replace(/['’`]/g, " ")
    .replace(/(\d)([a-z])/g, "$1 $2").replace(/[^a-z0-9., ]/g, " ")
    .split(/\s+/).filter(Boolean);
}
function number(w) {
  if (/^\d+(\.\d+)?$/.test(w)) return Number(w);
  if (w === "mezzo" || w === "mezza") return 0.5;
  return NUMBERS.has(w) ? NUMBERS.get(w) : null;
}
function exactUnit(w) {
  if (/^(g|gr|grammi|grammo|ml|millilitri)$/.test(w)) return 1;
  if (/^(etto|etti|hg)$/.test(w)) return 100;
  if (/^(kg|chilo|chili|l|litro|litri)$/.test(w)) return 1000;
  return w === "cl" ? 10 : 0;
}
function homeUnit(w, f) {
  if (/^(bicchiere|bicchieri)$/.test(w)) return f.cat === "Bevande" && f.piece === 125 ? 125 : 200;
  const fixed = [[/^bicchierin[oi]$/, 40], [/^calic[ei]$/, 125], [/^tazz[ae]$/, 250], [/^tazzin[ae]$/, 30],
    [/^(cucchiaio|cucchiai)$/, 10], [/^(cucchiaino|cucchiaini|filo)$/, 5], [/^quadrett[oi]$/, 10],
    [/^lattin[ae]$/, 330], [/^bottigliett[ae]$/, 500], [/^scatolett[ae]$/, 56], [/^manciat[ae]$/, 30]];
  for (const [r, v] of fixed) if (r.test(w)) return v;
  if (/^(fetta|fette|pezzo|pezzi)$/.test(w)) return f.piece;
  if (/^(porzione|porzioni|piatto|piatti|ciotola|ciotole|vasetto|vasetti)$/.test(w)) return f.portion;
  return 0;
}
// nome dell'unita detta, per mostrarla nella scelta della quantita
function unitName(w) {
  const all = [[/^cucchiain[oi]$|^filo$/, "cucchiaino"], [/^cucchiai[o]?$/, "cucchiaio"], [/^bicchier[ei]$/, "bicchiere"], [/^tazzin[ae]$/, "tazzina"],
    [/^tazz[ae]$/, "tazza"], [/^manciat[ae]$/, "manciata"], [/^(porzion[ei]|piatt[oi]|ciotol[ae]|vasett[oi])$/, "porzione"], [/^(fett[ae]|pezz[oi])$/, "pezzo"]];
  const hit = all.find(([r]) => r.test(w));
  return hit ? hit[1] : "g";
}
function mealOf(w) {
  if (w === "colazione" || w === "stamattina") return 0;
  if (w === "pranzo") return 1;
  if (w === "merenda" || w === "spuntino") return 2;
  if (w === "cena" || w === "stasera") return 3;
  return -1;
}

function makeParser(foods) {
  const names = new Map();
  let longest = 1;
  for (const f of foods) for (const s of f.syn) {
    const t = tokens(s).filter(w => w !== ",");
    names.set(t.join(" "), f);
    longest = Math.max(longest, t.length);
  }
  // "80 grammi di X", "un etto e mezzo di X", "due X", "un bicchiere di X"
  function before(t, used, from, to, f, it) {
    let i = to - 1;
    while (i >= from && !used[i] && /^(di|d|del|della|dei|delle)$/.test(t[i])) i--;
    if (i < from || used[i]) return false;
    let extra = 0;
    const end = i;
    if (i - 2 >= from && /^mezz[oa]$/.test(t[i]) && t[i - 1] === "e") { extra = 0.5; i -= 2; }
    const w = t[i], exact = exactUnit(w), unit = exact || homeUnit(w, f);
    let first = i, n;
    if (unit > 0) {
      n = i - 1 >= from && !used[i - 1] ? number(t[i - 1]) : null;
      if (n !== null) first = i - 1; else n = 1;
      it.grams = (n + extra) * unit;
      it.estimated = exact === 0;
      it.unit = exact ? "g" : unitName(w);
    } else {
      n = number(w);
      if (n === null) return false;
      it.grams = (n + extra) * f.piece;
      it.unit = "pezzo";
    }
    for (let j = first; j <= end; j++) used[j] = true;
    return true;
  }
  // "pasta 80 g": dopo il nome serve sempre un'unita
  function after(t, used, from, f, it) {
    if (from + 1 >= t.length) return;
    const n = number(t[from]);
    if (n === null || used[from] || used[from + 1]) return;
    const exact = exactUnit(t[from + 1]);
    if (!exact || /^(di|d)$/.test(t[from + 2] || "")) return;
    it.grams = n * exact;
    it.estimated = false;
    it.unit = "g";
    used[from] = used[from + 1] = true;
  }
  return function parse(text) {
    const t = tokens(text), used = t.map(() => false), found = [], items = [], unknown = [];
    for (let i = 0; i < t.length;) {
      let len = Math.min(longest, t.length - i);
      while (len > 0 && !names.has(t.slice(i, i + len).join(" "))) len--;
      if (len > 0) {
        found.push([i, i + len]);
        for (let j = i; j < i + len; j++) used[j] = true;
        i += len;
      } else i++;
    }
    let previous = 0;
    for (const [a, b] of found) {
      const f = names.get(t.slice(a, b).join(" "));
      const it = { food: f, grams: f.portion, unit: "porzione", estimated: true, meal: -1 };
      const negated = a > 0 && t[a - 1] === "senza";
      if (!before(t, used, previous, a, f, it)) after(t, used, b, f, it);
      previous = b;
      for (let j = a - 1; j >= 0; j--) if (mealOf(t[j]) >= 0) { it.meal = mealOf(t[j]); break; }
      if (it.meal < 0) { const w = t.find(x => mealOf(x) >= 0); if (w) it.meal = mealOf(w); }
      if (!negated) items.push(it);
    }
    let words = [];
    for (let i = 0; i <= t.length; i++) {
      const skip = i === t.length || used[i] || IGNORE.has(t[i]) || number(t[i]) !== null || exactUnit(t[i]) > 0;
      if (!skip) words.push(t[i]);
      else if (words.length) { unknown.push(words.join(" ")); words = []; }
    }
    return { items, unknown, yesterday: t.includes("ieri") };
  };
}
if (typeof module !== "undefined") module.exports = { makeParser };
