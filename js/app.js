"use strict";

const $ = (s) => document.querySelector(s),
  esc = (v) =>
    String(v ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    ),
  iso = (d) =>
    [
      d.getFullYear(),
      String(d.getMonth() + 1).padStart(2, "0"),
      String(d.getDate()).padStart(2, "0"),
    ].join("-"),
  localDT = (d) =>
    iso(d) +
    "T" +
    String(d.getHours()).padStart(2, "0") +
    ":" +
    String(d.getMinutes()).padStart(2, "0"),
  today = () => iso(new Date()),
  now = () => localDT(new Date()),
  dateName = (s) =>
    s
      ? new Date(s.slice(0, 10) + "T12:00").toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
      : "—",
  uid = () => crypto.randomUUID?.() || Math.random().toString(36).slice(2),
  minutes = (a, b) =>
    a && b ? Math.max(0, (new Date(b) - new Date(a)) / 60000) : 0,
  fmt = (n) =>
    `${Math.floor(n / 60)}h ${String(Math.round(n % 60)).padStart(2, "0")}m`,
  download = (name, blob) => {
    const url = URL.createObjectURL(blob),
      a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

function toast(message, type = "success") {
  let host = document.getElementById("toastHost");

  if (!host) {
    host = document.createElement("div");
    host.id = "toastHost";
    host.setAttribute("role", "status");
    host.setAttribute("aria-live", "polite");
    document.body.append(host);
  }

  const el = document.createElement("div");
  el.className = "toast-message " + type;
  el.textContent = message;
  host.append(el);
  setTimeout(() => {
    el.classList.add("closing");
    setTimeout(() => el.remove(), 240);
  }, 3200);
}

const statuses = ["Backlog", "In Progress", "QA", "Staging", "Production"],
  kinds = [
    "Feature",
    "Bug",
    "Hotfix",
    "Refactor",
    "Fix",
    "Chore",
    "Docs",
    "Test",
    "Perf",
    "Build",
    "CI",
  ],
  colors = {
    Feature: "#4187ce",
    Bug: "#e05b58",
    Hotfix: "#d78334",
    Refactor: "#9264be",
    Fix: "#d65d6f",
    Chore: "#7a8795",
    Docs: "#3a9d8b",
    Test: "#7f9c32",
    Perf: "#c39b2d",
    Build: "#6978bc",
    CI: "#9d6e9d",
  },
  cc = {
    Feature: "feat",
    Bug: "fix",
    Hotfix: "fix",
    Refactor: "refactor",
    Fix: "fix",
    Chore: "chore",
    Docs: "docs",
    Test: "test",
    Perf: "perf",
    Build: "build",
    CI: "ci",
  };

const sample = {
  clients: [],
  projects: [],
  people: [],
  tasks: [],
  archivedTasks: [],
  attendance: [],
  activity: [],
  meetings: [],
};

const taskColors = { yellow: "Yellow", green: "Green", blue: "Blue", red: "Red" };

function normalize(raw) {
  const d = structuredClone(raw || sample);

  for (const k of Object.keys(sample)) if (!Array.isArray(d[k])) d[k] = [];

  for (const p of d.projects) {
    if (!p.clientId) {
      let c = d.clients.find((x) => x.name === p.client);

      if (!c && p.client) {
        c = { id: uid(), name: p.client, contact: "", description: "" };
        d.clients.push(c);
      }
      p.clientId = c?.id || "";
    }
    p.modules = Array.isArray(p.modules) ? p.modules : [];
  }

  for (const t of d.tasks) {
    t.datetime = t.datetime ?? (t.date ? t.date + "T09:00" : now());
    t.description = t.description ?? t.notes ?? "";
    t.descriptionFree = t.descriptionFree || "";
    t.controlItems = Array.isArray(t.controlItems)
      ? t.controlItems.filter((item) => item && typeof item.text === "string")
          .map((item) => ({ text: item.text, checked: Boolean(item.checked) }))
      : [];
    t.kind = t.kind || "Chore";
    t.module = t.module || "";
    if (typeof t.group === "string") t.group = t.group.trim();
    else delete t.group;
    t.branches = Array.isArray(t.branches) ? t.branches : [];
    t.pullRequests = Array.isArray(t.pullRequests) ? t.pullRequests.filter(pullRequestLabel) : [];
    if (!Object.hasOwn(taskColors, t.color)) delete t.color;
    if (!t.group || !Object.hasOwn(taskColors, t.groupColor)) delete t.groupColor;
  }

  for (const a of d.activity) {
    a.title = a.title || a.description?.slice(0, 80) || "Activity";
    a.start = a.start || (a.date || today()) + "T" + (a.time || "09:00");
    a.end = a.end || a.start;
    a.description = a.description || "";
    a.taskId = a.taskId || "";
    a.peopleIds = Array.isArray(a.peopleIds) ? a.peopleIds : [];
  }

  for (const m of d.meetings) {
    m.start = m.start || (m.date || today()) + "T" + (m.time || "09:00");
    m.end = m.end || m.start;
    m.description = m.description || m.notes || "";
    m.peopleIds = Array.isArray(m.peopleIds) ? m.peopleIds : [];
  }

  return d;
}

// data.json is the only persistent source of Worklog records.
let data = normalize(sample);
let saving = Promise.resolve();
let ready = false;

async function loadData() {
  const response = await fetch("/api/data", { cache: "no-store" });
  if (!response.ok)
    throw new Error(`Unable to read data.json (${response.status})`);
  data = normalize(await response.json());
  ready = true;
  render();
}

async function save() {
  if (!ready) {
    toast("Data is not loaded yet.", "error");
    return false;
  }
  const payload = JSON.stringify(data, null, 2);
  const operation = saving
    .catch(() => { })
    .then(async () => {
      const response = await fetch("/api/data", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: payload,
      });
      if (!response.ok) {
        const detail = await response.text();
        throw new Error(detail || `HTTP ${response.status}`);
      }
    });
  saving = operation;
  try {
    await operation;
    return true;
  } catch (error) {
    console.error("Unable to save data.json:", error);
    toast("Unable to save data.json: " + error.message, "error");
    return false;
  }
}

async function persistChange(change, successMessage) {
  if (!ready) return false;
  const previous = structuredClone(data);
  change();
  if (!(await save())) {
    data = previous;
    render();
    return false;
  }
  render();
  if (successMessage) toast(successMessage);
  return true;
}

let tab = "overview",
  subProjects = "clients",
  subMeetings = "meetings",
  month = new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  selected = today(),
  usingDefaultMonth = true,
  taskMonths = new Set([today().slice(0, 7)]),
  taskProjects = new Set(),
  taskKinds = new Set(),
  taskColorFilters = new Set(),
  collapsedTaskStacks = new Set(),
  taskQuery = "",
  reportMonth = today().slice(0, 7),
  docsFolder = null,
  docsFiles = new Map(),
  docsCurrent = "";

const project = (id) => data.projects.find((p) => p.id === id),
  client = (id) => data.clients.find((c) => c.id === id),
  projectName = (id) => project(id)?.name || "—",
  clientName = (id) => client(id)?.name || "—",
  taskName = (id) => data.tasks.find((t) => t.id === id)?.title || data.archivedTasks.find((t) => t.id === id)?.title || "—",
  attendance = (d) => data.attendance.find((a) => a.date === d),
  attMins = (a) =>
    a?.start && a?.end
      ? Math.max(
        0,
        Number(a.end.slice(0, 2)) * 60 +
        Number(a.end.slice(3)) -
        (Number(a.start.slice(0, 2)) * 60 + Number(a.start.slice(3))) -
        Number(a.breakMin || 0),
      )
      : 0,
  kindTag = (k) =>
    `<span class="tag kind"><i class="kind-dot" style="--kind-color:${colors[k] || "#8c98a9"}"></i>${esc(k)}</span>`,
  btn = (label, action, primary = false) =>
    `<button class="btn ${primary ? "primary" : ""}" data-action="${action}">${label}</button>`,
  heading = (title, actions = "") =>
    `<div class="toolbar"><h1>${title}</h1><div class="actions">${actions}</div></div>`,
  field = (
    label,
    name,
    type = "text",
    value = "",
    options = [],
    wide = false,
    extra = "",
  ) =>
    `<label class="field ${wide ? "wide" : ""}">${label}${type === "textarea" ? `<textarea id="${name}" class="${extra}" name="${name}">${esc(value)}</textarea>` : type === "select" ? `<select id="${name}" name="${name}">${options.map(([v, t]) => `<option value="${esc(v)}" ${String(v) === String(value) ? "selected" : ""}>${esc(t)}</option>`).join("")}</select>` : `<input type="${type}" id="${name}" name="${name}" value="${esc(value)}" ${extra}>`}</label>`,
  projectOptions = () =>
    data.projects.map((p) => [p.id, p.code + " · " + p.name]),
  clientOptions = () => data.clients.map((c) => [c.id, c.name]);

function render() {
  document
    .querySelectorAll("#nav button")
    .forEach((b) => b.classList.toggle("active", b.dataset.tab === (tab === "archive" ? "tasks" : tab)));
  ({ overview, projects, tasks, archive, git, activity, meetings, reports, docs })[
    tab
  ]();
}

const punchSteps = [
  ["start", "Clock in"],
  ["breakStart", "Start break"],
  ["breakEnd", "End break"],
  ["end", "Clock out"],
];

let attendanceSaving = Promise.resolve();

function attendanceActions(record) {
  const next = record?.end || record?.mode === "Off"
    ? null
    : punchSteps.find(([key]) => !record?.[key]);
  const button = (label, action, primary = false) =>
    `<button type="button" class="btn ${primary ? "primary" : ""}" data-action="${action}">${label}</button>`;
  return (record ? button("Delete attendance", "deleteAttendance") : "") +
    (selected === today() && next ? button(next[1], "punchAttendance", true) : "");
}

function attendancePanel() {
  const record = attendance(selected);
  return `<section class="card panel"><h3>${dateName(selected)} · Attendance</h3>
    <form id="attendanceForm">
      <div class="attendance-fields">
        ${field("Work mode", "mode", "select", record?.mode || "Remote",
          ["Office", "Remote", "Off"].map((name) => [name, name]))}
        ${punchSteps.map(([key, label]) => field(label, key, "time", record?.[key])).join("")}
        ${field("Break (minutes)", "breakMin", "number", record?.breakMin ?? 0, [], false, 'min="0" step="1"')}
      </div>
      ${field("Notes", "notes", "textarea", record?.notes)}
    </form><div id="attendanceActions" class="formfoot">${attendanceActions(record)}</div></section>`;
}

function queueAttendance(change) {
  const operation = attendanceSaving.then(change);
  attendanceSaving = operation.catch(console.error);
  return operation;
}

function saveAttendance(form, date, changedField) {
  if (!form.reportValidity()) return;
  const values = Object.fromEntries(new FormData(form));
  const { start, breakStart, breakEnd, end } = values;
  const punches = [start, breakStart, breakEnd, end].filter(Boolean);
  if ((!start && (breakStart || breakEnd || end)) || (breakEnd && !breakStart) ||
      punches.some((time, index) => index > 0 && time < punches[index - 1])) {
    toast("Enter clock-in first and keep punch times in order.", "error");
    return;
  }

  values.breakMin = Number(values.breakMin);
  if ((changedField === "breakStart" || changedField === "breakEnd") && breakStart && breakEnd) {
    values.breakMin = minutes(date + "T" + breakStart, date + "T" + breakEnd);
    form.elements.breakMin.value = values.breakMin;
  }
  if (end && values.breakMin > minutes(date + "T" + start, date + "T" + end)) {
    toast("Break cannot exceed the time between clock in and clock out.", "error");
    return;
  }

  return queueAttendance(async () => {
    if (!ready) return;
    const record = attendance(date);
    const previousValues = { mode: "Remote", ...record, breakMin: Number(record?.breakMin || 0) };
    if (Object.entries(values).every(([key, value]) => value === (previousValues[key] ?? ""))) return;
    const updated = { ...record, date, ...values };
    if (record) data.attendance[data.attendance.indexOf(record)] = updated;
    else data.attendance.push(updated);

    if (!(await save())) {
      const index = data.attendance.indexOf(updated);
      if (index !== -1) {
        if (record) data.attendance[index] = record;
        else data.attendance.splice(index, 1);
      }
      return;
    }

    if (tab === "overview") {
      $(".metrics").outerHTML = overviewMetrics();
      if (updated.mode !== record?.mode || punchSteps.some(([key]) => updated[key] !== record?.[key])) {
        const day = $(`[data-date="${date}"]`);
        if (day) {
          const badges = day.querySelector(".attendance-badges");
          if (badges) badges.outerHTML = attendanceBadges(updated);
          else day.querySelector(".daynum").insertAdjacentHTML("afterend", attendanceBadges(updated));
          day.setAttribute("aria-describedby", `attendance-times-${date}`);
          day.classList.toggle("day-off", updated.mode === "Off");
          const label = day.getAttribute("aria-label");
          const suffix = label.slice(dateName(date).length).replace(/^, Holiday/, "");
          day.setAttribute("aria-label", dateName(date) + (updated.mode === "Off" ? ", Holiday" : "") + suffix);
        }
      }
      if (selected === date) {
        const actions = attendanceActions(updated);
        if ($("#attendanceActions").innerHTML !== actions) $("#attendanceActions").innerHTML = actions;
      }
    }
  });
}

function overviewMetrics() {
  let rows = data.attendance.filter((a) =>
    a.date.startsWith(iso(month).slice(0, 7)),
  ),
    sum = (arr) => arr.reduce((n, a) => n + attMins(a), 0),
    office = rows.filter((a) => a.mode === "Office"),
    remote = rows.filter((a) => a.mode === "Remote");
  return `<div class="metrics"><div class="card metric"><label>Logged hours</label><strong>${fmt(sum(rows))}</strong><span>This month</span></div><div class="card metric"><label>Office days</label><strong>${office.length} <small>(${fmt(sum(office))})</small></strong><span>This month</span></div><div class="card metric"><label>Remote days</label><strong>${remote.length} <small>(${fmt(sum(remote))})</small></strong><span>This month</span></div><div class="card metric"><label>Active tasks</label><strong>${data.tasks.filter((t) => t.status !== "Production").length}</strong><span>All projects</span></div></div>`;
}

function overview() {
  const date = selected;
  $("#main").innerHTML =
    heading(
      "Overview",
      `${btn("‹", "prevMonth")}${btn("Today", "today")}${btn("›", "nextMonth")}<strong>${month.toLocaleDateString("en-US", { month: "long", year: "numeric" })}</strong>`,
    ) +
    `${overviewMetrics()}${calendar()}<div class="below">${attendancePanel()}<section class="card panel"><h3>Daily timeline</h3>${timeline()}</section></div>`;

  const form = $("#attendanceForm");
  form.onchange = (event) => saveAttendance(form, date, event.target.name);
  form.onsubmit = (event) => {
    event.preventDefault();
    saveAttendance(form, date);
  };
}

function workOnDate(date, start, end) {
  const midnight = date + "T00:00";
  return !!start && (start.startsWith(date) || (start < midnight && end > midnight));
}

function tasksOnDate(date) {
  return data.tasks.filter((task) => workOnDate(date, task.datetime, task.workEnd));
}

function activitiesOnDate(date) {
  return data.activity.filter((entry) => workOnDate(date, entry.start, entry.end));
}

function calendarWorkBar(date, kind, title, start, end) {
  const dayMinutes = 24 * 60;
  const minuteOfDay = (time) => Number(time.slice(11, 13)) * 60 + Number(time.slice(14, 16));
  const from = start.startsWith(date) ? minuteOfDay(start) : 0;
  const to = !end || end <= start ? from
    : end.startsWith(date) ? minuteOfDay(end)
    : dayMinutes;
  const range = to > from
    ? `${from === 0 ? "00:00" : start.slice(11, 16)}–${to === dayMinutes ? "24:00" : end.slice(11, 16)}`
    : start.slice(11, 16);
  return `<span class="day-work-track"><span class="day-work-bar ${kind}"
    style="--start:${from / dayMinutes * 100}%;--duration:${(to - from) / dayMinutes * 100}%"
    title="${esc(title + " · " + range)}"></span></span>`;
}

function attendanceBadges(record) {
  if (!record) return "";
  const times = punchSteps.map(([key, label]) => [record[key] || "—", label]);
  const description = times.map(([time, label]) => `${label}: ${time}`).join(", ");
  return `<span class="attendance-badges">
    <span class="chip ${esc(record.mode.toLowerCase())}">${esc(record.mode)}</span>
    <span class="chip attendance-times" role="img" id="attendance-times-${esc(record.date)}" title="${esc(description)}" aria-label="${esc(description)}">
      ${times.map(([time]) => `<span>${esc(time)}</span>`).join("")}
    </span>
  </span>`;
}

function calendar() {
  let start = new Date(month);
  start.setDate(1 - start.getDay());

  let weeks = Math.ceil(
    (new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate() +
      new Date(month).getDay()) /
    7,
  ),
    html =
      '<div class="card calendar"><div class="calhead">' +
      ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
        .map((s) => `<div>${s}</div>`)
        .join("") +
      '</div><div class="calgrid">';

  for (let i = 0; i < weeks * 7; i++) {
    let d = new Date(start);
    d.setDate(start.getDate() + i);

    let key = iso(d),
      a = attendance(key);

    const tasks = tasksOnDate(key);
    const activities = activitiesOnDate(key);
    const bars = [
      ...tasks.map((task) => calendarWorkBar(key, "is-task", task.title, task.datetime, task.workEnd)),
      ...activities.map((entry) => calendarWorkBar(key, "activity", entry.title, entry.start, entry.end)),
    ];
    html += `<button type="button" class="day ${a?.mode === "Off" ? "day-off" : ""} ${d.getMonth() !== month.getMonth() ? "outside" : ""} ${key === selected ? "selected" : ""} ${key === today() ? "today" : ""}" data-date="${key}" aria-pressed="${key === selected}" aria-label="${dateName(key)}${a?.mode === "Off" ? ", Holiday" : ""}, ${tasks.length} tasks, ${activities.length} activities"${a ? ` aria-describedby="attendance-times-${key}"` : ""}>
      <span class="daynum">${d.getDate()}</span>
      ${attendanceBadges(a)}
      ${bars.length ? `<span class="day-work-bars" aria-hidden="true">${bars.join("")}</span>` : ""}
      ${data.meetings.filter((meeting) => meeting.start.startsWith(key)).slice(0, 1).map(
        (meeting) => `<span class="chip">${esc(meeting.start.slice(11))} ${esc(meeting.title)}</span>`,
      ).join("")}
    </button>`;
  }

  return (
    html +
    '</div><div class="legend"><span><i class="dot" style="background:#7697d2"></i>Office</span><span><i class="dot" style="background:#62b78c"></i>Remote</span><span><i class="dot" style="background:#aa8dc9"></i>Off</span><span><i class="day-work-bar is-task"></i>Tasks</span><span><i class="day-work-bar activity"></i>Activities</span></div></div>'
  );
}

function timeline() {
  let items = [
    ...tasksOnDate(selected).map((task) => ({
      ...task,
      start: task.datetime.startsWith(selected) ? task.datetime : selected,
      type: "Task",
    })),
    ...activitiesOnDate(selected).map((entry) => ({
      ...entry,
      start: entry.start.startsWith(selected) ? entry.start : selected,
      type: "Activity",
    })),
    ...data.meetings
      .filter((m) => m.start.startsWith(selected))
      .map((m) => ({ ...m, type: "Meeting" })),
  ].sort((a, b) => a.start.localeCompare(b.start));

  return items.length
    ? `<div class="list">${items.map((x) => {
      const description = x.type === "Task"
        ? taskDescriptionHtml(x)
        : esc(String(x.description || "").trim());
      return `<div class="item card"><div class="itemtop"><strong>${x.start.length > 10 ? esc(x.start.slice(11)) + " · " : ""}${esc(x.title)}</strong><span class="tag">${x.type}</span></div>${description ? `<div class="description clamp">${description}</div>` : ""}<div class="muted">${esc(projectName(x.project))}</div></div>`;
    }).join("")}</div>`
    : '<div class="empty">No entries</div>';
}

function projects() {
  let tabs = `<div class="tabs"><button class="btn ${subProjects === "clients" ? "active" : ""}" data-sub="clients">Clients</button><button class="btn ${subProjects === "projects" ? "active" : ""}" data-sub="projects">Projects</button></div>`;
  $("#main").innerHTML =
    heading(
      "Projects",
      btn(
        subProjects === "clients" ? "+ Client" : "+ Project",
        subProjects === "clients" ? "newClient" : "newProject",
        true,
      ),
    ) +
    tabs +
    (subProjects === "clients"
   