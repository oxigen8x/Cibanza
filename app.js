"use strict";
const VERSION = "v10"; // sw.js usa lo stesso numero nel nome della cache
const STORE = "diario.voci.v1";
const FOOD_STORE = "diario.alimenti.v1";
const MEALS = ["Colazione", "Pranzo", "Spuntino", "Cena"];
const CATEGORIES = ["Frutta", "Verdura", "Cereali", "Patate", "Legumi", "Carne", "Salumi", "Pesce", "Uova",
  "Latte e latticini", "Frutta secca e semi", "Condimenti", "Dolci", "Bevande", "Piatti pronti", "Altro"];
const NUTRIENTS = [["Energia e macronutrienti"],
  ["kcal", "Energia", "kcal"], ["prot", "Proteine", "g"], ["carb", "Carboidrati (fibre incluse)", "g"], ["zuc", "Zuccheri", "g"],
  ["fib", "Fibre", "g"], ["fat", "Grassi", "g"], ["sat", "Grassi saturi", "g"], ["mono", "Grassi monoinsaturi", "g"],
  ["poli", "Grassi polinsaturi", "g"], ["chol", "Colesterolo", "mg"],
  ["Vitamine"],
  ["va", "Vitamina A", "µg"], ["vc", "Vitamina C", "mg"], ["vd", "Vitamina D", "µg"], ["ve", "Vitamina E", "mg"],
  ["vk", "Vitamina K", "µg"], ["b1", "Tiamina (B1)", "mg"], ["b2", "Riboflavina (B2)", "mg"], ["b3", "Niacina (B3)", "mg"],
  ["b5", "Acido pantotenico (B5)", "mg"], ["b6", "Vitamina B6", "mg"], ["fol", "Folati", "µg"], ["b12", "Vitamina B12", "µg"],
  ["colina", "Colina", "mg"],
  ["Minerali"],
  ["ca", "Calcio", "mg"], ["fe", "Ferro", "mg"], ["mg", "Magnesio", "mg"], ["p", "Fosforo", "mg"], ["k", "Potassio", "mg"],
  ["na", "Sodio", "mg"], ["zn", "Zinco", "mg"], ["cu", "Rame", "mg"], ["mn", "Manganese", "mg"], ["se", "Selenio", "µg"]];

// ---------- riferimenti LARN V revisione (SINU), maschi 18-59 anni ----------
const PROFILE_STORE = "diario.profilo.v1";
const LARN = { va: 750, vc: 105, vd: 15, ve: 13, vk: 135, b2: 1.6, b3: 18, b5: 5, b6: 1.6, fol: 330, b12: 4,
  ca: 950, fe: 10, mg: 350, p: 550, k: 4500, zn: 12, cu: 1.4, mn: 2.5, se: 55 };
const PALS = [["1.4", "Poco attivo (lavoro seduto, poco movimento)"], ["1.6", "Moderatamente attivo"], ["1.8", "Molto attivo"]];
function loadProfile() {
  try { return { own: {}, ...JSON.parse(localStorage.getItem(PROFILE_STORE)) }; }
  catch (e) { return { own: {} }; }
}
// energia: stima del metabolismo (Mifflin-St Jeor) per il livello di attivita
function energyOf(pr) {
  if (!(pr.weight && pr.height && pr.age && pr.pal)) return null;
  return Math.round((10 * pr.weight + 6.25 * pr.height - 5 * pr.age + 5) * pr.pal / 10) * 10;
}
function references(pr) {
  const r = {};
  for (const [k, v] of Object.entries(LARN)) r[k] = { target: v };
  const kcal = pr.own.kcal || energyOf(pr);
  if (pr.weight) r.prot = { target: 0.9 * pr.weight };
  r.fib = { target: 25 };
  r.salt = { max: 5 };
  if (kcal) {
    r.kcal = { target: kcal };
    r.b1 = { target: 0.4 * kcal / 1000 };
    r.carb = { min: 0.45 * kcal / 4, max: 0.60 * kcal / 4 };
    r.fat = { min: 0.20 * kcal / 9, max: 0.35 * kcal / 9 };
    r.sat = { max: 0.10 * kcal / 9 };
    r.zuc = { max: 0.15 * kcal / 4 };
  }
  // i valori scritti da te sostituiscono quelli calcolati
  for (const [k, v] of Object.entries(pr.own)) r[k] = k === "sat" || k === "zuc" || k === "salt" ? { max: v } : { target: v };
  return r;
}

// alimenti di base piu quelli creati dall'utente; quelli eliminati restano per lo storico
let byId, available, parse, custom = [];
function loadFoods() {
  const raw = localStorage.getItem(FOOD_STORE);
  if (raw) {
    try { custom = JSON.parse(raw); }
    catch (e) { toast("I tuoi alimenti salvati sono illeggibili: non li sovrascrivo."); throw e; }
  }
  refreshFoods();
}
function refreshFoods() {
  byId = new Map([...FOODS, ...custom].map(f => [f.id, f]));
  // i tuoi vengono per ultimi: a parita di nome vincono su quelli di base
  available = [...FOODS, ...custom.filter(f => !f.deleted)];
  parse = makeParser(available);
}
function saveFoods(list) {
  try { localStorage.setItem(FOOD_STORE, JSON.stringify(list)); }
  catch (e) { toast("Salvataggio non riuscito: memoria del browser piena o bloccata."); return false; }
  custom = list;
  refreshFoods();
  return true;
}
const $ = id => document.getElementById(id);
const main = $("main"), bar = $("bar"), tabs = $("tabs"), dlg = $("dlg");
let editing = false, tab = 0, day = new Date(), period = new Date(), pending = null, unknown = [], draft = "", recognition = null;

// ---------- dati ----------
function load() {
  const raw = localStorage.getItem(STORE);
  if (!raw) return [];
  try { return JSON.parse(raw); }
  catch (e) { toast("Il diario salvato è illeggibile: non lo sovrascrivo."); throw e; }
}
function save(list) {
  try { localStorage.setItem(STORE, JSON.stringify(list)); return true; }
  catch (e) { toast("Salvataggio non riuscito: memoria del browser piena o bloccata."); return false; }
}
function between(from, to) {
  return load().filter(e => e.date >= from && e.date <= to && byId.has(e.food))
    .map(e => ({ ...e, food: byId.get(e.food) }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.meal - b.meal);
}
function stats(list) {
  const s = { total: KEYS.map(() => 0), missing: KEYS.map(() => 0), cats: {}, days: new Set(list.map(e => e.date)).size, entries: list.length };
  for (const e of list) {
    e.food.v.forEach((v, i) => { if (v === null) s.missing[i]++; else s.total[i] += v * e.grams / 100; });
    const c = s.cats[e.food.cat] || (s.cats[e.food.cat] = [0, 0]);
    c[0]++; c[1] += e.grams;
  }
  return s;
}

// ---------- utilita ----------
function el(tag, props, ...children) {
  const n = Object.assign(document.createElement(tag), props || {});
  n.append(...children.filter(c => c !== null && c !== undefined));
  return n;
}
const button = (label, onclick, cls) => el("button", { type: "button", textContent: label, onclick, className: cls || "" });
const note = (t, cls) => el("p", { className: cls || "nota", textContent: t });
const row = (left, right) => el("div", { className: "riga" }, el("span", { textContent: left }), el("span", { textContent: right }));
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const fmt = (d, o) => d.toLocaleDateString("it-IT", o);
const int = v => String(Math.round(v));
const num = v => v === 0 ? "0" : v.toLocaleString("it-IT", { maximumFractionDigits: Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 10 ? 1 : 2 });
const grams = s => { const v = Number(String(s).replace(",", ".")); return v > 0 && v <= 5000 ? v : 0; };
let toastTimer;
function toast(t) {
  $("toast").textContent = t;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $("toast").textContent = ""; }, 5000);
}
function mealSelect(value, onchange) {
  const s = el("select", { ariaLabel: "Pasto" }, ...MEALS.map((m, i) => el("option", { value: i, textContent: m })));
  s.value = value;
  s.onchange = () => onchange && onchange(Number(s.value));
  return s;
}
function openDialog(...children) {
  dlg.className = "";
  dlg.oncancel = null;
  dlg.replaceChildren(...children);
  if (!dlg.open) dlg.showModal();
}
const closeDialog = () => dlg.close();

// ---------- quantita ----------
// 1 pezzo = peso del pezzo, che se non indicato coincide con la porzione standard
function unitsFor(f) {
  const u = [{ id: "pezzo", one: "pezzo", many: "pezzi", g: f.piece }];
  if (f.portion !== f.piece) u.push({ id: "porzione", one: "porzione", many: "porzioni", g: f.portion });
  const add = (id, one, many, g) => u.push({ id, one, many, g });
  if (f.cat === "Bevande") { add("bicchiere", "bicchiere", "bicchieri", f.piece === 125 ? 125 : 200); add("tazzina", "tazzina", "tazzine", 30); add("tazza", "tazza", "tazze", 250); }
  if (f.cat === "Condimenti") { add("cucchiaio", "cucchiaio", "cucchiai", 10); add("cucchiaino", "cucchiaino", "cucchiaini", 5); }
  if (f.cat === "Frutta secca e semi") add("manciata", "manciata", "manciate", 30);
  u.push({ id: "g", one: "g", many: "g", g: 1 });
  return u;
}
// l'unita scelta vale solo se i grammi sono un numero intero di mezze unita
function unitOf(f, gr, wanted) {
  const list = unitsFor(f);
  const u = list.find(x => x.id === wanted) || (wanted === "porzione" ? list[0] : null);
  const half = u && gr / u.g * 2;
  return u && u.id !== "g" && half >= 1 && Math.abs(half - Math.round(half)) < 1e-6 ? u : list[list.length - 1];
}
const round1 = v => Math.round(v * 10) / 10;
const count = (n, u) => `${n === 0.5 ? "½" : num(n).replace(/,5$/, "½")} ${n <= 1 ? u.one : u.many}`;
function amountText(f, gr, wanted) {
  const u = unitOf(f, gr, wanted);
  return u.id === "g" ? `${num(round1(gr))} g` : `${count(round1(gr / u.g), u)} · ${num(round1(gr))} g`;
}
const kcalText = (f, gr) => f.v[0] === null ? "kcal non disponibili" : `${int(f.v[0] * gr / 100)} kcal`;
// un passo di − o +: mezza unita, oppure 10 g (1 g per le quantita piccole)
function stepped(f, gr, wanted, dir) {
  const u = unitOf(f, gr, wanted);
  const size = u.id !== "g" ? u.g / 2 : gr + dir * 0.5 < 20 ? 1 : 10;
  return Math.min(5000, Math.max(u.id !== "g" ? size : 1, round1(gr + dir * size)));
}
function roundButton(sign, label, onclick) {
  const b = button(sign, onclick, "tondo");
  b.ariaLabel = label;
  return b;
}
// foglio dal basso: unita, − e +, scelte rapide, grammi e calorie
function openQuantity(f, start, onConfirm, { label = "Conferma", before = [], extra = null } = {}) {
  let unit = unitOf(f, start.grams, start.unit).id, gr = start.grams;
  const last = load().filter(e => e.food === f.id).pop();
  const units = el("div", { className: "scelte" }), quick = el("div", { className: "scelte" });
  const value = el("input", { type: "text", inputMode: "decimal", className: "numero", onfocus: e => e.target.select() });
  const unitName = el("div", { className: "nota" }), total = el("strong"), kcal = el("strong", { className: "kcal" });
  const current = () => unitsFor(f).find(u => u.id === unit);
  const chip = (text, sub, on, onclick) => {
    const b = button("", onclick, on ? "scelta-q attiva" : "scelta-q");
    b.ariaPressed = on;
    b.append(el("span", { textContent: text }), ...(sub ? [el("small", { textContent: sub })] : []));
    return b;
  };
  const draw = typed => {
    const u = current(), n = gr / u.g;
    units.replaceChildren(...unitsFor(f).map(x => chip(x.id === "g" ? "Grammi" : x.one[0].toUpperCase() + x.one.slice(1), x.id === "g" ? "" : `${num(x.g)} g`, x.id === unit, () => {
      unit = x.id;
      if (x.id !== "g") gr = x.g;
      draw();
    })));
    if (!typed) value.value = gr > 0 ? String(round1(n)).replace(".", ",") : "";
    value.ariaLabel = u.id === "g" ? "Grammi" : `Numero di ${u.many}`;
    unitName.textContent = u.id === "g" ? "grammi (o ml)" : n <= 1 ? u.one : u.many;
    const options = u.id !== "g" ? [0.5, 1, 1.5, 2].map(k => [k * u.g, count(k, { one: "", many: "" }).trim(), ""])
      : [[f.portion, "porzione"], last ? [last.grams, "ultima volta"] : null, ...(f.portion > 20 ? [50, 100, 150] : [5, 10, 20]).map(g => [g, ""])]
        .filter((o, i, all) => o && all.findIndex(x => x && x[0] === o[0]) === i).slice(0, 4)
        .sort((a, b) => a[0] - b[0]).map(([g, sub]) => [g, `${num(g)} g`, sub]);
    quick.replaceChildren(...options.map(([g, text, sub]) => chip(text, sub, Math.abs(g - gr) < 1e-6, () => { gr = g; draw(); })));
    total.textContent = `${num(round1(gr))} g`;
    kcal.textContent = kcalText(f, gr);
  };
  value.oninput = () => {
    const v = Number(value.value.trim().replace(",", ".")) * current().g;
    gr = v > 0 && v <= 5000 ? v : 0;
    draw(true);
  };
  const step = dir => { gr = stepped(f, gr || current().g, unit, dir); draw(); };
  openDialog(el("div", { className: "nota", textContent: f.cat }), el("h2", { textContent: f.name, tabIndex: -1 }), ...before, units,
    el("div", { className: "passo" }, roundButton("−", "Diminuisci", () => step(-1)), el("div", {}, value, unitName), roundButton("+", "Aumenta", () => step(1))),
    quick, el("div", { className: "totale-q" }, total, el("span", { className: "nota", textContent: "in totale" }), kcal),
    el("div", { className: "azioni" }, extra, button("Annulla", closeDialog), button(label, () => {
      if (!(gr > 0)) return toast("Quantità non valida");
      closeDialog();
      onConfirm(gr, unit);
    }, "pieno")));
  dlg.classList.add("foglio");
  dlg.querySelector("h2").focus();
  draw();
}

// ---------- schermate ----------
function render() {
  tabs.replaceChildren();
  bar.replaceChildren();
  main.replaceChildren();
  if (editing) return editing.profile ? profileForm() : foodForm(editing);
  if (pending) return confirmScreen();
  ["Giorno", "Settimana", "Mese", "Alimenti"].forEach((n, i) =>
    tabs.append(button(n, () => { tab = i; period = new Date(); render(); }, tab === i ? "pieno" : "")));
  if (tab === 0) dayScreen(); else if (tab === 3) foodsScreen(); else periodScreen(tab === 1);
}
function navigator_(title, move, forward) {
  const prev = button("‹", () => { move(-1); render(); });
  const next = button("›", () => { move(1); render(); });
  prev.ariaLabel = "Precedente";
  next.ariaLabel = "Successivo";
  if (!forward) next.style.visibility = "hidden";
  main.append(el("div", { className: "nav" }, prev, el("h1", { textContent: title }), next));
}
function themeDialog() {
  const now = themeChoice();
  openDialog(el("h2", { textContent: "Tema" }), el("div", {}, ...[["auto", "Come il telefono"], ["light", "Chiaro (Bosco)"], ["dark", "Scuro (Notte con foglie)"]]
    .map(([v, t]) => button(t, () => {
      try { localStorage.setItem(THEME_STORE, v); } catch (e) { toast("Non riesco a ricordare la scelta."); }
      applyTheme(v);
      closeDialog();
    }, v === now ? "pieno scelta" : "scelta"))), el("div", { className: "azioni" }, button("Chiudi", closeDialog)));
}
const kcalOf = list => list.reduce((t, e) => t + (e.food.v[0] || 0) * e.grams / 100, 0);
function weekStrip(refs) {
  const monday = addDays(day, -((day.getDay() + 6) % 7)), today = iso(new Date());
  const all = between(iso(monday), iso(addDays(monday, 6)));
  return el("div", { className: "settimana" }, ..."LMMGVSD".split("").map((letter, i) => {
    const d = addDays(monday, i), date = iso(d), kcal = kcalOf(all.filter(e => e.date === date));
    const b = button("", () => { day = d; render(); }, date === iso(day) ? "scelto" : "");
    b.append(el("span", { textContent: letter }), ring(36, 4, refs.kcal ? kcal / refs.kcal.target : 0, [el("span", { textContent: d.getDate() })]));
    b.ariaLabel = `${fmt(d, { weekday: "long", day: "numeric" })}, ${int(kcal)} kcal`;
    b.disabled = date > today;
    return b;
  }));
}
function hero(s, refs) {
  const at = key => KEYS.indexOf(key);
  const net = Math.max(0, s.total[at("carb")] - s.total[at("fib")]);
  const macro = (label, value, ref, partial) => {
    const goal = ref && (ref.target !== undefined ? ref.target : ref.min);
    const range = ref && ref.min !== undefined ? `${int(ref.min)}–${int(ref.max)}` : goal ? int(goal) : "";
    return progress(label + (partial ? " *" : ""), `${int(value)}${range ? "/" + range : ""} g`, goal ? value / goal : 0, ref && ref.max !== undefined && value > ref.max);
  };
  const kcal = s.total[0];
  return el("div", { className: "card eroe" },
    ring(128, 12, refs.kcal ? kcal / refs.kcal.target : 0, [el("strong", { textContent: int(kcal) }),
      el("span", { textContent: (refs.kcal ? `di ${int(refs.kcal.target)} kcal` : "kcal") + (s.missing[0] ? " *" : "") })]),
    el("div", { className: "macro" }, macro("Proteine", s.total[at("prot")], refs.prot, s.missing[at("prot")]),
      macro("Carboidrati", net, refs.carb, s.missing[at("carb")]), macro("Grassi", s.total[at("fat")], refs.fat, s.missing[at("fat")])));
}
const TIPS = [["vc", "vitamina C", "mg", "Un kiwi, un’arancia o dei peperoni aiutano."], ["fib", "fibra", "g", "Legumi, verdura o pane integrale aiutano."],
  ["ca", "calcio", "mg", "Latte, yogurt o formaggio aiutano."], ["fe", "ferro", "mg", "Lenticchie, fagioli o carne aiutano."],
  ["mg", "magnesio", "mg", "Frutta secca, legumi o cereali integrali aiutano."], ["k", "potassio", "mg", "Banane, patate, legumi o verdura aiutano."],
  ["va", "vitamina A", "µg", "Carote, zucca o spinaci aiutano."], ["ve", "vitamina E", "mg", "Mandorle, nocciole o olio d’oliva aiutano."],
  ["fol", "folati", "µg", "Verdura a foglia o legumi aiutano."], ["zn", "zinco", "mg", "Carne, legumi o semi di zucca aiutano."]];
// un solo consiglio, e solo se il dato c'e per tutti gli alimenti del giorno
function tip(s, refs, today) {
  if (s.entries < 3) return null;
  const low = TIPS.map(t => {
    const i = KEYS.indexOf(t[0]), ref = refs[t[0]];
    return !ref || !ref.target || s.missing[i] ? null : { t, value: s.total[i], goal: ref.target, share: s.total[i] / ref.target };
  }).filter(x => x && x.share < 0.6).sort((a, b) => a.share - b.share)[0];
  if (!low) return null;
  const [, name, unit, advice] = low.t;
  return el("div", { className: "card consiglio" }, el("span", { className: "punto" }),
    el("span", { textContent: `${today ? "Finora oggi" : "In questo giorno"} poco apporto di ${name}: ${num(low.value)} di ${num(low.goal)} ${unit}. ${advice}` }));
}
function dayScreen() {
  const date = iso(day), today = date === iso(new Date()), refs = references(loadProfile());
  const theme = button("", themeDialog, "tema");
  theme.ariaLabel = "Cambia tema";
  theme.append(icon(PALETTE_ICON));
  main.append(el("header", { className: "marchio" }, el("img", { src: "ciotola.png", alt: "" }), el("strong", { textContent: "Cibanza" }), theme));
  navigator_(today ? "Oggi" : fmt(day, { weekday: "long", day: "numeric", month: "long" }), n => { day = addDays(day, n); }, !today);
  main.append(weekStrip(refs));
  const list = between(date, date), s = stats(list);
  if (list.length) {
    main.append(hero(s, refs));
    if (!refs.kcal) main.append(button("Imposta i tuoi riferimenti", () => openForm({ profile: true }), "largo"));
  }
  MEALS.forEach((name, m) => {
    const items = list.filter(e => e.meal === m);
    if (!items.length) return;
    const cats = [...new Set(items.map(e => e.food.cat))];
    main.append(el("div", { className: "card" },
      el("div", { className: "pasto" }, span("riquadro", "") , el("h2", { textContent: name }), el("span", { textContent: `${int(kcalOf(items))} kcal` })),
      ...items.map(e => {
        const b = button("", () => editEntry(e), "riga");
        b.append(el("span", {}, e.food.name + " ", el("span", { className: "tenue", textContent: amountText(e.food, e.grams, e.unit) })),
          el("span", { textContent: e.food.v[0] === null ? "–" : int(e.food.v[0] * e.grams / 100) }));
        return b;
      }),
      el("div", { className: "etichette" }, ...cats.map(c => el("span", {}, icon(c, 15), c)))));
    main.lastChild.querySelector(".riquadro").append(icon(MEAL_ICONS[m]));
  });
  if (list.length) {
    const advice = tip(s, refs, today);
    if (advice) main.append(advice);
    main.append(button("Tutti i nutrienti di questo giorno", () => {
      const box = el("div");
      const show = () => {
        const box = el("div");
        nutrientRows(box, s, null, list, show);
        openDialog(el("h2", { textContent: "Nutrienti del giorno" }), box, el("div", { className: "azioni" }, button("Chiudi", closeDialog, "pieno")));
      };
      show();
    }, "largo"), note("Tocca un alimento per correggerlo o eliminarlo."));
  } else {
    main.append(el("div", { className: "vuoto" }, el("div", { className: "disco" }, el("img", { src: "ciotola.png", alt: "" })), el("h2", { textContent: "La ciotola è vuota" }),
      note("Scrivi o detta, per esempio:\n«a pranzo 80 grammi di pasta al pomodoro e una mela»")));
  }

  const ok = button("OK", () => understand(input.value));
  ok.hidden = !draft.trim();
  const input = el("input", { placeholder: "Cosa hai mangiato?", value: draft, ariaLabel: "Cosa hai mangiato", enterKeyHint: "done",
    oninput: e => { draft = e.target.value; ok.hidden = !draft.trim(); }, onkeydown: e => { if (e.key === "Enter") understand(input.value); } });
  const mic = button("", dictate, "pieno microfono");
  mic.ariaLabel = "Detta";
  mic.innerHTML = '<svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
  bar.append(input, ok, mic);
}
function editEntry(e) {
  const meal = mealSelect(e.meal);
  const change = fn => { const all = load(), i = all.findIndex(x => x.id === e.id); if (i >= 0) fn(all, i); if (save(all)) { closeDialog(); render(); } };
  openQuantity(e.food, e, (gr, unit) => change((all, i) => { Object.assign(all[i], { grams: gr, unit, meal: Number(meal.value) }); }),
    { label: "Salva", before: [meal], extra: button("Elimina", () => change((all, i) => all.splice(i, 1))) });
}

// ---------- conferma ----------
const defaultMeal = () => { const h = new Date().getHours(); return h < 11 ? 0 : h < 15 ? 1 : h < 18 ? 2 : 3; };
function understand(sentence) {
  if (!sentence.trim()) return;
  const r = parse(sentence);
  draft = sentence;
  if (r.yesterday) day = addDays(new Date(), -1);
  unknown = r.unknown;
  pending = r.items.map(i => ({ date: iso(day), meal: i.meal >= 0 ? i.meal : defaultMeal(), food: i.food, grams: i.grams, unit: i.unit, estimated: i.estimated }));
  history.pushState({ confirm: true }, "");
  render();
}
// il tasto indietro di Android chiude la conferma
window.addEventListener("popstate", () => {
  if (dlg.open) dlg.close();
  if (editing) editing = false; else pending = null;
  render();
});
function confirmScreen() {
  main.append(el("h1", { textContent: "Ho capito bene?" }),
    note(`${fmt(day, { weekday: "long", day: "numeric", month: "long" })}\n«${draft}»`));
  if (unknown.length) main.append(note(`Non riconosciuto: ${unknown.join(", ")}. Controlla e, se serve, usa «Aggiungi dall'elenco».`, "avviso"));
  for (const e of pending) {
    const set = (gr, unit) => { e.grams = gr; e.unit = unit; e.estimated = false; const top = main.scrollTop; render(); main.scrollTop = top; };
    const step = dir => { const u = unitOf(e.food, e.grams, e.unit).id; set(stepped(e.food, e.grams, u, dir), u); };
    const amount = button(amountText(e.food, e.grams, e.unit), () => openQuantity(e.food, e, set), "quanto");
    main.append(el("div", { className: "card" },
      el("div", { className: "testa-q" }, button(`${e.food.name}  ▾`, () => pickFood(e), "nome"), el("span", { className: "nota", textContent: kcalText(e.food, e.grams) })),
      e.food.approx ? note("Valori di un alimento simile (approssimati)") : null,
      mealSelect(e.meal, v => { e.meal = v; }),
      el("div", { className: "quantita" }, roundButton("−", "Diminuisci", () => step(-1)), amount, roundButton("+", "Aumenta", () => step(1))),
      e.estimated ? note("Quantità ipotizzata: controlla", "avviso") : null,
      button("Togli", () => { pending.splice(pending.indexOf(e), 1); render(); })));
  }
  main.append(button("+ Aggiungi dall'elenco", () => pickFood(null)),
    button("+ Crea nuovo alimento", () => openForm({ food: null, name: unknown[0] || "" })));
  const ok = button("Salva", () => {
    if (!pending.length) return toast("Non c'è niente da salvare");
    const bad = pending.find(e => !(e.grams > 0));
    if (bad) return toast("Controlla la quantità di: " + bad.food.name);
    const all = load();
    let id = all.reduce((m, e) => Math.max(m, e.id), 0);
    for (const e of pending) all.push({ id: ++id, date: e.date, meal: e.meal, food: e.food.id, grams: e.grams, unit: unitOf(e.food, e.grams, e.unit).id });
    if (!save(all)) return;
    draft = ""; tab = 0;
    history.back();
  }, "pieno");
  ok.style.flex = 1;
  bar.append(button("Indietro", () => history.back()), ok);
}
// tutte le parole cercate devono comparire nel nome o nei nomi a voce
const plain = s => tokens(s).filter(w => w !== ",").join(" ");
function searchFoods(q, limit) {
  const words = plain(q).split(" ").filter(Boolean);
  const hits = available.filter(f => { const t = plain([f.name, ...f.syn].join(" ")); return words.every(w => t.includes(w)); });
  const starts = f => (plain(f.name).startsWith(words[0] || "") ? 0 : 1);
  hits.sort((a, b) => starts(a) - starts(b) || a.name.length - b.name.length || a.name.localeCompare(b.name, "it"));
  return { list: hits.slice(0, limit), more: hits.length - limit };
}
function results(q, limit, row_) {
  const r = searchFoods(q, limit);
  return [...r.list.map(row_), r.more > 0 ? note(`Altri ${r.more}: scrivi più lettere.`) : r.list.length ? null : note("Nessun alimento trovato.")].filter(Boolean);
}
function foodRow(f, action) {
  const b = button("", action, "riga");
  b.append(el("span", { textContent: f.name }), el("span", { textContent: f.cat }));
  return b;
}
function foodCard(f) {
  const own = custom.some(c => c.id === f.id);
  const from = own ? "Creato da te." : f.src === "CREA" ? "Fonte: CREA, Tabelle di composizione degli alimenti (alimentinutrizione.it)." : "Fonte: USDA SR28.";
  const box = el("div", { className: "elenco" }, note("Valori per 100 g. " + from));
  if (f.est) box.append(note(`* valore preso da un alimento corrispondente USDA (${f.usda}).`, "avviso"));
  NUTRIENTS.forEach(([key, label, unit]) => {
    if (!label) return box.append(el("h3", { textContent: key }));
    const i = KEYS.indexOf(key), v = f.v[i];
    box.append(row(label + (f.est && f.est.includes(i) ? " *" : ""), v === null ? "non disponibile" : `${num(v)} ${unit}`));
  });
  openDialog(el("h2", { textContent: f.name }), box, el("div", { className: "azioni" }, button("Chiudi", closeDialog),
    button(own ? "Modifica" : "Copia e modifica", () => {
      closeDialog();
      openForm(own ? { food: f, name: f.name } : { food: null, name: f.name, copy: f });
    }, "pieno")));
}

function pickFood(target) {
  const list = el("div", { className: "elenco" });
  const search = el("input", { placeholder: "Cerca un alimento", ariaLabel: "Cerca un alimento" });
  const choose = f => {
    closeDialog();
    if (target) { target.food = f; return render(); }
    openQuantity(f, { grams: f.portion, unit: "porzione" }, (gr, unit) => {
      pending.push({ date: iso(day), meal: pending.length ? pending[pending.length - 1].meal : defaultMeal(), food: f, grams: gr, unit, estimated: false });
      render();
    }, { label: "Aggiungi" });
  };
  const filter = () => list.replaceChildren(...results(search.value, 60, f => button(f.name, () => choose(f))));
  // cambiando un alimento partono subito le varianti con la stessa prima parola
  if (target) search.value = plain(target.food.name).split(" ")[0];
  search.oninput = filter;
  filter();
  openDialog(search, list, el("div", { className: "azioni" }, button("Annulla", closeDialog)));
}

// ---------- i miei alimenti ----------
function openForm(what) {
  editing = what;
  history.pushState({ form: true }, "");
  render();
  main.scrollTop = 0;
}
let query = "";
function foodsScreen() {
  bar.append(note("Cibanza " + VERSION));
  main.append(button("+ Nuovo alimento", () => openForm({ food: null, name: "" }), "pieno"));
  const search = el("input", { placeholder: `Cerca tra ${available.length} alimenti`, ariaLabel: "Cerca un alimento", value: query, className: "cerca" });
  const found = el("div", { className: "card", id: "trovati" });
  const filter = () => {
    query = search.value;
    found.hidden = !query.trim();
    found.replaceChildren(...(found.hidden ? [] : results(query, 40, f => foodRow(f, () => foodCard(f)))));
  };
  search.oninput = filter;
  filter();
  main.append(search, found);
  const mine = custom.filter(f => !f.deleted).sort((a, b) => a.name.localeCompare(b.name, "it"));
  if (!mine.length) return main.append(note("Qui sotto compaiono gli alimenti che aggiungi tu."));
  main.append(el("h3", { textContent: "I miei alimenti" }),
    el("div", { className: "card" }, ...mine.map(f => foodRow(f, () => openForm({ food: f, name: f.name })))));
}
function foodForm({ food, name, copy }) {
  const base = food || copy; // con "copia" si parte dai valori di un altro alimento
  const field = (label, value, decimal) => {
    const input = el("input", { type: "text", value, inputMode: decimal ? "decimal" : "text" });
    return { input, node: el("label", { className: "campo" }, el("span", { textContent: label }), input) };
  };
  const shown = v => v === null || v === undefined ? "" : String(Math.round(v * 1000) / 1000).replace(".", ",");
  const old = key => base ? base.v[KEYS.indexOf(key)] : null;
  main.append(el("h1", { textContent: food ? "Modifica alimento" : "Nuovo alimento" }));
  const title = field("Nome (è quello da pronunciare)", name);
  const others = field("Altri nomi, separati da virgola (plurale, abbreviazioni)", base ? base.syn.filter(s => plain(s) !== plain(name)).join(", ") : "");
  const cat = el("select", {}, ...CATEGORIES.map(c => el("option", { value: c, textContent: c })));
  cat.value = base && CATEGORIES.includes(base.cat) ? base.cat : "Piatti pronti";
  const portion = field("Porzione abituale, in g o ml (usata se non dici la quantità)", base ? shown(base.portion) : "100", true);
  const piece = field("Peso di un pezzo, in g (se vuoto: 1 pezzo = porzione)", base && base.piece !== base.portion ? shown(base.piece) : "", true);
  main.append(el("div", { className: "card" }, title.node, others.node,
    el("label", { className: "campo" }, el("span", { textContent: "Tipologia" }), cat), portion.node, piece.node));

  main.append(note("Valori per 100 g (o 100 ml). Lascia vuoto ciò che non conosci: non verrà contato come zero."));
  const inputs = {};
  let group;
  for (const [key, label, unit] of NUTRIENTS) {
    if (!label) {
      group = el("details", { className: "card", open: !group }, el("summary", { textContent: key }));
      main.append(group);
      continue;
    }
    let value = old(key);
    // in archivio i carboidrati includono le fibre, in etichetta no
    if (key === "carb" && value !== null && old("fib") !== null) value = Math.max(0, value - old("fib"));
    const f = field(`${key === "carb" ? "Carboidrati (come in etichetta, senza fibre)" : label} (${unit})`, shown(value), true);
    inputs[key] = f.input;
    group.append(f.node);
    if (key === "na") {
      const salt = field("Sale (g), se l'etichetta non riporta il sodio", "", true);
      inputs.salt = salt.input;
      group.append(salt.node);
    }
  }

  const submit = () => {
    const bad = (input, msg) => { const d = input.closest("details"); if (d) d.open = true; input.focus(); toast(msg); };
    const read = (input, max) => {
      const s = input.value.trim().replace(",", ".");
      if (!s) return null;
      const v = Number(s);
      return v >= 0 && v <= max ? v : undefined;
    };
    const values = {};
    for (const [key, label, unit] of NUTRIENTS) {
      if (!label) continue;
      const max = unit === "g" ? 100 : unit === "kcal" ? 900 : 1000000;
      values[key] = read(inputs[key], max);
      if (values[key] === undefined) return bad(inputs[key], `Valore non valido: ${label}`);
    }
    const salt = read(inputs.salt, 100);
    if (salt === undefined) return bad(inputs.salt, "Valore non valido: Sale");
    if (values.na === null && salt !== null) values.na = salt * 400;
    if (values.carb !== null && values.fib !== null) values.carb += values.fib;

    const clean = s => tokens(s).filter(w => w !== ",").join(" ");
    const main_ = title.input.value.trim();
    const syn = [main_, ...others.input.value.split(",").map(s => s.trim()).filter(Boolean)];
    if (!main_) return bad(title.input, "Scrivi il nome");
    const useless = syn.find(s => clean(s).split(" ").every(w => !w || IGNORE.has(w) || number(w) !== null || exactUnit(w) > 0));
    if (useless !== undefined) return bad(title.input, `«${useless}» non si può riconoscere: usa un nome più preciso`);
    const taken = custom.find(f => !f.deleted && (!food || f.id !== food.id) && f.syn.some(a => syn.some(b => clean(a) === clean(b))));
    if (taken) return bad(title.input, `Nome già usato da: ${taken.name}`);
    const por = read(portion.input, 5000), pz = read(piece.input, 5000);
    if (!por) return bad(portion.input, "Indica la porzione in grammi");
    if (pz === undefined || pz === 0) return bad(piece.input, "Peso del pezzo non valido");

    const item = { id: food ? food.id : "u" + Date.now(), name: main_, cat: cat.value, portion: por, piece: pz || por,
      approx: false, syn, v: KEYS.map(k => values[k] === undefined ? null : values[k]) };
    const list = custom.slice(), i = list.findIndex(f => f.id === item.id);
    if (i >= 0) list[i] = item; else list.push(item);
    if (!saveFoods(list)) return;
    if (pending) addToPending(item);
    toast(`«${item.name}» salvato`);
    history.back();
  };
  const save_ = button("Salva alimento", submit, "pieno");
  save_.style.flex = 1;
  bar.append(button("Annulla", () => history.back()), food ? button("Elimina", () => {
    openDialog(el("h2", { textContent: `Eliminare ${food.name}?` }),
      note("Non sarà più riconosciuto. I pasti già registrati restano nel diario."),
      el("div", { className: "azioni" }, button("No", closeDialog), button("Elimina", () => {
        if (saveFoods(custom.map(f => f.id === food.id ? { ...f, deleted: true } : f))) history.back();
      }, "pieno")));
  }) : "", save_);
}
// creato dalla conferma: aggiorna le voci in attesa senza perdere le correzioni fatte
function addToPending(item) {
  const r = parse(draft);
  for (const e of pending) if (e.food.id === item.id) e.food = item;
  const found = r.items.filter(i => i.food.id === item.id);
  if (!pending.some(e => e.food.id === item.id)) {
    for (const i of found.length ? found : [{ grams: item.portion, unit: "porzione", estimated: true, meal: -1 }])
      pending.push({ date: iso(day), meal: i.meal >= 0 ? i.meal : defaultMeal(), food: item, grams: i.grams, unit: i.unit, estimated: i.estimated });
  }
  unknown = r.unknown;
}

// ---------- voce ----------
function dictate() {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) return toast("Questo browser non supporta la dettatura. Usa il microfono della tastiera.");
  if (!navigator.onLine) return toast("Sei senza rete: usa il microfono della tastiera o scrivi.");
  const heard = note("Parla ora…", "");
  const rec = recognition = new Recognition();
  let text = "", failed = false, cancelled = false;
  rec.lang = "it-IT";
  rec.interimResults = true;
  rec.onresult = e => { text = Array.from(e.results, r => r[0].transcript).join(""); heard.textContent = text; };
  rec.onerror = e => {
    failed = true;
    if (e.error !== "aborted") toast(e.error === "not-allowed" ? "Microfono non autorizzato: abilitalo nelle impostazioni del sito."
      : e.error === "no-speech" ? "Non ho sentito niente, riprova." : `Dettatura non riuscita (${e.error}). Riprova o scrivi.`);
  };
  rec.onend = () => {
    recognition = null;
    if (dlg.open) dlg.close();
    if (!cancelled && text) understand(text);
    else if (!cancelled && !failed) toast("Non ho sentito niente, riprova.");
  };
  openDialog(el("h2", { textContent: "Ti ascolto" }), span("onda", "<i></i>".repeat(15)), heard, el("div", { className: "azioni" },
    button("Annulla", () => { cancelled = true; rec.abort(); closeDialog(); }),
    button("Ho finito", () => rec.stop(), "pieno")));
  dlg.oncancel = () => { cancelled = true; rec.abort(); };
  try { rec.start(); } catch (e) { closeDialog(); toast("Non riesco ad avviare il microfono."); }
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden && recognition) recognition.abort();
  else if (!document.hidden && !pending && !editing && !dlg.open) render();
});

// ---------- settimana e mese ----------
function periodScreen(week) {
  const from = week ? addDays(period, -((period.getDay() + 6) % 7)) : new Date(period.getFullYear(), period.getMonth(), 1);
  const to = week ? addDays(from, 6) : new Date(from.getFullYear(), from.getMonth() + 1, 0);
  const pFrom = week ? addDays(from, -7) : new Date(from.getFullYear(), from.getMonth() - 1, 1);
  const title = week ? `${fmt(from, { day: "numeric", month: "short" })} – ${fmt(to, { day: "numeric", month: "short" })}`
    : fmt(from, { month: "long", year: "numeric" });
  navigator_(title, n => { period = week ? addDays(period, 7 * n) : new Date(from.getFullYear(), from.getMonth() + n, 1); },
    iso(to) < iso(new Date()));
  const s = stats(between(iso(from), iso(to))), prev = stats(between(iso(pFrom), iso(addDays(from, -1))));
  if (!s.entries) return main.append(note("Nessun alimento registrato in questo periodo."));
  main.append(note(`Giorni con almeno un alimento: ${s.days} (periodo precedente: ${prev.days}). Le medie usano solo questi giorni: un giorno compilato a metà le abbassa.`));
  const refs = references(loadProfile()), list = between(iso(from), iso(to)), days = [];
  for (let d = new Date(from); iso(d) <= iso(to); d = addDays(d, 1)) {
    const date = iso(d), n = d.getDate();
    days.push({ value: kcalOf(list.filter(e => e.date === date)), today: date === iso(new Date()),
      label: week ? fmt(d, { weekday: "short" }) : n === 1 || n % 5 === 0 ? n : "" });
  }
  const target = refs.kcal && refs.kcal.target;
  main.append(el("div", { className: "card" }, el("div", { className: "nota", textContent: "Media dei giorni compilati" }),
    el("div", { className: "media" }, el("strong", { textContent: int(s.total[0] / s.days) }), " kcal al giorno"),
    columns(days, target), note((target ? `Linea: ${int(target)} kcal. In arancio i giorni sopra.` : "Imposta i tuoi riferimenti per vedere la linea delle calorie.") + " In grigio il giorno in corso.")));
  main.append(el("h2", { textContent: "Cosa hai mangiato" }), el("div", { className: "riquadri" },
    ...CATEGORIES.filter(c => s.cats[c] || prev.cats[c]).sort((a, b) => (s.cats[b] || [0])[0] - (s.cats[a] || [0])[0]).map((c, i) => {
      const now = s.cats[c] || [0, 0], old = prev.cats[c] || [0, 0];
      return el("div", { className: i === 0 ? "primo" : "" }, icon(c, 26), el("strong", { textContent: `${now[0]}×` }), el("span", { textContent: c }),
        el("small", { textContent: `${int(now[1])} g · prima ${old[0]}×` }));
    })));
  const at = key => s.total[KEYS.indexOf(key)];
  const split = splitBar([["Proteine", at("prot") * 4], ["Carboidrati", Math.max(0, at("carb") - at("fib")) * 4], ["Grassi", at("fat") * 9]]);
  if (split) main.append(split);
  const card = el("div", { className: "card" }, el("h2", { textContent: "Nutrienti: totale e media al giorno" }));
  nutrientRows(card, s, prev, list);
  main.append(card);
}
// da quali alimenti arriva un nutriente, in percentuale del totale
function sourcesSheet(list, key, label, unit, back) {
  const at = KEYS.indexOf(key === "salt" ? "na" : key), k = key === "salt" ? 2.5 / 1000 : 1;
  const by = new Map();
  let none = 0;
  for (const e of list) {
    if (e.food.v[at] === null) { none++; continue; }
    const g = by.get(e.food.id) || { name: e.food.name, v: 0 };
    // i carboidrati si contano senza fibre, come nella riga
    const raw = key === "carb" ? Math.max(0, e.food.v[at] - (e.food.v[KEYS.indexOf("fib")] || 0)) : e.food.v[at];
    g.v += raw * e.grams / 100 * k; by.set(e.food.id, g);
  }
  const rows = [...by.values()].filter(g => g.v > 0).sort((a, b) => b.v - a.v), tot = rows.reduce((t, g) => t + g.v, 0);
  const body = el("div", { className: "fonti" });
  rows.forEach(g => {
    const pct = g.v / tot * 100, bar = el("div", { className: "barra", ariaHidden: "true" }, el("div"));
    bar.firstChild.style.width = `${pct}%`;
    body.append(el("div", { className: "fonte" }, el("div", { className: "rda-testa" }, el("span", { textContent: g.name }),
      el("span", { className: "tenue", textContent: `${num(g.v)} ${unit}` }), el("strong", { textContent: pct < 1 ? "<1%" : `${Math.round(pct)}%` })), bar));
  });
  if (!rows.length) body.append(note("Nessun alimento di oggi contiene questo nutriente."));
  openDialog(...[el("h2", { textContent: label }), note(`Da quali alimenti arrivano ${num(tot)} ${unit}.`), body,
    none ? note(`${none} ${none === 1 ? "alimento non ha" : "alimenti non hanno"} il dato e ${none === 1 ? "non è contato" : "non sono contati"}.`, "avviso") : null,
    el("div", { className: "azioni" }, button(back ? "Indietro" : "Chiudi", back || closeDialog, "pieno"))].filter(Boolean));
}
function nutrientRows(box, s, prev, entries, back) {
  const profile = loadProfile(), refs = references(profile);
  box.append(note(prev ? "Media al giorno rispetto ai LARN, sui soli giorni compilati." : "Quantità di oggi rispetto ai LARN. Per ogni valore: assunto / riferimento."));
  if (!refs.kcal || !refs.prot) box.append(note("Imposta peso, altezza, età e attività per calorie, proteine, grassi e carboidrati.", "avviso"));
  box.append(button("I miei riferimenti", () => { if (dlg.open) closeDialog(); openForm({ profile: true }); }, "largo"));
  const at = key => KEYS.indexOf(key);
  // totale di un nutriente; null se manca per tutti gli alimenti
  const amount = (st, key) => {
    if (key === "salt") { const v = amount(st, "na"); return v === null ? null : v * 2.5 / 1000; }
    const i = at(key);
    if (st.missing[i] === st.entries) return null;
    // i riferimenti sui carboidrati non comprendono le fibre
    return key === "carb" ? Math.max(0, st.total[i] - st.total[at("fib")]) : st.total[i];
  };
  let partial = false;
  const list = NUTRIENTS.flatMap(n => n[0] === "na" ? [n, ["salt", "Sale (dal sodio)", "g"]] : [n]);
  for (const [key, name, unit] of list) {
    if (!name) { box.append(el("h3", { textContent: key })); continue; }
    // il sodio e valutato come sale
    const ref = key === "na" ? null : refs[key];
    const total = amount(s, key);
    const some = total !== null && s.missing[at(key === "salt" ? "na" : key)] > 0;
    partial = partial || some;
    const label = (key === "carb" ? "Carboidrati senza fibre" : name) + (some ? " *" : "");
    if (total === null) { box.append(row(label, "non disponibile")); continue; }
    const value = prev ? total / s.days : total;
    const limit = ref && ref.max !== undefined && ref.min === undefined && ref.target === undefined;
    const goal = ref ? (ref.target !== undefined ? ref.target : ref.max) : null;
    const refText = !ref ? "" : ref.min !== undefined ? ` / ${num(Math.round(ref.min))}–${num(Math.round(ref.max))}` : ` / ${num(goal)}`;
    let badge = "";
    if (ref && ref.min !== undefined) badge = value < ref.min ? "sotto" : value > ref.max ? "sopra" : "ok";
    else if (ref && goal > 0) badge = `${Math.round(value / goal * 100)}%`;
    const item = el(entries ? "button" : "div", { className: "rda", type: "button", onclick: entries ? () => sourcesSheet(entries, key, key === "carb" ? "Carboidrati senza fibre" : name, unit, back) : null },
      el("div", { className: "rda-testa" },
        el("span", {}, label, limit ? el("span", { className: "tenue", textContent: " max" }) : null),
        el("span", { className: "tenue", textContent: `${num(value)}${refText} ${unit}` }),
        el("strong", { textContent: badge })));
    if (ref && goal > 0) {
      const over = (limit || ref.min !== undefined) && value > ref.max;
      const fill = el("div", { className: over ? "oltre" : "" });
      fill.style.width = `${Math.min(100, value / goal * 100)}%`;
      item.append(el("div", { className: "barra", ariaHidden: "true" }, fill));
    }
    if (prev) {
      const before = prev.entries ? amount(prev, key) : null;
      item.append(el("div", { className: "tenue", textContent: `totale ${num(total)} ${unit}` + (before === null ? "" : ` · prima ${num(before / prev.days)} al giorno`) }));
    }
    box.append(item);
  }
  if (partial) box.append(note("* dato parziale: manca per qualche alimento, il valore reale è più alto."));
  box.append(note("LARN V revisione (SINU), uomo adulto 18-59 anni. Le calorie sono una stima (Mifflin-St Jeor × attività), non un valore LARN. Alimenti da CREA (alimentinutrizione.it) e USDA SR28: in quelli USDA pane e cereali possono risultare arricchiti. Integratori non inclusi."));
}

function profileForm() {
  const pr = loadProfile();
  const field = (label, value, placeholder) => {
    const input = el("input", { type: "text", inputMode: "decimal", value: value ? String(value).replace(".", ",") : "", placeholder: placeholder || "" });
    return { input, node: el("label", { className: "campo" }, el("span", { textContent: label }), input) };
  };
  main.append(el("h1", { textContent: "I miei riferimenti" }), note("Restano solo su questo telefono."));
  const age = field("Età (18-59 anni)", pr.age), height = field("Altezza (cm)", pr.height), weight = field("Peso (kg)", pr.weight);
  const pal = el("select", {}, ...PALS.map(([v, t]) => el("option", { value: v, textContent: t })));
  pal.value = String(pr.pal || 1.6);
  main.append(el("div", { className: "card" }, el("p", { className: "nota", textContent: "Profilo maschile" }), age.node, height.node, weight.node,
    el("label", { className: "campo" }, el("span", { textContent: "Attività fisica" }), pal)));

  const computed = references({ ...pr, own: {} }), inputs = {};
  const box = el("details", { className: "card" }, el("summary", { textContent: "Valori personali (facoltativi)" }),
    note("Lascia vuoto per usare i LARN. Il valore in grigio è quello attuale."));
  const all = NUTRIENTS.filter(n => n[1] && n[0] !== "na").concat([["salt", "Sale, massimo", "g"]]);
  for (const [key, label, unit] of all) {
    const c = computed[key];
    const f = field(`${label} (${unit})`, pr.own[key], c ? num(c.target !== undefined ? c.target : c.max) : "nessun riferimento");
    inputs[key] = f.input;
    box.append(f.node);
  }
  main.append(box);

  const submit = () => {
    const read = (input, min, max) => {
      const t = input.value.trim().replace(",", ".");
      if (!t) return null;
      const v = Number(t);
      return v >= min && v <= max ? v : undefined;
    };
    const bad = (input, msg) => { const d = input.closest("details"); if (d) d.open = true; input.focus(); toast(msg); };
    const next = { pal: Number(pal.value), own: {} };
    for (const [key, f, min, max, label] of [["age", age, 18, 59, "Età"], ["height", height, 120, 230, "Altezza (in cm)"], ["weight", weight, 35, 250, "Peso"]]) {
      const v = read(f.input, min, max);
      if (v === null || v === undefined) return bad(f.input, `Controlla: ${label}`);
      next[key] = v;
    }
    for (const [key, input] of Object.entries(inputs)) {
      const v = read(input, 0.001, 100000);
      if (v === undefined) return bad(input, "Valore personale non valido");
      if (v !== null) next.own[key] = v;
    }
    try { localStorage.setItem(PROFILE_STORE, JSON.stringify(next)); }
    catch (e) { return toast("Salvataggio non riuscito."); }
    toast("Riferimenti salvati");
    history.back();
  };
  const ok = button("Salva", submit, "pieno");
  ok.style.flex = 1;
  bar.append(button("Annulla", () => history.back()), ok);
}

loadFoods();
render();
if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
