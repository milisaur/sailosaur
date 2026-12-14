const STORAGE_KEY = "sailosaur.trips.v1";
const SETTINGS_KEY = "sailosaur.settings.v1";
const DIRECTIONS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const BEAUFORT = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

const app = document.getElementById("app");
let selectedYear = new Date().getFullYear();

function loadTrips() {
  try {
    const trips = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(trips) ? trips : [];
  } catch {
    return [];
  }
}

function saveTrips(trips) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(trips));
}

const DEFAULT_SETTINGS = { csvStyle: "european", theme: "auto" };

function loadSettings() {
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}") };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function saveSettings(settings) {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

function applyTheme() {
  const { theme } = loadSettings();
  if (theme === "light" || theme === "dark") document.documentElement.dataset.theme = theme;
  else delete document.documentElement.dataset.theme;
}

function updateSetting(key, value) {
  saveSettings({ ...loadSettings(), [key]: value });
}

function findTrip(id) {
  return loadTrips().find(t => t.id === id);
}

function newId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function yearOf(trip) {
  return Number(trip.date.slice(0, 4));
}

function sortKey(trip) {
  return trip.date + (trip.departure || "00:00");
}

function newestFirst(trips) {
  return [...trips].sort((a, b) => sortKey(b).localeCompare(sortKey(a)));
}

function oldestFirst(trips) {
  return [...trips].sort((a, b) => sortKey(a).localeCompare(sortKey(b)));
}

function toMinutes(time) {
  if (!time) return null;
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

function durationMinutes(trip) {
  const start = toMinutes(trip.departure);
  const end = toMinutes(trip.arrival);
  if (start === null || end === null) return null;
  let diff = end - start;
  if (diff < 0) diff += 24 * 60;
  return diff;
}

function averageSpeed(trip) {
  const minutes = durationMinutes(trip);
  if (!minutes || trip.distanceNm == null) return null;
  return trip.distanceNm / (minutes / 60);
}

function fmtNum(n, digits = 1) {
  return n == null ? "–" : n.toFixed(digits);
}

function fmtDuration(minutes) {
  if (minutes == null) return "–";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h}h ${String(m).padStart(2, "0")}m`;
}

function fmtDate(iso) {
  return new Date(iso + "T12:00:00").toLocaleDateString("en-GB", {
    weekday: "short", day: "numeric", month: "short", year: "numeric"
  });
}

function fmtWind(trip) {
  const parts = [];
  if (trip.windDirection) parts.push(trip.windDirection);
  if (trip.windBft != null) parts.push(`${trip.windBft} Bft`);
  return parts.length ? parts.join(" ") : "–";
}

function route(trip) {
  return `${trip.from || "?"} → ${trip.to || "?"}`;
}

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue;
    if (key.startsWith("on")) el.addEventListener(key.slice(2), value);
    else if (key === "class") el.className = value;
    else if (value === true) el.setAttribute(key, "");
    else el.setAttribute(key, value);
  }
  for (const child of children.flat()) {
    if (child == null || child === false) continue;
    el.append(child instanceof Node ? child : String(child));
  }
  return el;
}

function render() {
  const [view, id] = location.hash.replace(/^#\/?/, "").split("/");
  app.replaceChildren();
  window.scrollTo(0, 0);
  if (view === "new") app.append(formView(null));
  else if (view === "edit") app.append(withTrip(id, formView));
  else if (view === "trip") app.append(withTrip(id, detailView));
  else if (view === "data") app.append(dataView());
  else app.append(homeView());
}

function withTrip(id, view) {
  const trip = findTrip(id);
  if (trip) return view(trip);
  return h("section", {}, h("p", { class: "empty" }, "This trip doesn't exist anymore."), h("a", { href: "#/", class: "btn" }, "Back to all trips"));
}

function homeView() {
  const trips = loadTrips();
  const years = [...new Set([new Date().getFullYear(), ...trips.map(yearOf)])].sort((a, b) => b - a);
  if (!years.includes(selectedYear)) selectedYear = years[0];

  const season = newestFirst(trips.filter(t => yearOf(t) === selectedYear));
  const totalNm = season.reduce((sum, t) => sum + (t.distanceNm || 0), 0);
  const totalMinutes = season.reduce((sum, t) => sum + (durationMinutes(t) || 0), 0);
  const totalEngine = season.reduce((sum, t) => sum + (t.engineHours || 0), 0);
  const longest = season.reduce((best, t) => (t.distanceNm || 0) > (best ? best.distanceNm : 0) ? t : best, null);

  const yearSelect = h("select", {
    class: "year",
    "aria-label": "Season",
    onchange: e => { selectedYear = Number(e.target.value); render(); }
  }, years.map(y => h("option", { value: y, selected: y === selectedYear }, y)));

  return h("section", {},
    h("div", { class: "season-head" }, h("h1", {}, "Season"), yearSelect),
    h("div", { class: "stats" },
      stat("Nautical miles", fmtNum(totalNm)),
      stat("Trips", season.length),
      stat("Time at sea", fmtDuration(totalMinutes)),
      stat("Engine hours", fmtNum(totalEngine)),
      stat("Longest trip", longest ? `${fmtNum(longest.distanceNm)} nm` : "–", longest ? route(longest) : null)
    ),
    season.length
      ? h("ul", { class: "trips" }, season.map(tripRow))
      : h("div", { class: "empty" },
          h("p", {}, `No trips logged in ${selectedYear} yet.`),
          h("a", { href: "#/new", class: "btn primary" }, "Log your first trip"))
  );
}

function stat(label, value, sub) {
  return h("div", { class: "stat" },
    h("div", { class: "stat-value" }, value),
    h("div", { class: "stat-label" }, label),
    sub ? h("div", { class: "stat-sub" }, sub) : null);
}

function tripRow(trip) {
  return h("li", {}, h("a", { href: `#/trip/${trip.id}`, class: "trip" },
    h("div", { class: "trip-main" },
      h("div", { class: "trip-route" }, route(trip)),
      h("div", { class: "trip-date" }, fmtDate(trip.date))),
    h("div", { class: "trip-meta" },
      h("span", {}, trip.distanceNm != null ? `${fmtNum(trip.distanceNm)} nm` : "– nm"),
      h("span", {}, fmtDuration(durationMinutes(trip))),
      h("span", {}, fmtWind(trip)))
  ));
}

function field(label, control, isLabel = true) {
  return h(isLabel ? "label" : "div", { class: "field" }, h("span", { class: "field-label" }, label), control);
}

function numberInput(name, value) {
  return h("input", {
    type: "text", name, inputmode: "decimal", autocomplete: "off",
    pattern: "[0-9]+([.,][0-9]+)?",
    value: value == null ? "" : String(value)
  });
}

function chipGroup(values, current, onChange) {
  let value = current;
  const buttons = values.map(v => h("button", {
    type: "button",
    class: "chip",
    onclick: () => { value = value === v ? null : v; onChange(value); update(); }
  }, String(v)));
  function update() {
    buttons.forEach((b, i) => b.classList.toggle("active", values[i] === value));
  }
  update();
  return h("div", { class: "chips" }, buttons);
}

function portList(trips) {
  const ports = [...new Set(trips.flatMap(t => [t.from, t.to]).filter(Boolean))].sort();
  return h("datalist", { id: "ports" }, ports.map(p => h("option", { value: p })));
}

function formView(trip) {
  const trips = loadTrips();
  const last = newestFirst(trips)[0];
  const t = trip || {
    date: today(), departure: "", arrival: "",
    from: last ? last.to : "", to: "",
    distanceNm: null, windDirection: "", windBft: null,
    engineHours: null, crew: last ? last.crew : "", notes: ""
  };
  let windDirection = t.windDirection || "";
  let windBft = t.windBft;

  function onSubmit(e) {
    e.preventDefault();
    const fd = new FormData(e.target);
    const text = key => String(fd.get(key) || "").trim();
    const num = key => {
      const raw = text(key).replace(",", ".");
      return raw === "" ? null : Number(raw);
    };
    const data = {
      date: text("date"),
      departure: text("departure"),
      arrival: text("arrival"),
      from: text("from"),
      to: text("to"),
      distanceNm: num("distanceNm"),
      windDirection,
      windBft,
      engineHours: num("engineHours"),
      crew: text("crew"),
      notes: text("notes")
    };
    const all = loadTrips();
    const now = new Date().toISOString();
    let id;
    if (trip) {
      id = trip.id;
      const i = all.findIndex(x => x.id === id);
      all[i] = { ...trip, ...data, updatedAt: now };
    } else {
      id = newId();
      all.push({ id, ...data, createdAt: now, updatedAt: now });
    }
    saveTrips(all);
    selectedYear = yearOf(data);
    location.hash = trip ? `#/trip/${id}` : "#/";
  }

  return h("section", {},
    h("h1", {}, trip ? "Edit trip" : "New trip"),
    h("form", { class: "form", onsubmit: onSubmit },
      field("Date", h("input", { type: "date", name: "date", value: t.date, required: true })),
      h("div", { class: "row" },
        field("Departure", h("input", { type: "time", name: "departure", value: t.departure })),
        field("Arrival", h("input", { type: "time", name: "arrival", value: t.arrival }))),
      h("div", { class: "row" },
        field("From", h("input", { type: "text", name: "from", value: t.from, list: "ports", autocomplete: "off" })),
        field("To", h("input", { type: "text", name: "to", value: t.to, list: "ports", autocomplete: "off" }))),
      portList(trips),
      h("div", { class: "row" },
        field("Distance (nm)", numberInput("distanceNm", t.distanceNm)),
        field("Engine hours", numberInput("engineHours", t.engineHours))),
      field("Wind direction", chipGroup(DIRECTIONS, windDirection || null, v => { windDirection = v || ""; }), false),
      field("Wind force (Bft)", chipGroup(BEAUFORT, windBft, v => { windBft = v; }), false),
      field("Crew", h("input", { type: "text", name: "crew", value: t.crew, autocomplete: "off" })),
      field("Notes", h("textarea", { name: "notes", rows: 4 }, t.notes)),
      h("div", { class: "actions" },
        h("a", { href: trip ? `#/trip/${trip.id}` : "#/", class: "btn ghost" }, "Cancel"),
        h("button", { type: "submit", class: "btn primary" }, "Save trip"))
    )
  );
}

function detailView(trip) {
  const speed = averageSpeed(trip);
  function remove() {
    if (!confirm("Delete this trip? This cannot be undone.")) return;
    saveTrips(loadTrips().filter(x => x.id !== trip.id));
    location.hash = "#/";
  }
  return h("section", { class: "detail" },
    h("a", { href: "#/", class: "back" }, "← All trips"),
    h("h1", {}, route(trip)),
    h("p", { class: "trip-date" }, fmtDate(trip.date)),
    h("dl", { class: "facts" },
      fact("Departure", trip.departure || "–"),
      fact("Arrival", trip.arrival || "–"),
      fact("Duration", fmtDuration(durationMinutes(trip))),
      fact("Distance", trip.distanceNm != null ? `${fmtNum(trip.distanceNm)} nm` : "–"),
      fact("Average speed", speed != null ? `${fmtNum(speed)} kn` : "–"),
      fact("Wind", fmtWind(trip)),
      fact("Engine hours", fmtNum(trip.engineHours)),
      fact("Crew", trip.crew || "–")),
    trip.notes ? h("div", { class: "notes" }, trip.notes) : null,
    h("div", { class: "actions" },
      h("button", { type: "button", class: "btn danger", onclick: remove }, "Delete"),
      h("a", { href: `#/edit/${trip.id}`, class: "btn primary" }, "Edit"))
  );
}

function fact(label, value) {
  return h("div", { class: "fact" }, h("dt", {}, label), h("dd", {}, value));
}

const CSV_COLUMNS = [
  { label: "Date", get: t => t.date },
  { label: "Departure", get: t => t.departure },
  { label: "Arrival", get: t => t.arrival },
  { label: "From", get: t => t.from },
  { label: "To", get: t => t.to },
  { label: "Distance (nm)", get: t => t.distanceNm, number: true },
  { label: "Duration (h)", get: t => { const m = durationMinutes(t); return m == null ? null : m / 60; }, number: true },
  { label: "Avg speed (kn)", get: averageSpeed, number: true },
  { label: "Wind direction", get: t => t.windDirection },
  { label: "Wind (Bft)", get: t => t.windBft, number: true },
  { label: "Engine hours", get: t => t.engineHours, number: true },
  { label: "Crew", get: t => t.crew },
  { label: "Notes", get: t => t.notes }
];

function toCsv(trips, style) {
  const sep = style === "european" ? ";" : ",";
  const num = n => {
    if (n == null) return "";
    const s = String(Math.round(n * 100) / 100);
    return style === "european" ? s.replace(".", ",") : s;
  };
  const cell = v => {
    const s = v == null ? "" : String(v);
    return s.includes(sep) || /["\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = [CSV_COLUMNS.map(c => c.label)];
  for (const t of oldestFirst(trips)) {
    rows.push(CSV_COLUMNS.map(c => c.number ? num(c.get(t)) : c.get(t)));
  }
  return "﻿" + rows.map(r => r.map(cell).join(sep)).join("\r\n");
}

async function deliverFile(name, content, type) {
  const file = new File([content], name, { type });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (e) {
      if (e.name === "AbortError") return;
    }
  }
  const url = URL.createObjectURL(file);
  const a = h("a", { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function isValidTrip(t) {
  return t && typeof t.id === "string" && typeof t.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(t.date);
}

async function restoreBackup(file, status) {
  try {
    const data = JSON.parse(await file.text());
    const incoming = (Array.isArray(data) ? data : data.trips || []).filter(isValidTrip);
    if (!incoming.length) {
      status.textContent = "No trips found in that file.";
      return;
    }
    if (!confirm(`Restore ${incoming.length} trips from this backup? Trips with the same ID will be replaced.`)) return;
    const merged = new Map(loadTrips().map(t => [t.id, t]));
    for (const t of incoming) merged.set(t.id, t);
    saveTrips([...merged.values()]);
    status.textContent = `Restored ${incoming.length} trips.`;
  } catch {
    status.textContent = "That file couldn't be read. Is it a Sailosaur backup?";
  }
}

function segmented(name, options, current, onChange) {
  return h("div", { class: "segmented" },
    options.map(([value, label]) => h("label", {},
      h("input", { type: "radio", name, value, checked: current === value, onchange: () => onChange(value) }),
      h("span", {}, label))));
}

function dataView() {
  const trips = loadTrips();
  const settings = loadSettings();
  const status = h("p", { class: "status", "aria-live": "polite" });
  const stamp = today();

  const styleChoice = segmented("csvStyle",
    [["european", "European (1,5 ; )"], ["international", "International (1.5 , )"]],
    settings.csvStyle, value => updateSetting("csvStyle", value));

  const themeChoice = segmented("theme",
    [["auto", "Auto"], ["light", "Light"], ["dark", "Dark"]],
    settings.theme, value => { updateSetting("theme", value); applyTheme(); });

  const fileInput = h("input", {
    type: "file", accept: ".json,application/json", class: "hidden",
    onchange: e => { if (e.target.files[0]) restoreBackup(e.target.files[0], status); e.target.value = ""; }
  });

  const exportCsv = list => deliverFile(`sailosaur-${stamp}.csv`, toCsv(list, loadSettings().csvStyle), "text/csv");

  return h("section", {},
    h("h1", {}, "Data"),
    h("p", { class: "hint" }, `${trips.length} trips are stored on this iPad only. Make a backup now and then.`),
    h("div", { class: "card" },
      h("h2", {}, "Appearance"),
      field("Mode", themeChoice, false)),
    h("div", { class: "card" },
      h("h2", {}, "Export for spreadsheets"),
      field("Number format", styleChoice, false),
      h("div", { class: "actions" },
        h("button", { type: "button", class: "btn", onclick: () => exportCsv(trips.filter(t => yearOf(t) === selectedYear)) }, `Season ${selectedYear} as CSV`),
        h("button", { type: "button", class: "btn", onclick: () => exportCsv(trips) }, "All trips as CSV"))),
    h("div", { class: "card" },
      h("h2", {}, "Backup"),
      h("div", { class: "actions" },
        h("button", {
          type: "button", class: "btn primary",
          onclick: () => deliverFile(`sailosaur-backup-${stamp}.json`,
            JSON.stringify({ app: "sailosaur", version: 1, exportedAt: new Date().toISOString(), trips }, null, 2),
            "application/json")
        }, "Save backup"),
        h("button", { type: "button", class: "btn", onclick: () => fileInput.click() }, "Restore backup"),
        fileInput),
      status)
  );
}

applyTheme();
window.addEventListener("hashchange", render);
render();

if (navigator.storage && navigator.storage.persist) navigator.storage.persist();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("sw.js"));
}
