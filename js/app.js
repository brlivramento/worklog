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
      ? `<div class="card tablewrap"><table class="datatable"><thead><tr><th>Client</th><th>Contact</th><th>Description</th><th></th></tr></thead><tbody>${data.clients.map((c) => `<tr><td><strong>${esc(c.name)}</strong></td><td>${esc(c.contact)}</td><td>${esc(c.description)}</td><td><button class="btn" data-edit="client:${c.id}">Edit</button></td></tr>`).join("")}</tbody></table></div>`
      : `<div class="card tablewrap"><table class="datatable"><thead><tr><th>Code</th><th>Project</th><th>Client</th><th>Modules</th><th>Tasks</th><th></th></tr></thead><tbody>${data.projects.map((p) => `<tr><td><span class="tag">${esc(p.code)}</span></td><td><strong>${esc(p.name)}</strong><div class="muted">${esc(p.description)}</div></td><td>${esc(clientName(p.clientId))}</td><td>${p.modules.map((m) => `<span class="tag">${esc(m)}</span>`).join("")}</td><td>${data.tasks.filter((t) => t.project === p.id).length}</td><td><button class="btn" data-edit="project:${p.id}">Edit</button></td></tr>`).join("")}</tbody></table></div>`);
}

function taskMonthOptions() {
  const months = new Set([today().slice(0, 7)]);
  for (const task of data.tasks) {
    const month = String(task.datetime || '').slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(month)) months.add(month);
  }
  return [...months].sort((a, b) => b.localeCompare(a)).map((value) => {
    const [year, month] = value.split('-').map(Number);
    const label = new Date(year, month - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
    return [value, label.charAt(0).toUpperCase() + label.slice(1)];
  });
}

function taskMultiSelect(id, label, options, selected) {
  return `<details class="task-multiselect" name="task-filters" id="${id}">
    <summary><span>${label}</span><span data-filter-count class="tag"${selected.size ? "" : " hidden"}>${selected.size}</span></summary>
    <fieldset class="task-multiselect-options" aria-label="${label}">
      ${options.map(([value, text]) => `<label>
        <input type="checkbox" value="${esc(value)}"${selected.has(value) ? " checked" : ""}>
        <span>${esc(text)}</span>
      </label>`).join("")}
      <button class="btn" type="button" data-clear-filter${selected.size ? "" : " disabled"}>Clear selection</button>
    </fieldset>
  </details>`;
}

function archive() {
  const rows = data.archivedTasks.map((task) => `
    <article class="card item" data-archived-id="${esc(task.id)}">
      <div class="itemtop">
        <div><strong>${esc(task.title)}</strong>
          <div class="muted">${esc(projectName(task.project))} · ${esc(task.status)} · ${esc(task.group)}</div>
        </div>
        <div class="actions">${btn("Restore", "restoreTask")}${btn("Delete permanently", "purgeTask")}</div>
      </div>
    </article>`);
  $("#main").innerHTML = heading("Archived tasks", btn("Back to tasks", "backToTasks")) +
    (rows.length ? `<div class="list">${rows.join("")}</div>` : '<p class="muted">No archived tasks.</p>');
}

async function changeTaskState(id, action) {
  const archiving = action === "archiveTask";
  const deleting = action === "purgeTask";
  const source = archiving ? data.tasks : data.archivedTasks;
  const index = source.findIndex((task) => task.id === id);
  if (index < 0) return false;
  const task = source[index];
  if (archiving && !window.confirm(`Archive “${task.title}”? You can restore it from Archived tasks.`)) return false;
  if (deleting && !window.confirm(`Permanently delete “${task.title}”? This cannot be undone.`)) return false;
  return persistChange(() => {
    source.splice(index, 1);
    if (archiving) data.archivedTasks.unshift(task);
    else if (!deleting) data.tasks.push(task);
  }, archiving ? "Task archived." : deleting ? "Task permanently deleted." : "Task restored.");
}

function tasks() {
  const filters = [
    ["taskMonthFilter", "Months", taskMonthOptions(), taskMonths],
    ["taskProject", "Projects", projectOptions(), taskProjects],
    ["taskKind", "Types", kinds.map((kind) => [kind, kind]), taskKinds],
    ["taskColorFilter", "Colors", [...Object.entries(taskColors), ["none", "No color"]], taskColorFilters],
  ];
  $("#main").innerHTML =
    heading("Tasks", btn(`Archived (${data.archivedTasks.length})`, "showArchive") + btn("+ Task", "newTask", true)) +
    `<div class="filters task-filters">
      <input id="taskSearch" aria-label="Search tasks" placeholder="Search tasks" value="${esc(taskQuery)}">
      ${filters.map((filter) => taskMultiSelect(...filter)).join("")}
    </div><div id="board" class="board"></div>`;

  $("#taskSearch").oninput = (e) => {
    taskQuery = e.target.value;
    drawBoard();
  };
  for (const [id, , , selected] of filters) {
    const filter = $(`#${id}`);
    const count = filter.querySelector("[data-filter-count]");
    const clear = filter.querySelector("[data-clear-filter]");
    const boxes = filter.querySelectorAll("input[type=checkbox]");

    const refresh = () => {
      selected.clear();
      for (const box of boxes) if (box.checked) selected.add(box.value);
      count.textContent = selected.size;
      count.hidden = !selected.size;
      clear.disabled = !selected.size;
      drawBoard();
    };
    filter.onchange = refresh;
    clear.onclick = () => {
      for (const box of boxes) box.checked = false;
      refresh();
      filter.querySelector("summary").focus();
    };
    filter.onkeydown = (event) => {
      if (event.key === "Escape" && filter.open) {
        filter.open = false;
        filter.querySelector("summary").focus();
      }
    };
  }
  drawBoard();
}

function taskColorButtons(color, group = false) {
  return Object.entries(taskColors)
    .map(([value, label]) => `<button type="button" class="task-color-dot" data-task-color="${value}" aria-pressed="${color === value}" aria-label="${label} ${group ? "group" : "task"} marker" title="${label} ${group ? "group" : "task"} marker"></button>`)
    .join("");
}

function pullRequestLabel(url) {
  const match = typeof url === "string" &&
    url.match(/^https:\/\/github\.com\/[\w.-]+\/([\w.-]+)\/pull\/(\d+)\/?$/i);
  return match ? `${match[1]} #${match[2]}` : "";
}

const taskDescriptionSections = ["Problema", "Cenário", "Esperado", "Solução"];

function taskDescriptionFields(description = "", freeText = "") {
  const sections = description.split(/^\*\*(Problema|Cenário|Esperado|Solução):\*\*\s*$/m);
  const values = { Problema: sections[0].trim() };
  for (let i = 1; i < sections.length; i += 2) {
    values[sections[i]] = sections[i + 1].trim();
  }
  return `<fieldset class="field wide task-description"><legend>Description</legend>
    <div class="task-description-tabs" role="tablist" aria-label="Description format">
      <button type="button" class="btn active" role="tab" aria-selected="true" aria-controls="taskDescriptionFreePanel" data-description-tab="free">Free text</button>
      <button type="button" class="btn" role="tab" aria-selected="false" aria-controls="taskDescriptionFieldsPanel" data-description-tab="fields">Structured fields</button>
    </div>
    <div id="taskDescriptionFreePanel" class="task-description-panel" role="tabpanel">
      <label class="field"><span>Notes</span><textarea name="descriptionFree" rows="4" placeholder="Add any context without using the fixed fields">${esc(freeText)}</textarea></label>
    </div>
    <div id="taskDescriptionFieldsPanel" class="task-description-panel" role="tabpanel" hidden>
      ${taskDescriptionSections.map((section, index) => `<label class="field">
        <strong>${section}:</strong>
        <textarea name="descriptionSection${index}" rows="2">${esc(values[section] || "")}</textarea>
      </label>`).join("")}
    </div>
  </fieldset>`;
}

function taskControlItems(items = []) {
  return `<fieldset class="field wide task-control-items"><legend>Control items <span class="muted">(optional, for guidance only)</span></legend>
    <div id="taskControlItemList" class="task-control-list">${items.map((item) => `<div class="task-control-row">
      <input type="checkbox" name="controlItemChecked" aria-label="Mark control item as checked"${item.checked ? " checked" : ""}>
      <input type="text" name="controlItemText" aria-label="Control item" placeholder="Add an optional reminder" value="${esc(item.text)}">
      <button type="button" class="btn" data-remove-control-item>Remove</button>
    </div>`).join("")}</div>
    <button type="button" class="btn" id="addControlItem">+ Add control item</button>
  </fieldset>`;
}

function taskDescriptionHtml(task) {
  const freeText = String(task.descriptionFree || "").trim();
  if (freeText) return esc(freeText);

  const description = String(task.description || "").trim();
  if (!description) return "";

  const sections = description.split(/^\*\*(Problema|Cenário|Esperado|Solução):\*\*\s*$/m);
  if (sections.length === 1) return esc(description);

  const filledSections = [];
  if (sections[0].trim()) filledSections.push(esc(sections[0].trim()));
  for (let i = 1; i < sections.length; i += 2) {
    const value = sections[i + 1].trim();
    if (value) filledSections.push(`<strong>${esc(sections[i])}:</strong>\n${esc(value)}`);
  }
  return filledSections.join("\n\n");
}

function taskBadges(tasks) {
  const kinds = new Set(), projects = new Set(), dates = new Set();
  for (const task of tasks) {
    if (task.kind) kinds.add(task.kind);
    const code = project(task.project)?.code;
    if (code) projects.add(code);
    const date = (task.datetime || task.requestDate || "").slice(0, 10);
    if (date) dates.add(date);
  }
  const dateTags = [...dates].sort().map((date) => {
    const [, month, day] = date.split("-");
    return `<time class="tag" datetime="${esc(date)}" title="${esc(date)}">${esc(day)}/${esc(month)}</time>`;
  });
  return `<span class="task-badges">${[...kinds].map(kindTag).join("")}${[...projects].map((code) => `<span class="tag">${esc(code)}</span>`).join("")}${dateTags.join("")}</span>`;
}

function taskCard(task, stacked = false) {
  const title = esc(task.module ? `${task.module} · ${task.title}` : task.title);
  const edit = `<button class="btn" data-edit="task:${esc(task.id)}" aria-label="Edit ${esc(task.title)}">Edit</button>`;
  const tags = taskBadges([task]);
  const description = taskDescriptionHtml(task);
  const metadata = `${description ? `<div class="description clamp">${description}</div>` : ""}
    ${task.controlItems.length ? `<div class="task-card-controls" aria-label="Guidance checklist">${task.controlItems.map((item, index) => `<label><input type="checkbox" data-task-control="${index}" aria-label="Mark ${esc(item.text)} as checked"${item.checked ? " checked" : ""}> <span>${esc(item.text)}</span></label>`).join("")}</div>` : ""}
    <div class="muted">${esc(task.datetime.replace("T", " ") || "No start date")}</div>
    <div>${task.branches.map((branch) => `<span class="tag mono">${esc(branch)}</span>`).join("")}</div>`;
  const pullRequests = task.pullRequests.length ? `<div class="task-pr-links">${task.pullRequests.map((url) =>
    `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(pullRequestLabel(url))}</a>`
  ).join("")}</div>` : "";
  const footer = `<div class="taskfooter"><span class="muted">${esc(projectName(task.project))}</span>
    <div class="task-actions">${taskColorButtons(task.color)}${stacked ? "" : edit}</div></div>`;
  return `<div class="task${stacked ? " task-stacked" : ""}" draggable="true" data-task="${esc(task.id)}" data-color="${esc(task.color || "")}">
    ${stacked
      ? `<div class="task-stack-card-title"><strong>${title}</strong>${edit}</div>
         <details class="task-stack-details"><summary>Details</summary>${tags}${metadata}${pullRequests}${footer}</details>`
      : `${tags}<strong>${title}</strong>${metadata}${pullRequests}${footer}`}
  </div>`;
}

function taskBlocks(tasks) {
  const items = new Map();
  for (const task of tasks) {
    const name = task.group || "";
    const key = name ? name.toLowerCase() : Symbol();
    if (!items.has(key)) items.set(key, { name, tasks: [] });
    items.get(key).tasks.push(task);
  }
  return [...items.values()];
}

function taskGroupColor(name) {
  return name && data.tasks.find((task) => task.group?.toLowerCase() === name.toLowerCase() && task.groupColor)?.groupColor;
}

function taskStacks(tasks, status) {
  return taskBlocks(tasks).map(({ name, tasks }) => {
    if (!name) return taskCard(tasks[0]);
    const stackKey = JSON.stringify([status, name.toLowerCase()]);
    const color = taskGroupColor(name);
    return `<details class="task-stack" data-stack="${esc(stackKey)}" data-color="${esc(color || "")}"${collapsedTaskStacks.has(stackKey) ? "" : " open"}>
        <summary class="task-stack-header" draggable="true"><strong>${esc(name)}</strong><span class="tag">${tasks.length}</span>${taskBadges(tasks)}</summary>
        <div class="task-stack-colors" aria-label="Group color">${taskColorButtons(color, true)}</div>
        ${tasks.map((task) => taskCard(task, true)).join("")}
      </details>`;
  }).join("");
}

function tasksInStack(key) {
  return data.tasks.filter((task) => task.group &&
    JSON.stringify([task.status, task.group.toLowerCase()]) === key);
}

function boardDropTarget(event, lane, movingStack) {
  const stack = event.target.closest(".task-stack");
  const card = event.target.closest("[data-task]");
  const block = stack || card;
  if (!block) {
    const next = [...lane.children].find((child) =>
      child.matches(".task-stack, [data-task]") && event.clientY < child.getBoundingClientRect().top);
    if (!next) return { element: lane, position: "end" };
    return { element: next, position: "before", task: next.dataset.task, stack: next.dataset.stack };
  }

  const rect = block.getBoundingClientRect();
  const y = event.clientY - rect.top;
  const edge = Math.min(12, rect.height / 4);
  if (!movingStack && stack && y >= edge && y <= rect.height - edge) {
    if (!card) return { element: stack, position: "inside", stack: stack.dataset.stack };
    const cardRect = card.getBoundingClientRect();
    return {
      element: card,
      position: event.clientY < cardRect.top + cardRect.height / 2 ? "before" : "after",
      task: card.dataset.task,
      stack: stack.dataset.stack,
    };
  }
  return {
    element: block,
    position: y < rect.height / 2 ? "before" : "after",
    task: stack ? undefined : card.dataset.task,
    stack: stack?.dataset.stack,
  };
}

function moveBoardTasks(tasks, moving, status, target, movingStack) {
  if (target.task && moving.some((task) => task.id === target.task)) return false;
  const targetStack = target.stack ? tasksInStack(target.stack) : [];
  if (movingStack && targetStack.some((task) => moving.includes(task))) return false;
  if (target.position === "inside" && targetStack.length === 1 && targetStack[0] === moving[0]) return false;

  const movingSet = new Set(moving);
  const remaining = tasks.filter((task) => !movingSet.has(task));
  const blocks = taskBlocks(remaining.filter((task) => task.status === status));
  const inside = !movingStack && targetStack.length && (target.task || target.position === "inside");
  const name = movingStack ? moving[0].group : inside ? targetStack[0].group : "";
  const color = taskGroupColor(name);

  let blockIndex = blocks.findIndex((block) =>
    target.stack
      ? block.name?.toLowerCase() === targetStack[0]?.group.toLowerCase()
      : block.tasks.some((task) => task.id === target.task),
  );
  for (const task of moving) {
    task.status = status;
    task.group = name;
    if (color) task.groupColor = color;
    else delete task.groupColor;
  }

  if (inside && blockIndex >= 0) {
    const siblings = blocks[blockIndex].tasks;
    const index = siblings.findIndex((task) => task.id === target.task);
    siblings.splice(index < 0 ? siblings.length : index + (target.position === "after" ? 1 : 0), 0, ...moving);
  } else {
    if (movingStack) {
      const duplicate = blocks.findIndex((block) => block.name?.toLowerCase() === name.toLowerCase());
      if (duplicate >= 0) {
        moving = [...blocks[duplicate].tasks, ...moving];
        blocks.splice(duplicate, 1);
        if (duplicate < blockIndex) blockIndex--;
      }
    }
    const position = blockIndex < 0 ? blocks.length : blockIndex + (target.position === "after" ? 1 : 0);
    blocks.splice(position, 0, { name, tasks: moving });
  }

  tasks.splice(0, tasks.length, ...remaining.filter((task) => task.status !== status),
    ...blocks.flatMap((block) => block.tasks));
  return true;
}

function drawBoard() {
  const query = taskQuery.trim().toLowerCase();
  $("#board").innerHTML = statuses
    .map((s) => {
      const rows = data.tasks.filter(
        (t) =>
          t.status === s &&
          (!t.datetime || !taskMonths.size || taskMonths.has(String(t.datetime || "").slice(0, 7))) &&
          (!taskProjects.size || taskProjects.has(t.project)) &&
          (!taskKinds.size || taskKinds.has(t.kind)) &&
          (!taskColorFilters.size || taskColorFilters.has(t.color || "none")) &&
          [t.title, t.descriptionFree, t.description, t.module, t.group, ...t.controlItems.map((item) => item.text), ...t.branches, ...t.pullRequests]
            .join(" ")
            .toLowerCase()
            .includes(query),
      );

      return `<section class="lane" data-status="${s}"><div class="lanehead">${s}<span class="muted">${rows.length}</span></div>${taskStacks(rows, s)}</section>`;
    })
    .join("");
  const stackDragType = "application/x-worklog-task-stack";
  const taskDragType = "application/x-worklog-task";
  let highlight;
  function clearHighlight() {
    if (highlight) delete highlight.dataset.dropPosition;
    highlight = null;
  }

  const board = $("#board");
  board.ondragend = clearHighlight;
  board.ondragleave = (event) => {
    if (!board.contains(event.relatedTarget)) clearHighlight();
  };
  board.querySelectorAll(".task-stack").forEach((stack) => {
    const key = stack.dataset.stack;
    stack.ontoggle = () => {
      if (stack.open) collapsedTaskStacks.delete(key);
      else collapsedTaskStacks.add(key);
    };
    stack.querySelector(".task-stack-header").ondragstart = (event) => {
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData(stackDragType, key);
    };
  });
  board.querySelectorAll(".task[draggable]").forEach((card) => {
    card.ondragstart = (event) => {
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData(taskDragType, card.dataset.task);
    };
  });
  board.querySelectorAll(".lane").forEach((lane) => {
    lane.ondragover = (event) => {
      const movingStack = event.dataTransfer.types.includes(stackDragType);
      if (!movingStack && !event.dataTransfer.types.includes(taskDragType)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      const target = boardDropTarget(event, lane, movingStack);
      clearHighlight();
      highlight = target.element;
      highlight.dataset.dropPosition = target.position;
    };
    lane.ondrop = async (event) => {
      clearHighlight();
      const stackKey = event.dataTransfer.getData(stackDragType);
      const taskId = event.dataTransfer.getData(taskDragType);
      if (!stackKey && !taskId) return;
      event.preventDefault();
      const target = boardDropTarget(event, lane, Boolean(stackKey));
      const moving = stackKey ? tasksInStack(stackKey) : data.tasks.filter((task) => task.id === taskId);
      if (!moving.length) return;
      await persistChange(() => moveBoardTasks(data.tasks, moving, lane.dataset.status, target, Boolean(stackKey)));
    };
  });
}

function activity() {
  let items = [...data.activity].sort((a, b) => b.start.localeCompare(a.start));
  $("#main").innerHTML =
    heading("Activity Log", btn("+ Activity", "newActivity", true)) +
    `<div class="list">${items.map((a) => `<article class="card item"><div class="itemtop"><div><strong>${esc(a.title)}</strong><div class="muted">${esc(a.start.replace("T", " "))} – ${esc(a.end.replace("T", " "))} · ${fmt(minutes(a.start, a.end))} · ${esc(projectName(a.project))}</div></div><button class="btn" data-edit="activity:${a.id}">Edit</button></div><div class="description clamp">${esc(a.description)}</div>${a.taskId ? `<span class="tag">Task: ${esc(taskName(a.taskId))}</span>` : ""}${a.peopleIds.length ? `<div>${peopleTags(a.peopleIds)}</div>` : ""}</article>`).join("")}</div>`;
}

function peopleSelect(selectedIds = []) {
  const options = data.people.map((person) =>
    `<option value="${esc(person.id)}"${selectedIds.includes(person.id) ? " selected" : ""}>${esc(person.name)}</option>`,
  ).join("") || '<option disabled>No people registered</option>';
  return `<label class="field wide">People (optional)
    <select name="peopleIds" multiple size="4">${options}</select>
  </label>`;
}

function peopleTags(ids) {
  return ids.map((id) => `<span class="tag">${esc(data.people.find((person) => person.id === id)?.name || "Unknown")}</span>`).join("");
}

function meetings() {
  let tabs = `<div class="tabs"><button class="btn ${subMeetings === "meetings" ? "active" : ""}" data-sub="meetings">Meetings</button><button class="btn ${subMeetings === "people" ? "active" : ""}" data-sub="people">People</button></div>`;
  $("#main").innerHTML =
    heading(
      "Meetings",
      btn(
        subMeetings === "meetings" ? "+ Meeting" : "+ Person",
        subMeetings === "meetings" ? "newMeeting" : "newPerson",
        true,
      ),
    ) +
    tabs +
    (subMeetings === "people"
      ? `<div class="card tablewrap"><table class="datatable"><thead><tr><th>Name</th><th>Client</th><th>Role</th><th>Email</th><th></th></tr></thead><tbody>${data.people.map((p) => `<tr><td>${esc(p.name)}</td><td>${esc(clientName(p.clientId))}</td><td>${esc(p.role)}</td><td>${esc(p.email)}</td><td><button class="btn" data-edit="person:${p.id}">Edit</button></td></tr>`).join("")}</tbody></table></div>`
      : `<div class="list">${[...data.meetings]
        .sort((a, b) => b.start.localeCompare(a.start))
        .map(
          (m) =>
            `<article class="card item"><div class="itemtop"><div><strong>${esc(m.title)}</strong><div class="muted">${esc(m.start.replace("T", " "))} – ${esc(m.end.replace("T", " "))} · ${esc(projectName(m.project))}</div></div><button class="btn" data-edit="meeting:${m.id}">Edit</button></div><div class="description clamp">${esc(m.description)}</div><div>${peopleTags(m.peopleIds)}</div>${m.decisions ? `<div class="muted">Decisions: ${esc(m.decisions)}</div>` : ""}</article>`,
        )
        .join("")}</div>`);
}

function reportDays() {
  if (!reportMonth) return [];
  const days = new Map();
  const dayFor = (value) => {
    const date = value.slice(0, 10);
    if (!days.has(date)) days.set(date, { date, record: null, tasks: [], activities: [] });
    return days.get(date);
  };
  const inMonth = (value) => value?.startsWith(reportMonth + "-");
  for (const record of data.attendance) {
    if (inMonth(record.date)) dayFor(record.date).record = record;
  }
  for (const task of data.tasks) {
    if (inMonth(task.datetime)) dayFor(task.datetime).tasks.push(task);
  }
  for (const entry of data.activity) {
    if (inMonth(entry.start)) dayFor(entry.start).activities.push(entry);
  }
  return [...days.values()].sort((a, b) => b.date.localeCompare(a.date));
}

function reports() {
  const days = reportDays();
  const total = days.reduce((sum, day) => sum + attMins(day.record), 0);
  const badges = (items) => items.map((item) => `<span class="tag">${esc(item.title)}</span>`).join("") || "—";
  $("#main").innerHTML = heading("Reports", btn("Export PDF", "pdf", true)) +
    `<div class="filters">
      <label>Month <input type="month" id="reportMonth" value="${esc(reportMonth)}"></label>
      <span class="tag">${days.filter(({ record }) => record).length} attendance days</span>
      <span class="tag">${fmt(total)} logged</span>
    </div>
    <div class="card tablewrap"><table class="datatable">
      <thead><tr><th>Date</th><th>Mode</th><th>Clock in</th><th>Clock out</th><th>Break</th><th>Total</th><th>Tasks</th><th>Activities</th></tr></thead>
      <tbody>${days.length ? days.map(({ date, record, tasks, activities }) => `
        <tr>
          <td>${dateName(date)}</td><td>${esc(record?.mode || "—")}</td>
          <td>${esc(record?.start || "—")}</td><td>${esc(record?.end || "—")}</td>
          <td>${record ? `${Number(record.breakMin || 0)} min` : "—"}</td>
          <td>${record?.end ? fmt(attMins(record)) : "—"}</td>
          <td class="report-badges">${badges(tasks)}</td>
          <td class="report-badges">${badges(activities)}</td>
        </tr>`).join("") : '<tr><td colspan="8" class="empty">No entries for this month.</td></tr>'}</tbody>
    </table></div>`;
  $("#reportMonth").onchange = (event) => {
    reportMonth = event.target.value;
    reports();
  };
  $('[data-action="pdf"]').disabled = !reportMonth;
}

function exportPDF() {
  if (!window.jspdf?.jsPDF) {
    toast("PDF library unavailable. Check your connection.", "error");
    return;
  }
  if (!reportMonth) return;

  const days = reportDays();
  const attendanceRows = days.filter(({ record }) => record);
  const workRows = days.flatMap(({ date, tasks, activities }) => [
    ...tasks.map((task) => [date, "Task", task.title, projectName(task.project), task.status || "-"]),
    ...activities.map((entry) => [date, "Activity", entry.title, projectName(entry.project), "-"]),
  ]);
  const total = attendanceRows.reduce((sum, { record }) => sum + attMins(record), 0);
  const pdf = new window.jspdf.jsPDF({ unit: "mm", format: "a4" });
  const width = pdf.internal.pageSize.getWidth();
  const height = pdf.internal.pageSize.getHeight();
  const margin = 15;
  const contentWidth = width - margin * 2;
  const bottom = height - 19;
  const ink = "#222222";
  const muted = "#555555";
  const border = "#C8C8C8";
  const period = new Date(reportMonth + "-01T12:00").toLocaleDateString("en-US", {
    month: "long", year: "numeric",
  });
  let y;
  function pageHeader() {
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(18);
    pdf.setTextColor(ink);
    pdf.text("Report", margin, 14);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(10);
    pdf.setTextColor(muted);
    pdf.text(period, margin, 23);
    pdf.setDrawColor(ink);
    pdf.line(margin, 30, width - margin, 30);
    y = 39;
  }
  function drawTable(title, columns, rows) {
    const lineHeight = 4;
    const padding = 2.5;
    function tableHeader(continued = false) {
      pdf.setTextColor(ink);
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(12);
      pdf.text(continued ? `${title} (continued)` : title, margin, y + 4);
      y += 8;
      pdf.setFontSize(9);
      let x = margin;
      for (const [label, size] of columns) {
        pdf.setDrawColor(border);
        pdf.rect(x, y, size, 8);
        pdf.text(label, x + padding, y + 5.3);
        x += size;
      }
      y += 8;
    }
    function nextPage() {
      pdf.addPage();
      pageHeader();
      tableHeader(true);
    }

    if (y + 25 > bottom) {
      pdf.addPage();
      pageHeader();
    }
    tableHeader();

    if (!rows.length) {
      pdf.setDrawColor(border);
      pdf.rect(margin, y, contentWidth, 9);
      pdf.setFont("helvetica", "normal");
      pdf.setTextColor(muted);
      pdf.text("No entries for this period.", margin + padding, y + 5.6);
      y += 17;
      return;
    }
    rows.forEach((row, index) => {
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(9);
      const wrapped = row.map((value, column) =>
        pdf.splitTextToSize(String(value ?? "-"), columns[column][1] - padding * 2),
      );
      const lines = Math.max(...wrapped.map((cell) => cell.length));
      if (lines * lineHeight + padding * 2 <= bottom - 55 &&
        y + lines * lineHeight + padding * 2 > bottom) nextPage();

      let offset = 0;
      while (offset < lines) {
        const available = Math.floor((bottom - y - padding * 2) / lineHeight);
        if (available < 1) {
          nextPage();
          continue;
        }
        const count = Math.min(available, lines - offset);
        const rowHeight = count * lineHeight + padding * 2;
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(9);
        pdf.setTextColor(ink);
        pdf.setDrawColor(border);
        const shaded = index % 2 === 1;
        let x = margin;
        columns.forEach(([, size], column) => {
          if (shaded) pdf.setFillColor("#F7F7F7");
          pdf.rect(x, y, size, rowHeight, shaded ? "FD" : "S");
          wrapped[column].slice(offset, offset + count).forEach((line, lineIndex) => {
            pdf.text(line, x + padding, y + padding + 3 + lineIndex * lineHeight);
          });
          x += size;
        });
        y += rowHeight;
        offset += count;
      }
    });
    y += 8;
  }
  pageHeader();
  const summaries = [
    ["Attendance days", String(attendanceRows.length)],
    ["Logged hours", fmt(total)],
    ["Tasks", String(days.reduce((count, day) => count + day.tasks.length, 0))],
    ["Activities", String(days.reduce((count, day) => count + day.activities.length, 0))],
  ];
  const gap = 4;
  const box = (contentWidth - gap * (summaries.length - 1)) / summaries.length;
  summaries.forEach(([label, value], index) => {
    const x = margin + index * (box + gap);
    pdf.setDrawColor(border);
    pdf.roundedRect(x, y, box, 19, 2, 2);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(9);
    pdf.setTextColor(muted);
    pdf.text(label, x + 4, y + 6);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(14);
    pdf.setTextColor(ink);
    pdf.text(value, x + 4, y + 14);
  });
  y += 27;
  drawTable("Attendance",
    [["Date", 32], ["Mode", 30], ["Clock in", 29], ["Clock out", 29], ["Break", 28], ["Total", 32]],
    attendanceRows.map(({ date, record }) => [
      date, record.mode, record.start || "-", record.end || "-",
      `${Number(record.breakMin || 0)} min`, record.end ? fmt(attMins(record)) : "-",
    ]),
  );
  drawTable("Tasks and activities",
    [["Date", 27], ["Type", 19], ["Title", 69], ["Project", 39], ["Status", 26]],
    workRows,
  );

  const pages = pdf.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    pdf.setPage(page);
    pdf.setDrawColor(border);
    pdf.line(margin, height - 14, width - margin, height - 14);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8);
    pdf.setTextColor(muted);
    pdf.text("Worklog", margin, height - 9);
    pdf.text(`Page ${page} of ${pages}`, width - margin, height - 9, { align: "right" });
  }
  pdf.save(`worklog-report-${reportMonth}.pdf`);
  toast("PDF exported.");
}

function git() {
  const choices = data.tasks.filter((task) => task.status === "In Progress").map((task) => [
    task.id,
    `${project(task.project)?.code || ""} · ${task.module || "General"} · ${task.title}`,
  ]);
  $("#main").innerHTML = heading("Git Planner") +
    `<div class="card git-planner">
      ${field("Task", "gitTask", "select", choices[0]?.[0] || "",
      [["", choices.length ? "Select an in-progress task" : "No tasks in progress"], ...choices])}
      <fieldset class="planner-group">
        <legend>Scope</legend>
        ${field("Shared scope", "gitScope", "text", "")}
        <p class="note">Optional. Used in the branch name and commit message.</p>
      </fieldset>
      <fieldset class="planner-group">
        <legend>Branch</legend>
        <div class="formgrid">
          ${field("Prefix", "gitPrefix", "select", "feat",
        Object.entries({ ...commitLabels, hotfix: "Correção urgente" }).map(([value, label]) => [value, `${value} - ${label}`]))}
          ${field("Name", "gitSlug", "text", "")}
        </div>
        <p class="note">prefix/scope-name</p>
        <div id="gitBranch" class="codebox mono"></div>
        <div class="actions">
          <button class="btn" data-action="copyBranch">Copy branch</button>
          <button class="btn primary" data-action="linkBranch">Add branch to task</button>
        </div>
      </fieldset>
      <fieldset class="planner-group">
        <legend>Conventional Commit</legend>
        <div class="formgrid">
          ${field("Type", "gitType", "select", "feat",
          [...new Set(Object.values(cc))].map((value) => [value, `${value} - ${commitLabels[value]}`]))}
          ${field("Description", "gitDescription", "text", "")}
        </div>
        <div id="gitCommit" class="codebox mono"></div>
        <div class="actions"><button class="btn" data-action="copyCommit">Copy commit</button></div>
      </fieldset>
      <div class="actions"><button class="btn" data-action="suggestGit">Suggest branch &amp; commit</button></div>
    </div>`;
  $("#gitTask").onchange = gitAutofill;
  document.querySelector(".git-planner").addEventListener("input", gitPreview);
  gitAutofill();
}

const commitLabels = {
  feat: "Funcionalidade",
  fix: "Correção",
  refactor: "Refatoração",
  chore: "Manutenção",
  docs: "Documentação",
  test: "Testes",
  perf: "Performance",
  build: "Compilação",
  ci: "Integração contínua",
};

const slug = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

function gitAutofill() {
  const task = data.tasks.find((item) => item.id === $("#gitTask").value && item.status === "In Progress");
  const type = task ? cc[task.kind] || "chore" : "feat";
  const prefix = task?.kind === "Hotfix" ? "hotfix" : type;
  $("#gitType").value = type;
  $("#gitPrefix").value = prefix;
  $("#gitScope").value = task ? slug(task.module || project(task.project)?.code || "general") : "";
  const now = new Date();
  const datePrefix = `${String(now.getDate()).padStart(2, "0")}${String(now.getMonth() + 1).padStart(2, "0")}${now.getFullYear()}-`;
  $("#gitSlug").value = `${datePrefix}${slug(task?.title)}`;
  $("#gitDescription").value = task?.title.trim() || "";
  gitPreview();
}

function gitPreview() {
  const scope = slug($("#gitScope").value);
  const type = $("#gitType").value;
  const prefix = $("#gitPrefix").value;
  const name = slug($("#gitSlug").value);
  const description = $("#gitDescription").value.trim();
  const branch = name ? `${prefix}/${scope ? scope + "-" : ""}${name}` : "";
  const commit = description ? `${type}${scope ? `(${scope})` : ""}: ${description}` : "";
  $("#gitBranch").textContent = branch;
  $("#gitCommit").textContent = commit;
  const task = data.tasks.find((item) => item.id === $("#gitTask").value && item.status === "In Progress");
  $('[data-action="copyBranch"]').disabled = !branch;
  $('[data-action="copyCommit"]').disabled = !commit;
  $('[data-action="linkBranch"]').disabled = !branch || !task || task.branches.includes(branch);
  $('[data-action="suggestGit"]').disabled = !task;
}

function modal(kind, id) {
  let collection = {
    client: "clients",
    project: "projects",
    person: "people",
    task: "tasks",
    activity: "activity",
    meeting: "meetings",
  }[kind],
    obj = data[collection].find((x) => x.id === id) || {},
    f = [];

  if (kind === "client")
    f = [
      field("Name", "name", "text", obj.name),
      field("Contact", "contact", "text", obj.contact),
      field(
        "Description",
        "description",
        "textarea",
        obj.description,
        [],
        true,
        "long",
      ),
    ];

  if (kind === "project")
    f = [
      field(
        "Client",
        "clientId",
        "select",
        obj.clientId || data.clients[0]?.id,
        clientOptions(),
      ),
      field("Code", "code", "text", obj.code),
      field("Project name", "name", "text", obj.name),
      field(
        "Modules (one per line)",
        "modules",
        "textarea",
        (obj.modules || []).join("\n"),
        [],
        true,
      ),
      field(
        "Description",
        "description",
        "textarea",
        obj.description,
        [],
        true,
      ),
    ];

  if (kind === "person")
    f = [
      field(
        "Client",
        "clientId",
        "select",
        obj.clientId || data.clients[0]?.id,
        clientOptions(),
      ),
      field("Name", "name", "text", obj.name),
      field("Role", "role", "text", obj.role),
      field("Email", "email", "email", obj.email),
    ];

  if (kind === "task")
    f = [
      field(
        "Type",
        "kind",
        "select",
        obj.kind || "Feature",
        kinds.map((k) => [
          k,
          `${cc[k]} - ${{
            Feature: "Funcionalidade",
            Bug: "Correção",
            Hotfix: "Correção urgente",
            Refactor: "Refatoração",
            Fix: "Correção",
            Chore: "Manutenção",
            Docs: "Documentação",
            Test: "Testes",
            Perf: "Performance",
            Build: "Compilação",
            CI: "Integração contínua",
          }[k]
          }`,
        ]),
      ),
      field(
        "Project",
        "project",
        "select",
        obj.project || data.projects[0]?.id,
        projectOptions(),
      ),
      field("Module", "module", "select", obj.module || "", [], false),
      field(
        "Status",
        "status",
        "select",
        obj.status || "Backlog",
        statuses.map((s) => [s, s]),
      ),
      field("Title", "title", "text", obj.title),
      field("Group", "group", "text", obj.group, [], false, 'placeholder="e.g. Nova tela Relatório"'),
      `<fieldset class="task-dates">
        <legend>Dates</legend>
        ${field("Request date", "requestDate", "date", obj.requestDate)}
        ${field("Requested by", "requestedBy", "select", obj.requestedBy, [
          ["", "Select a person"],
          ...data.people.map((person) => [person.id, person.name]),
          ...(obj.requestedBy && !data.people.some((person) => person.id === obj.requestedBy)
            ? [[obj.requestedBy, "Unavailable person"]]
            : []),
        ])}
        ${field("Work start", "datetime", "datetime-local", obj.datetime ?? now())}
        ${field("Work end", "workEnd", "datetime-local", obj.workEnd)}
      </fieldset>`,
      `<div class="field wide"><span>Branches</span><div id="branchList" class="branch-list"></div><button type="button" class="btn" id="addBranch">+ Add branch</button></div>`,
      taskControlItems(obj.controlItems),
      taskDescriptionFields(obj.description, obj.descriptionFree),
      `<div class="field wide"><span>PRs</span><div id="pullRequestList" class="branch-list"></div><button type="button" class="btn" id="addPullRequest">+ Add PR</button></div>`,
    ];

  if (kind === "activity")
    f = [
      field(
        "Project",
        "project",
        "select",
        obj.project || data.projects[0]?.id,
        projectOptions(),
      ),
      field(
        "Related task",
        "taskId",
        "select",
        obj.taskId || "",
        [["", "No related task"]],
        false,
      ),
      field("Start", "start", "datetime-local", obj.start || now()),
      field("End", "end", "datetime-local", obj.end || now()),
      peopleSelect(obj.peopleIds),
      field("Title", "title", "text", obj.title, [], true),
      field(
        "Description",
        "description",
        "textarea",
        obj.description,
        [],
        true,
        "long",
      ),
    ];

  if (kind === "meeting")
    f = [
      field(
        "Project",
        "project",
        "select",
        obj.project || data.projects[0]?.id,
        projectOptions(),
      ),
      field("Start", "start", "datetime-local", obj.start || now()),
      field("End", "end", "datetime-local", obj.end || now()),
      field("Title", "title", "text", obj.title, [], true),
      peopleSelect(obj.peopleIds),
      field(
        "Description / Minutes",
        "description",
        "textarea",
        obj.description,
        [],
        true,
        "long",
      ),
      field("Decisions", "decisions", "textarea", obj.decisions, [], true),
    ];
  $("#modalTitle").textContent =
    (id ? "Edit " : "New ") + kind[0].toUpperCase() + kind.slice(1);
  $("#modal").classList.toggle("task-dialog", kind === "task");
  const removeTaskButton = $("#removeTask");
  removeTaskButton.hidden = kind !== "task" || !id;
  removeTaskButton.onclick = async () => {
    if (kind !== "task" || !id) return;
    if (await changeTaskState(id, "archiveTask")) $("#modal").close();
  };
  $("#modalFields").classList.toggle("edit-task-fields", kind === "task" && Boolean(id));
  $("#modalFields").innerHTML = f.join("");
  $("#modal").showModal();

  if (kind === "task") {
    let update = () => {
      let p = project($("#modalFields [name=project]").value),
        current = $("#modalFields [name=module]").value || obj.module || "",
        mods = p?.modules || [];
      $("#modalFields [name=module]").innerHTML = [
        ["", "No module"],
        ...mods.map((m) => [m, m]),
      ]
        .map(
          ([v, l]) =>
            `<option value="${esc(v)}" ${v === current ? "selected" : ""}>${esc(l)}</option>`,
        )
        .join("");
    };
    $("#modalFields [name=project]").onchange = () => {
      obj.module = "";
      update();
    };
    update();

    const setupLinkList = (list, button, values, label, placeholder, type = "text") => {
      const add = (value) => {
        const row = document.createElement("div");
        row.className = "branch-row";
        row.innerHTML = `<input class="mono" type="${type}" aria-label="${label}" placeholder="${placeholder}" value="${esc(value)}"><button type="button" class="btn">Remove</button>`;
        const input = row.querySelector("input");
        const remove = row.querySelector("button");
        remove.onclick = () => row.remove();
        if (type === "url") {
          const link = document.createElement("a");
          link.className = "btn";
          link.textContent = "Abrir PR ↗";
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          const updateLink = () => {
            const url = input.value.trim();
            const pr = pullRequestLabel(url);
            link.hidden = !pr;
            if (pr) {
              link.href = url;
              link.setAttribute("aria-label", `Abrir ${pr} em nova aba`);
            } else {
              link.removeAttribute("href");
            }
          };
          row.insertBefore(link, remove);
          input.addEventListener("input", updateLink);
          updateLink();
        }
        $(list).append(row);
        return input;
      };
      (values || []).forEach(add);
      $(button).onclick = () => add("").focus();
    };
    setupLinkList("#branchList", "#addBranch", obj.branches, "Branch", "feat/orders-create");
    setupLinkList("#pullRequestList", "#addPullRequest", obj.pullRequests, "PR URL",
      "https://github.com/org/repo/pull/123", "url");

    const descriptionTabs = [...document.querySelectorAll("[data-description-tab]")];
    descriptionTabs.forEach((tab) => {
      tab.onclick = () => {
        const free = tab.dataset.descriptionTab === "free";
        $("#taskDescriptionFreePanel").hidden = !free;
        $("#taskDescriptionFieldsPanel").hidden = free;
        descriptionTabs.forEach((item) => {
          const active = item === tab;
          item.classList.toggle("active", active);
          item.setAttribute("aria-selected", String(active));
        });
      };
    });

    const addControlItem = (item = { text: "", checked: false }) => {
      const row = document.createElement("div");
      row.className = "task-control-row";
      row.innerHTML = `<input type="checkbox" aria-label="Mark control item as checked"${item.checked ? " checked" : ""}>
        <input type="text" aria-label="Control item" placeholder="Add an optional reminder" value="${esc(item.text)}">
        <button type="button" class="btn" data-remove-control-item>Remove</button>`;
      row.querySelector("[data-remove-control-item]").onclick = () => row.remove();
      $("#taskControlItemList").append(row);
      return row;
    };
    [...$("#taskControlItemList").querySelectorAll("[data-remove-control-item]")].forEach((button) => {
      button.onclick = () => button.closest(".task-control-row").remove();
    });
    $("#addControlItem").onclick = () => addControlItem().querySelector('input[type="text"]').focus();
  }

  if (kind === "activity") {
    let update = () => {
      let pid = $("#modalFields [name=project]").value,
        old = $("#modalFields [name=taskId]").value || obj.taskId || "";
      $("#modalFields [name=taskId]").innerHTML = [
        ["", "No related task"],
        ...data.tasks
          .filter((t) => t.project === pid)
          .map((t) => [t.id, t.title]),
      ]
        .map(
          ([v, l]) =>
            `<option value="${esc(v)}" ${v === old ? "selected" : ""}>${esc(l)}</option>`,
        )
        .join("");
    };
    $("#modalFields [name=project]").onchange = () => {
      obj.taskId = "";
      update();
    };
    update();
  }

  $("#modalForm").onsubmit = async (e) => {
    e.preventDefault();
    try {
      const formData = new FormData(e.target);
      const v = Object.fromEntries(formData);
      if (kind === "activity" || kind === "meeting")
        v.peopleIds = formData.getAll("peopleIds");
      if (kind === "project")
        v.modules = String(v.modules || "")
          .split(/\r?\n|,/)
          .map((x) => x.trim())
          .filter(Boolean);
      if (kind === "task") {
        if (v.workEnd && (!v.datetime || v.workEnd < v.datetime)) {
          toast("Work end must be on or after work start.", "error");
          return;
        }
        v.description = taskDescriptionSections.map((section, index) => {
          const key = `descriptionSection${index}`;
          const value = v[key].trim();
          delete v[key];
          return `**${section}:**\n${value}`;
        }).join("\n\n");
        v.descriptionFree = String(v.descriptionFree || "").trim();
        v.controlItems = [...document.querySelectorAll("#taskControlItemList .task-control-row")]
          .map((row) => ({
            text: row.querySelector('input[type="text"]').value.trim(),
            checked: row.querySelector('input[type="checkbox"]').checked,
          }))
          .filter((item) => item.text);
        v.group = v.group.trim();
        v.groupColor = taskGroupColor(v.group) || "";
        v.branches = [...document.querySelectorAll("#branchList input")]
          .map((i) => i.value.trim())
          .filter(Boolean);
        v.pullRequests = [...new Set([...document.querySelectorAll("#pullRequestList input")]
          .map((input) => input.value.trim())
          .filter(Boolean))];
        if (!v.pullRequests.every(pullRequestLabel)) {
          toast("Use a GitHub pull request URL, such as https://github.com/org/repo/pull/123.", "error");
          return;
        }
      }
      if ((kind === "activity" || kind === "meeting") && v.end < v.start) {
        toast("End must be after start.", "error");
        return;
      }
      const success = await persistChange(() => {
        const existing = id ? data[collection].find((x) => x.id === id) : null;
        if (existing) Object.assign(existing, v);
        else data[collection].push({ id: uid(), ...v });
      });
      if (!success) return;
      $("#modal").close();
      toast((id ? "Updated " : "Added ") + kind + " successfully.");
    } catch (error) {
      console.error("Form save failed:", error);
      toast("Unable to save: " + error.message, "error");
    }
  };
}

let docFiles = new Map();

function docs() {
  $("#main").innerHTML =
    heading("Documentation") +
    `<section id="docsLayout"><div class="card docs-toolbar"><button class="btn primary" id="openDocs">Open docs folder</button><input id="folderInput" type="file" webkitdirectory directory multiple hidden><select id="docSelect"><option value="">Select Markdown file</option></select><button class="btn" id="refreshDocs">Refresh</button><button class="btn" id="fullDocs">Full screen</button></div><article id="docsContent" class="card markdown-body"><h1>Documentation</h1><p>Select the docs folder.</p></article></section>`;
  $("#openDocs").onclick = openDocs;
  $("#folderInput").onchange = (e) => {
    docsFolder = null;
    docFiles = new Map(
      [...e.target.files]
        .filter((f) => /\.md$/i.test(f.name))
        .map((f) => [f.webkitRelativePath.split("/").slice(1).join("/"), f]),
    );
    docsSelect();
  };
  $("#refreshDocs").onclick = () =>
    docsFolder ? scanDocs(docsFolder) : $("#openDocs").click();
  $("#docSelect").onchange = (e) => readDoc(e.target.value);
  $("#fullDocs").onclick = () => {
    let el = $("#docsLayout");
    el.classList.toggle("docs-fullscreen");
    $("#fullDocs").textContent = el.classList.contains("docs-fullscreen")
      ? "Exit full screen"
      : "Full screen";
  };

  if (docFiles.size) docsSelect();
  else loadDefaultDocs();
}

async function loadDefaultDocs() {
  const content = $("#docsContent");

  if (location.protocol === "file:") {
    content.innerHTML =
      "<h2>docs/</h2><p>Click <strong>Open docs folder</strong> once to grant access. Browsers do not allow automatic local folder access.</p>";
    return;
  }

  try {
    const r = await fetch("docs/index.json", { cache: "no-store" });

    if (!r.ok) throw Error("index unavailable");

    const index = await r.json();

    const names = Array.isArray(index)
      ? index
      : index.files || index.documents || [];

    const files = new Map();

    for (const entry of names) {
      const name = typeof entry === "string" ? entry : entry.file || entry.path;

      if (!name || !name.toLowerCase().endsWith(".md") || name.includes(".."))
        continue;

      const response = await fetch("docs/" + name, { cache: "no-store" });

      if (response.ok) {
        const md = await response.text();
        files.set(name, new File([md], name, { type: "text/markdown" }));
      }
    }

    if (files.size) {
      docFiles = files;
      docsSelect();
      toast("Documentation loaded from docs/.");
    } else content.textContent = "No Markdown files found in docs/.";
  } catch (e) {
    content.innerHTML =
      "<h2>docs/</h2><p>Click Open docs folder to select the local documentation directory.</p>";
  }
}

async function openDocs() {
  if (window.showDirectoryPicker && window.isSecureContext) {
    try {
      docsFolder = await window.showDirectoryPicker({
        mode: "read",
        id: "worklog-docs",
      });
      await scanDocs(docsFolder);
      return;
    } catch (e) {
      if (e.name === "AbortError") return;
    }
  }
  $("#folderInput").click();
}

async function scanDocs(folder) {
  let files = new Map();
  async function walk(dir, prefix = "") {
    for await (let [name, handle] of dir.entries()) {
      if (handle.kind === "directory") await walk(handle, prefix + name + "/");
      else if (/\.md$/i.test(name)) files.set(prefix + name, handle);
    }
  }
  await walk(folder);
  docFiles = files;
  docsSelect();
}

function docsSelect() {
  let names = [...docFiles.keys()].sort(),
    select = $("#docSelect");
  select.innerHTML =
    names.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join("") ||
    "<option>No Markdown files</option>";

  if (names.length)
    readDoc(names.includes(docsCurrent) ? docsCurrent : names[0]);
}

async function readDoc(name) {
  if (!docFiles.has(name)) return;
  docsCurrent = name;
  $("#docSelect").value = name;

  try {
    let f = docFiles.get(name),
      raw = await (f instanceof File ? f : f.getFile()),
      txt = await raw.text();

    if (window.marked && window.DOMPurify) {
      $("#docsContent").innerHTML = DOMPurify.sanitize(marked.parse(txt));
      $("#docsContent")
        .querySelectorAll("img")
        .forEach((i) => i.remove());
      $("#docsContent")
        .querySelectorAll("a")
        .forEach((a) => {
          if (!/^https?:$/.test(new URL(a.href, location.href).protocol))
            a.removeAttribute("href");
          else {
            a.target = "_blank";
            a.rel = "noopener noreferrer";
          }
        });
    } else $("#docsContent").textContent = txt;
  } catch (e) {
    $("#docsContent").textContent = "Unable to load Markdown file.";
  }
}

$("#nav").onclick = (e) => {
  let b = e.target.closest("[data-tab]");

  if (b) {
    tab = b.dataset.tab;
    render();
  }
};

$("#main").onchange = async (event) => {
  const checkbox = event.target.closest("[data-task-control]");
  if (!checkbox) return;
  const task = data.tasks.find((item) => item.id === checkbox.closest("[data-task]")?.dataset.task);
  const item = task?.controlItems[Number(checkbox.dataset.taskControl)];
  if (!item) return;
  const checked = checkbox.checked;
  const saved = await persistChange(() => { item.checked = checked; });
  if (!saved) checkbox.checked = !checked;
};

$("#main").onclick = async (e) => {
  if (!e.target.closest(".task-multiselect")) {
    document.querySelectorAll(".task-multiselect[open]").forEach((filter) => { filter.open = false; });
  }

  let d = e.target.closest("[data-date]");

  if (d) {
    selected = d.dataset.date;
    month = new Date(selected + "T12:00");
    month.setDate(1);
    render();
    $(`[data-date="${selected}"]`)?.focus();
    return;
  }

  let sub = e.target.closest("[data-sub]");

  if (sub) {
    if (tab === "projects") subProjects = sub.dataset.sub;
    else subMeetings = sub.dataset.sub;
    render();
    return;
  }

  const colorButton = e.target.closest("[data-task-color]");
  if (colorButton) {
    const group = colorButton.closest(".task-stack-colors")?.closest("[data-stack]");
    if (group) {
      const tasks = tasksInStack(group.dataset.stack);
      const name = tasks[0]?.group;
      const color = colorButton.dataset.taskColor;
      if (name && Object.hasOwn(taskColors, color)) {
        const remove = taskGroupColor(name) === color;
        await persistChange(() => {
          for (const task of data.tasks) {
            if (task.group?.toLowerCase() !== name.toLowerCase()) continue;
            if (remove) delete task.groupColor;
            else task.groupColor = color;
          }
        });
      }
      return;
    }
    const taskId = colorButton.closest("[data-task]").dataset.task;
    const task = data.tasks.find((item) => item.id === taskId);
    const color = colorButton.dataset.taskColor;
    if (task && Object.hasOwn(taskColors, color)) {
      await persistChange(() => {
        if (task.color === color) delete task.color;
        else task.color = color;
      });
    }
    return;
  }

  let edit = e.target.closest("[data-edit]");

  if (edit) {
    let [kind, id] = edit.dataset.edit.split(":");
    modal(kind, id);
    return;
  }

  let action = e.target.closest("[data-action]")?.dataset.action;

  if (!action) return;
  switch (action) {
    case "showArchive":
    case "backToTasks":
      tab = action === "showArchive" ? "archive" : "tasks";
      render();
      break;
    case "restoreTask":
    case "purgeTask":
      await changeTaskState(e.target.closest("[data-archived-id]").dataset.archivedId, action);
      break;
    case "prevMonth":
      month.setMonth(month.getMonth() - 1);
      render();
      break;
    case "nextMonth":
      month.setMonth(month.getMonth() + 1);
      render();
      break;
    case "today":
      selected = today();
      month = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
      render();
      break;
    case "deleteAttendance": {
      const date = selected;
      if (!confirm(`Delete attendance for ${dateName(date)}?`)) break;
      await queueAttendance(() => persistChange(() => {
        data.attendance = data.attendance.filter((record) => record.date !== date);
      }, "Attendance deleted."));
      break;
    }
    case "punchAttendance": {
      const date = selected;
      const button = e.target.closest("button");
      const expectedLabel = button.textContent;
      await attendanceSaving;
      const record = attendance(date);
      if (date !== selected || date !== today() || record?.end || record?.mode === "Off") break;
      const nextIndex = punchSteps.findIndex(([key]) => !record?.[key]);
      if (nextIndex === -1) break;
      const [key, label] = punchSteps[nextIndex];
      if (label !== expectedLabel || button.disabled) break;
      const time = now().slice(11);
      const previous = record?.[punchSteps[nextIndex - 1]?.[0]];
      if (previous && time < previous) {
        toast("The current time is earlier than the previous punch. Edit attendance to correct it.", "error");
        break;
      }
      const mode = $("#main [name=mode]")?.value || "Remote";
      if (mode === "Off") {
        toast("Select Office or Remote to clock in.", "error");
        break;
      }
      button.disabled = true;
      await queueAttendance(() => persistChange(() => {
        if (!record) {
          data.attendance.push({ date, mode, start: time, breakMin: 0, notes: "" });
          return;
        }
        record[key] = time;
        if (key === "breakEnd") {
          record.breakMin = minutes(date + "T" + record.breakStart, date + "T" + time);
        }
      }, `${label} recorded.`));
      button.disabled = false;
      break;
    }
    case "newClient":
      modal("client");
      break;
    case "newProject":
      modal("project");
      break;
    case "newTask":
      modal("task");
      break;
    case "newActivity":
      modal("activity");
      break;
    case "newMeeting":
      modal("meeting");
      break;
    case "newPerson":
      modal("person");
      break;
    case "pdf":
      exportPDF();
      break;
    case "suggestGit":
      gitAutofill();
      break;
    case "copyBranch":
      navigator.clipboard?.writeText($("#gitBranch").textContent);
      break;
    case "copyCommit":
      navigator.clipboard?.writeText($("#gitCommit").textContent);
      break;
    case "linkBranch": {
      const taskId = $("#gitTask").value;
      const branch = $("#gitBranch").textContent;
      const t = data.tasks.find((x) => x.id === taskId && x.status === "In Progress");
      if (t && branch && !t.branches.includes(branch)) {
        await persistChange(() => {
          const task = data.tasks.find((x) => x.id === taskId);
          if (task && !task.branches.includes(branch))
            task.branches.push(branch);
        }, "Branch linked to task.");
      }
      break;
    }
  }
};

$("#cancelModal").onclick = $("#closeModal").onclick = () =>
  $("#modal").close();

$("#themeBtn").onclick = () => {
  document.documentElement.dataset.theme =
    document.documentElement.dataset.theme === "dark" ? "light" : "dark";
};
document.documentElement.dataset.theme = "light";

document.addEventListener("keydown", (e) => {
  if (
    e.key === "Escape" &&
    $("#docsLayout")?.classList.contains("docs-fullscreen")
  ) {
    $("#docsLayout").classList.remove("docs-fullscreen");
    $("#fullDocs").textContent = "Full screen";
  }
});

loadData().catch((error) => {
  console.error("Unable to initialize Worklog:", error);
  $("#main").innerHTML =
    `<section class="card panel"><h2>Unable to load data.json</h2><p>${esc(error.message)}</p><p>Start the application with <code>node server.js</code> and reload the page.</p></section>`;
});
