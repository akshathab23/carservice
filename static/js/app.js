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
        subtitle: "Search by registration number to view past services and expenditure",
    },
};

const state = {
    activeSection: "dashboard",
    vehicles: [],
    mechanics: [],
    services: [],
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

    // Close mobile drawer
    document.getElementById("sidebar").classList.remove("open");
    document.getElementById("sidebarBackdrop").classList.remove("open");

    if (section === "dashboard") loadDashboard();
    if (section === "vehicles") loadVehicles();
    if (section === "services") loadServicesView();
    if (section === "mechanics") loadMechanics();
    if (section === "history") loadHistoryQuickPicks();
}

async function checkHealth() {
    const badge = document.getElementById("dbStatusBadge");
    const text = badge.querySelector(".status-text");
    try {
        const res = await apiRequest("/api/health");
        badge.className = "db-status connected";
        text.textContent = `MySQL: ${res.database}`;
    } catch (err) {
        badge.className = "db-status error";
        text.textContent = "MySQL Disconnected";
    }
}

// --------------------------------------------------------------------------
// Dashboard
// --------------------------------------------------------------------------
async function loadDashboard() {
    try {
        const data = await apiRequest("/api/dashboard");
        document.getElementById("statVehicles").textContent = data.stats.total_vehicles;
        document.getElementById("statServices").textContent = data.stats.total_services;
        document.getElementById("statMechanics").textContent = data.stats.total_mechanics;
        document.getElementById("statRevenue").textContent = formatCurrency(data.stats.total_revenue);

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

        const breakdownBody = document.getElementById("serviceBreakdownBody");
        if (!data.service_breakdown.length) {
            breakdownBody.innerHTML = '<tr><td colspan="3" class="empty-cell">No service data yet.</td></tr>';
        } else {
            breakdownBody.innerHTML = data.service_breakdown
                .map(
                    (row) => `
                <tr>
                    <td>${escapeHtml(row.service_type)}</td>
                    <td class="text-right">${row.service_count}</td>
                    <td class="text-right"><strong>${formatCurrency(row.total_cost)}</strong></td>
                </tr>`
                )
                .join("");
        }

        const workloadBody = document.getElementById("mechanicWorkloadBody");
        if (!data.mechanic_workload.length) {
            workloadBody.innerHTML = '<tr><td colspan="4" class="empty-cell">No mechanics registered.</td></tr>';
        } else {
            workloadBody.innerHTML = data.mechanic_workload
                .map(
                    (m) => `
                <tr>
                    <td>${escapeHtml(m.name)}</td>
                    <td>${escapeHtml(m.specialization)}</td>
                    <td class="text-right">${m.jobs_completed}</td>
                    <td class="text-right"><strong>${formatCurrency(m.total_billed)}</strong></td>
                </tr>`
                )
                .join("");
        }
    } catch (err) {
        showToast(err.message, "error");
    }
}

// --------------------------------------------------------------------------
// Vehicles
// --------------------------------------------------------------------------
async function loadVehicles() {
    const search = document.getElementById("vehicleSearchInput").value.trim();
    const type = document.getElementById("vehicleTypeFilter").value;
    const params = new URLSearchParams();
    if (search) params.set("search", search);
    if (type) params.set("type", type);

    try {
        const data = await apiRequest(`/api/vehicles?${params.toString()}`);
        state.vehicles = data.vehicles;
        renderVehiclesTable();
    } catch (err) {
        showToast(err.message, "error");
    }
}

function renderVehiclesTable() {
    const tbody = document.getElementById("vehiclesTableBody");
    if (!state.vehicles.length) {
        tbody.innerHTML = '<tr><td colspan="7" class="empty-cell">No vehicles match your search.</td></tr>';
        return;
    }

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
        await loadVehicles();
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
        renderMechanicsTable();
    } catch (err) {
        showToast(err.message, "error");
    }
}

function renderMechanicsTable() {
    const tbody = document.getElementById("mechanicsTableBody");
    if (!state.mechanics.length) {
        tbody.innerHTML = '<tr><td colspan="5" class="empty-cell">No mechanics found.</td></tr>';
        return;
    }

    tbody.innerHTML = state.mechanics
        .map(
            (m) => `
        <tr>
            <td>#${m.mechanic_id}</td>
            <td><strong>${escapeHtml(m.name)}</strong></td>
            <td><span class="badge">${escapeHtml(m.specialization)}</span></td>
            <td>${escapeHtml(m.phone)}</td>
            <td class="text-right">
                <div class="action-btns">
                    <button class="btn btn-outline btn-sm" onclick="editMechanic(${m.mechanic_id})">Edit</button>
                    <button class="btn btn-danger btn-sm" onclick="confirmDeleteMechanic(${m.mechanic_id}, '${escapeHtml(m.name)}')">Delete</button>
                </div>
            </td>
        </tr>`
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
        tbody.innerHTML = '<tr><td colspan="8" class="empty-cell">No service records match your filters.</td></tr>';
        return;
    }

    tbody.innerHTML = state.services
        .map(
            (s) => `
        <tr>
            <td>#${s.service_id}</td>
            <td>${escapeHtml(s.service_date)}</td>
            <td><span class="reg-pill">${escapeHtml(s.registration_number)}</span><br><small>${escapeHtml(s.vehicle_model)}</small></td>
            <td><span class="badge">${escapeHtml(s.service_type)}</span></td>
            <td>${escapeHtml(s.description)}</td>
            <td>${escapeHtml(s.mechanic_name)}</td>
            <td class="text-right"><strong>${formatCurrency(s.service_cost)}</strong></td>
            <td class="text-right">
                <div class="action-btns">
                    <button class="btn btn-outline btn-sm" onclick="editService(${s.service_id})">Edit</button>
                    <button class="btn btn-danger btn-sm" onclick="confirmDeleteService(${s.service_id})">Delete</button>
                </div>
            </td>
        </tr>`
        )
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
// Vehicle Service History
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
            <div class="detail-item"><span>Model</span><strong>${escapeHtml(v.model)}</strong></div>
            <div class="detail-item"><span>Phone</span><strong>${escapeHtml(v.phone)}</strong></div>
            <div class="detail-item"><span>Vehicle ID</span><strong>#${v.vehicle_id}</strong></div>
        `;

        document.getElementById("historyTotalServices").textContent = data.summary.total_services;
        document.getElementById("historyTotalCost").textContent = formatCurrency(data.summary.total_expenditure);

        const tbody = document.getElementById("historyServicesBody");
        if (!data.services.length) {
            tbody.innerHTML = '<tr><td colspan="6" class="empty-cell">No service records found for this vehicle.</td></tr>';
        } else {
            tbody.innerHTML = data.services
                .map(
                    (s) => `
                <tr>
                    <td>#${s.service_id}</td>
                    <td>${escapeHtml(s.service_date)}</td>
                    <td><span class="badge">${escapeHtml(s.service_type)}</span></td>
                    <td>${escapeHtml(s.description)}</td>
                    <td>${escapeHtml(s.mechanic_name)} <small>(${escapeHtml(s.mechanic_specialization)})</small></td>
                    <td class="text-right"><strong>${formatCurrency(s.service_cost)}</strong></td>
                </tr>`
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
    // Sidebar navigation
    document.querySelectorAll(".nav-item").forEach((btn) => {
        btn.addEventListener("click", () => switchSection(btn.dataset.section));
    });

    document.querySelectorAll("[data-goto]").forEach((btn) => {
        btn.addEventListener("click", () => switchSection(btn.dataset.goto));
    });

    // Mobile menu toggle
    document.getElementById("menuToggleBtn").addEventListener("click", () => {
        document.getElementById("sidebar").classList.toggle("open");
        document.getElementById("sidebarBackdrop").classList.toggle("open");
    });

    document.getElementById("sidebarBackdrop").addEventListener("click", () => {
        document.getElementById("sidebar").classList.remove("open");
        document.getElementById("sidebarBackdrop").classList.remove("open");
    });

    // Modal close buttons
    document.querySelectorAll("[data-close-modal]").forEach((btn) => {
        btn.addEventListener("click", () => closeModal(btn.dataset.closeModal));
    });

    // Delete confirmation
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

    // Initial load
    checkHealth();
    loadDashboard();
});
