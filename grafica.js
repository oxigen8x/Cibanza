// Elementi grafici: icone, anelli, grafici. Le stringhe qui dentro sono tutte fisse o numeri.
const ICONS = {
  alba: '<path d="M4 17h16M7 17a5 5 0 0 1 10 0M12 4v4M5 10l2 2M19 10l-2 2M8 21h8"/>',
  sole: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>',
  biscotto: '<circle cx="12" cy="12" r="9"/><path d="M9 9h.01M15 10h.01M11 15h.01M15.5 15h.01M12 11.5h.01"/>',
  luna: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/>',
  "Frutta": '<path d="M12 8c2-2 7-1 7 4s-3 9-5 9c-1 0-1-.5-2-.5s-1 .5-2 .5c-2 0-5-4-5-9s5-6 7-4zM12 8V4M13 5c1-2 3-2 5-2-1 2-3 3-5 2"/>',
  "Verdura": '<path d="M5 19C4 9 10 4 20 4c0 10-5 16-15 15zM5 19l8-8"/>',
  "Cereali": '<path d="M12 21V8M12 8c-3 0-4-2-4-4 3 0 4 2 4 4zm0 0c3 0 4-2 4-4-3 0-4 2-4 4zM12 14c-3 0-4-2-4-4 3 0 4 2 4 4zm0 0c3 0 4-2 4-4-3 0-4 2-4 4z"/>',
  "Patate": '<path d="M5 9c2-5 10-7 13-2s2 11-3 13-13-4-10-11zM9 10h.01M14 9h.01M12 15h.01"/>',
  "Legumi": '<path d="M7 5c5-4 13 0 12 6s-6 4-8 7-7 3-7-2 0-8 3-11z"/>',
  "Carne": '<path d="M14 4a6 6 0 0 1 6 6c0 5-6 7-9 6l-3 3a2 2 0 1 1-3-3l3-3c-1-4 1-9 6-9z"/>',
  "Salumi": '<circle cx="12" cy="12" r="9"/><path d="M9 9h.01M15 9.5h.01M10 15h.01M15 15h.01M12 12h.01"/>',
  "Pesce": '<path d="M3 12c4-7 11-7 14 0-3 7-10 7-14 0zM17 12l4-4v8zM7.5 11h.01"/>',
  "Uova": '<path d="M12 3c4 0 7 7 7 11a7 7 0 0 1-14 0c0-4 3-11 7-11z"/>',
  "Latte e latticini": '<path d="M8 3h8v3l2 4v11H6V10l2-4zM6 13h12"/>',
  "Frutta secca e semi": '<path d="M12 3c6 4 8 8 6 12s-4 6-6 6-4-2-6-6 0-8 6-12zM12 7v10"/>',
  "Condimenti": '<path d="M12 3s7 8 7 12a7 7 0 0 1-14 0c0-4 7-12 7-12z"/>',
  "Dolci": '<path d="M4 20h16v-7H4zM4 16c2 2 4-2 8 0s6-2 8 0M12 13V9M12 5v1"/>',
  "Bevande": '<path d="M5 7h12v8a6 6 0 0 1-12 0zM17 9h1a3 3 0 0 1 0 6h-1M8 3v1M12 2v2"/>',
  "Piatti pronti": '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/>',
  "Altro": '<path d="M5 12h.01M12 12h.01M19 12h.01"/>'
};
const MEAL_ICONS = ["alba", "sole", "biscotto", "luna"];
const BOWL = '<path d="M22 50h56c0 16-12 27-28 27S22 66 22 50z" class="f-accent"/><circle cx="39" cy="37" r="6" class="f-text"/><circle cx="55" cy="30" r="6" class="f-accent"/><circle cx="65" cy="40" r="4" class="f-text"/>';
const PALETTE_ICON = '<path d="M12 3a9 9 0 1 0 0 18c2 0 2-1.5 1.500-2.500s0-2.500 2-2.500h2.500c2 0 3-1.500 3-4 0-5-4-9-9-9zM7.500 12h.01M10 7.500h.01M15 7.500h.01"/>';
function span(cls, html) { const n = document.createElement("span"); n.className = cls; n.innerHTML = html; return n; }
const icon = (name, size = 22) => span("icona", `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24">${ICONS[name] || name}</svg>`);
const bowl = size => span("ciotola", `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="16 16 68 68">${BOWL}</svg>`);
function ring(size, width, frac, inner) {
  const r = (size - width) / 2, c = 2 * Math.PI * r, m = size / 2;
  const n = span("anello" + (frac > 1 ? " oltre" : ""), `<svg aria-hidden="true" width="${size}" height="${size}"><circle cx="${m}" cy="${m}" r="${r}" stroke-width="${width}" class="traccia"/>${frac > 0 ? `<circle cx="${m}" cy="${m}" r="${r}" stroke-width="${width}" class="pieno-" stroke-dasharray="${c * Math.min(frac, 1)} ${c}" transform="rotate(-90 ${m} ${m})"/>` : ""}</svg>`);
  if (inner) n.append(el("span", { className: "dentro" }, ...inner));
  return n;
}
function progress(label, text, frac, over) {
  const fill = el("div", { className: over ? "oltre" : "" });
  fill.style.width = `${Math.min(100, frac * 100)}%`;
  return el("div", {}, el("div", { className: "voce" }, el("span", { textContent: label }), el("span", { className: "nota", textContent: text })),
    el("div", { className: "barra" }, fill));
}
// colonne: una per giorno, con la linea del riferimento
function columns(days, target) {
  const W = 320, H = 130, step = W / days.length, top = Math.max(target || 0, ...days.map(d => d.value), 1) * 1.08;
  let s = "";
  days.forEach((d, i) => {
    const h = d.value / top * H, w = Math.max(4, step * 0.6), x = i * step + (step - w) / 2;
    if (d.value > 0) s += `<rect x="${x}" y="${H - h}" width="${w}" height="${h}" rx="${Math.min(7, w / 2)}" class="${d.today ? "c-oggi" : target && d.value > target ? "c-oltre" : "c-ok"}"/>`;
    if (d.label) s += `<text x="${x + w / 2}" y="${H + 16}">${d.label}</text>`;
  });
  if (target) s += `<path d="M0 ${H - target / top * H}H${W}" class="soglia"/>`;
  return span("grafico", `<svg role="img" aria-label="Calorie per giorno" viewBox="0 0 ${W} ${H + 20}" width="100%">${s}</svg>`);
}
function splitBar(parts) {
  const total = parts.reduce((t, p) => t + p[1], 0);
  if (!(total > 0)) return null;
  const bar_ = el("div", { className: "ripartizione" }), legend = el("div", { className: "legenda" });
  parts.forEach(([name, v], i) => {
    const seg = el("div", { className: "q" + i });
    seg.style.width = `${v / total * 100}%`;
    bar_.append(seg);
    legend.append(el("span", { className: "t" + i, textContent: `● ${name} ${Math.round(v / total * 100)}%` }));
  });
  return el("div", { className: "card" }, el("h2", { textContent: "Da dove arrivano le calorie" }), bar_, legend);
}
