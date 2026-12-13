"use strict";
const VERSION = "v3"; // sw.js usa lo stesso numero nel nome della cache
const STORE = "diario.voci.v1";
const FOOD_STORE = "diario.alimenti.v1";
const MEALS = ["Colazione", "Pranzo", "Spuntino", "Cena"];
const CATEGORIES = ["Frutta", "Verdura", "Cereali", "Patate", "Legumi", "Carne", "Salumi", "Pesce", "Uova",
  "Latte e latticini", "Frutta secca e semi", "Condimenti", "Dolci", "Bevande", "Piatti pronti"];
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
const gramsInput = v => el("input", { type: "text", inputMode: "decimal", value: int(v), ariaLabel: "Grammi", onfocus: e => e.target.select() });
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
  dlg.replaceChildren(...children);
  if (!dlg.open) dlg.showModal();
}
const closeDialog = () => dlg.close();

// ---------- schermate ----------
function render() {
  tabs.replaceChildren();
  bar.replaceChildren();
  main.replaceChildren();
  if (editing) return foodForm(editing);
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
function dayScreen() {
  const date = iso(day), today = date === iso(new Date());
  navigator_(today ? "Oggi" : fmt(day, { weekday: "long", day: "numeric", month: "long" }), n => { day = addDays(day, n); }, !today);
  const list = between(date, date), s = stats(list);
  if (list.length) {
    const tile = (i, label) => el("div", { className: "tessera" }, el("strong", { textContent: `${num(Math.round(s.total[i]))} g` }), el("span", { textContent: label }));
    main.append(
      el("div", { className: "totale" }, el("span", { textContent: "Totale (stima)" + (s.missing[0] ? " *" : "") }),
        el("span", {}, el("strong", { textContent: int(s.total[0]) }), " kcal")),
      el("div", { className: "tessere" }, tile(1, "Proteine"), tile(3, "Carboidrati"), tile(2, "Grassi")),
      button("Tutti i nutrienti di questo giorno", () => {
        const box = el("div");
        nutrientRows(box, s);
        openDialog(el("h2", { textContent: "Nutrienti del giorno" }), box, el("div", { className: "azioni" }, button("Chiudi", closeDialog, "pieno")));
      }, "largo"));
  }
  MEALS.forEach((name, m) => {
    const items = list.filter(e => e.meal === m);
    if (!items.length) return;
    const kcal = items.reduce((t, e) => t + (e.food.v[0] || 0) * e.grams / 100, 0);
    main.append(el("div", { className: "card" },
      el("div", { className: "pasto" }, el("h2", { textContent: name }), el("span", { textContent: `${int(kcal)} kcal` })),
      ...items.map(e => {
        const b = button("", () => editEntry(e), "riga");
        b.append(el("span", {}, e.food.name + " ", el("span", { className: "tenue", textContent: `${int(e.grams)} g` })),
          el("span", { textContent: e.food.v[0] === null ? "–" : int(e.food.v[0] * e.grams / 100) }));
        return b;
      })));
  });
  main.append(note(list.length ? "Tocca un alimento per correggerlo o eliminarlo."
    : "Niente in questo giorno.\n\nScrivi o detta, per esempio:\n«a pranzo 80 grammi di pasta al pomodoro e una mela»"));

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
  const meal = mealSelect(e.meal), g = gramsInput(e.grams);
  const change = fn => { const all = load(), i = all.findIndex(x => x.id === e.id); if (i >= 0) fn(all, i); if (save(all)) { closeDialog(); render(); } };
  openDialog(el("h2", { textContent: e.food.name }), el("label", { textContent: "Pasto" }), meal,
    el("label", { textContent: "Grammi (o ml)" }), g,
    el("div", { className: "azioni" },
      button("Elimina", () => change((all, i) => all.splice(i, 1))),
      button("Annulla", closeDialog),
      button("Salva", () => {
        const v = grams(g.value);
        if (!v) return toast("Quantità non valida: nessuna modifica");
        change((all, i) => { all[i].grams = v; all[i].meal = Number(meal.value); });
      }, "pieno")));
}

// ---------- conferma ----------
const defaultMeal = () => { const h = new Date().getHours(); return h < 11 ? 0 : h < 15 ? 1 : h < 18 ? 2 : 3; };
function understand(sentence) {
  if (!sentence.trim()) return;
  const r = parse(sentence);
  draft = sentence;
  if (r.yesterday) day = addDays(new Date(), -1);
  unknown = r.unknown;
  pending = r.items.map(i => ({ date: iso(day), meal: i.meal >= 0 ? i.meal : defaultMeal(), food: i.food, grams: i.grams, estimated: i.estimated }));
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
    const g = gramsInput(e.grams);
    g.oninput = () => { e.grams = grams(g.value); };
    main.append(el("div", { className: "card" },
      button(`${e.food.name}  ▾`, () => pickFood(e)),
      e.food.approx ? note("Valori di un alimento simile (approssimati)") : null,
      mealSelect(e.meal, v => { e.meal = v; }),
      el("div", { className: "quantita" }, g, el("span", { className: "nota", textContent: e.estimated ? "g (quantità ipotizzata)" : "g" }),
        button("Togli", () => { pending.splice(pending.indexOf(e), 1); render(); }))));
  }
  main.append(button("+ Aggiungi dall'elenco", () => pickFood(null)),
    button("+ Crea nuovo alimento", () => openForm({ food: null, name: unknown[0] || "" })));
  const ok = button("Salva", () => {
    if (!pending.length) return toast("Non c'è niente da salvare");
    const bad = pending.find(e => !(e.grams > 0));
    if (bad) return toast("Controlla la quantità di: " + bad.food.name);
    const all = load();
    let id = all.reduce((m, e) => Math.max(m, e.id), 0);
    for (const e of pending) all.push({ id: ++id, date: e.date, meal: e.meal, food: e.food.id, grams: e.grams });
    if (!save(all)) return;
    draft = ""; tab = 0;
    history.back();
  }, "pieno");
  ok.style.flex = 1;
  bar.append(button("Indietro", () => history.back()), ok);
}
function pickFood(target) {
  const list = el("div", { className: "elenco" });
  const search = el("input", { placeholder: "Cerca un alimento", ariaLabel: "Cerca un alimento" });
  const filter = () => {
    const q = search.value.toLowerCase().trim();
    list.replaceChildren(...available.filter(f => f.name.toLowerCase().includes(q)).map(f => button(f.name, () => {
      if (target) target.food = f;
      else pending.push({ date: iso(day), meal: pending.length ? pending[pending.length - 1].meal : defaultMeal(), food: f, grams: f.portion, estimated: true });
      closeDialog();
      render();
    })));
  };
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
function foodsScreen() {
  bar.append(note("Diario alimentare " + VERSION));
  main.append(button("+ Nuovo alimento", () => openForm({ food: null, name: "" }), "pieno"));
  const mine = custom.filter(f => !f.deleted).sort((a, b) => a.name.localeCompare(b.name, "it"));
  if (!mine.length) return main.append(note("Qui compaiono gli alimenti che aggiungi tu. Poi potrai scriverli o dettarli come gli altri."));
  main.append(el("div", { className: "card" }, ...mine.map(f => {
    const b = button("", () => openForm({ food: f, name: f.name }), "riga");
    b.append(el("span", { textContent: f.name }), el("span", { textContent: f.cat }));
    return b;
  })));
}
function foodForm({ food, name }) {
  const field = (label, value, decimal) => {
    const input = el("input", { type: "text", value, inputMode: decimal ? "decimal" : "text" });
    return { input, node: el("label", { className: "campo" }, el("span", { textContent: label }), input) };
  };
  const shown = v => v === null || v === undefined ? "" : String(Math.round(v * 1000) / 1000).replace(".", ",");
  const old = key => food ? food.v[KEYS.indexOf(key)] : null;
  main.append(el("h1", { textContent: food ? "Modifica alimento" : "Nuovo alimento" }));
  const title = field("Nome (è quello da pronunciare)", name);
  const others = field("Altri nomi, separati da virgola (plurale, abbreviazioni)", food ? food.syn.slice(1).join(", ") : "");
  const cat = el("select", {}, ...CATEGORIES.map(c => el("option", { value: c, textContent: c })));
  cat.value = food ? food.cat : "Piatti pronti";
  const portion = field("Porzione abituale, in g o ml (usata se non dici la quantità)", food ? shown(food.portion) : "100", true);
  const piece = field("Peso di un pezzo o di una fetta, in g (facoltativo)", food && food.piece !== food.portion ? shown(food.piece) : "", true);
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
    for (const i of found.length ? found : [{ grams: item.portion, estimated: true, meal: -1 }])
      pending.push({ date: iso(day), meal: i.meal >= 0 ? i.meal : defaultMeal(), food: item, grams: i.grams, estimated: i.estimated });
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
  openDialog(el("h2", { textContent: "Ti ascolto" }), heard, el("div", { className: "azioni" },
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
  main.append(el("div", { className: "card" }, el("h2", { textContent: "Tipologie di cibo" }),
    ...CATEGORIES.filter(c => s.cats[c] || prev.cats[c]).map(c => {
      const now = s.cats[c] || [0, 0], old = prev.cats[c] || [0, 0];
      const times = n => n === 1 ? "1 volta" : `${n} volte`;
      return row(`${c}\nprima: ${times(old[0])}, ${int(old[1])} g`, `${times(now[0])}\n${int(now[1])} g`);
    })));
  const card = el("div", { className: "card" }, el("h2", { textContent: "Nutrienti: totale e media al giorno" }));
  nutrientRows(card, s, prev);
  main.append(card);
}
function nutrientRows(box, s, prev) {
  let partial = false;
  for (const [key, name, unit] of NUTRIENTS) {
    if (!name) { box.append(el("h3", { textContent: key })); continue; }
    const i = KEYS.indexOf(key);
    const none = s.missing[i] === s.entries, some = !none && s.missing[i] > 0;
    partial = partial || some;
    let label = name + (some ? " *" : ""), value = none ? "non disponibile" : `${num(s.total[i])} ${unit}`;
    if (prev && !none) {
      value += `\n${num(s.total[i] / s.days)} al giorno`;
      if (prev.entries && prev.missing[i] < prev.entries) label += `\nprima: ${num(prev.total[i] / prev.days)} al giorno`;
    }
    box.append(row(label, value));
  }
  if (partial) box.append(note("* dato parziale: manca per qualche alimento, il valore reale è più alto."));
  box.append(note("Stime da USDA SR28 (alimenti americani). Pasta, riso, carne e pesce: peso a crudo, salvo diversa indicazione. Integratori non inclusi."));
}

loadFoods();
render();
if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
