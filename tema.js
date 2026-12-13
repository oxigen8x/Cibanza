// Tema: "auto" segue il telefono. Caricato in testa per evitare il lampo di colore sbagliato.
const THEME_STORE = "diario.tema.v1";
const lightQuery = matchMedia("(prefers-color-scheme: light)");
function themeChoice() {
  try { return localStorage.getItem(THEME_STORE) || "auto"; } catch (e) { return "auto"; }
}
function applyTheme(choice = themeChoice()) {
  const light = choice === "light" || (choice === "auto" && lightQuery.matches);
  document.documentElement.dataset.theme = light ? "light" : "dark";
  document.querySelector('meta[name="theme-color"]').content = light ? "#F7F4EC" : "#0E1210";
}
applyTheme();
lightQuery.addEventListener("change", () => applyTheme());
