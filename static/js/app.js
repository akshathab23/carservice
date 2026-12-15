/* ==========================================================================
   VehicleCare — Frontend Application Logic
   All data is fetched live from the Flask + MySQL backend API.
   ========================================================================== */

const SECTION_META = {
    dashboard: {
        title: "Dashboard",
        subtitle: "Live workshop overview from MySQL database",
    },
    vehicles: {
        title: "Vehicle Management",
        subtitle: "Register, search, edit, and manage customer vehicles",
    },
    services: {
        title: "Service Management",
        subtitle: "Log, filter, update, and track vehicle service records",
    },
    mechanics: {
        title: "Mechanic Management",
        subtitle: "Manage workshop mechanics and their specializations",
    },
    history: {
        title: "Vehicle Service History",
        subtitle: "Search by registration number to view service timeline and expenditure",
    },
    analytics: {
        title: "Workshop Analytics",
        subtitle: "Monthly revenue, service activity, and mechanic workload from MySQL",
    },
    notes: {
        title: "Service Notes",
        subtitle: "Detailed diagnostic & repair notes stored in MongoDB Atlas",
    },
    activity: {
        title: "Activity History",
        subtitle: "Append-only workshop audit timeline stored in MongoDB Atlas",
    },
};

const state = {
    activeSection: "dashboard",
    vehicleViewMode: "cards",
    vehicles: [],
    mechanics: [],
    services: [],
    serviceNotes: [],
    activityLogs: [],
    dashboardData: null,
    pendingDeleteAction: null,
};

// --------------------------------------------------------------------------
// Utilities
// --------------------------------------------------------------------------
function escapeHtml(value) {
    if (value === null || value === undefined) return "";
    return String(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function formatCurrency(amount) {
    const num = Number(amount || 0);
    return `₹${num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function getInitials(name) {
    return (name || "M")
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() || "")
        .join("");
}

function getServiceStatus(serviceDate) {
    const today = new Date().toISOString().slice(0, 10);
    if (serviceDate && serviceDate > today) {
        return { label: "Scheduled", cls: "scheduled" };
    }
    return { label: "Completed", cls: "completed" };
}

function showToast(message, type = "success") {
    const container = document.getElementById("toastContainer");
    const toast = document.createElement("div");
    toast.className = `toast ${type}`;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
        toast.remove();
    }, 4000);
}

async function apiRequest(url, options = {}) {
    const config = {
        headers: { "Content-Type": "application/json" },
        ...options,
    };
    const response = await fetch(url, config);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw new Error(data.error || `Request failed (${response.status})`);
    }
    return data;
}

function openModal(id) {
    document.getElementById(id).classList.add("open");
}

function closeModal(id) {
    document.getElementById(id).classList.remove("open");
}

function showDeleteConfirm(message, onConfirm) {
    document.getElementById("confirmMessage").textContent = message;
    state.pendingDeleteAction = onConfirm;
    openModal("confirmModal");
}

// --------------------------------------------------------------------------
// SVG Chart & Progress Bar Renderers (Zero External Dependencies)
// --------------------------------------------------------------------------
function renderBarChart(containerId, items, valueKey, labelKey, options = {}) {
    const container = document.getElementById(containerId);
    if (!container) return;

    if (!items || !items.length) {
        container.innerHTML = '<div class="chart-empty">No service records available yet to plot this chart.</div>';
        return;
    }

    const color = options.color || "#2563eb";
    const formatValue = options.formatValue || ((v) => String(v));
    const width = 560;
    const height = 220;
    const padLeft = 58;
    const padRight = 18;
    const padTop = 24;
    const padBottom = 38;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    const values = items.map((d) => Number(d[valueKey] || 0));
    const maxVal = Math.max(...values, 1);
    const slotW = plotW / items.length;
    const barW = Math.min(44, slotW * 0.56);

    const gridLines = [0, 0.25, 0.5, 0.75, 1]
        .map((ratio) => {
            const y = padTop + plotH - ratio * plotH;
            const tickVal = maxVal * ratio;
            const tickLabel = options.shortCurrency
                ? `₹${Math.round(tickVal).toLocaleString("en-IN")}`
                : Math.round(tickVal);
            return `
                <line x1="${padLeft}" y1="${y}" x2="${width - padRight}" y2="${y}" stroke="#e2e8f0" stroke-dasharray="3 3" />
                <text x="${padLeft - 8}" y="${y + 4}" text-anchor="end" font-size="10" fill="#64748b">${tickLabel}</text>
            `;
        })
        .join("");

    const bars = items
        .map((item, idx) => {
            const val = Number(item[valueKey] || 0);
            const barH = Math.max(4, (val / maxVal) * plotH);
            const x = padLeft + idx * slotW + (slotW - barW) / 2;
            const y = padTop + plotH - barH;
            const label = escapeHtml(item[labelKey] || "");
            const formatted = escapeHtml(formatValue(val));

            return `
                <g>
                    <rect x="${x}" y="${y}" width="${barW}" height="${barH}" rx="6" fill="${color}">
                        <title>${label}: ${formatted}</title>
                    </rect>
                    <text x="${x + barW / 2}" y="${y - 6}" text-anchor="middle" font-size="10" font-weight="600" fill="#0f172a">${formatted}</text>
                    <text x="${x + barW / 2}" y="${height - 14}" text-anchor="middle" font-size="10.5" fill="#475569">${label}</text>
                </g>
            `;
        })
        .join("");

    container.innerHTML = `
        <svg class="chart-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Bar chart">
            ${gridLines}
            <line x1="${padLeft}" y1="${padTop + plotH}" x2="${width - padRight}" y2="${padTop + plotH}" stroke="#cbd5e1" />
            ${bars}
        </svg>
    `;
}

function renderMixBars(containerId, items, options = {}) {
    const container = document.getElementById(containerId);
    if (!container) return;

    if (!items || !items.length) {
        container.innerHTML = '<div class="chart-empty">No data available yet.</div>';
        return;
    }

    const valueKey = options.valueKey || "total_cost";
    const labelKey = options.labelKey || "service_type";
    const countKey = options.countKey || "service_count";
    const unit = options.unit || "job";
    const barClass = options.orange ? "mix-bar-fill orange" : "mix-bar-fill";
    const maxVal = Math.max(...items.map((i) => Number(i[valueKey] || 0)), 1);

    container.innerHTML = items
        .map((item) => {
            const val = Number(item[valueKey] || 0);
            const count = Number(item[countKey] || 0);
            const unitLabel = count === 1 ? unit : `${unit}s`;
            const pct = Math.max(4, Math.round((val / maxVal) * 100));
            return `
                <div class="mix-item">
                    <div class="mix-item-head">
                        <strong>${escapeHtml(item[labelKey])}</strong>
                        <span>${count} ${unitLabel} · ${formatCurrency(val)}</span>
                    </div>
                    <div class="mix-bar-track">
                        <div class="${barClass}" style="width: ${pct}%"></div>
                    </div>
                </div>
            `;
        })
        .join("");
}

// --------------------------------------------------------------------------
// Navigation & Health Check
// --------------------------------------------------------------------------
function switchSection(section) {
    state.activeSection = section;

    document.querySelectorAll(".nav-item").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.section === section);
    });

    document.querySelectorAll(".view-section").forEach((sec) => {
        sec.classList.toggle("active", sec.id === `section-${section}`);
    });

    const meta = SECTION_META[section];
    document.getElementById("pageTitle").textContent = meta.title;
    document.getElementById("pageSubtitle").textContent = meta.subtitle;

    document.getElementById("sidebar").classList.remove("open");
    document.getElementById("sidebarBackdrop").classList.remove("open");

    if (section === "dashboard") loadDashboard();
    if (section === "vehicles") loadVehicles();
    if (section === "services") loadServicesView();
    if (section === "mechanics") loadMechanics();
    if (section === "history") loadHistoryQuickPicks();
    if (section === "analytics") loadAnalytics();
    if (section === "notes") loadServiceNotesView();
    if (section === "activity") loadActivityLogs();
}

function updateMongoBadge(mongoInfo) {
    const badge = document.getElementById("mongoStatusBadge");
    if (!badge) return;
    const text = badge.querySelector(".status-text");
    if (!mongoInfo || mongoInfo.status === "not_configured") {
        badge.className = "db-status";
        text.textContent = "MongoDB: Not Configured";
    } else if (mongoInfo.status === "connected") {
        badge.className = "db-status connected";
        text.textContent = `MongoDB: ${mongoInfo.database}`;
    } else {
        badge.className = "db-status error";
        text.textContent = "MongoDB: Unavailable";
    }
}

async function checkHealth() {
    const badge = document.getElementById("dbStatusBadge");
    const text = badge.querySelector(".status-text");
    try {
        const res = await apiRequest("/api/health");
        badge.className = "db-status connected";
        text.textContent = `MySQL: ${res.database}`;
        updateMongoBadge(res.mongodb);
    } catch (err) {
        badge.className = "db-status error";
        text.textContent = "MySQL Disconnected";
        updateMongoBadge(null);
    }
}

// --------------------------------------------------------------------------
// Dashboard & Analytics (Live from MySQL)
// --------------------------------------------------------------------------
async function loadDashboard() {
    try {
        const data = await apiRequest("/api/dashboard");
        state.dashboardData = data;

        document.getElementById("statVehicles").textContent = data.stats.total_vehicles;
        document.getElementById("statServices").textContent = data.stats.total_services;
        document.getElementById("statMechanics").textContent = data.stats.total_mechanics;
        document.getElementById("statRevenue").textContent = formatCurrency(data.stats.total_revenue);

        renderBarChart("dashboardRevenueChart", data.monthly_revenue || [], "total_revenue", "month_label", {
            color: "#2563eb",
            shortCurrency: true,
            formatValue: (v) => `₹${Math.round(v).toLocaleString("en-IN")}`,
        });

        renderMixBars("dashboardServiceMix", (data.service_breakdown || []).slice(0, 5), {
            valueKey: "total_cost",
            labelKey: "service_type",
            countKey: "service_count",
            unit: "job",
        });

        const recentBody = document.getElementById("recentServicesBody");
        if (!data.recent_services.length) {
            recentBody.innerHTML = '<tr><td colspan="7" class="empty-cell">No service records found.</td></tr>';
        } else {
            recentBody.innerHTML = data.recent_services
                .map(
                    (s) => `
                <tr>
                    <td>#${s.service_id}</td>
                    <td>${escapeHtml(s.service_date)}</td>
                    <td><span class="reg-pill">${escapeHtml(s.registration_number)}</span> ${escapeHtml(s.model)}</td>
                    <td>${escapeHtml(s.owner_name)}</td>
                    <td><span class="badge">${escapeHtml(s.service_type)}</span></td>
                    <td>${escapeHtml(s.mechanic_name)}</td>
                    <td class="text-right"><strong>${formatCurrency(s.service_cost)}</strong></td>
                </tr>`
                )
                .join("");
        }
    } catch (err) {
        showToast(err.message, "error");
    }
}

async function loadAnalytics() {
    try {
        const data = await apiRequest("/api/dashboard");
        state.dashboardData = data;

        renderBarChart("analyticsRevenueChart", data.monthly_revenue || [], "total_revenue", "month_label", {
            color: "#2563eb",
            shortCurrency: true,
            formatValue: (v) => `₹${Math.round(v).toLocaleString("en-IN")}`,
        });

        renderBarChart("analyticsActivityChart", data.monthly_revenue || [], "service_count", "month_label", {
            color: "#f97316",
            formatValue: (v) => `${v} ${v === 1 ? "job" : "jobs"}`,
        });

        renderMixBars("analyticsTypeChart", data.service_breakdown || [], {
            valueKey: "total_cost",
            labelKey: "service_type",
            countKey: "service_count",
            unit: "job",
        });

        renderMixBars("analyticsMechanicList", data.mechanic_workload || [], {
            valueKey: "total_billed",
            labelKey: "name",
            countKey: "jobs_completed",
            unit: "job",
            orange: true,
        });
    } catch (err) {
        showToast(err.message, "error");
    }
}

// --------------------------------------------------------------------------
// Vehicles
// --------------------------------------------------------------------------
function setVehicleViewMode(mode) {
    state.vehicleViewMode = mode;
    document.querySelectorAll("[data-vehicle-view]").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.vehicleView === mode);
    });
    document.getElementById("vehicleCardsGrid").classList.toggle("hidden", mode !== "cards");
    document.getElementById("vehiclesTableWrapper").classList.toggle("hidden", mode !== "table");
}

async function loadVehicles() {
    const search = document.getElementById("vehicleSearchInput").value.trim();
    const type = document.getElementById("vehicleTypeFilter").value;
    const params = new URLSearchParams();
    if (search) params.set("search", search);
    if (type) params.set("type", type);

    try {
        const data = await apiRequest(`/api/vehicles?${params.toString()}`);
        state.vehicles = data.vehicles;
        renderVehicles();
    } catch (err) {
        showToast(err.message, "error");
    }
}

function renderVehicles() {
    const cardsGrid = document.getElementById("vehicleCardsGrid");
    const tbody = document.getElementById("vehiclesTableBody");

    if (!state.vehicles.length) {
        cardsGrid.innerHTML = '<div class="chart-empty" style="grid-column: 1/-1;">No vehicles match your search.</div>';
        tbody.innerHTML = '<tr><td colspan="7" class="empty-cell">No vehicles match your search.</td></tr>';
        return;
    }

    cardsGrid.innerHTML = state.vehicles
        .map(
            (v) => `
        <article class="entity-card">
            <div class="entity-card-top">
                <div>
                    <span class="reg-pill">${escapeHtml(v.registration_number)}</span>
                    <div class="entity-card-title" style="margin-top: 8px;">${escapeHtml(v.model)}</div>
                    <div class="entity-card-sub">Vehicle ID #${v.vehicle_id}</div>
                </div>
                <span class="badge">${escapeHtml(v.vehicle_type)}</span>
            </div>
            <div class="entity-card-meta">
                <div><span>Owner</span><strong>${escapeHtml(v.owner_name)}</strong></div>
                <div><span>Phone</span><strong>${escapeHtml(v.phone)}</strong></div>
            </div>
            <div class="entity-card-actions">
                <button class="btn btn-outline btn-sm" onclick="viewVehicleHistory('${escapeHtml(v.registration_number)}')">History</button>
                <button class="btn btn-outline btn-sm" onclick="editVehicle(${v.vehicle_id})">Edit</button>
                <button class="btn btn-danger btn-sm" onclick="confirmDeleteVehicle(${v.vehicle_id}, '${escapeHtml(v.registration_number)}')">Delete</button>
            </div>
        </article>`
        )
        .join("");

    tbody.innerHTML = state.vehicles
        .map(
            (v) => `
        <tr>
            <td>#${v.vehicle_id}</td>
            <td><span class="reg-pill">${escapeHtml(v.registration_number)}</span></td>
            <td><strong>${escapeHtml(v.owner_name)}</strong></td>
            <td><span class="badge">${escapeHtml(v.vehicle_type)}</span></td>
            <td>${escapeHtml(v.model)}</td>
            <td>${escapeHtml(v.phone)}</td>
            <td class="text-right">
                <div class="action-btns">
                    <button class="btn btn-outline btn-sm" onclick="viewVehicleHistory('${escapeHtml(v.registration_number)}')">History</button>
                    <button class="btn btn-outline btn-sm" onclick="editVehicle(${v.vehicle_id})">Edit</button>
                    <button class="btn btn-danger btn-sm" onclick="confirmDeleteVehicle(${v.vehicle_id}, '${escapeHtml(v.registration_number)}')">Delete</button>
                </div>
            </td>
        </tr>`
        )
        .join("");
}

function openAddVehicleModal() {
    document.getElementById("vehicleModalTitle").textContent = "Add Vehicle";
    document.getElementById("vehicleForm").reset();
    document.getElementById("vehicleIdInput").value = "";
    openModal("vehicleModal");
}

window.editVehicle = function (vehicleId) {
    const v = state.vehicles.find((item) => item.vehicle_id === vehicleId);
    if (!v) return;
    document.getElementById("vehicleModalTitle").textContent = `Edit Vehicle #${v.vehicle_id}`;
    document.getElementById("vehicleIdInput").value = v.vehicle_id;
    document.getElementById("vehicleOwnerInput").value = v.owner_name;
    document.getElementById("vehicleRegInput").value = v.registration_number;
    document.getElementById("vehicleTypeInput").value = v.vehicle_type;
    document.getElementById("vehicleModelInput").value = v.model;
    document.getElementById("vehiclePhoneInput").value = v.phone;
    openModal("vehicleModal");
};

window.confirmDeleteVehicle = function (vehicleId, regNumber) {
    showDeleteConfirm(
        `Are you sure you want to delete vehicle ${regNumber}? Vehicles with existing service records cannot be deleted.`,
        async () => {
            await apiRequest(`/api/vehicles/${vehicleId}`, { method: "DELETE" });
            showToast("Vehicle deleted successfully.");
            await loadVehicles();
        }
    );
};

window.viewVehicleHistory = function (regNumber) {
    switchSection("history");
    document.getElementById("historyRegInput").value = regNumber;
    searchVehicleHistory(regNumber);
};

async function handleVehicleSubmit(event) {
    event.preventDefault();
    const vehicleId = document.getElementById("vehicleIdInput").value;
    const payload = {
        owner_name: document.getElementById("vehicleOwnerInput").value.trim(),
        registration_number: document.getElementById("vehicleRegInput").value.trim().toUpperCase(),
        vehicle_type: document.getElementById("vehicleTypeInput").value,
        model: document.getElementById("vehicleModelInput").value.trim(),
        phone: document.getElementById("vehiclePhoneInput").value.trim(),
    };

    if (!payload.owner_name || !payload.registration_number || !payload.vehicle_type || !payload.model || !payload.phone) {
        showToast("Please fill in all required vehicle fields.", "error");
        return;
    }

    try {
        if (vehicleId) {
            const res = await apiRequest(`/api/vehicles/${vehicleId}`, {
                method: "PUT",
                body: JSON.stringify(payload),
            });
            showToast(res.message);
        } else {
            const res = await apiRequest("/api/vehicles", {
                method: "POST",
                body: JSON.stringify(payload),
            });
            showToast(res.message);
        }
        closeModal("vehicleModal");
        if (state.activeSection === "dashboard") {
            await loadDashboard();
        } else {
            await loadVehicles();
        }
    } catch (err) {
        showToast(err.message, "error");
    }
}

// --------------------------------------------------------------------------
// Mechanics
// --------------------------------------------------------------------------
async function loadMechanics() {
    const search = document.getElementById("mechanicSearchInput").value.trim();
    const params = new URLSearchParams();
    if (search) params.set("search", search);

    try {
        const data = await apiRequest(`/api/mechanics?${params.toString()}`);
        state.mechanics = data.mechanics;
        renderMechanicsCards();
    } catch (err) {
        showToast(err.message, "error");
    }
}

function renderMechanicsCards() {
    const grid = document.getElementById("mechanicsCardsGrid");
    if (!state.mechanics.length) {
        grid.innerHTML = '<div class="chart-empty" style="grid-column: 1/-1;">No mechanics found.</div>';
        return;
    }

    grid.innerHTML = state.mechanics
        .map(
            (m) => `
        <article class="entity-card">
            <div class="entity-card-top">
                <div class="mechanic-head">
                    <div class="mechanic-avatar">${escapeHtml(getInitials(m.name))}</div>
                    <div>
                        <div class="entity-card-title">${escapeHtml(m.name)}</div>
                        <div class="entity-card-sub">Mechanic #${m.mechanic_id}</div>
                    </div>
                </div>
            </div>
            <div class="entity-card-meta">
                <div><span>Specialization</span><strong>${escapeHtml(m.specialization)}</strong></div>
                <div><span>Phone</span><strong>${escapeHtml(m.phone)}</strong></div>
            </div>
            <div class="entity-card-actions">
                <button class="btn btn-outline btn-sm" onclick="editMechanic(${m.mechanic_id})">Edit</button>
                <button class="btn btn-danger btn-sm" onclick="confirmDeleteMechanic(${m.mechanic_id}, '${escapeHtml(m.name)}')">Delete</button>
            </div>
        </article>`
        )
        .join("");
}

function openAddMechanicModal() {
    document.getElementById("mechanicModalTitle").textContent = "Add Mechanic";
    document.getElementById("mechanicForm").reset();
    document.getElementById("mechanicIdInput").value = "";
    openModal("mechanicModal");
}

window.editMechanic = function (mechanicId) {
    const m = state.mechanics.find((item) => item.mechanic_id === mechanicId);
    if (!m) return;
    document.getElementById("mechanicModalTitle").textContent = `Edit Mechanic #${m.mechanic_id}`;
    document.getElementById("mechanicIdInput").value = m.mechanic_id;
    document.getElementById("mechanicNameInput").value = m.name;
    document.getElementById("mechanicSpecInput").value = m.specialization;
    document.getElementById("mechanicPhoneInput").value = m.phone;
    openModal("mechanicModal");
};

window.confirmDeleteMechanic = function (mechanicId, name) {
    showDeleteConfirm(
        `Are you sure you want to delete mechanic ${name}? Mechanics assigned to service records cannot be deleted.`,
        async () => {
            await apiRequest(`/api/mechanics/${mechanicId}`, { method: "DELETE" });
            showToast("Mechanic deleted successfully.");
            await loadMechanics();
        }
    );
};

async function handleMechanicSubmit(event) {
    event.preventDefault();
    const mechanicId = document.getElementById("mechanicIdInput").value;
    const payload = {
        name: document.getElementById("mechanicNameInput").value.trim(),
        specialization: document.getElementById("mechanicSpecInput").value.trim(),
        phone: document.getElementById("mechanicPhoneInput").value.trim(),
    };

    if (!payload.name || !payload.specialization || !payload.phone) {
        showToast("Please fill in all required mechanic fields.", "error");
        return;
    }

    try {
        if (mechanicId) {
            const res = await apiRequest(`/api/mechanics/${mechanicId}`, {
                method: "PUT",
                body: JSON.stringify(payload),
            });
            showToast(res.message);
        } else {
            const res = await apiRequest("/api/mechanics", {
                method: "POST",
                body: JSON.stringify(payload),
            });
            showToast(res.message);
        }
        closeModal("mechanicModal");
        await loadMechanics();
    } catch (err) {
        showToast(err.message, "error");
    }
}

// --------------------------------------------------------------------------
// Services
// --------------------------------------------------------------------------
async function populateServiceDropdowns() {
    const [vData, mData] = await Promise.all([
        apiRequest("/api/vehicles"),
        apiRequest("/api/mechanics"),
    ]);
    state.vehicles = vData.vehicles;
    state.mechanics = mData.mechanics;

    const vehicleSelect = document.getElementById("serviceVehicleInput");
    vehicleSelect.innerHTML = '<option value="">Select vehicle</option>' +
        state.vehicles
            .map((v) => `<option value="${v.vehicle_id}">${escapeHtml(v.registration_number)} — ${escapeHtml(v.model)} (${escapeHtml(v.owner_name)})</option>`)
            .join("");

    const mechanicSelect = document.getElementById("serviceMechanicInput");
    mechanicSelect.innerHTML = '<option value="">Select mechanic</option>' +
        state.mechanics
            .map((m) => `<option value="${m.mechanic_id}">${escapeHtml(m.name)} (${escapeHtml(m.specialization)})</option>`)
            .join("");

    const mechanicFilter = document.getElementById("serviceMechanicFilter");
    const currentFilter = mechanicFilter.value;
    mechanicFilter.innerHTML = '<option value="">All Mechanics</option>' +
        state.mechanics
            .map((m) => `<option value="${m.mechanic_id}">${escapeHtml(m.name)}</option>`)
            .join("");
    mechanicFilter.value = currentFilter;
}

async function loadServicesView() {
    try {
        await populateServiceDropdowns();
        await loadServices();
    } catch (err) {
        showToast(err.message, "error");
    }
}

async function loadServices() {
    const search = document.getElementById("serviceSearchInput").value.trim();
    const serviceType = document.getElementById("serviceTypeFilter").value;
    const mechanicId = document.getElementById("serviceMechanicFilter").value;

    const params = new URLSearchParams();
    if (search) params.set("search", search);
    if (serviceType) params.set("service_type", serviceType);
    if (mechanicId) params.set("mechanic_id", mechanicId);

    try {
        const data = await apiRequest(`/api/services?${params.toString()}`);
        state.services = data.services;
        renderServicesTable();
    } catch (err) {
        showToast(err.message, "error");
    }
}

function renderServicesTable() {
    const tbody = document.getElementById("servicesTableBody");
    if (!state.services.length) {
        tbody.innerHTML = '<tr><td colspan="9" class="empty-cell">No service records match your filters.</td></tr>';
        return;
    }

    tbody.innerHTML = state.services
        .map((s) => {
            const status = getServiceStatus(s.service_date);
            return `
        <tr>
            <td>#${s.service_id}</td>
            <td>${escapeHtml(s.service_date)}</td>
            <td><span class="reg-pill">${escapeHtml(s.registration_number)}</span><br><small>${escapeHtml(s.vehicle_model)}</small></td>
            <td><span class="badge">${escapeHtml(s.service_type)}</span></td>
            <td>${escapeHtml(s.description)}</td>
            <td>${escapeHtml(s.mechanic_name)}</td>
            <td><span class="status-pill ${status.cls}">${status.label}</span></td>
            <td class="text-right"><strong>${formatCurrency(s.service_cost)}</strong></td>
            <td class="text-right">
                <div class="action-btns">
                    <button class="btn btn-outline btn-sm" onclick="editService(${s.service_id})">Edit</button>
                    <button class="btn btn-danger btn-sm" onclick="confirmDeleteService(${s.service_id})">Delete</button>
                </div>
            </td>
        </tr>`;
        })
        .join("");
}

async function openAddServiceModal() {
    try {
        await populateServiceDropdowns();
        document.getElementById("serviceModalTitle").textContent = "Add Service Record";
        document.getElementById("serviceForm").reset();
        document.getElementById("serviceIdInput").value = "";
        document.getElementById("serviceDateInput").value = new Date().toISOString().slice(0, 10);
        openModal("serviceModal");
    } catch (err) {
        showToast(err.message, "error");
    }
}

window.editService = async function (serviceId) {
    const s = state.services.find((item) => item.service_id === serviceId);
    if (!s) return;
    await populateServiceDropdowns();
    document.getElementById("serviceModalTitle").textContent = `Edit Service #${s.service_id}`;
    document.getElementById("serviceIdInput").value = s.service_id;
    document.getElementById("serviceVehicleInput").value = s.vehicle_id;
    document.getElementById("serviceMechanicInput").value = s.mechanic_id;
    document.getElementById("serviceDateInput").value = s.service_date;
    document.getElementById("serviceTypeInput").value = s.service_type;
    document.getElementById("serviceCostInput").value = s.service_cost;
    document.getElementById("serviceDescInput").value = s.description;
    openModal("serviceModal");
};

window.confirmDeleteService = function (serviceId) {
    showDeleteConfirm(
        `Are you sure you want to delete service record #${serviceId}?`,
        async () => {
            await apiRequest(`/api/services/${serviceId}`, { method: "DELETE" });
            showToast("Service record deleted successfully.");
            await loadServices();
            if (state.activeSection === "dashboard") await loadDashboard();
        }
    );
};

async function handleServiceSubmit(event) {
    event.preventDefault();
    const serviceId = document.getElementById("serviceIdInput").value;
    const costValue = parseFloat(document.getElementById("serviceCostInput").value);

    const payload = {
        vehicle_id: document.getElementById("serviceVehicleInput").value,
        mechanic_id: document.getElementById("serviceMechanicInput").value,
        service_date: document.getElementById("serviceDateInput").value,
        service_type: document.getElementById("serviceTypeInput").value,
        description: document.getElementById("serviceDescInput").value.trim(),
        service_cost: costValue,
    };

    if (!payload.vehicle_id || !payload.mechanic_id || !payload.service_date || !payload.service_type || !payload.description) {
        showToast("Please complete all required service fields.", "error");
        return;
    }

    if (Number.isNaN(costValue) || costValue < 0) {
        showToast("Service cost must be a non-negative number.", "error");
        return;
    }

    try {
        if (serviceId) {
            const res = await apiRequest(`/api/services/${serviceId}`, {
                method: "PUT",
                body: JSON.stringify(payload),
            });
            showToast(res.message);
        } else {
            const res = await apiRequest("/api/services", {
                method: "POST",
                body: JSON.stringify(payload),
            });
            showToast(res.message);
        }
        closeModal("serviceModal");
        if (state.activeSection === "dashboard") {
            await loadDashboard();
        } else {
            await loadServices();
        }
    } catch (err) {
        showToast(err.message, "error");
    }
}

// --------------------------------------------------------------------------
// Vehicle Service History (Vertical Timeline)
// --------------------------------------------------------------------------
async function loadHistoryQuickPicks() {
    try {
        const data = await apiRequest("/api/vehicles");
        const container = document.getElementById("historyQuickPicks");
        if (!data.vehicles.length) {
            container.innerHTML = "";
            return;
        }
        container.innerHTML = '<span class="quick-pick-label">Registered vehicles:</span>' +
            data.vehicles
                .slice(0, 8)
                .map(
                    (v) => `<button type="button" class="quick-pick-btn" onclick="selectHistoryReg('${escapeHtml(v.registration_number)}')">${escapeHtml(v.registration_number)}</button>`
                )
                .join("");
    } catch (err) {
        showToast(err.message, "error");
    }
}

window.selectHistoryReg = function (regNumber) {
    document.getElementById("historyRegInput").value = regNumber;
    searchVehicleHistory(regNumber);
};

async function searchVehicleHistory(regNumber) {
    const resultContainer = document.getElementById("historyResultContainer");
    try {
        const data = await apiRequest(`/api/history?registration_number=${encodeURIComponent(regNumber)}`);
        const v = data.vehicle;

        document.getElementById("historyVehicleDetails").innerHTML = `
            <div class="detail-item"><span>Registration No</span><strong>${escapeHtml(v.registration_number)}</strong></div>
            <div class="detail-item"><span>Owner Name</span><strong>${escapeHtml(v.owner_name)}</strong></div>
            <div class="detail-item"><span>Vehicle Type</span><strong>${escapeHtml(v.vehicle_type)}</strong></div>
            <div class="detail-item"><span>Make &amp; Model</span><strong>${escapeHtml(v.model)}</strong></div>
            <div class="detail-item"><span>Phone</span><strong>${escapeHtml(v.phone)}</strong></div>
            <div class="detail-item"><span>Vehicle ID</span><strong>#${v.vehicle_id}</strong></div>
        `;

        document.getElementById("historyTotalServices").textContent = data.summary.total_services;
        document.getElementById("historyTotalCost").textContent = formatCurrency(data.summary.total_expenditure);

        const timeline = document.getElementById("historyTimeline");
        if (!data.services.length) {
            timeline.innerHTML = '<div class="chart-empty">No service records found for this vehicle.</div>';
        } else {
            timeline.innerHTML = data.services
                .map(
                    (s) => `
                <div class="timeline-item">
                    <div class="timeline-head">
                        <div>
                            <span class="timeline-date">${escapeHtml(s.service_date)}</span>
                            <span class="badge" style="margin-left: 8px;">${escapeHtml(s.service_type)}</span>
                        </div>
                        <span class="timeline-cost">${formatCurrency(s.service_cost)}</span>
                    </div>
                    <p class="timeline-desc">${escapeHtml(s.description)}</p>
                    <div class="timeline-meta">
                        <span><strong>Service ID:</strong> #${s.service_id}</span>
                        <span><strong>Mechanic:</strong> ${escapeHtml(s.mechanic_name)} (${escapeHtml(s.mechanic_specialization)})</span>
                    </div>
                </div>`
                )
                .join("");
        }

        resultContainer.classList.remove("hidden");
    } catch (err) {
        resultContainer.classList.add("hidden");
        showToast(err.message, "error");
    }
}

// --------------------------------------------------------------------------
// Event Listeners & Initialization
// --------------------------------------------------------------------------
document.addEventListener("DOMContentLoaded", () => {
    document.querySelectorAll(".nav-item").forEach((btn) => {
        btn.addEventListener("click", () => switchSection(btn.dataset.section));
    });

    document.querySelectorAll("[data-goto]").forEach((btn) => {
        btn.addEventListener("click", () => switchSection(btn.dataset.goto));
    });

    document.querySelectorAll("[data-vehicle-view]").forEach((btn) => {
        btn.addEventListener("click", () => setVehicleViewMode(btn.dataset.vehicleView));
    });

    document.getElementById("menuToggleBtn").addEventListener("click", () => {
        document.getElementById("sidebar").classList.toggle("open");
        document.getElementById("sidebarBackdrop").classList.toggle("open");
    });

    document.getElementById("sidebarBackdrop").addEventListener("click", () => {
        document.getElementById("sidebar").classList.remove("open");
        document.getElementById("sidebarBackdrop").classList.remove("open");
    });

    document.querySelectorAll("[data-close-modal]").forEach((btn) => {
        btn.addEventListener("click", () => closeModal(btn.dataset.closeModal));
    });

    document.getElementById("confirmDeleteBtn").addEventListener("click", async () => {
        if (!state.pendingDeleteAction) return;
        try {
            await state.pendingDeleteAction();
        } catch (err) {
            showToast(err.message, "error");
        } finally {
            state.pendingDeleteAction = null;
            closeModal("confirmModal");
        }
    });

    // Vehicle actions
    document.getElementById("addVehicleBtn").addEventListener("click", openAddVehicleModal);
    document.getElementById("quickAddVehicleBtn").addEventListener("click", openAddVehicleModal);
    document.getElementById("vehicleForm").addEventListener("submit", handleVehicleSubmit);
    document.getElementById("vehicleSearchInput").addEventListener("input", loadVehicles);
    document.getElementById("vehicleTypeFilter").addEventListener("change", loadVehicles);

    // Mechanic actions
    document.getElementById("addMechanicBtn").addEventListener("click", openAddMechanicModal);
    document.getElementById("mechanicForm").addEventListener("submit", handleMechanicSubmit);
    document.getElementById("mechanicSearchInput").addEventListener("input", loadMechanics);

    // Service actions
    document.getElementById("addServiceBtn").addEventListener("click", openAddServiceModal);
    document.getElementById("quickAddServiceBtn").addEventListener("click", openAddServiceModal);
    document.getElementById("heroLogServiceBtn").addEventListener("click", openAddServiceModal);
    document.getElementById("serviceForm").addEventListener("submit", handleServiceSubmit);
    document.getElementById("serviceSearchInput").addEventListener("input", loadServices);
    document.getElementById("serviceTypeFilter").addEventListener("change", loadServices);
    document.getElementById("serviceMechanicFilter").addEventListener("change", loadServices);

    // History search
    document.getElementById("historySearchForm").addEventListener("submit", (e) => {
        e.preventDefault();
        const reg = document.getElementById("historyRegInput").value.trim();
        if (!reg) {
            showToast("Please enter a registration number.", "error");
            return;
        }
        searchVehicleHistory(reg);
    });

    // Service Notes (MongoDB)
    document.getElementById("addNoteBtn").addEventListener("click", openAddNoteModal);
    document.getElementById("noteForm").addEventListener("submit", handleNoteSubmit);
    document.getElementById("noteServiceFilter").addEventListener("change", loadServiceNotes);
    document.getElementById("noteRegFilter").addEventListener("input", loadServiceNotes);
    document.getElementById("noteServiceInput").addEventListener("change", syncNoteVehicleReg);

    // Activity History (MongoDB)
    document.getElementById("activityTypeFilter").addEventListener("change", loadActivityLogs);
    document.getElementById("refreshActivityBtn").addEventListener("click", loadActivityLogs);

    checkHealth();
    loadDashboard();
});

// --------------------------------------------------------------------------
// Service Notes (MongoDB)
// --------------------------------------------------------------------------
function showMongoNotice(elementId, message) {
    const el = document.getElementById(elementId);
    if (!el) return;
    if (message) {
        el.textContent = message;
        el.classList.remove("hidden");
    } else {
        el.textContent = "";
        el.classList.add("hidden");
    }
}

async function populateNoteServiceOptions() {
    const data = await apiRequest("/api/services");
    state.services = data.services || [];

    const optionsHtml = state.services
        .map(
            (s) =>
                `<option value="${s.service_id}" data-reg="${escapeHtml(s.registration_number)}">#${s.service_id} — ${escapeHtml(s.registration_number)} (${escapeHtml(s.service_type)} · ${escapeHtml(s.service_date)})</option>`
        )
        .join("");

    const filterSel = document.getElementById("noteServiceFilter");
    const currentFilter = filterSel.value;
    filterSel.innerHTML = '<option value="">All Service Records</option>' + optionsHtml;
    filterSel.value = currentFilter;

    const modalSel = document.getElementById("noteServiceInput");
    modalSel.innerHTML = '<option value="">Select service record</option>' + optionsHtml;
}

function syncNoteVehicleReg() {
    const sel = document.getElementById("noteServiceInput");
    const opt = sel.options[sel.selectedIndex];
    document.getElementById("noteVehicleRegDisplay").value = opt?.dataset?.reg || "";
}

async function loadServiceNotesView() {
    try {
        await populateNoteServiceOptions();
        await loadServiceNotes();
    } catch (err) {
        showToast(err.message, "error");
    }
}

async function loadServiceNotes() {
    const listEl = document.getElementById("serviceNotesList");
    const serviceId = document.getElementById("noteServiceFilter").value;
    const reg = document.getElementById("noteRegFilter").value.trim();
    const params = new URLSearchParams();
    if (serviceId) params.set("service_id", serviceId);
    if (reg) params.set("registration_number", reg);

    listEl.innerHTML = '<div class="chart-empty" style="grid-column: 1/-1;">Loading service notes...</div>';
    try {
        const data = await apiRequest(`/api/service-notes?${params.toString()}`);
        showMongoNotice("notesMongoNotice", "");
        state.serviceNotes = data.notes || [];
        renderServiceNotes();
    } catch (err) {
        state.serviceNotes = [];
        showMongoNotice("notesMongoNotice", err.message);
        listEl.innerHTML = '<div class="chart-empty" style="grid-column: 1/-1;">Service notes are unavailable until MongoDB is connected.</div>';
    }
}

function renderServiceNotes() {
    const listEl = document.getElementById("serviceNotesList");
    if (!state.serviceNotes.length) {
        listEl.innerHTML = '<div class="chart-empty" style="grid-column: 1/-1;">No service notes found. Click "+ Add Service Note" to create one.</div>';
        return;
    }

    listEl.innerHTML = state.serviceNotes
        .map(
            (n) => `
        <article class="note-card">
            <div class="note-card-head">
                <div>
                    <span class="reg-pill">${escapeHtml(n.vehicle_registration_number)}</span>
                    <span class="badge" style="margin-left: 6px;">Service #${n.service_id}</span>
                </div>
                <div class="action-btns">
                    <button class="btn btn-outline btn-sm" onclick="editServiceNote('${escapeHtml(n._id)}')">Edit</button>
                    <button class="btn btn-danger btn-sm" onclick="confirmDeleteServiceNote('${escapeHtml(n._id)}')">Delete</button>
                </div>
            </div>
            <div class="note-fields">
                <div class="note-field full"><span>Complaint</span><p>${escapeHtml(n.complaint)}</p></div>
                <div class="note-field full"><span>Diagnosis</span><p>${escapeHtml(n.diagnosis)}</p></div>
                <div class="note-field full"><span>Work Performed</span><p>${escapeHtml(n.work_performed)}</p></div>
                <div class="note-field"><span>Parts Replaced</span><p>${escapeHtml(n.parts_replaced || "—")}</p></div>
                <div class="note-field"><span>Observations</span><p>${escapeHtml(n.additional_observations || "—")}</p></div>
            </div>
            <div class="note-card-foot">
                <span>Created: ${escapeHtml((n.created_at || "").slice(0, 19).replace("T", " "))}</span>
                <span>Updated: ${escapeHtml((n.updated_at || "").slice(0, 19).replace("T", " "))}</span>
            </div>
        </article>`
        )
        .join("");
}

async function openAddNoteModal() {
    try {
        await populateNoteServiceOptions();
        document.getElementById("noteModalTitle").textContent = "Add Service Note";
        document.getElementById("noteForm").reset();
        document.getElementById("noteIdInput").value = "";
        document.getElementById("noteServiceInput").disabled = false;
        document.getElementById("noteVehicleRegDisplay").value = "";
        openModal("noteModal");
    } catch (err) {
        showToast(err.message, "error");
    }
}

window.editServiceNote = async function (noteId) {
    const n = state.serviceNotes.find((item) => item._id === noteId);
    if (!n) return;
    await populateNoteServiceOptions();
    document.getElementById("noteModalTitle").textContent = `Edit Note (Service #${n.service_id})`;
    document.getElementById("noteIdInput").value = n._id;
    document.getElementById("noteServiceInput").value = String(n.service_id);
    document.getElementById("noteServiceInput").disabled = true;
    document.getElementById("noteVehicleRegDisplay").value = n.vehicle_registration_number || "";
    document.getElementById("noteComplaintInput").value = n.complaint || "";
    document.getElementById("noteDiagnosisInput").value = n.diagnosis || "";
    document.getElementById("noteWorkInput").value = n.work_performed || "";
    document.getElementById("notePartsInput").value = n.parts_replaced || "";
    document.getElementById("noteObsInput").value = n.additional_observations || "";
    openModal("noteModal");
};

window.confirmDeleteServiceNote = function (noteId) {
    showDeleteConfirm(
        "Are you sure you want to delete this service note?",
        async () => {
            await apiRequest(`/api/service-notes/${encodeURIComponent(noteId)}`, { method: "DELETE" });
            showToast("Note deleted successfully.");
            await loadServiceNotes();
        }
    );
};

async function handleNoteSubmit(event) {
    event.preventDefault();
    const noteId = document.getElementById("noteIdInput").value;
    const payload = {
        service_id: document.getElementById("noteServiceInput").value,
        complaint: document.getElementById("noteComplaintInput").value.trim(),
        diagnosis: document.getElementById("noteDiagnosisInput").value.trim(),
        work_performed: document.getElementById("noteWorkInput").value.trim(),
        parts_replaced: document.getElementById("notePartsInput").value.trim(),
        additional_observations: document.getElementById("noteObsInput").value.trim(),
    };

    if ((!noteId && !payload.service_id) || !payload.complaint || !payload.diagnosis || !payload.work_performed) {
        showToast("Please complete service selection, complaint, diagnosis, and work performed.", "error");
        return;
    }

    try {
        if (noteId) {
            const res = await apiRequest(`/api/service-notes/${encodeURIComponent(noteId)}`, {
                method: "PUT",
                body: JSON.stringify(payload),
            });
            showToast(res.message);
        } else {
            const res = await apiRequest("/api/service-notes", {
                method: "POST",
                body: JSON.stringify(payload),
            });
            showToast(res.message);
        }
        closeModal("noteModal");
        await loadServiceNotes();
    } catch (err) {
        showToast(err.message, "error");
    }
}

// --------------------------------------------------------------------------
// Activity History (MongoDB, Append-Only)
// --------------------------------------------------------------------------
async function loadActivityLogs() {
    const timeline = document.getElementById("activityTimeline");
    const entityType = document.getElementById("activityTypeFilter").value;
    const params = new URLSearchParams({ limit: "50" });
    if (entityType) params.set("type", entityType);

    timeline.innerHTML = '<div class="chart-empty">Loading activity history...</div>';
    try {
        const data = await apiRequest(`/api/activity-logs?${params.toString()}`);
        showMongoNotice("activityMongoNotice", "");
        state.activityLogs = data.activities || [];
        renderActivityTimeline();
    } catch (err) {
        state.activityLogs = [];
        showMongoNotice("activityMongoNotice", err.message);
        timeline.innerHTML = '<div class="chart-empty">Activity history is unavailable until MongoDB is connected.</div>';
    }
}

function renderActivityTimeline() {
    const timeline = document.getElementById("activityTimeline");
    if (!state.activityLogs.length) {
        timeline.innerHTML = '<div class="chart-empty">No activity logs recorded yet.</div>';
        return;
    }

    timeline.innerHTML = state.activityLogs
        .map((a) => {
            const ts = (a.timestamp || "").slice(0, 19).replace("T", " ");
            const regBadge = a.vehicle_registration_number
                ? `<span class="reg-pill">${escapeHtml(a.vehicle_registration_number)}</span>`
                : "";
            return `
            <div class="timeline-item">
                <div class="timeline-head">
                    <div>
                        <span class="badge">${escapeHtml(a.action)}</span>
                        <span class="timeline-date" style="margin-left: 8px;">${escapeHtml(a.entity_type)}</span>
                    </div>
                    <span class="timeline-date">${escapeHtml(ts)} UTC</span>
                </div>
                <p class="timeline-desc">${escapeHtml(a.description)}</p>
                <div class="timeline-meta">
                    ${regBadge}
                    <span><strong>Entity ID:</strong> #${escapeHtml(a.entity_id)}</span>
                </div>
            </div>`;
        })
        .join("");
}
