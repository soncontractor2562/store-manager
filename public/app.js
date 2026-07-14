/**
 * app.js — Frontend Logic (v2)
 * Features:
 *  1. Location management (add / archive)
 *  2. History shows post-move balance
 *  3. Collapsible inventory groups (localStorage)
 *  4. Total qty excludes negatives
 *  5. Undo last history entry
 *  6. ร้านค้า/เช่า: no item count, 🏪 icon
 */

// ====== STATE ======
const state = {
  locations: [],       // active locations (from server, archived excluded)
  allLocations: [],    // all locations including archived
  items: [],
  history: [],
  historyTotal: 0,
  historyPage: 1,
  currentPage: 'move',
  locFilter: 'all',
  invLocFilter: 'all',
  searchTerm: '',
  sourceLocation: null,
  destLocation: null,
  draggedCard: null,
  adjustItem: null,
  adjustLocation: null,
  adjustCurrentQty: 0,
  reopenMoveModal: false,
  groupCollapsed: {},   // { categoryName: true/false }
};

// ====== INIT ======
document.addEventListener('DOMContentLoaded', () => {
  // Load collapsed group states from localStorage
  try {
    const saved = localStorage.getItem('inv_group_state');
    if (saved) state.groupCollapsed = JSON.parse(saved);
  } catch (_) {}
  refreshAll();
});

async function refreshAll() {
  const btn = document.getElementById('refreshBtn');
  if (btn) { btn.textContent = '⏳'; btn.disabled = true; }
  try {
    await Promise.all([loadInventory(), loadHistory()]);
    const el = document.getElementById('lastUpdate');
    if (el) el.textContent = 'อัปเดต ' + formatTime(new Date());
  } catch (e) {
    showToast('โหลดข้อมูลล้มเหลว: ' + e.message, 'error');
  } finally {
    if (btn) { btn.textContent = '🔄 รีเฟรช'; btn.disabled = false; }
  }
}

// ====== API ======
async function apiGet(path) {
  const res = await fetch(path);
  const data = await res.json();
  if (!data.success) throw new Error(data.error || 'เกิดข้อผิดพลาด');
  return data;
}
async function apiPost(path, body) {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!data.success) throw new Error(data.error || 'เกิดข้อผิดพลาด');
  return data;
}

// ====== LOAD DATA ======
async function loadInventory() {
  const data = await apiGet('/api/inventory');
  state.locations = data.locations || [];
  state.allLocations = data.locations || [];
  state.items = data.items || [];
  renderLocationCards();
  renderInventoryList();
  renderInventoryLocationFilter();
}

async function loadHistory(reset = true) {
  if (reset) { state.historyPage = 1; state.history = []; }
  const data = await apiGet(`/api/history?page=${state.historyPage}&limit=50`);
  state.historyTotal = data.total || 0;
  state.history = reset ? (data.history || []) : [...state.history, ...(data.history || [])];
  renderHistoryList();
}

async function loadMoreHistory() {
  state.historyPage++;
  await loadHistory(false);
}

// ====== NAVIGATION ======
function switchPage(page) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
  document.getElementById(`page-${page}`).classList.add('active');
  document.getElementById(`nav-${page}`).classList.add('active');
  state.currentPage = page;
  if (page === 'history') loadHistory();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ====== LOCATION ICONS & TYPES ======
function getLocIcon(loc) {
  if (!loc) return '📦';
  const name = typeof loc === 'string' ? loc : loc.name;
  const type = typeof loc === 'object' ? loc.type : null;
  if (name.includes('ร้านค้า') || name.includes('เช่า')) return '🏪';
  if (name.includes('ร้านซ่อม') || name.includes('ซ่อม')) return '🔧';
  if (type === 'สโตร์') return '🏭';
  if (type === 'ไซต์งาน') return '🏗️';
  return '📦';
}
function getLocBadgeClass(type) {
  if (type === 'สโตร์') return 'badge-store';
  if (type === 'ไซต์งาน') return 'badge-site';
  return 'badge-other';
}
function getLocTypeLabel(type) {
  if (type === 'สโตร์') return 'สโตร์';
  if (type === 'ไซต์งาน') return 'ไซต์งาน';
  return 'อื่นๆ';
}

// ====== RENDER LOCATION CARDS ======
function renderLocationCards() {
  const grid = document.getElementById('locGridContent');
  const filtered = getFilteredLocations();
  if (filtered.length === 0) {
    grid.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:40px;color:#64748b;">ไม่พบสถานที่</div>`;
    return;
  }
  grid.innerHTML = filtered.map(loc => {
    const isSource = state.sourceLocation === loc.name;
    const isDest = state.destLocation === loc.name;
    // Only show item count for non-hideCount locations
    const activeItemCount = loc.hideCount ? null :
      state.items.filter(it => (it.quantities[loc.name] || 0) > 0).length;

    return `
      <div class="loc-card ${isSource ? 'selected-source' : ''} ${isDest ? 'selected-dest' : ''}"
        id="loc-card-${encId(loc.name)}"
        data-location="${loc.name}"
        draggable="true"
        ondragstart="onDragStart(event,'${esc(loc.name)}')"
        ondragend="onDragEnd(event)"
        ondragover="onDragOver(event)"
        ondragleave="onDragLeave(event)"
        ondrop="onDrop(event,'${esc(loc.name)}')"
        onclick="onCardClick('${esc(loc.name)}')"
      >
        <div style="padding:14px 12px;">
          <div style="display:flex;align-items:flex-start;justify-content:space-between;margin-bottom:10px;">
            <span style="font-size:24px;">${getLocIcon(loc)}</span>
            <span class="${getLocBadgeClass(loc.type)}" style="font-size:10px;font-weight:700;color:white;padding:3px 8px;border-radius:99px;">${getLocTypeLabel(loc.type)}</span>
          </div>
          <div style="font-size:13px;font-weight:700;color:#e2e8f0;line-height:1.3;margin-bottom:6px;">${loc.name}</div>
          ${activeItemCount !== null
            ? `<div style="font-size:11px;color:#64748b;">${activeItemCount} รายการ</div>`
            : `<div style="font-size:11px;color:#64748b;">ภายนอกบริษัท</div>`}
        </div>
      </div>`;
  }).join('');
}

function getFilteredLocations() {
  return state.locations.filter(loc => {
    if (state.locFilter === 'all') return true;
    if (state.locFilter === 'store') return loc.type === 'สโตร์';
    if (state.locFilter === 'site') return loc.type === 'ไซต์งาน';
    if (state.locFilter === 'other') return loc.type !== 'สโตร์' && loc.type !== 'ไซต์งาน';
    return true;
  });
}

function filterLocations(f) {
  state.locFilter = f;
  document.querySelectorAll('[id^="locFilter-"]').forEach(b => b.classList.remove('active'));
  const btn = document.getElementById(`locFilter-${f}`);
  if (btn) btn.classList.add('active');
  renderLocationCards();
}

// ====== DRAG & DROP ======
function onDragStart(e, name) {
  state.draggedCard = name;
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', name);
  setTimeout(() => {
    const c = document.getElementById(`loc-card-${encId(name)}`);
    if (c) c.classList.add('dragging');
  }, 10);
}
function onDragEnd() {
  document.querySelectorAll('.loc-card').forEach(c => c.classList.remove('dragging', 'drag-over'));
}
function onDragOver(e) {
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  const card = e.currentTarget;
  if (card.dataset.location !== state.draggedCard) card.classList.add('drag-over');
}
function onDragLeave(e) { e.currentTarget.classList.remove('drag-over'); }
function onDrop(e, dest) {
  e.preventDefault();
  e.currentTarget.classList.remove('drag-over');
  const src = state.draggedCard || e.dataTransfer.getData('text/plain');
  state.draggedCard = null;
  if (!src || src === dest) return;
  state.sourceLocation = src;
  state.destLocation = dest;
  openMoveModal();
}

// ====== TAP FLOW ======
function onCardClick(name) {
  if (!state.sourceLocation) {
    state.sourceLocation = name;
    state.destLocation = null;
    updateMoveStepBar();
    renderLocationCards();
    showToast(`เลือกต้นทาง: ${name} ✅  แตะสถานที่ปลายทาง`, 'info');
  } else if (state.sourceLocation === name) {
    cancelMove();
  } else {
    state.destLocation = name;
    renderLocationCards();
    openMoveModal();
  }
}
function cancelMove() {
  state.sourceLocation = null;
  state.destLocation = null;
  updateMoveStepBar();
  renderLocationCards();
}
function updateMoveStepBar() {
  const bar = document.getElementById('moveStepBar');
  const srcEl = document.getElementById('stepSourceName');
  const dstEl = document.getElementById('stepDestName');
  if (state.sourceLocation) {
    bar.style.display = 'block';
    if (srcEl) srcEl.textContent = state.sourceLocation;
    if (dstEl) dstEl.textContent = state.destLocation || 'แตะเลือก...';
  } else {
    bar.style.display = 'none';
  }
}

// ====== MOVE MODAL ======
function openMoveModal() {
  const select = document.getElementById('moveItemSelect');
  document.getElementById('modalRouteInfo').textContent = `${state.sourceLocation} → ${state.destLocation}`;
  updateMoveStepBar();
  const srcItems = state.items.filter(it => (it.quantities[state.sourceLocation] || 0) > 0);
  select.innerHTML = '<option value="">-- เลือกรายการ --</option>' +
    srcItems.map(it => `<option value="${esc(it.name)}" data-qty="${it.quantities[state.sourceLocation] || 0}" data-unit="${esc(it.unit)}">${it.name} (${it.quantities[state.sourceLocation] || 0} ${it.unit})</option>`).join('');
  document.getElementById('moveQuantity').value = '';
  document.getElementById('moveCarrier').value = '';
  document.getElementById('moveRemark').value = '';
  document.getElementById('moveItemStock').style.display = 'none';
  const btn = document.getElementById('confirmMoveBtn');
  if (btn) { btn.disabled = false; btn.textContent = '✅ ยืนยัน'; }
  document.getElementById('moveModal').style.display = 'flex';
}
function onMoveItemChange() {
  const sel = document.getElementById('moveItemSelect');
  const stockDiv = document.getElementById('moveItemStock');
  if (sel.value) {
    const opt = sel.selectedOptions[0];
    stockDiv.style.display = 'block';
    stockDiv.textContent = `📍 ที่ ${state.sourceLocation}: มี ${opt.dataset.qty} ${opt.dataset.unit}`;
    document.getElementById('moveQuantity').max = opt.dataset.qty;
    document.getElementById('moveQuantity').focus();
  } else {
    stockDiv.style.display = 'none';
  }
}
function closeMoveModal(e) {
  if (e && e.target !== document.getElementById('moveModal')) return;
  closeMoveModalDirect();
}
function closeMoveModalDirect() {
  document.getElementById('moveModal').style.display = 'none';
  cancelMove();
}
async function confirmMove() {
  const itemName = document.getElementById('moveItemSelect').value;
  const qty = document.getElementById('moveQuantity').value;
  const carrier = document.getElementById('moveCarrier').value;
  const remark = document.getElementById('moveRemark').value;
  const btn = document.getElementById('confirmMoveBtn');
  if (!itemName) { showToast('กรุณาเลือกสิ่งของ', 'error'); return; }
  if (!qty || Number(qty) <= 0) { showToast('กรุณาระบุจำนวน', 'error'); return; }
  btn.disabled = true; btn.textContent = '⏳ กำลังบันทึก...';
  try {
    const res = await apiPost('/api/inventory/move', {
      itemName, quantity: Number(qty),
      fromLocation: state.sourceLocation, toLocation: state.destLocation,
      carrier, receiver: '', reporter: carrier, remark,
    });
    showToast(res.message, 'success');
    document.getElementById('moveModal').style.display = 'none';
    cancelMove();
    await loadInventory();
    await loadHistory();
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    btn.disabled = false; btn.textContent = '✅ ยืนยัน';
  }
}

// ====== ADD ITEM MODAL ======
function showAddItemModal(fromMove = false) {
  state.reopenMoveModal = fromMove;
  const cats = [...new Set(state.items.map(it => it.category).filter(Boolean))];
  document.getElementById('categoryList').innerHTML = cats.map(c => `<option value="${esc(c)}"></option>`).join('');
  ['newItemName', 'newItemCategory', 'newItemUnit', 'newItemNote'].forEach(id => {
    document.getElementById(id).value = '';
  });
  if (fromMove) document.getElementById('moveModal').style.display = 'none';
  document.getElementById('addItemModal').style.display = 'flex';
  setTimeout(() => document.getElementById('newItemName').focus(), 100);
}
function closeAddItemModal(e) {
  if (e && e.target !== document.getElementById('addItemModal')) return;
  document.getElementById('addItemModal').style.display = 'none';
  if (state.reopenMoveModal) { state.reopenMoveModal = false; setTimeout(openMoveModal, 100); }
}
async function confirmAddItem() {
  const name = document.getElementById('newItemName').value.trim();
  const category = document.getElementById('newItemCategory').value.trim();
  const unit = document.getElementById('newItemUnit').value.trim();
  const note = document.getElementById('newItemNote').value.trim();
  if (!name) { showToast('กรุณาระบุชื่อสิ่งของ', 'error'); return; }
  try {
    const res = await apiPost('/api/inventory/add-item', { name, category, unit, note });
    showToast(res.message, 'success');
    document.getElementById('addItemModal').style.display = 'none';
    await loadInventory();
    if (state.reopenMoveModal) { state.reopenMoveModal = false; setTimeout(openMoveModal, 200); }
  } catch (err) { showToast(err.message, 'error'); }
}

// ====== INVENTORY PAGE ======
function renderInventoryLocationFilter() {
  const c = document.getElementById('invLocFilter');
  c.innerHTML = `<button class="filter-pill active" id="invLoc-all" onclick="filterInventoryByLocation('all')">ทั้งหมด</button>` +
    state.locations.map(l => `<button class="filter-pill" id="invLoc-${encId(l.name)}" onclick="filterInventoryByLocation('${esc(l.name)}')">${l.name}</button>`).join('');
}
function filterInventoryByLocation(name) {
  state.invLocFilter = name;
  document.querySelectorAll('[id^="invLoc-"]').forEach(b => b.classList.remove('active'));
  const btn = document.getElementById(`invLoc-${name === 'all' ? 'all' : encId(name)}`);
  if (btn) btn.classList.add('active');
  renderInventoryList();
}
function filterInventory() {
  state.searchTerm = document.getElementById('searchInput').value.toLowerCase().trim();
  renderInventoryList();
}

function renderInventoryList() {
  const container = document.getElementById('inventoryList');
  let items = state.items;
  if (state.searchTerm) {
    items = items.filter(it =>
      it.name.toLowerCase().includes(state.searchTerm) ||
      it.category.toLowerCase().includes(state.searchTerm)
    );
  }
  if (state.invLocFilter !== 'all') {
    items = items.filter(it => (it.quantities[state.invLocFilter] || 0) > 0);
  }
  if (items.length === 0) {
    container.innerHTML = `<div class="glass-card" style="text-align:center;padding:40px;color:#64748b;">ไม่พบรายการ</div>`;
    return;
  }
  // Group by category
  const grouped = {};
  items.forEach(it => {
    const cat = it.category || 'ไม่มีหมวดหมู่';
    if (!grouped[cat]) grouped[cat] = [];
    grouped[cat].push(it);
  });

  container.innerHTML = Object.entries(grouped).map(([cat, catItems]) => {
    const collapsed = state.groupCollapsed[cat] === true;
    return `
      <div style="margin-bottom:16px;">
        <div class="group-header" onclick="toggleGroup('${esc(cat)}')">
          <div class="group-title">${cat} <span style="color:#475569;font-weight:400;">(${catItems.length})</span></div>
          <span class="group-chevron ${collapsed ? 'collapsed' : ''}">▼</span>
        </div>
        <div class="group-items glass-card" id="group-${encId(cat)}" style="overflow:hidden;${collapsed ? 'display:none;' : ''}">
          ${catItems.map(it => renderInventoryRow(it)).join('')}
        </div>
      </div>`;
  }).join('');
}

function toggleGroup(cat) {
  const el = document.getElementById(`group-${encId(cat)}`);
  const chevron = el ? el.previousElementSibling.querySelector('.group-chevron') : null;
  if (!el) return;
  const isCollapsed = el.style.display === 'none';
  el.style.display = isCollapsed ? '' : 'none';
  if (chevron) chevron.classList.toggle('collapsed', !isCollapsed);
  state.groupCollapsed[cat] = !isCollapsed;
  try { localStorage.setItem('inv_group_state', JSON.stringify(state.groupCollapsed)); } catch (_) {}
}

function renderInventoryRow(item) {
  // Item 4: total excludes negatives
  const total = Object.values(item.quantities).reduce((sum, q) => sum + Math.max(0, q || 0), 0);
  const locQty = state.invLocFilter !== 'all'
    ? (item.quantities[state.invLocFilter] || 0)
    : total;
  const qtyClass = locQty > 0 ? 'qty-positive' : (locQty < 0 ? 'qty-negative' : 'qty-zero');
  const locCount = Object.values(item.quantities).filter(q => q > 0).length;

  return `
    <div class="inv-row" onclick="showItemDetail('${esc(item.name)}')">
      <div style="flex:1;min-width:0;">
        <div style="font-size:14px;font-weight:600;color:#e2e8f0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${item.name}</div>
        <div style="font-size:11px;color:#64748b;margin-top:2px;">${state.invLocFilter !== 'all' ? state.invLocFilter : `${locCount} สถานที่`}</div>
      </div>
      <div style="display:flex;align-items:center;gap:10px;flex-shrink:0;">
        <div>
          <span class="qty-badge ${qtyClass}">${locQty}</span>
          <div style="font-size:10px;color:#64748b;text-align:center;margin-top:2px;">${item.unit}</div>
        </div>
        <button
          onclick="event.stopPropagation();showAdjustModal('${esc(item.name)}','${esc(state.invLocFilter !== 'all' ? state.invLocFilter : '')}')"
          style="background:rgba(217,119,6,0.15);border:1px solid rgba(217,119,6,0.3);color:#fbbf24;padding:8px;border-radius:9px;cursor:pointer;font-size:14px;"
          title="ปรับยอด">⚖️</button>
      </div>
    </div>`;
}

// ====== ITEM DETAIL MODAL ======
function showItemDetail(itemName) {
  const item = state.items.find(it => it.name === itemName);
  if (!item) return;
  document.getElementById('detailItemName').textContent = item.name;
  document.getElementById('detailItemCat').textContent = `${item.category || '-'} · ${item.unit}`;
  // Item 4: total excludes negatives
  const total = Object.values(item.quantities).reduce((sum, q) => sum + Math.max(0, q || 0), 0);
  document.getElementById('detailTotalBadge').textContent = `รวม ${total} ${item.unit}`;

  const list = document.getElementById('detailLocationList');
  list.innerHTML = state.locations.map(loc => {
    const qty = item.quantities[loc.name] || 0;
    const qtyClass = qty > 0 ? 'qty-positive' : (qty < 0 ? 'qty-negative' : 'qty-zero');
    return `
      <div style="display:flex;align-items:center;padding:12px 14px;background:rgba(30,41,59,0.6);border-radius:12px;gap:12px;">
        <span style="font-size:18px;">${getLocIcon(loc)}</span>
        <div style="flex:1;">
          <div style="font-size:13px;font-weight:600;color:#e2e8f0;">${loc.name}</div>
          <div style="font-size:11px;color:#64748b;">${loc.type}</div>
        </div>
        <div style="text-align:right;">
          <span class="qty-badge ${qtyClass}">${qty}</span>
          <div style="font-size:10px;color:#64748b;text-align:center;">${item.unit}</div>
        </div>
        <button onclick="showAdjustModal('${esc(item.name)}','${esc(loc.name)}');closeItemDetailModal();"
          style="background:rgba(217,119,6,0.15);border:1px solid rgba(217,119,6,0.3);color:#fbbf24;padding:8px;border-radius:9px;cursor:pointer;font-size:13px;">⚖️</button>
      </div>`;
  }).join('');
  document.getElementById('itemDetailModal').style.display = 'flex';
}
function closeItemDetailModal(e) {
  if (e && e.target !== document.getElementById('itemDetailModal')) return;
  document.getElementById('itemDetailModal').style.display = 'none';
}

// ====== ADJUST MODAL ======
function showAdjustModal(itemName, locationName) {
  if (!locationName) { showItemDetail(itemName); return; }
  const item = state.items.find(it => it.name === itemName);
  if (!item) return;
  const currentQty = item.quantities[locationName] || 0;
  state.adjustItem = itemName;
  state.adjustLocation = locationName;
  state.adjustCurrentQty = currentQty;
  document.getElementById('adjustItemInfo').textContent = `${itemName} · ${locationName}`;
  document.getElementById('adjustCurrentQty').textContent = currentQty;
  document.getElementById('adjustUnit').textContent = item.unit;
  document.getElementById('adjustNewQty').value = '';
  document.getElementById('adjustAdjuster').value = '';
  document.getElementById('adjustRemark').value = '';
  document.getElementById('adjustDiffDisplay').style.display = 'none';
  document.getElementById('itemDetailModal').style.display = 'none';
  document.getElementById('adjustModal').style.display = 'flex';
  setTimeout(() => document.getElementById('adjustNewQty').focus(), 100);
}
function calcAdjustDiff() {
  const val = document.getElementById('adjustNewQty').value;
  const diffDiv = document.getElementById('adjustDiffDisplay');
  const diffText = document.getElementById('adjustDiffText');
  if (val === '') { diffDiv.style.display = 'none'; return; }
  const diff = Number(val) - state.adjustCurrentQty;
  diffDiv.style.display = 'block';
  if (diff > 0) {
    diffDiv.style.cssText = 'display:block;padding:10px 14px;border-radius:10px;margin-bottom:14px;font-size:13px;font-weight:600;background:rgba(22,163,74,0.15);border:1px solid rgba(34,197,94,0.3);color:#4ade80;';
    diffText.textContent = `✅ เพิ่ม +${diff} (จาก ${state.adjustCurrentQty} → ${Number(val)})`;
  } else if (diff < 0) {
    diffDiv.style.cssText = 'display:block;padding:10px 14px;border-radius:10px;margin-bottom:14px;font-size:13px;font-weight:600;background:rgba(220,38,38,0.15);border:1px solid rgba(239,68,68,0.3);color:#f87171;';
    diffText.textContent = `⚠️ ลด ${diff} (จาก ${state.adjustCurrentQty} → ${Number(val)})`;
  } else {
    diffDiv.style.cssText = 'display:block;padding:10px 14px;border-radius:10px;margin-bottom:14px;font-size:13px;font-weight:600;background:rgba(71,85,105,0.2);border:1px solid rgba(71,85,105,0.3);color:#94a3b8;';
    diffText.textContent = `ℹ️ ยอดเท่าเดิม (${Number(val)})`;
  }
}
function closeAdjustModal(e) {
  if (e && e.target !== document.getElementById('adjustModal')) return;
  document.getElementById('adjustModal').style.display = 'none';
}
async function confirmAdjust() {
  const newQty = document.getElementById('adjustNewQty').value;
  const adjuster = document.getElementById('adjustAdjuster').value.trim();
  const remark = document.getElementById('adjustRemark').value.trim();
  if (newQty === '' || Number(newQty) < 0) { showToast('กรุณาระบุจำนวน', 'error'); return; }
  if (!adjuster) { showToast('กรุณาระบุชื่อผู้ปรับยอด', 'error'); return; }
  try {
    const res = await apiPost('/api/inventory/adjust', {
      itemName: state.adjustItem, location: state.adjustLocation,
      newQuantity: Number(newQty), adjusterName: adjuster, remark,
    });
    showToast(res.message, 'success');
    document.getElementById('adjustModal').style.display = 'none';
    await loadInventory();
    await loadHistory();
  } catch (err) { showToast(err.message, 'error'); }
}

// ====== HISTORY PAGE ======
function renderHistoryList() {
  const container = document.getElementById('historyList');
  const countEl = document.getElementById('historyCount');
  const loadMoreEl = document.getElementById('historyLoadMore');
  if (countEl) countEl.textContent = `${state.historyTotal} รายการ`;

  if (state.history.length === 0) {
    container.innerHTML = `<div style="text-align:center;padding:60px 20px;color:#64748b;">ยังไม่มีประวัติรายการ</div>`;
    return;
  }

  container.innerHTML = state.history.map((h, idx) => {
    const isMove = h.type === 'ขนย้าย';
    const isFirst = idx === 0; // latest entry (newest first)
    const dotColor = isMove ? '#3b82f6' : '#f59e0b';
    const dotEmoji = isMove ? '🚛' : '⚖️';
    const dateStr = h.date ? formatDate(new Date(h.date)) : '-';

    // Item 2: show post-move balance
    const hasBalance = h.balanceFrom !== null && h.balanceFrom !== undefined;
    const hasBothBalance = hasBalance && h.balanceTo !== null && h.balanceTo !== undefined;

    let balanceHtml = '';
    if (isMove && hasBothBalance) {
      balanceHtml = `
        <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap;">
          <div style="font-size:11px;background:rgba(15,23,42,0.6);border-radius:8px;padding:4px 10px;color:#94a3b8;">
            <span style="color:#64748b;">ต้นทาง:</span> <span style="color:#f87171;font-weight:700;">${h.balanceFrom}</span>
          </div>
          <div style="font-size:11px;background:rgba(15,23,42,0.6);border-radius:8px;padding:4px 10px;color:#94a3b8;">
            <span style="color:#64748b;">ปลายทาง:</span> <span style="color:#4ade80;font-weight:700;">${h.balanceTo}</span>
          </div>
        </div>`;
    } else if (!isMove && hasBalance) {
      balanceHtml = `
        <div style="margin-top:8px;">
          <div style="font-size:11px;background:rgba(15,23,42,0.6);border-radius:8px;padding:4px 10px;color:#94a3b8;display:inline-block;">
            <span style="color:#64748b;">ก่อนปรับ:</span> <span style="color:#94a3b8;font-weight:700;">${h.balanceFrom}</span>
            <span style="color:#64748b;"> → หลังปรับ:</span> <span style="color:#fbbf24;font-weight:700;">${h.balanceTo}</span>
          </div>
        </div>`;
    }

    return `
      <div class="timeline-item" style="margin-bottom:12px;">
        <div class="timeline-dot" style="background:${dotColor}20;color:${dotColor};border:2px solid ${dotColor}40;">${dotEmoji}</div>
        <div class="glass-card" style="padding:14px;flex:1;">
          <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px;margin-bottom:8px;">
            <div style="flex:1;min-width:0;">
              <span style="font-size:11px;font-weight:700;color:${dotColor};text-transform:uppercase;letter-spacing:.05em;">${h.type}</span>
              <div style="font-size:14px;font-weight:700;color:#e2e8f0;margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${h.itemName}</div>
            </div>
            <div style="text-align:right;flex-shrink:0;">
              <div style="font-size:18px;font-weight:800;color:#e2e8f0;font-family:'Outfit',sans-serif;">${h.quantity}</div>
              <div style="font-size:10px;color:#64748b;">${dateStr}</div>
            </div>
          </div>

          ${isMove ? `
          <div style="display:flex;align-items:center;gap:6px;background:rgba(15,23,42,0.5);border-radius:10px;padding:8px 12px;">
            <span style="font-size:12px;color:#60a5fa;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:110px;">${h.fromLocation}</span>
            <span style="color:#475569;font-size:14px;flex-shrink:0;">→</span>
            <span style="font-size:12px;color:#4ade80;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:110px;">${h.toLocation}</span>
          </div>` : `
          <div style="background:rgba(15,23,42,0.5);border-radius:10px;padding:8px 12px;">
            <span style="font-size:12px;color:#fbbf24;font-weight:600;">${h.fromLocation}</span>
          </div>`}

          ${balanceHtml}

          ${(h.reporter || h.carrier || h.remark) ? `
          <div style="font-size:11px;color:#64748b;margin-top:8px;display:flex;gap:10px;flex-wrap:wrap;">
            ${h.reporter ? `<span>👤 ${h.reporter}</span>` : ''}
            ${h.carrier && h.carrier !== h.reporter ? `<span>🚛 ${h.carrier}</span>` : ''}
            ${h.remark ? `<span>📝 ${h.remark}</span>` : ''}
          </div>` : ''}

          ${isFirst ? `
          <div style="margin-top:10px;padding-top:10px;border-top:1px solid rgba(51,65,85,0.4);">
            <button onclick="showUndoModal()" style="background:rgba(239,68,68,0.12);border:1px solid rgba(239,68,68,0.3);color:#f87171;padding:7px 14px;border-radius:10px;cursor:pointer;font-size:12px;font-family:'Sarabun',sans-serif;font-weight:600;">
              🔙 ยกเลิกรายการนี้
            </button>
          </div>` : ''}
        </div>
      </div>`;
  }).join('');

  if (loadMoreEl) {
    loadMoreEl.style.display = state.history.length < state.historyTotal ? 'block' : 'none';
  }
}

// ====== UNDO MODAL ======
function showUndoModal() {
  const h = state.history[0];
  if (!h) return;
  const dateStr = h.date ? formatDate(new Date(h.date)) : '-';
  document.getElementById('undoInfo').innerHTML = `
    <div><span style="color:#94a3b8;">ประเภท:</span> <strong>${h.type}</strong></div>
    <div><span style="color:#94a3b8;">รายการ:</span> <strong>${h.itemName}</strong></div>
    <div><span style="color:#94a3b8;">จำนวน:</span> <strong>${h.quantity}</strong></div>
    ${h.type === 'ขนย้าย' ? `<div><span style="color:#94a3b8;">เส้นทาง:</span> <strong>${h.fromLocation} → ${h.toLocation}</strong></div>` : `<div><span style="color:#94a3b8;">สถานที่:</span> <strong>${h.fromLocation}</strong></div>`}
    <div><span style="color:#94a3b8;">บันทึกเมื่อ:</span> ${dateStr}</div>`;
  document.getElementById('undoModal').style.display = 'flex';
}
function closeUndoModal(e) {
  if (e && e.target !== document.getElementById('undoModal')) return;
  document.getElementById('undoModal').style.display = 'none';
}
async function confirmUndo() {
  const btn = document.getElementById('confirmUndoBtn');
  btn.disabled = true; btn.textContent = '⏳ กำลังยกเลิก...';
  try {
    const res = await apiPost('/api/history/undo', {});
    showToast(res.message, 'success');
    document.getElementById('undoModal').style.display = 'none';
    await loadInventory();
    await loadHistory();
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    btn.disabled = false; btn.textContent = '🔙 ยืนยันการยกเลิก';
  }
}

// ====== LOCATION MANAGEMENT MODAL ======
function showLocationModal() {
  renderLocationManageList();
  document.getElementById('newLocName').value = '';
  document.getElementById('newLocType').value = 'ไซต์งาน';
  document.getElementById('locationModal').style.display = 'flex';
}
function closeLocationModal(e) {
  if (e && e.target !== document.getElementById('locationModal')) return;
  document.getElementById('locationModal').style.display = 'none';
}
function renderLocationManageList() {
  const container = document.getElementById('locationManageList');
  if (!container) return;
  // We need allLocations including archived
  const allLocs = state.allLocations;
  container.innerHTML = allLocs.map(loc => {
    const isActive = !loc.archived;
    return `
      <div class="loc-manage-row">
        <span style="font-size:20px;">${getLocIcon(loc)}</span>
        <div style="flex:1;">
          <div style="font-size:13px;font-weight:600;color:#e2e8f0;">${loc.name}</div>
          <div style="font-size:11px;color:#64748b;">${getLocTypeLabel(loc.type)}</div>
        </div>
        <label class="toggle-switch">
          <input type="checkbox" ${isActive ? 'checked' : ''} onchange="toggleArchiveLocation('${esc(loc.name)}', this.checked)" />
          <span class="toggle-slider"></span>
        </label>
      </div>`;
  }).join('');
}

// Reload allLocations including archived for manage modal
async function showLocationModalFull() {
  try {
    const data = await apiGet('/api/locations');
    state.allLocations = data.locations || [];
    showLocationModal();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function toggleArchiveLocation(name, active) {
  try {
    await apiPost('/api/locations/archive', { name, archived: !active });
    showToast(active ? `แสดง "${name}" แล้ว` : `ซ่อน "${name}" แล้ว`, 'success');
    await loadInventory();
    renderLocationManageList();
  } catch (err) { showToast(err.message, 'error'); }
}

async function confirmAddLocation() {
  const name = document.getElementById('newLocName').value.trim();
  const type = document.getElementById('newLocType').value;
  if (!name) { showToast('กรุณาระบุชื่อสถานที่', 'error'); return; }
  try {
    const res = await apiPost('/api/locations/add', { name, type });
    showToast(res.message, 'success');
    document.getElementById('newLocName').value = '';
    await loadInventory();
    // Re-fetch all locations for manage list
    const data = await apiGet('/api/locations');
    state.allLocations = data.locations || [];
    renderLocationManageList();
  } catch (err) { showToast(err.message, 'error'); }
}

// Override showLocationModal to also fetch allLocations
const _origShowLocationModal = showLocationModal;
// Replace with full version
function showLocationModal() {
  showLocationModalFull();
}

// ====== TOAST ======
function showToast(message, type = 'info') {
  const c = document.getElementById('toastContainer');
  const t = document.createElement('div');
  t.className = `toast toast-${type}`;
  const icon = type === 'success' ? '✅' : type === 'error' ? '❌' : 'ℹ️';
  t.innerHTML = `<span>${icon}</span><span>${message}</span>`;
  c.appendChild(t);
  setTimeout(() => { t.style.opacity = '0'; t.style.transition = 'opacity .3s'; setTimeout(() => t.remove(), 300); }, 3500);
}

// ====== HELPERS ======
function esc(str) { return String(str || '').replace(/'/g, "\\'").replace(/"/g, '&quot;'); }
function encId(name) { return encodeURIComponent(String(name || '')).replace(/%/g, '_'); }
function formatDate(d) {
  if (!(d instanceof Date) || isNaN(d)) return '-';
  const pad = n => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth()+1)}/${d.getFullYear()+543} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function formatTime(d) {
  if (!(d instanceof Date) || isNaN(d)) return '';
  const pad = n => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())} น.`;
}
