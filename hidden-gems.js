(function () {
  const apiBase = window.TRIPSYNC_API_BASE || "/api";
  const sampleGems = Array.isArray(window.HIDDEN_GEMS_SAMPLE_DATA) ? window.HIDDEN_GEMS_SAMPLE_DATA : [];
  let allGems = [...sampleGems];
  let selectedId = null;

  const els = {
    state: document.getElementById("hg-state"),
    budget: document.getElementById("hg-budget"),
    search: document.getElementById("hg-search"),
    chips: Array.from(document.querySelectorAll(".hg-filter-chips input[type='checkbox']")),
    clear: document.getElementById("hg-clear-filters"),
    results: document.getElementById("hg-results"),
    count: document.getElementById("hg-count"),
    selectedTitle: document.getElementById("hg-selected-title"),
    selectedDesc: document.getElementById("hg-selected-description"),
    selectedMeta: document.getElementById("hg-selected-meta"),
    submitForm: document.getElementById("hg-submit-form"),
    notice: document.getElementById("hg-notice"),
  };

  function showNotice(msg) {
    if (!els.notice) return;
    els.notice.textContent = msg;
    els.notice.hidden = false;
  }

  function populateStates(gems) {
    if (!els.state) return;
    const current = els.state.value;
    const states = Array.from(new Set(gems.map((g) => g.state).filter(Boolean))).sort();
    els.state.innerHTML = '<option value="">All regions</option>' + states.map((s) => `<option value="${s}">${s}</option>`).join("");
    if (states.includes(current)) els.state.value = current;
  }

  function filterGems() {
    const q = (els.search?.value || "").trim().toLowerCase();
    const state = els.state?.value || "";
    const budget = els.budget?.value || "";
    const activeTags = els.chips.filter((c) => c.checked).map((c) => c.value);

    return allGems.filter((g) => {
      if (state && g.state !== state) return false;
      if (budget === "low" && !(g.budgetPerDay != null && g.budgetPerDay < 2000)) return false;
      if (budget === "mid" && !(g.budgetPerDay != null && g.budgetPerDay >= 2000 && g.budgetPerDay <= 5000)) return false;
      if (budget === "high" && !(g.budgetPerDay != null && g.budgetPerDay > 5000)) return false;
      if (activeTags.length && !activeTags.every((t) => Array.isArray(g.tags) && g.tags.includes(t))) return false;
      if (q) {
        const hay = `${g.name} ${g.state} ${g.country} ${g.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function selectGem(gem) {
    selectedId = gem.id;
    if (els.selectedTitle) els.selectedTitle.textContent = gem.name;
    if (els.selectedDesc) els.selectedDesc.textContent = gem.description;
    if (els.selectedMeta) {
      els.selectedMeta.innerHTML = `
        <p><strong>Location:</strong> ${[gem.state, gem.country].filter(Boolean).join(", ")}</p>
        ${gem.budgetPerDay != null ? `<p><strong>Indicative budget:</strong> ₹${gem.budgetPerDay}/day</p>` : ""}
      `;
    }
    render();
  }

  function render() {
    if (!els.results) return;
    const filtered = filterGems();
    if (els.count) els.count.textContent = `${filtered.length} ${filtered.length === 1 ? "place" : "places"}`;
    if (!filtered.length) {
      els.results.innerHTML = '<p class="muted">No destinations match your current filters.</p>';
      return;
    }
    els.results.innerHTML = "";
    filtered.forEach((gem) => {
      const card = document.createElement("article");
      card.className = "hg-card" + (gem.id === selectedId ? " is-selected" : "");
      card.innerHTML = `
        <img src="${gem.imagePath || "assets/travel-landscape.svg"}" alt="${gem.name}">
        <div class="hg-card-body">
          <h3>${gem.name}</h3>
          <div class="hg-card-meta">${[gem.state, gem.country].filter(Boolean).join(", ")}</div>
          <p>${gem.description}</p>
          <div class="hg-tags">${(gem.tags || []).map((t) => `<span class="hg-tag">${t}</span>`).join("")}</div>
        </div>
      `;
      card.addEventListener("click", () => selectGem(gem));
      els.results.appendChild(card);
    });
  }

  async function loadGems() {
    try {
      const res = await fetch(`${apiBase}/hidden-gems`);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.gems) && data.gems.length) {
          allGems = [...data.gems, ...sampleGems];
        }
      }
    } catch {
      // Fall back to sample data when offline
    }
    populateStates(allGems);
    render();
  }

  if (els.state) els.state.addEventListener("change", render);
  if (els.budget) els.budget.addEventListener("change", render);
  if (els.search) els.search.addEventListener("input", render);
  els.chips.forEach((c) => c.addEventListener("change", render));
  if (els.clear) {
    els.clear.addEventListener("click", () => {
      if (els.state) els.state.value = "";
      if (els.budget) els.budget.value = "";
      if (els.search) els.search.value = "";
      els.chips.forEach((c) => { c.checked = false; });
      render();
    });
  }

  if (els.submitForm) {
    els.submitForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(els.submitForm);
      const payload = {
        name: fd.get("name"),
        state: fd.get("state") || "",
        country: fd.get("country") || "India",
        description: fd.get("description"),
        budgetPerDay: fd.get("budgetPerDay") ? Number(fd.get("budgetPerDay")) : null,
        tags: fd.get("interests") ? [String(fd.get("interests"))] : [],
        latitude: fd.get("latitude") ? Number(fd.get("latitude")) : null,
        longitude: fd.get("longitude") ? Number(fd.get("longitude")) : null,
      };
      try {
        const res = await fetch(`${apiBase}/hidden-gems`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok) {
          showNotice(data.error || "Could not submit hidden gem.");
          return;
        }
        showNotice("Submitted! Your hidden gem is pending admin review.");
        els.submitForm.reset();
      } catch {
        showNotice("Network error while submitting hidden gem.");
      }
    });
  }

  loadGems();
})();
