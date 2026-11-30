const STORAGE_MEMBER_KEY = 'csaladi_wishlist_member_id';
const STORAGE_SURPRISE_KEY = 'csaladi_wishlist_surprise_mode';

const state = {
  members: [],
  wishes: [],
  currentMemberId: Number(localStorage.getItem(STORAGE_MEMBER_KEY)) || null,
  selectedTabMemberId: 'all', // 'all' or memberId
  statusFilter: 'all', // 'all' | 'available' | 'reserved' | 'mine-reserved'
  searchQuery: '',
  surpriseMode: localStorage.getItem(STORAGE_SURPRISE_KEY) === 'true',
};

const els = {
  currentMemberSelect: document.getElementById('current-member-select'),
  memberTabs: document.getElementById('member-tabs'),
  searchInput: document.getElementById('search-input'),
  statusFilterBtns: document.querySelectorAll('.filter-chip'),
  surpriseToggle: document.getElementById('surprise-mode-toggle'),
  summaryStrip: document.getElementById('summary-strip'),
  wishesGrid: document.getElementById('wishes-grid'),

  // Wish modal
  wishModal: document.getElementById('wish-modal'),
  wishModalTitle: document.getElementById('wish-modal-title'),
  wishForm: document.getElementById('wish-form'),
  wishIdInput: document.getElementById('wish-id-input'),
  wishTitleInput: document.getElementById('wish-title-input'),
  wishDescInput: document.getElementById('wish-desc-input'),
  wishPriceInput: document.getElementById('wish-price-input'),
  wishOccasionInput: document.getElementById('wish-occasion-input'),
  wishPriorityInput: document.getElementById('wish-priority-input'),
  wishUrlInput: document.getElementById('wish-url-input'),
  openWishModalBtn: document.getElementById('open-wish-modal-btn'),
  closeWishModalBtn: document.getElementById('close-wish-modal-btn'),
  cancelWishModalBtn: document.getElementById('cancel-wish-modal-btn'),

  // Member modal
  memberModal: document.getElementById('member-modal'),
  memberForm: document.getElementById('member-form'),
  memberNameInput: document.getElementById('member-name-input'),
  avatarPicker: document.getElementById('avatar-picker'),
  colorPicker: document.getElementById('color-picker'),
  openMemberModalBtn: document.getElementById('open-member-modal-btn'),
  closeMemberModalBtn: document.getElementById('close-member-modal-btn'),
  cancelMemberModalBtn: document.getElementById('cancel-member-modal-btn'),

  toastContainer: document.getElementById('toast-container'),
};

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showToast(message, isError = false) {
  const toast = document.createElement('div');
  toast.className = `toast${isError ? ' error' : ''}`;
  toast.textContent = message;
  els.toastContainer.appendChild(toast);
  setTimeout(() => {
    toast.remove();
  }, 3200);
}

async function api(path, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };
  if (state.currentMemberId) {
    headers['X-Member-Id'] = String(state.currentMemberId);
  }

  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Hiba történt a kérés során.');
  }
  return data;
}

async function loadData() {
  try {
    const [membersRes, wishesRes] = await Promise.all([
      api('/api/members'),
      api('/api/wishes'),
    ]);

    state.members = membersRes.members || [];
    state.wishes = wishesRes.wishes || [];

    // Ensure currentMemberId is valid
    if (!state.members.some((m) => m.id === state.currentMemberId)) {
      state.currentMemberId = state.members[0]?.id ?? null;
      if (state.currentMemberId) {
        localStorage.setItem(STORAGE_MEMBER_KEY, String(state.currentMemberId));
      }
      // Reload wishes with the valid X-Member-Id so reserved_by_me is accurate
      const refreshed = await api('/api/wishes');
      state.wishes = refreshed.wishes || [];
    }

    renderAll();
  } catch (err) {
    showToast(err.message, true);
  }
}

function renderMemberSelect() {
  els.currentMemberSelect.innerHTML = state.members
    .map(
      (m) =>
        `<option value="${m.id}" ${m.id === state.currentMemberId ? 'selected' : ''}>${escapeHtml(
          m.avatar
        )} ${escapeHtml(m.name)}</option>`
    )
    .join('');
}

function renderMemberTabs() {
  const totalCount = state.wishes.length;
  const tabsHtml = [
    `<button class="member-tab ${state.selectedTabMemberId === 'all' ? 'active' : ''}" data-member="all" role="tab" type="button">
      <span>👨‍👩‍👧‍👦 Mindenki</span>
      <span class="tab-count">${totalCount}</span>
    </button>`,
    ...state.members.map((m) => {
      const count = state.wishes.filter((w) => w.member_id === m.id).length;
      const isMe = m.id === state.currentMemberId;
      return `<button class="member-tab ${state.selectedTabMemberId === m.id ? 'active' : ''}" data-member="${m.id}" role="tab" type="button">
        <span>${escapeHtml(m.avatar)} ${escapeHtml(m.name)}${isMe ? ' (Én)' : ''}</span>
        <span class="tab-count">${count}</span>
      </button>`;
    }),
  ];

  els.memberTabs.innerHTML = tabsHtml.join('');
}

function getFilteredWishes() {
  const q = state.searchQuery.trim().toLowerCase();

  return state.wishes.filter((w) => {
    if (state.selectedTabMemberId !== 'all' && w.member_id !== state.selectedTabMemberId) {
      return false;
    }

    const isOwn = w.member_id === state.currentMemberId;
    const hideOwnStatus = isOwn && state.surpriseMode;

    if (state.statusFilter === 'available') {
      if (hideOwnStatus) return true;
      if (w.is_reserved) return false;
    } else if (state.statusFilter === 'reserved') {
      if (hideOwnStatus) return false;
      if (!w.is_reserved) return false;
    } else if (state.statusFilter === 'mine-reserved') {
      if (!w.reserved_by_me) return false;
    }

    if (q) {
      const haystack = `${w.title} ${w.description} ${w.member_name} ${w.occasion}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }

    return true;
  });
}

function formatPriority(priority) {
  if (priority === 'nagyon') return '❤️ Nagyon vágyom rá';
  if (priority === 'apróság') return '🌿 Apróság';
  return '👍 Jó lenne';
}

function formatOccasion(occasion) {
  const map = {
    Karácsony: '🎄 Karácsony',
    Születésnap: '🎂 Születésnap',
    Névnap: '💐 Névnap',
    Általános: '✨ Általános',
  };
  return map[occasion] || `🎁 ${escapeHtml(occasion)}`;
}

function renderSummary(filtered) {
  const total = filtered.length;
  const available = filtered.filter((w) => {
    if (w.member_id === state.currentMemberId && state.surpriseMode) return true;
    return !w.is_reserved;
  }).length;

  els.summaryStrip.innerHTML = `
    <span><strong>${total}</strong> kívánság látható · <strong>${available}</strong> még szabad</span>
    <span class="privacy-note">🔒 A foglalások titkosak: senki nem látja, ki mit foglalt le.</span>
  `;
}

function renderWishes() {
  const filtered = getFilteredWishes();
  renderSummary(filtered);

  if (filtered.length === 0) {
    els.wishesGrid.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon">🎁</div>
        <h3>Nincs találat ebben a nézetben</h3>
        <p>Próbáld meg módosítani a szűrőket, vagy adj hozzá egy új kívánságot!</p>
        <button class="btn btn-primary" type="button" id="empty-add-wish-btn">+ Új kívánság</button>
      </div>
    `;
    const emptyBtn = document.getElementById('empty-add-wish-btn');
    if (emptyBtn) {
      emptyBtn.addEventListener('click', () => openWishModal());
    }
    return;
  }

  els.wishesGrid.innerHTML = filtered
    .map((w) => {
      const isOwn = w.member_id === state.currentMemberId;
      const hideStatus = isOwn && state.surpriseMode;

      let statusBadgeHtml = '';
      if (hideStatus) {
        statusBadgeHtml = `<span class="status-badge free">🎁 Meglepetés</span>`;
      } else if (w.reserved_by_me) {
        statusBadgeHtml = `<span class="status-badge mine">✓ Te foglaltad le</span>`;
      } else if (w.is_reserved) {
        statusBadgeHtml = `<span class="status-badge reserved">🔒 Lefoglalva</span>`;
      } else {
        statusBadgeHtml = `<span class="status-badge free">✨ Szabad</span>`;
      }

      let actionHtml = '';
      if (isOwn) {
        actionHtml = `
          <div class="owner-actions">
            <button class="btn btn-ghost btn-sm" type="button" data-action="edit" data-id="${w.id}">Szerkesztés</button>
            <button class="btn btn-danger-ghost btn-sm" type="button" data-action="delete" data-id="${w.id}">Törlés</button>
          </div>
        `;
      } else if (w.reserved_by_me) {
        actionHtml = `
          <button class="btn btn-unreserve btn-sm" type="button" data-action="reserve" data-id="${w.id}">
            Foglalás feloldása
          </button>
        `;
      } else if (w.is_reserved) {
        actionHtml = `<span class="reserved-locked-note">Valaki már lefoglalta</span>`;
      } else {
        actionHtml = `
          <button class="btn btn-reserve btn-sm" type="button" data-action="reserve" data-id="${w.id}">
            🎁 Lefoglalom
          </button>
        `;
      }

      return `
        <article class="wish-card ${!hideStatus && w.is_reserved ? 'is-reserved' : ''}">
          <div>
            <div class="card-top">
              <div class="owner-badge">
                <span class="owner-avatar" style="background-color: ${escapeHtml(w.member_color)}">${escapeHtml(
                  w.member_avatar
                )}</span>
                <span>${escapeHtml(w.member_name)}${isOwn ? ' (Te)' : ''}</span>
              </div>
              ${statusBadgeHtml}
            </div>

            <h3 class="wish-title">${escapeHtml(w.title)}</h3>
            ${w.description ? `<p class="wish-desc">${escapeHtml(w.description)}</p>` : ''}

            <div class="wish-meta">
              <span class="meta-tag">${formatOccasion(w.occasion)}</span>
              <span class="meta-tag">${formatPriority(w.priority)}</span>
              ${w.price ? `<span class="meta-tag price">💰 ${escapeHtml(w.price)}</span>` : ''}
            </div>
          </div>

          <div class="card-footer">
            <div class="card-links">
              ${
                w.url
                  ? `<a class="shop-link" href="${escapeHtml(w.url)}" target="_blank" rel="noopener noreferrer">Megnézem ↗</a>`
                  : ''
              }
            </div>
            ${actionHtml}
          </div>
        </article>
      `;
    })
    .join('');
}

function renderAll() {
  els.surpriseToggle.checked = state.surpriseMode;
  renderMemberSelect();
  renderMemberTabs();
  renderWishes();
}

// --- Modals ---
function openWishModal(wish = null) {
  if (!state.currentMemberId) {
    showToast('Előbb adj hozzá vagy válassz ki egy családtagot!', true);
    return;
  }

  if (wish) {
    els.wishModalTitle.textContent = 'Kívánság szerkesztése';
    els.wishIdInput.value = wish.id;
    els.wishTitleInput.value = wish.title;
    els.wishDescInput.value = wish.description || '';
    els.wishPriceInput.value = wish.price || '';
    els.wishOccasionInput.value = wish.occasion || 'Általános';
    els.wishPriorityInput.value = wish.priority || 'normál';
    els.wishUrlInput.value = wish.url || '';
  } else {
    els.wishModalTitle.textContent = 'Új kívánság hozzáadása';
    els.wishForm.reset();
    els.wishIdInput.value = '';
    els.wishOccasionInput.value = 'Karácsony';
    els.wishPriorityInput.value = 'normál';
  }

  els.wishModal.hidden = false;
  els.wishTitleInput.focus();
}

function closeWishModal() {
  els.wishModal.hidden = true;
}

function openMemberModal() {
  els.memberForm.reset();
  els.memberModal.hidden = false;
  els.memberNameInput.focus();
}

function closeMemberModal() {
  els.memberModal.hidden = true;
}

// --- Event Listeners ---
els.currentMemberSelect.addEventListener('change', async (e) => {
  state.currentMemberId = Number(e.target.value);
  localStorage.setItem(STORAGE_MEMBER_KEY, String(state.currentMemberId));
  await loadData();
});

els.memberTabs.addEventListener('click', (e) => {
  const btn = e.target.closest('.member-tab');
  if (!btn) return;
  const val = btn.dataset.member;
  state.selectedTabMemberId = val === 'all' ? 'all' : Number(val);
  renderMemberTabs();
  renderWishes();
});

els.searchInput.addEventListener('input', (e) => {
  state.searchQuery = e.target.value;
  renderWishes();
});

els.statusFilterBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    els.statusFilterBtns.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    state.statusFilter = btn.dataset.status;
    renderWishes();
  });
});

els.surpriseToggle.addEventListener('change', (e) => {
  state.surpriseMode = e.target.checked;
  localStorage.setItem(STORAGE_SURPRISE_KEY, String(state.surpriseMode));
  renderWishes();
});

els.wishesGrid.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;

  const action = btn.dataset.action;
  const wishId = Number(btn.dataset.id);
  const wish = state.wishes.find((w) => w.id === wishId);
  if (!wish) return;

  if (action === 'reserve') {
    try {
      const res = await api(`/api/wishes/${wishId}/reserve`, { method: 'POST' });
      const idx = state.wishes.findIndex((w) => w.id === wishId);
      if (idx !== -1) state.wishes[idx] = res.wish;
      renderWishes();
      showToast(
        res.wish.reserved_by_me
          ? 'Titokban lefoglaltad a kívánságot!'
          : 'A foglalás feloldva.'
      );
    } catch (err) {
      showToast(err.message, true);
      await loadData();
    }
  } else if (action === 'edit') {
    openWishModal(wish);
  } else if (action === 'delete') {
    if (!confirm(`Biztosan törlöd ezt a kívánságot: "${wish.title}"?`)) return;
    try {
      await api(`/api/wishes/${wishId}`, { method: 'DELETE' });
      state.wishes = state.wishes.filter((w) => w.id !== wishId);
      renderMemberTabs();
      renderWishes();
      showToast('Kívánság törölve.');
    } catch (err) {
      showToast(err.message, true);
    }
  }
});

// Wish form submit
els.wishForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = els.wishIdInput.value ? Number(els.wishIdInput.value) : null;
  const payload = {
    title: els.wishTitleInput.value.trim(),
    description: els.wishDescInput.value.trim(),
    price: els.wishPriceInput.value.trim(),
    occasion: els.wishOccasionInput.value,
    priority: els.wishPriorityInput.value,
    url: els.wishUrlInput.value.trim(),
  };

  try {
    if (id) {
      const res = await api(`/api/wishes/${id}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      const idx = state.wishes.findIndex((w) => w.id === id);
      if (idx !== -1) state.wishes[idx] = res.wish;
      showToast('Kívánság frissítve.');
    } else {
      const res = await api('/api/wishes', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      state.wishes.unshift(res.wish);
      showToast('Új kívánság hozzáadva!');
    }
    closeWishModal();
    renderMemberTabs();
    renderWishes();
  } catch (err) {
    showToast(err.message, true);
  }
});

// Member form submit
let selectedAvatar = '🎁';
let selectedColor = '#C85A32';

els.avatarPicker.addEventListener('click', (e) => {
  const btn = e.target.closest('.avatar-option');
  if (!btn) return;
  els.avatarPicker.querySelectorAll('.avatar-option').forEach((b) => b.classList.remove('active'));
  btn.classList.add('active');
  selectedAvatar = btn.dataset.avatar;
});

els.colorPicker.addEventListener('click', (e) => {
  const btn = e.target.closest('.color-option');
  if (!btn) return;
  els.colorPicker.querySelectorAll('.color-option').forEach((b) => b.classList.remove('active'));
  btn.classList.add('active');
  selectedColor = btn.dataset.color;
});

els.memberForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = els.memberNameInput.value.trim();
  if (!name) return;

  try {
    const res = await api('/api/members', {
      method: 'POST',
      body: JSON.stringify({
        name,
        avatar: selectedAvatar,
        color: selectedColor,
      }),
    });
    state.members.push(res.member);
    state.currentMemberId = res.member.id;
    localStorage.setItem(STORAGE_MEMBER_KEY, String(state.currentMemberId));
    closeMemberModal();
    await loadData();
    showToast(`${res.member.name} hozzáadva a családhoz!`);
  } catch (err) {
    showToast(err.message, true);
  }
});

// Modal open/close controls
els.openWishModalBtn.addEventListener('click', () => openWishModal());
els.closeWishModalBtn.addEventListener('click', closeWishModal);
els.cancelWishModalBtn.addEventListener('click', closeWishModal);
els.wishModal.addEventListener('click', (e) => {
  if (e.target === els.wishModal) closeWishModal();
});

els.openMemberModalBtn.addEventListener('click', openMemberModal);
els.closeMemberModalBtn.addEventListener('click', closeMemberModal);
els.cancelMemberModalBtn.addEventListener('click', closeMemberModal);
els.memberModal.addEventListener('click', (e) => {
  if (e.target === els.memberModal) closeMemberModal();
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closeWishModal();
    closeMemberModal();
  }
});

// Initial load
loadData();
