const token = localStorage.getItem('access_token');
let currentUser    = null;
let currentShiftId = null;

// Bulk select state
let selectedShiftIds = new Set();
let loadedShifts     = [];   // aktuell geladene Shifts — für AI-Bridge

// Dashboard
let dashDate = new Date();

// Schedule Versioning
let currentDraftId  = null;
let loadedVersions  = [];

// Redirect if no token
if (!token) {
    window.location.href = '/login.html';
}

// Initialize Supabase Client
const { createClient } = supabase;
const supabaseClient = createClient(
    window.SUPABASE_URL,
    window.SUPABASE_ANON_KEY,
    {
        global: {
            headers: {
                Authorization: `Bearer ${token}`
            }
        }
    }
);

// API Helper
async function apiRequest(url, options = {}) {
    const response = await fetch(url, {
        ...options,
        headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json',
            ...options.headers
        }
    });

    if (response.status === 401) {
        localStorage.removeItem('access_token');
        localStorage.removeItem('user');
        window.location.href = '/login.html';
        return;
    }

    return response;
}

// Load current user
async function loadUser() {
    try {
        const response = await apiRequest('/api/auth/me');
        const data = await response.json();
        currentUser = data.user;

        document.getElementById('user-email').textContent = currentUser.email;
        document.getElementById('user-role').textContent = currentUser.role || 'employee';
    } catch (error) {
        console.error('Failed to load user:', error);
    }
}

// Navigation
document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        const section = btn.dataset.section;

        document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');

        document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
        document.getElementById(`${section}-section`).classList.add('active');

        if (section === 'dashboard') loadDashboardOverview();
        if (section === 'employees') loadEmployees();
        if (section === 'shifts') { selectedShiftIds.clear(); loadShifts(); }
        if (section === 'assignments') {
            loadShiftsDropdown();
            if (currentShiftId) loadAssignments();
        }
        if (section === 'schedule') { loadDraftsDropdown(); loadSchedule(); }
        if (section === 'users') loadUsers();
        if (section === 'planner') loadAiPlanner();
    });
});

// Logout
document.getElementById('logout-btn').addEventListener('click', async () => {
    try {
        await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch (error) {
        console.error('Logout error:', error);
    } finally {
        localStorage.removeItem('access_token');
        localStorage.removeItem('user');
        window.location.href = '/login.html';
    }
});

// ===== EMPLOYEES =====

async function loadEmployees() {
    try {
        const response = await apiRequest('/api/employees');
        if (!response || !response.ok) {
            console.error('Failed to load employees:', response?.status);
            document.getElementById('employees-tbody').innerHTML = '<tr><td colspan="10">Failed to load employees</td></tr>';
            return;
        }

        const data = await response.json();
        const employees = Array.isArray(data?.data) ? data.data : [];
        const tbody = document.getElementById('employees-tbody');

        if (employees.length === 0) {
            tbody.innerHTML = '<tr><td colspan="10" style="text-align:center;">No employees found</td></tr>';
            return;
        }

        tbody.innerHTML = employees.map(emp => `
            <tr>
                <td>${emp.first_name || ''}</td>
                <td>${emp.last_name || ''}</td>
                <td>${emp.position || '-'}</td>
                <td>${emp.contract_hours_per_week || '-'}</td>
                <td>${emp.hourly_rate ? '€' + Number(emp.hourly_rate).toFixed(2) : '-'}</td>
                <td>${emp.last_shift_revenue ? '€' + Number(emp.last_shift_revenue).toFixed(2) : '-'}</td>
                <td>${emp.avg_shift_revenue  ? '€' + Number(emp.avg_shift_revenue).toFixed(2)  : '-'}</td>
                <td>${emp.last_shift_date || '-'}</td>
                <td><span class="status-badge status-${emp.is_active ? 'active' : 'inactive'}">${emp.is_active ? 'Active' : 'Inactive'}</span></td>
                <td>
                    ${emp.is_active && (currentUser.role === 'admin' || currentUser.role === 'manager') ?
                        `<button class="btn btn-danger" onclick="deactivateEmployee('${emp.id}')">Deactivate</button>` :
                        '-'
                    }
                </td>
            </tr>
        `).join('');
    } catch (error) {
        console.error('Failed to load employees:', error);
        document.getElementById('employees-tbody').innerHTML = '<tr><td colspan="10">Error loading employees</td></tr>';
    }
}

document.getElementById('add-employee-btn').addEventListener('click', () => {
    if (currentUser.role !== 'admin' && currentUser.role !== 'manager') {
        alert('Only admin and manager can add employees');
        return;
    }
    document.getElementById('employee-modal').classList.add('show');
});

document.getElementById('employee-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const formData = new FormData(e.target);
    const payload = Object.fromEntries(formData.entries());

    // Convert numbers
    if (payload.contract_hours_per_week) payload.contract_hours_per_week = parseFloat(payload.contract_hours_per_week);
    if (payload.hourly_rate) payload.hourly_rate = parseFloat(payload.hourly_rate);

    try {
        const response = await apiRequest('/api/employees', {
            method: 'POST',
            body: JSON.stringify(payload)
        });

        if (response.ok) {
            document.getElementById('employee-modal').classList.remove('show');
            e.target.reset();
            loadEmployees();
        } else {
            const data = await response.json();
            alert(data.error || 'Failed to create employee');
        }
    } catch (error) {
        console.error('Error creating employee:', error);
        alert('Failed to create employee');
    }
});

async function deactivateEmployee(id) {
    if (!confirm('Deactivate this employee?')) return;

    try {
        const response = await apiRequest(`/api/employees/${id}`, {
            method: 'DELETE'
        });

        if (response.ok) {
            loadEmployees();
        } else {
            const data = await response.json();
            alert(data.error || 'Failed to deactivate employee');
        }
    } catch (error) {
        console.error('Error deactivating employee:', error);
        alert('Failed to deactivate employee');
    }
}

// ===== SHIFTS =====

async function loadShifts(filters = {}) {
    try {
        const params = new URLSearchParams();
        if (filters.from) params.append('from', filters.from);
        if (filters.to) params.append('to', filters.to);

        const response = await apiRequest(`/api/shifts?${params}`);
        if (!response || !response.ok) {
            console.error('Failed to load shifts:', response?.status);
            document.getElementById('shifts-tbody').innerHTML = '<tr><td colspan="7">Failed to load shifts</td></tr>';
            return;
        }

        const data = await response.json();
        const shifts = Array.isArray(data?.data) ? data.data : [];
        const tbody  = document.getElementById('shifts-tbody');
        loadedShifts = shifts;  // für AI-Bridge merken

        if (shifts.length === 0) {
            tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;">No shifts found</td></tr>';
            return;
        }

        const isAdminOrManager = currentUser.role === 'admin' || currentUser.role === 'manager';

        tbody.innerHTML = shifts.map(shift => {
            const checked = selectedShiftIds.has(shift.id) ? 'checked' : '';
            return `
            <tr>
                <td class="shift-cb-col">
                    <input type="checkbox" class="shift-select" data-shift-id="${shift.id}"
                           ${checked} onchange="toggleSelectShift('${shift.id}', this.checked)">
                </td>
                <td>${shift.title}</td>
                <td>${shift.shift_date}</td>
                <td>${shift.start_time}</td>
                <td>${shift.end_time}</td>
                <td>${shift.required_employees || 1}</td>
                <td>
                    ${isAdminOrManager ? `
                        <button class="btn btn-warning" onclick="openRevenueModal('${shift.id}','${shift.title.replace(/'/g,"\\'")}','${shift.shift_date}')">Set Revenue</button>
                        <button class="btn btn-danger" onclick="deleteShift('${shift.id}')">Delete</button>
                    ` : '-'}
                </td>
            </tr>`;
        }).join('');

        updateSelectedCounter();
    } catch (error) {
        console.error('Failed to load shifts:', error);
        document.getElementById('shifts-tbody').innerHTML = '<tr><td colspan="7">Error loading shifts</td></tr>';
    }
}

document.getElementById('filter-shifts-btn').addEventListener('click', () => {
    const from = document.getElementById('shift-from').value;
    const to = document.getElementById('shift-to').value;
    loadShifts({ from, to });
});

document.getElementById('add-shift-btn').addEventListener('click', () => {
    if (currentUser.role !== 'admin' && currentUser.role !== 'manager') {
        alert('Only admin and manager can add shifts');
        return;
    }
    document.getElementById('shift-modal').classList.add('show');
});

document.getElementById('shift-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const formData = new FormData(e.target);
    const payload = Object.fromEntries(formData.entries());

    if (payload.required_employees) payload.required_employees = parseInt(payload.required_employees);

    console.log('SHIFT PAYLOAD =>', payload);

    try {
        const response = await apiRequest('/api/shifts', {
            method: 'POST',
            body: JSON.stringify(payload)
        });

        if (response.ok) {
            document.getElementById('shift-modal').classList.remove('show');
            e.target.reset();
            loadShifts();
        } else {
            const text = await response.text();
            console.log('SHIFT ERROR', response.status, text);
            try {
                const data = JSON.parse(text);
                alert(data.error + (data.details ? '\n' + data.details : '') || 'Failed to create shift');
            } catch {
                alert('Failed to create shift: ' + text);
            }
        }
    } catch (error) {
        console.error('Error creating shift:', error);
        alert('Failed to create shift');
    }
});

async function deleteShift(id) {
    if (!confirm('Delete this shift? All assignments will also be deleted.')) return;

    try {
        const response = await apiRequest(`/api/shifts/${id}`, {
            method: 'DELETE'
        });

        if (response.ok) {
            loadShifts();
        } else {
            const data = await response.json();
            alert(data.error || 'Failed to delete shift');
        }
    } catch (error) {
        console.error('Error deleting shift:', error);
        alert('Failed to delete shift');
    }
}

// ===== BULK SELECT =====

function toggleSelectShift(id, checked) {
    if (checked) selectedShiftIds.add(id);
    else         selectedShiftIds.delete(id);
    updateSelectedCounter();
}

function selectAllShifts(checked) {
    document.querySelectorAll('.shift-select').forEach(cb => {
        cb.checked = checked;
        if (checked) selectedShiftIds.add(cb.dataset.shiftId);
        else         selectedShiftIds.delete(cb.dataset.shiftId);
    });
    updateSelectedCounter();
}

function updateSelectedCounter() {
    const count  = selectedShiftIds.size;
    const toolbar = document.getElementById('shifts-bulk-toolbar');
    document.getElementById('shifts-selected-count').textContent = `Ausgewählt: ${count}`;
    toolbar.style.display = count > 0 ? 'flex' : 'none';

    // Admin/Manager-Buttons nur sichtbar wenn Rolle passt
    const isAM = currentUser && (currentUser.role === 'admin' || currentUser.role === 'manager');
    document.getElementById('bulk-delete-btn').style.display = isAM ? '' : 'none';
    document.getElementById('bulk-edit-btn').style.display   = isAM ? '' : 'none';

    // Select-All Checkbox: indeterminate state
    const all = document.querySelectorAll('.shift-select');
    const hdr = document.getElementById('shifts-select-all');
    if (hdr) {
        hdr.checked       = all.length > 0 && count === all.length;
        hdr.indeterminate = count > 0 && count < all.length;
    }
}

async function bulkDeleteSelected() {
    const ids = [...selectedShiftIds];
    if (ids.length === 0) return;
    if (!confirm(`${ids.length} Shift(s) wirklich löschen?\nAlle Assignments werden ebenfalls gelöscht.`)) return;

    let deleted = 0;
    for (const id of ids) {
        const res = await apiRequest(`/api/shifts/${id}`, { method: 'DELETE' });
        if (res && res.ok) { deleted++; selectedShiftIds.delete(id); }
    }

    updateSelectedCounter();
    loadShifts();

    if (deleted < ids.length) {
        alert(`${deleted} von ${ids.length} Shifts gelöscht. Eventuell fehlende Rechte.`);
    }
}

document.getElementById('bulk-delete-btn').addEventListener('click', bulkDeleteSelected);

document.getElementById('bulk-edit-btn').addEventListener('click', () => {
    if (selectedShiftIds.size === 0) return;
    document.getElementById('bulk-edit-title').textContent =
        `${selectedShiftIds.size} Shift(s) bearbeiten`;
    document.getElementById('bulk-edit-form').reset();
    document.getElementById('bulk-edit-progress').style.display = 'none';
    document.getElementById('bulk-edit-modal').classList.add('show');
});

document.getElementById('bulk-clear-btn').addEventListener('click', () => {
    selectedShiftIds.clear();
    document.querySelectorAll('.shift-select').forEach(cb => cb.checked = false);
    const hdr = document.getElementById('shifts-select-all');
    if (hdr) { hdr.checked = false; hdr.indeterminate = false; }
    updateSelectedCounter();
});

document.getElementById('bulk-edit-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const ids      = [...selectedShiftIds];
    const formData = new FormData(e.target);

    // Nur ausgefüllte Felder übernehmen
    const payload = {};
    const title              = formData.get('title');
    const start_time         = formData.get('start_time');
    const end_time           = formData.get('end_time');
    const required_employees = formData.get('required_employees');
    const position_required  = formData.get('position_required');

    if (title && title.trim())              payload.title              = title.trim();
    if (start_time)                         payload.start_time         = start_time.length === 5 ? start_time + ':00' : start_time;
    if (end_time)                           payload.end_time           = end_time.length === 5   ? end_time   + ':00' : end_time;
    if (required_employees)                 payload.required_employees = parseInt(required_employees);
    if (position_required && position_required.trim()) payload.position_required = position_required.trim();

    if (Object.keys(payload).length === 0) {
        alert('Bitte mindestens ein Feld ausfüllen.');
        return;
    }

    const progressEl = document.getElementById('bulk-edit-progress');
    const fillEl     = document.getElementById('bulk-progress-fill');
    const textEl     = document.getElementById('bulk-progress-text');
    progressEl.style.display = 'block';

    let done = 0;
    for (const id of ids) {
        await apiRequest(`/api/shifts/${id}`, {
            method: 'PUT',
            body:   JSON.stringify(payload)
        });
        done++;
        fillEl.style.width   = Math.round((done / ids.length) * 100) + '%';
        textEl.textContent   = `${done} / ${ids.length}`;
    }

    document.getElementById('bulk-edit-modal').classList.remove('show');
    e.target.reset();
    selectedShiftIds.clear();
    updateSelectedCounter();
    loadShifts();
});

// Bridge: ausgewählte Shifts an AI Planner übergeben
document.getElementById('bulk-send-ai-btn').addEventListener('click', () => {
    const ids    = [...selectedShiftIds];
    const shifts = loadedShifts.filter(s => ids.includes(s.id));

    // In localStorage für spätere Nutzung speichern
    localStorage.setItem('ppm_planner_selected_shifts', JSON.stringify(shifts));

    // Modal schließen
    document.getElementById('bulk-edit-modal').classList.remove('show');

    // Zum AI Planner Tab wechseln
    document.querySelector('[data-section="planner"]').click();

    // Prompt vorausfüllen
    const summary = shifts.map(s =>
        `${s.shift_date} "${s.title}" ${s.start_time.slice(0,5)}–${s.end_time.slice(0,5)}`
    ).join(', ');
    document.getElementById('ai-prompt').value =
        `Ändere folgende Shifts: ${summary}`;

    // Datumsbereich auf Spanne der Shifts setzen
    if (shifts.length > 0) {
        const dates = shifts.map(s => s.shift_date).sort();
        document.getElementById('ai-date-from').value = dates[0];
        document.getElementById('ai-date-to').value   = dates[dates.length - 1];
    }
});

// ===== ASSIGNMENTS =====

async function loadShiftsDropdown() {
    try {
        const response = await apiRequest('/api/shifts');
        if (!response || !response.ok) {
            console.error('Failed to load shifts dropdown:', response?.status);
            return;
        }

        const data = await response.json();
        const shifts = Array.isArray(data?.data) ? data.data : [];
        const select = document.getElementById('shift-select');

        select.innerHTML = '<option value="">Select Shift...</option>' + shifts.map(shift => `
            <option value="${shift.id}">${shift.title} - ${shift.shift_date} ${shift.start_time}</option>
        `).join('');
    } catch (error) {
        console.error('Failed to load shifts dropdown:', error);
    }
}

document.getElementById('shift-select').addEventListener('change', (e) => {
    currentShiftId = e.target.value;
    if (currentShiftId) {
        loadAssignments();
    } else {
        document.getElementById('assignments-tbody').innerHTML = '';
    }
});

async function loadAssignments() {
    if (!currentShiftId) return;

    try {
        const response = await apiRequest(`/api/assignments?shift_id=${currentShiftId}`);
        if (!response || !response.ok) {
            console.error('Failed to load assignments:', response?.status);
            document.getElementById('assignments-tbody').innerHTML = '<tr><td colspan="5">Failed to load assignments</td></tr>';
            return;
        }

        const data = await response.json();
        const assignments = Array.isArray(data?.data) ? data.data : [];
        const tbody = document.getElementById('assignments-tbody');

        if (assignments.length === 0) {
            tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;">No assignments found</td></tr>';
            return;
        }

        tbody.innerHTML = assignments.map(assign => `
            <tr>
                <td>${assign.employees?.first_name || ''} ${assign.employees?.last_name || ''}</td>
                <td><span class="status-badge status-${assign.status}">${assign.status}</span></td>
                <td>${assign.confirmed_at ? new Date(assign.confirmed_at).toLocaleString() : '-'}</td>
                <td>${assign.notes || '-'}</td>
                <td>
                    <button class="btn btn-warning" onclick="updateAssignmentStatus('${assign.id}', '${assign.status}', '${assign.notes || ''}')">Update Status</button>
                    ${currentUser.role === 'admin' || currentUser.role === 'manager' ?
                        `<button class="btn btn-danger" onclick="deleteAssignment('${assign.id}')">Delete</button>` :
                        ''
                    }
                </td>
            </tr>
        `).join('');
    } catch (error) {
        console.error('Failed to load assignments:', error);
        document.getElementById('assignments-tbody').innerHTML = '<tr><td colspan="5">Error loading assignments</td></tr>';
    }
}

document.getElementById('assign-employee-btn').addEventListener('click', async () => {
    if (!currentShiftId) {
        alert('Please select a shift first');
        return;
    }

    if (currentUser.role !== 'admin' && currentUser.role !== 'manager') {
        alert('Only admin and manager can assign employees');
        return;
    }

    // Load employees for dropdown
    try {
        const response = await apiRequest('/api/employees?is_active=true');
        const data = await response.json();
        const select = document.getElementById('assign-employee-select');

        select.innerHTML = '<option value="">Select Employee...</option>' + data.data.map(emp => `
            <option value="${emp.id}">${emp.first_name} ${emp.last_name} - ${emp.position || 'N/A'}</option>
        `).join('');

        document.getElementById('assign-modal').classList.add('show');
    } catch (error) {
        console.error('Failed to load employees:', error);
        alert('Failed to load employees');
    }
});

document.getElementById('assign-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const formData = new FormData(e.target);
    const payload = {
        shift_id: currentShiftId,
        employee_id: formData.get('employee_id')
    };

    try {
        const response = await apiRequest('/api/assignments', {
            method: 'POST',
            body: JSON.stringify(payload)
        });

        if (response.ok) {
            document.getElementById('assign-modal').classList.remove('show');
            e.target.reset();
            loadAssignments();
        } else {
            const data = await response.json();
            alert(data.error || 'Failed to assign employee');
        }
    } catch (error) {
        console.error('Error assigning employee:', error);
        alert('Failed to assign employee');
    }
});

function updateAssignmentStatus(id, currentStatus, currentNotes) {
    document.getElementById('status-assignment-id').value = id;
    document.querySelector('#status-form select[name="status"]').value = currentStatus;
    document.querySelector('#status-form textarea[name="notes"]').value = currentNotes;
    document.getElementById('status-modal').classList.add('show');
}

document.getElementById('status-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('status-assignment-id').value;
    const formData = new FormData(e.target);
    const payload = Object.fromEntries(formData.entries());

    try {
        if (currentUser.role === 'employee') {
            // Employee: Use RPC
            const { error } = await supabaseClient.rpc('update_own_assignment_status', {
                assignment_id: id,
                new_status: payload.status,
                new_notes: payload.notes || null
            });

            if (error) {
                throw new Error(error.message);
            }

            document.getElementById('status-modal').classList.remove('show');
            e.target.reset();
            loadAssignments();
        } else {
            // Admin/Manager: Use REST API
            const response = await apiRequest(`/api/assignments/${id}`, {
                method: 'PUT',
                body: JSON.stringify(payload)
            });

            if (response.ok) {
                document.getElementById('status-modal').classList.remove('show');
                e.target.reset();
                loadAssignments();
            } else {
                const data = await response.json();
                alert(data.error || 'Failed to update assignment');
            }
        }
    } catch (error) {
        console.error('Error updating assignment:', error);
        alert(error.message || 'Failed to update assignment');
    }
});

async function deleteAssignment(id) {
    if (!confirm('Delete this assignment?')) return;

    try {
        const response = await apiRequest(`/api/assignments/${id}`, {
            method: 'DELETE'
        });

        if (response.ok) {
            loadAssignments();
        } else {
            const data = await response.json();
            alert(data.error || 'Failed to delete assignment');
        }
    } catch (error) {
        console.error('Error deleting assignment:', error);
        alert('Failed to delete assignment');
    }
}

// ===== SCHEDULE: WEEKLY TIME GRID =====

const WK_START     = 6;                              // 06:00
const WK_END       = 24;                             // 24:00
const WK_TOTAL_MIN = (WK_END - WK_START) * 60;      // 1080 minutes
const WK_PX_MIN    = 1.2;                            // px per minute
const WK_TOTAL_H   = WK_TOTAL_MIN * WK_PX_MIN;      // 1296px

let wkAnchorDate = new Date();

// Returns the Monday of the week containing `date`
function wkGetMonday(date) {
    const d = new Date(date);
    const dow = d.getDay(); // 0=Sun
    d.setDate(d.getDate() - (dow === 0 ? 6 : dow - 1));
    d.setHours(0, 0, 0, 0);
    return d;
}

// Date → "YYYY-MM-DD" using local time
function wkToStr(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

// "HH:MM:SS" or "HH:MM" → total minutes
function wkParseMin(timeStr) {
    const p = timeStr.split(':');
    return parseInt(p[0]) * 60 + parseInt(p[1]);
}

// "YYYY-MM-DD" → "Mo, 24.02." style
function wkFmtDay(dateStr) {
    const d = new Date(dateStr + 'T00:00:00');
    return d.toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' });
}

function wkIsToday(dateStr) {
    return dateStr === wkToStr(new Date());
}

// Render the static skeleton: header cells, time labels, day columns with slot lines
function wkRenderSkeleton(dates) {
    const slotSize = parseInt(document.getElementById('wk-slot-size').value);

    // Day header cells
    const header = document.getElementById('wk-header');
    header.innerHTML = '<div class="wk-time-gutter"></div>' +
        dates.map(d =>
            `<div class="wk-day-hdr${wkIsToday(d) ? ' today' : ''}">${wkFmtDay(d)}</div>`
        ).join('');

    // Time labels (one per full hour)
    const labelsEl = document.getElementById('wk-time-labels');
    labelsEl.style.height = WK_TOTAL_H + 'px';
    let lHtml = '';
    for (let min = 0; min <= WK_TOTAL_MIN; min += 60) {
        const h = WK_START + min / 60;
        const top = min * WK_PX_MIN;
        lHtml += `<div class="wk-time-lbl" style="top:${top}px">${String(h).padStart(2, '0')}:00</div>`;
    }
    labelsEl.innerHTML = lHtml;

    // Slot lines (shared HTML, cloned per day)
    let slotHtml = '';
    for (let min = 0; min <= WK_TOTAL_MIN; min += slotSize) {
        const top = min * WK_PX_MIN;
        const cls = min % 60 === 0 ? 'wk-slot hour' : 'wk-slot';
        slotHtml += `<div class="${cls}" style="top:${top}px"></div>`;
    }

    // Day columns
    const daysEl = document.getElementById('wk-days');
    daysEl.innerHTML = dates.map(d =>
        `<div class="wk-day-col" data-date="${d}" style="height:${WK_TOTAL_H}px">${slotHtml}</div>`
    ).join('');
}

async function loadSchedule() {
    const monday = wkGetMonday(wkAnchorDate);
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);

    const from = wkToStr(monday);
    const to   = wkToStr(sunday);

    // Sync date input to current anchor
    document.getElementById('wk-date').value = wkToStr(wkAnchorDate);

    // Build Mon–Sun date strings
    const dates = [];
    for (let i = 0; i < 7; i++) {
        const d = new Date(monday);
        d.setDate(monday.getDate() + i);
        dates.push(wkToStr(d));
    }

    // Render skeleton first (instant feedback)
    wkRenderSkeleton(dates);

    try {
        const svParam = currentDraftId ? `&schedule_version_id=${currentDraftId}` : '';
        const [sRes, aRes] = await Promise.all([
            apiRequest(`/api/shifts?from=${from}&to=${to}${svParam}`),
            apiRequest(`/api/assignments/range?from=${from}&to=${to}${svParam}`)
        ]);

        const sData = await sRes.json();
        const aData = await aRes.json();
        const shifts      = Array.isArray(sData?.data) ? sData.data : [];
        const assignments = Array.isArray(aData?.data) ? aData.data : [];

        // Index assignments by shift_id: { shiftId -> [{first_name, last_name, status}] }
        const byShift = {};
        assignments.forEach(a => {
            if (!byShift[a.shift_id]) byShift[a.shift_id] = [];
            byShift[a.shift_id].push({
                first_name: a.employees?.first_name || '',
                last_name:  a.employees?.last_name  || '',
                status:     a.status
            });
        });

        // Place each shift as an absolute-positioned block in its day column
        shifts.forEach(shift => {
            const col = document.querySelector(`.wk-day-col[data-date="${shift.shift_date}"]`);
            if (!col) return;

            const startMin  = wkParseMin(shift.start_time);
            const endMin    = wkParseMin(shift.end_time);
            const offsetMin = startMin - WK_START * 60;
            const durMin    = endMin - startMin;

            // Skip shifts outside visible range
            if (offsetMin < 0 || offsetMin >= WK_TOTAL_MIN) return;

            const top    = offsetMin * WK_PX_MIN;
            const height = Math.max(durMin * WK_PX_MIN, 22);

            const empList = byShift[shift.id] || [];
            const required = shift.required_employees || 1;

            // Build employee names block (only if enough vertical space)
            let namesHtml = '';
            if (height >= 46 && empList.length > 0) {
                const MAX = 3;
                const visible = empList.slice(0, MAX);
                const more = empList.length - MAX;
                namesHtml =
                    '<div class="wk-sb-names">' +
                    visible.map(e =>
                        `<span class="wk-sb-name wk-sb-st-${e.status}">· ${e.first_name} ${e.last_name.charAt(0)}.</span>`
                    ).join('') +
                    (more > 0 ? `<span class="wk-sb-more">+${more} more</span>` : '') +
                    '</div>';
            } else if (height >= 46) {
                namesHtml = `<div class="wk-sb-assigned">&#128101; ${empList.length}/${required}</div>`;
            }

            const block = document.createElement('div');
            block.className = 'wk-shift-block';
            block.style.top    = top + 'px';
            block.style.height = height + 'px';
            block.innerHTML =
                `<div class="wk-sb-title">${shift.title}</div>` +
                `<div class="wk-sb-time">${shift.start_time.slice(0, 5)}–${shift.end_time.slice(0, 5)} · ${empList.length}/${required}</div>` +
                namesHtml;

            col.appendChild(block);
        });

    } catch (err) {
        console.error('Schedule load error:', err);
    }
}

// Week navigation
document.getElementById('wk-prev').addEventListener('click', () => {
    wkAnchorDate = new Date(wkAnchorDate);
    wkAnchorDate.setDate(wkAnchorDate.getDate() - 7);
    loadSchedule();
});

document.getElementById('wk-today').addEventListener('click', () => {
    wkAnchorDate = new Date();
    loadSchedule();
});

document.getElementById('wk-next').addEventListener('click', () => {
    wkAnchorDate = new Date(wkAnchorDate);
    wkAnchorDate.setDate(wkAnchorDate.getDate() + 7);
    loadSchedule();
});

document.getElementById('wk-date').addEventListener('change', (e) => {
    if (e.target.value) {
        wkAnchorDate = new Date(e.target.value + 'T00:00:00');
        loadSchedule();
    }
});

document.getElementById('wk-slot-size').addEventListener('change', loadSchedule);

// ===== REVENUE MODAL =====

let currentRevenueShiftId = null;

async function openRevenueModal(shiftId, shiftTitle, shiftDate) {
    currentRevenueShiftId = shiftId;
    document.getElementById('revenue-modal-title').textContent =
        `Set Revenue: ${shiftTitle} (${shiftDate})`;
    document.getElementById('revenue-form').reset();

    // Pre-fill if metric already exists
    try {
        const res = await apiRequest(`/api/shift-metrics?shift_id=${shiftId}`);
        if (res && res.ok) {
            const d = await res.json();
            if (d.data && d.data.length > 0) {
                const m = d.data[0];
                document.querySelector('#revenue-form input[name="revenue"]').value = m.revenue ?? '';
                document.querySelector('#revenue-form input[name="guests"]').value  = m.guests  ?? '';
                document.querySelector('#revenue-form textarea[name="notes"]').value = m.notes  ?? '';
            }
        }
    } catch (err) {
        console.error('Failed to load existing metric:', err);
    }

    document.getElementById('revenue-modal').classList.add('show');
}

document.getElementById('revenue-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const formData = new FormData(e.target);

    const revenueVal = formData.get('revenue');
    if (!revenueVal) {
        alert('Revenue is required');
        return;
    }

    const payload = {
        shift_id: currentRevenueShiftId,
        revenue:  parseFloat(revenueVal)
    };
    const guests = formData.get('guests');
    const notes  = formData.get('notes');
    if (guests) payload.guests = parseInt(guests);
    if (notes && notes.trim()) payload.notes = notes.trim();

    try {
        const res = await apiRequest('/api/shift-metrics', {
            method: 'POST',
            body: JSON.stringify(payload)
        });

        if (res && res.ok) {
            document.getElementById('revenue-modal').classList.remove('show');
            e.target.reset();
            loadShifts();
        } else {
            const d = await res.json();
            alert(d.error || 'Failed to save revenue');
        }
    } catch (err) {
        console.error('Error saving revenue:', err);
        alert('Failed to save revenue');
    }
});

// ===== USERS =====

async function loadUsers() {
    try {
        const response = await apiRequest('/api/users');
        if (!response || !response.ok) {
            console.error('Failed to load users:', response?.status);
            document.getElementById('users-tbody').innerHTML = '<tr><td colspan="4">Failed to load users</td></tr>';
            return;
        }

        const data = await response.json();
        const users = Array.isArray(data?.data) ? data.data : [];
        const tbody = document.getElementById('users-tbody');

        if (users.length === 0) {
            tbody.innerHTML = '<tr><td colspan="4" style="text-align:center;">No users found</td></tr>';
            return;
        }

        tbody.innerHTML = users.map(user => `
            <tr>
                <td>${user.email}</td>
                <td>
                    ${user.id === currentUser.id ?
                        `<span class="role-badge">${user.role}</span>` :
                        `<select class="role-select" data-user-id="${user.id}">
                            <option value="admin" ${user.role === 'admin' ? 'selected' : ''}>Admin</option>
                            <option value="manager" ${user.role === 'manager' ? 'selected' : ''}>Manager</option>
                            <option value="employee" ${user.role === 'employee' ? 'selected' : ''}>Employee</option>
                        </select>`
                    }
                </td>
                <td><span class="status-badge status-${user.is_active ? 'active' : 'inactive'}">${user.is_active ? 'Active' : 'Inactive'}</span></td>
                <td>
                    ${user.id === currentUser.id ? '-' :
                        `<button class="btn btn-warning" onclick="updateUserRoleFromSelect('${user.id}')">Update Role</button>`
                    }
                </td>
            </tr>
        `).join('');
    } catch (error) {
        console.error('Failed to load users:', error);
        document.getElementById('users-tbody').innerHTML = '<tr><td colspan="4">Error loading users</td></tr>';
    }
}

async function updateUserRoleFromSelect(userId) {
    const select = document.querySelector(`select[data-user-id="${userId}"]`);
    if (!select) return;

    const role = select.value;

    if (!confirm(`Change user role to ${role}?`)) {
        loadUsers();
        return;
    }

    try {
        const response = await apiRequest(`/api/users/${userId}/role`, {
            method: 'PATCH',
            body: JSON.stringify({ role })
        });

        if (response.ok) {
            loadUsers();
        } else {
            const data = await response.json();
            alert(data.error || 'Failed to update role');
            loadUsers();
        }
    } catch (error) {
        console.error('Error updating role:', error);
        alert('Failed to update role');
        loadUsers();
    }
}

document.getElementById('refresh-users-btn')?.addEventListener('click', () => {
    loadUsers();
});

// ===== MODAL CONTROLS =====

document.querySelectorAll('.close, .cancel-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
        e.preventDefault();
        const modal = btn.closest('.modal');
        modal.classList.remove('show');
        const form = modal.querySelector('form');
        if (form) form.reset();
    });
});

window.addEventListener('click', (e) => {
    if (e.target.classList.contains('modal')) {
        e.target.classList.remove('show');
        const form = e.target.querySelector('form');
        if (form) form.reset();
    }
});

// ===== AI PLANNER =====

let aiCurrentRunId   = null;  // run shown in the result box
let aiCurrentDateFrom = null; // for "Open in Schedule"

function loadAiPlanner() {
    // Set default date range only on first load
    const fromEl = document.getElementById('ai-date-from');
    const toEl   = document.getElementById('ai-date-to');
    if (!fromEl.value) {
        const today = wkToStr(new Date());
        const to14  = new Date();
        to14.setDate(to14.getDate() + 13);
        fromEl.value = today;
        toEl.value   = wkToStr(to14);
    }
    loadAiPresets();
    loadAiHistory();
}

async function loadAiPresets() {
    try {
        const res = await apiRequest('/api/planning-presets');
        if (!res || !res.ok) return; // silently keep "No preset" option
        const data = await res.json();
        const presets = Array.isArray(data?.data) ? data.data : [];
        const select  = document.getElementById('ai-preset-select');
        // keep the default option, add loaded presets
        const extras = presets.map(p =>
            `<option value="${p.id}"${p.is_default ? ' selected' : ''}>${p.name}</option>`
        ).join('');
        select.innerHTML = '<option value="">No preset (default rules)</option>' + extras;
    } catch (_) { /* no presets yet — keep dropdown empty */ }
}

async function loadAiHistory() {
    const listEl = document.getElementById('ai-run-list');
    listEl.innerHTML = '<p class="ai-loading">Loading...</p>';

    try {
        const res  = await apiRequest('/api/planning-runs');
        const data = await res.json();
        const runs = Array.isArray(data?.data) ? data.data : [];

        if (runs.length === 0) {
            listEl.innerHTML = '<p class="ai-empty-history">No plans yet.</p>';
            return;
        }

        listEl.innerHTML = runs.map(run => {
            const date    = new Date(run.created_at).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' });
            const snippet = run.prompt.length > 55 ? run.prompt.slice(0, 55) + '…' : run.prompt;
            const active  = run.id === aiCurrentRunId ? ' active' : '';
            return `
                <div class="ai-run-item${active}" onclick="selectAiRun('${run.id}')">
                    <div class="ai-run-item-top">
                        <span class="ai-run-status ai-run-status-${run.status}">${run.status}</span>
                        <span class="ai-run-date">${date}</span>
                    </div>
                    <div class="ai-run-range">${run.date_from} – ${run.date_to}</div>
                    <div class="ai-run-prompt">${snippet}</div>
                </div>`;
        }).join('');
    } catch (err) {
        console.error('loadAiHistory error:', err);
        listEl.innerHTML = '<p class="ai-empty-history">Failed to load history.</p>';
    }
}

async function selectAiRun(id) {
    aiCurrentRunId = id;
    // Re-render history to mark active item
    loadAiHistory();

    try {
        const res  = await apiRequest(`/api/planning-runs/${id}`);
        const data = await res.json();
        renderAiResult(data.data);
    } catch (err) {
        console.error('selectAiRun error:', err);
    }
}

function renderAiResult(run) {
    if (!run) return;
    aiCurrentRunId    = run.id;
    aiCurrentDateFrom = run.date_from;

    const box       = document.getElementById('ai-result-box');
    const statusEl  = document.getElementById('ai-result-status');
    const countsEl  = document.getElementById('ai-result-counts');
    const explEl    = document.getElementById('ai-result-explanation');
    const errEl     = document.getElementById('ai-result-error');

    box.style.display = '';

    statusEl.textContent  = run.status.toUpperCase();
    statusEl.className    = `ai-status-badge ai-status-${run.status}`;

    if (run.result_json) {
        const r = run.result_json;
        countsEl.textContent = `${r.shifts_created ?? 0} shift(s)  ·  ${r.assignments_created ?? 0} assignment(s) created`;
    } else {
        countsEl.textContent = '';
    }

    if (run.explanation) {
        explEl.textContent    = run.explanation;
        explEl.style.display  = '';
    } else {
        explEl.style.display  = 'none';
    }

    if (run.error) {
        errEl.textContent   = `Error: ${run.error}`;
        errEl.style.display = '';
    } else {
        errEl.style.display = 'none';
    }
}

document.getElementById('ai-generate-btn').addEventListener('click', async () => {
    const prompt   = document.getElementById('ai-prompt').value.trim();
    const dateFrom = document.getElementById('ai-date-from').value;
    const dateTo   = document.getElementById('ai-date-to').value;
    const presetId = document.getElementById('ai-preset-select').value;
    const btn      = document.getElementById('ai-generate-btn');

    if (!prompt)   { alert('Please enter a prompt');       return; }
    if (!dateFrom) { alert('Please select a start date');  return; }
    if (!dateTo)   { alert('Please select an end date');   return; }
    if (dateFrom > dateTo) { alert('From must be before To'); return; }

    btn.disabled    = true;
    btn.textContent = 'Generating…';

    try {
        // Step 1: Create queued run
        const createPayload = { prompt, date_from: dateFrom, date_to: dateTo };
        if (presetId) createPayload.preset_id = presetId;

        const createRes = await apiRequest('/api/planning-runs', {
            method: 'POST',
            body:   JSON.stringify(createPayload),
        });
        if (!createRes.ok) {
            const d = await createRes.json();
            alert(d.error || 'Failed to create planning run');
            return;
        }
        const createData = await createRes.json();
        const runId      = createData.data.id;
        aiCurrentRunId   = runId;

        // Step 2: Execute run
        const execRes = await apiRequest(`/api/planning-runs/${runId}/execute`, { method: 'POST' });
        const execData = await execRes.json();

        if (!execRes.ok) {
            alert(execData.error || 'Failed to execute planning run');
            renderAiResult(execData.data || createData.data);
            return;
        }

        renderAiResult(execData.data);
        loadAiHistory();

    } catch (err) {
        console.error('AI generate error:', err);
        alert('Failed to generate plan: ' + err.message);
    } finally {
        btn.disabled    = false;
        btn.textContent = 'Generate Plan';
    }
});

document.getElementById('ai-history-refresh').addEventListener('click', loadAiHistory);

document.getElementById('ai-open-schedule-btn').addEventListener('click', () => {
    if (!aiCurrentDateFrom) return;
    // Switch to schedule tab and jump to the run's start date
    const scheduleBtn = document.querySelector('[data-section="schedule"]');
    if (scheduleBtn) scheduleBtn.click();
    wkAnchorDate = new Date(aiCurrentDateFrom + 'T00:00:00');
    loadSchedule();
});

// ===== DASHBOARD =====

const DASH_BUCKETS = [
    { label: '06:00', min: 0,  max: 10 },
    { label: '10:00', min: 10, max: 14 },
    { label: '14:00', min: 14, max: 18 },
    { label: '18:00', min: 18, max: 22 },
    { label: '22:00', min: 22, max: 24 },
];

function getDashWeekRange(date) {
    const monday = wkGetMonday(date);
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);
    return { from: wkToStr(monday), to: wkToStr(sunday) };
}

function getDashBucket(timeStr) {
    const h = parseInt(timeStr.split(':')[0]);
    for (const b of DASH_BUCKETS) {
        if (h >= b.min && h < b.max) return b.label;
    }
    return '06:00';
}

async function loadDashboardOverview() {
    const { from, to } = getDashWeekRange(dashDate);
    document.getElementById('dash-date-picker').value = wkToStr(dashDate);
    document.getElementById('dash-mini-schedule').innerHTML = '<p class="dash-loading">Lädt...</p>';

    // Alle Requests parallel
    const [empRes, shiftRes, assignRes, runRes] = await Promise.allSettled([
        apiRequest('/api/employees'),
        apiRequest(`/api/shifts?from=${from}&to=${to}`),
        apiRequest(`/api/assignments/range?from=${from}&to=${to}`),
        apiRequest('/api/planning-runs'),
    ]);

    // — Employees card —
    try {
        const empData = await empRes.value.json();
        const all     = Array.isArray(empData?.data) ? empData.data : [];
        const active  = all.filter(e => e.is_active);
        const revs    = active.map(e => Number(e.avg_shift_revenue) || 0);
        const avg     = revs.length ? (revs.reduce((s, v) => s + v, 0) / revs.length).toFixed(2) : null;
        const top     = active.sort((a, b) =>
            (Number(b.avg_shift_revenue) || 0) - (Number(a.avg_shift_revenue) || 0))[0];

        document.getElementById('dash-emp-count').textContent   = active.length;
        document.getElementById('dash-emp-avg-rev').textContent = avg ? `€${avg}` : '–';
        document.getElementById('dash-emp-top').textContent     =
            top ? `${top.first_name} ${top.last_name}` : '–';
    } catch (_) { /* graceful */ }

    // — Shifts + Assignments cards + grid —
    let shifts      = [];
    let assignments = [];
    try {
        const sData = await shiftRes.value.json();
        const aData = await assignRes.value.json();
        shifts      = Array.isArray(sData?.data) ? sData.data : [];
        assignments = Array.isArray(aData?.data) ? aData.data : [];

        const totalSlots  = shifts.reduce((s, sh) => s + (sh.required_employees || 1), 0);
        const activeA     = assignments.filter(a => a.status !== 'declined');
        const filledSlots = activeA.length;
        const openSlots   = Math.max(0, totalSlots - filledSlots);

        document.getElementById('dash-shifts-count').textContent  = shifts.length;
        document.getElementById('dash-slots-filled').textContent  = filledSlots;
        document.getElementById('dash-slots-open').textContent    = openSlots;

        const confirmed = assignments.filter(a => a.status === 'confirmed').length;
        const assigned  = assignments.filter(a => a.status === 'assigned').length;
        const declined  = assignments.filter(a => a.status === 'declined').length;

        document.getElementById('dash-assign-confirmed').textContent = confirmed;
        document.getElementById('dash-assign-assigned').textContent  = assigned;
        document.getElementById('dash-assign-declined').textContent  = declined;
    } catch (_) {
        ['dash-shifts-count','dash-slots-filled','dash-slots-open',
         'dash-assign-confirmed','dash-assign-assigned','dash-assign-declined']
            .forEach(id => { document.getElementById(id).textContent = '–'; });
    }

    // — AI Planner card —
    try {
        const runData = await runRes.value.json();
        const runs    = Array.isArray(runData?.data) ? runData.data : [];
        const last    = runs[0];
        if (last) {
            const statusEl = document.getElementById('dash-ai-status');
            statusEl.textContent = last.status;
            statusEl.className   = `ai-run-status ai-run-status-${last.status}`;
            document.getElementById('dash-ai-range').textContent =
                last.date_from && last.date_to ? `${last.date_from} – ${last.date_to}` : '–';
        }
    } catch (_) { /* no runs yet */ }

    // — Mini schedule grid —
    buildDashMiniGrid(shifts, assignments, from);
}

function buildDashMiniGrid(shifts, assignments, fromDate) {
    const container = document.getElementById('dash-mini-schedule');

    // Mon–Sun dates
    const monday = wkGetMonday(new Date(fromDate + 'T00:00:00'));
    const dates  = [];
    for (let i = 0; i < 7; i++) {
        const d = new Date(monday);
        d.setDate(monday.getDate() + i);
        dates.push(wkToStr(d));
    }

    // Index assignments by shift_id
    const assignByShift = {};
    assignments.forEach(a => {
        if (!assignByShift[a.shift_id]) assignByShift[a.shift_id] = [];
        assignByShift[a.shift_id].push(a);
    });

    // Build grid[bucketLabel][date] = [shifts]
    const grid = {};
    DASH_BUCKETS.forEach(b => {
        grid[b.label] = {};
        dates.forEach(d => { grid[b.label][d] = []; });
    });
    shifts.forEach(s => {
        const b = getDashBucket(s.start_time);
        if (grid[b]?.[s.shift_date] !== undefined) grid[b][s.shift_date].push(s);
    });

    const monDate = wkToStr(monday);
    let html = '<table class="dash-grid-table"><thead><tr><th class="dash-grid-time"></th>';
    dates.forEach(d => {
        const today = d === wkToStr(new Date()) ? ' today' : '';
        const lbl   = new Date(d + 'T00:00:00')
            .toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' });
        html += `<th class="dash-grid-day${today}">${lbl}</th>`;
    });
    html += '</tr></thead><tbody>';

    DASH_BUCKETS.forEach(bucket => {
        // Zeile nur rendern wenn mindestens ein Shift drin
        if (!dates.some(d => grid[bucket.label][d].length > 0)) return;

        html += `<tr><td class="dash-grid-time">${bucket.label}</td>`;
        dates.forEach(d => {
            html += '<td class="dash-grid-cell">';
            grid[bucket.label][d].forEach(shift => {
                const aList    = assignByShift[shift.id] || [];
                const active   = aList.filter(a => a.status !== 'declined');
                const required = shift.required_employees || 1;
                const filled   = active.length;
                const cls      = filled >= required ? 'dash-shift-full'
                               : filled > 0        ? 'dash-shift-partial'
                               :                     'dash-shift-empty';
                const names    = active.slice(0, 2)
                    .map(a => a.employees
                        ? `${a.employees.first_name.charAt(0)}. ${a.employees.last_name}` : '')
                    .filter(Boolean).join(', ');
                const countStr = names
                    ? names + (filled > 2 ? ` +${filled - 2}` : '')
                    : `${filled}/${required}`;

                html +=
                    `<div class="dash-shift-card ${cls}" onclick="switchToScheduleWeek('${monDate}')">` +
                    `<div class="dash-sc-title">${shift.title}</div>` +
                    `<div class="dash-sc-time">${shift.start_time.slice(0,5)}–${shift.end_time.slice(0,5)}</div>` +
                    `<div class="dash-sc-names">${countStr}</div>` +
                    `</div>`;
            });
            html += '</td>';
        });
        html += '</tr>';
    });

    html += '</tbody></table>';

    if (!shifts.length) {
        container.innerHTML = '<p class="dash-loading">Keine Shifts diese Woche.</p>';
    } else {
        container.innerHTML = html;
    }
}

function switchToScheduleWeek(mondayStr) {
    wkAnchorDate = new Date(mondayStr + 'T00:00:00');
    document.querySelector('[data-section="schedule"]').click();
}

document.getElementById('dash-date-picker').addEventListener('change', (e) => {
    if (e.target.value) {
        dashDate = new Date(e.target.value + 'T00:00:00');
        loadDashboardOverview();
    }
});

document.getElementById('dash-this-week-btn').addEventListener('click', () => {
    dashDate = new Date();
    loadDashboardOverview();
});

document.getElementById('dash-open-ai-btn').addEventListener('click', () => {
    document.querySelector('[data-section="planner"]').click();
});

// ===== SCHEDULE VERSIONING =====

/**
 * Lädt alle Schedule-Versionen in das Dropdown der Version-Bar.
 * Stellt die aktuelle Auswahl wieder her, falls noch vorhanden.
 */
async function loadDraftsDropdown() {
    try {
        const res = await apiRequest('/api/schedules');
        const { data } = await res.json();
        loadedVersions = data || [];

        const sel = document.getElementById('sv-select');
        const prevVal = sel.value;

        sel.innerHTML = '<option value="">Alle Shifts anzeigen</option>';
        loadedVersions.forEach(v => {
            const opt = document.createElement('option');
            opt.value = v.id;
            const label = v.name || `${v.date_from} – ${v.date_to}`;
            opt.textContent = `${label}  [${v.status}]`;
            sel.appendChild(opt);
        });

        // Vorherige Auswahl wiederherstellen
        if (prevVal && loadedVersions.find(v => v.id === prevVal)) {
            sel.value = prevVal;
        }

        updateSvBar();
    } catch (err) {
        console.error('loadDraftsDropdown:', err);
    }
}

/**
 * Aktualisiert currentDraftId und die Buttons/Badge der Version-Bar
 * basierend auf der aktuellen Dropdown-Auswahl.
 */
function updateSvBar() {
    const sel   = document.getElementById('sv-select');
    const badge = document.getElementById('sv-status-badge');
    const pubBtn = document.getElementById('sv-publish-btn');
    const arcBtn = document.getElementById('sv-archive-btn');

    currentDraftId = sel.value || null;

    if (!currentDraftId) {
        badge.style.display  = 'none';
        pubBtn.style.display = 'none';
        arcBtn.style.display = 'none';
        return;
    }

    const version = loadedVersions.find(v => v.id === currentDraftId);
    if (!version) return;

    badge.textContent = version.status;
    badge.className   = `sv-badge sv-badge-${version.status}`;
    badge.style.display = 'inline-block';

    pubBtn.style.display = version.status === 'draft'     ? 'inline-block' : 'none';
    arcBtn.style.display = version.status === 'published' ? 'inline-block' : 'none';
}

// Dropdown-Auswahl geändert → Bar + Schedule neu laden
document.getElementById('sv-select').addEventListener('change', () => {
    updateSvBar();
    loadSchedule();
});

// Neuer-Entwurf-Button → Modal öffnen, Datumsfelder vorbelegen
document.getElementById('sv-new-draft-btn').addEventListener('click', () => {
    const monday = wkGetMonday(wkAnchorDate);
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);
    document.querySelector('#draft-form [name="date_from"]').value = wkToStr(monday);
    document.querySelector('#draft-form [name="date_to"]').value   = wkToStr(sunday);
    document.querySelector('#draft-form [name="name"]').value      = '';
    document.getElementById('draft-modal').classList.add('show');
});

// Entwurf-Formular absenden
document.getElementById('draft-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const payload = {
        name:      fd.get('name') || null,
        date_from: fd.get('date_from'),
        date_to:   fd.get('date_to'),
    };

    try {
        const res = await apiRequest('/api/schedules/draft', {
            method: 'POST',
            body: JSON.stringify(payload)
        });
        const data = await res.json();

        if (!res.ok) {
            alert(data.error || 'Fehler beim Erstellen des Entwurfs');
            return;
        }

        document.getElementById('draft-modal').classList.remove('show');
        e.target.reset();

        // Dropdown neu laden und neuen Entwurf direkt auswählen
        await loadDraftsDropdown();
        document.getElementById('sv-select').value = data.data.id;
        updateSvBar();
        loadSchedule();
    } catch (err) {
        console.error('Create draft error:', err);
        alert('Fehler beim Erstellen des Entwurfs');
    }
});

// Veröffentlichen-Button
document.getElementById('sv-publish-btn').addEventListener('click', async () => {
    if (!currentDraftId) return;
    if (!confirm('Dienstplan wirklich veröffentlichen?')) return;

    try {
        const res = await apiRequest(`/api/schedules/${currentDraftId}/publish`, { method: 'POST' });
        const data = await res.json();

        if (!res.ok) {
            alert(data.error || 'Fehler beim Veröffentlichen');
            return;
        }

        await loadDraftsDropdown();
        document.getElementById('sv-select').value = currentDraftId;
        updateSvBar();
    } catch (err) {
        console.error('Publish error:', err);
        alert('Fehler beim Veröffentlichen');
    }
});

// Archivieren-Button
document.getElementById('sv-archive-btn').addEventListener('click', async () => {
    if (!currentDraftId) return;
    if (!confirm('Dienstplan wirklich archivieren?')) return;

    try {
        const res = await apiRequest(`/api/schedules/${currentDraftId}/archive`, { method: 'POST' });
        const data = await res.json();

        if (!res.ok) {
            alert(data.error || 'Fehler beim Archivieren');
            return;
        }

        await loadDraftsDropdown();
        document.getElementById('sv-select').value = currentDraftId;
        updateSvBar();
    } catch (err) {
        console.error('Archive error:', err);
        alert('Fehler beim Archivieren');
    }
});

// ===== INIT =====

loadUser().then(() => {
    loadDashboardOverview();
});
