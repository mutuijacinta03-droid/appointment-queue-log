const KEY = "queue_log_scratch_v2";
let items = JSON.parse(localStorage.getItem(KEY) || "[]");

const form = document.getElementById("entryForm");
const rowsEl = document.getElementById("queueRows");
const searchBox = document.getElementById("searchBox");
const deptFilter = document.getElementById("deptFilter");
const viewScope = document.getElementById("viewScope");
const modeSelect = document.getElementById("mode");
const apptDateInput = document.getElementById("apptDate");
const slotInput = document.getElementById("scheduledAt");

function todayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function persist() {
  localStorage.setItem(KEY, JSON.stringify(items));
}

function makeTicket(dept) {
  const prefix = dept.slice(0, 3);
  const seq = items.filter((i) => i.ticket && i.dept === dept).length + 1;
  return `${prefix}-${String(seq).padStart(3, "0")}`;
}

function nextStatus(current) {
  if (current === "Waiting") return "Serving";
  if (current === "Serving") return "Completed";
  return "Completed";
}

function syncScheduleFields() {
  const isAppt = modeSelect.value === "Appointment";
  apptDateInput.disabled = !isAppt;
  slotInput.disabled = !isAppt;
  if (isAppt && !apptDateInput.value) {
    apptDateInput.value = todayISO();
  }
  if (!isAppt) {
    apptDateInput.value = "";
    slotInput.value = "";
  }
}

modeSelect.addEventListener("change", syncScheduleFields);

form.addEventListener("submit", (e) => {
  e.preventDefault();
  const name = document.getElementById("fullName").value.trim();
  if (!name) return;

  const dept = document.getElementById("department").value;
  const mode = modeSelect.value;
  const apptDate = mode === "Appointment" ? (apptDateInput.value || todayISO()) : todayISO();
  const slot = mode === "Appointment" ? (slotInput.value || "-") : "-";
  const isToday = apptDate === todayISO();

  const record = {
    id: String(Date.now() + Math.random()),
    ticket: isToday ? makeTicket(dept) : null,
    name,
    ref: document.getElementById("refCode").value.trim() || "-",
    dept,
    mode,
    apptDate,
    slot,
    status: isToday ? "Waiting" : "Scheduled",
    waitSince: isToday ? Date.now() : null,
    createdAt: new Date().toISOString()
  };

  items.push(record);
  persist();
  form.reset();
  document.getElementById("department").value = dept;
  syncScheduleFields();
  render();
});

function checkInAppointment(id) {
  const target = items.find((i) => i.id === id);
  if (!target) return;
  target.apptDate = todayISO();
  if (!target.ticket) target.ticket = makeTicket(target.dept);
  target.status = "Waiting";
  target.waitSince = Date.now();
  persist();
  render();
}

function advance(id) {
  const target = items.find((i) => i.id === id);
  if (!target) return;
  target.status = nextStatus(target.status);
  persist();
  render();
}

function render() {
  const query = searchBox.value.trim().toLowerCase();
  const desk = deptFilter.value;
  const scope = viewScope.value;
  const today = todayISO();

  document.getElementById("mTotal").textContent = items.length;
  document.getElementById("mWaiting").textContent = items.filter((i) => i.status === "Waiting").length;
  document.getElementById("mServing").textContent = items.filter((i) => i.status === "Serving").length;
  document.getElementById("mDone").textContent = items.filter((i) => i.status === "Completed").length;

  const visible = items
    .filter((i) => {
      const matchDesk = desk === "ALL" || i.dept === desk;
      const matchQuery =
        !query ||
        i.name.toLowerCase().includes(query) ||
        (i.ticket && i.ticket.toLowerCase().includes(query)) ||
        i.ref.toLowerCase().includes(query) ||
        (i.apptDate && i.apptDate.includes(query));

      let matchScope = true;
      if (scope === "TODAY") {
        matchScope = i.apptDate === today || i.status === "Waiting" || i.status === "Serving";
      } else if (scope === "UPCOMING") {
        matchScope = i.status === "Scheduled" || i.apptDate > today;
      }

      return matchDesk && matchQuery && matchScope;
    })
    .sort((a, b) => {
      if (a.apptDate !== b.apptDate) return a.apptDate.localeCompare(b.apptDate);
      if (a.slot !== "-" && b.slot !== "-") return a.slot.localeCompare(b.slot);
      return a.createdAt.localeCompare(b.createdAt);
    });

  if (!visible.length) {
    rowsEl.innerHTML = `<tr><td colspan="6" class="muted">No entries to display.</td></tr>`;
    return;
  }

  rowsEl.innerHTML = visible
    .map((i) => {

      const slotText = i.slot !== "-" ? ` @ ${i.slot}` : "";
      const dateLine = i.mode === "Appointment" ? `<div class="slot-tag">${i.apptDate}${slotText}</div>` : "";

      let actionCell = `<span class="muted">Done</span>`;
      if (i.status === "Scheduled") {
        actionCell = `<button type="button" class="btn btn-sm btn-primary" onclick="checkInAppointment('${i.id}')">Check In</button>`;
      } else if (i.status !== "Completed") {
        actionCell = `<button type="button" class="btn btn-sm" onclick="advance('${i.id}')">${
          i.status === "Waiting" ? "Call" : "Finish"
        }</button>`;
      }
      const mins = getWaitMinutes(i);
        const isDelayed = mins !== null && mins >= 30;

        return `
          <tr class="${isDelayed ? "row-delayed" : ""}">
            <td><strong>${i.ticket || "APPT"}</strong></td>
            <td>${i.name} <span class="muted">(${i.ref})</span></td>
            <td>${i.dept}</td>
            <td>${i.mode}${dateLine}</td>
            <td>${renderWaitCell(i)}</td>
            <td>${i.status}</td>
            <td>${actionCell}</td>
          </tr>
        `;
    })
    .join("");
}

document.getElementById("clearDoneBtn").addEventListener("click", () => {
  items = items.filter((i) => i.status !== "Completed");
  persist();
  render();
});
function getWaitMinutes(entry) {
  if (entry.status === "Completed" || entry.status === "Scheduled") return null;
  const startRaw = entry.waitSince || entry.createdAt;
  if (!startRaw) return null;
  const startMs = typeof startRaw === "number" ? startRaw : Date.parse(startRaw);
  if (Number.isNaN(startMs)) return null;
  const diffMs = Date.now() - startMs;
  return Math.max(0, Math.floor(diffMs / 60000));
}


function renderWaitCell(entry) {
  const mins = getWaitMinutes(entry);
  if (mins === null) return `<span class="wait-badge">—</span>`;

  let extraClass = "";
  if (mins >= 30) extraClass = " wait-alert";
  else if (mins >= 15) extraClass = " wait-warn";

  const label = mins === 0 ? "< 1m" : `${mins}m`;
  return `<span class="wait-badge${extraClass}">${label}</span>`;
}

document.getElementById("exportBtn").addEventListener("click", () => {
  const header = ["Ticket", "Name", "Reference", "Department", "Type", "ApptDate", "Slot", "Status", "CreatedAt"];
  const lines = [
    header,
    ...items.map((i) => [i.ticket || "", i.name, i.ref, i.dept, i.mode, i.apptDate, i.slot, i.status, i.createdAt])
  ];
  const csv = lines.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "queue-and-appointments.csv";
  link.click();
  URL.revokeObjectURL(url);
});

searchBox.addEventListener("input", render);
deptFilter.addEventListener("change", render);
viewScope.addEventListener("change", render);

document.getElementById("statusBar").textContent = `Loaded · ${new Date().toLocaleDateString()}`;
syncScheduleFields();
render();