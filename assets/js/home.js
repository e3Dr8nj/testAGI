/* ============================================================
   НейроПолигон — главная страница: лента, поиск, фильтры
   ============================================================ */
(function () {
  "use strict";
  const C = window.SITE_CONFIG || {};
  let posts = [];
  let activeCategory = "Все";
  let query = "";

  const grid = $("#postsGrid");
  const featuredSlot = $("#featuredSlot");
  const emptyState = $("#emptyState");
  const errorState = $("#errorState");
  const countEl = $("#postsCount");
  const chipsEl = $("#categoryChips");

  function sortPosts(list) {
    return list.slice().sort((a, b) => (b.date || "").localeCompare(a.date || "") || (a.slug || "").localeCompare(b.slug || ""));
  }

  function matches(p) {
    if (activeCategory !== "Все" && p.category !== activeCategory) return false;
    if (!query) return true;
    const hay = [p.title, p.excerpt, p.category, (p.tags || []).join(" ")].join(" ").toLowerCase();
    return hay.includes(query);
  }

  function render() {
    const filtering = activeCategory !== "Все" || query;
    const visible = sortPosts(posts).filter(matches);

    // Featured — самый свежий пост, только без фильтров
    if (!filtering && visible.length) {
      featuredSlot.innerHTML = postCardHTML(visible[0], { featured: true });
      featuredSlot.hidden = false;
    } else {
      featuredSlot.hidden = true;
      featuredSlot.innerHTML = "";
    }
    const rest = filtering ? visible : visible.slice(1);
    grid.innerHTML = rest.map(p => postCardHTML(p)).join("");
    emptyState.hidden = visible.length > 0;
    countEl.textContent = posts.length + " " + plural(posts.length, ["публикация", "публикации", "публикаций"]);

    // статистика в hero
    const st = $("#statPosts"); if (st) st.textContent = posts.length;
    const sc = $("#statCats"); if (sc) sc.textContent = new Set(posts.map(p => p.category)).size;
    const sm = $("#statModels"); if (sm) sm.textContent = (C.stats && C.stats.models) || "—";
  }

  function renderChips() {
    const present = Array.from(new Set(posts.map(p => p.category).filter(Boolean)));
    const order = C.categories || [];
    present.sort((a, b) => {
      const ia = order.indexOf(a), ib = order.indexOf(b);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });
    const cats = ["Все"].concat(present);
    chipsEl.innerHTML = cats.map(c =>
      '<button class="chip' + (c === activeCategory ? " active" : "") + '" type="button" data-cat="' + escapeHtml(c) + '">' + escapeHtml(c) + "</button>"
    ).join("");
  }

  chipsEl.addEventListener("click", function (e) {
    const chip = e.target.closest(".chip");
    if (!chip) return;
    activeCategory = chip.dataset.cat;
    $$(".chip", chipsEl).forEach(ch => ch.classList.toggle("active", ch === chip));
    render();
  });

  $("#searchInput").addEventListener("input", debounce(function (e) {
    query = e.target.value.trim().toLowerCase();
    render();
  }, 150));

  async function init() {
    try {
      posts = await loadJSON("posts/index.json");
      if (!Array.isArray(posts)) throw new Error("Некорректный формат posts/index.json");
      renderChips();
      render();
    } catch (err) {
      console.error(err);
      errorState.hidden = false;
      featuredSlot.hidden = true;
      countEl.textContent = "";
    }
  }
  document.addEventListener("DOMContentLoaded", init);
})();
