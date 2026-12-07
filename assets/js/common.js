/* ============================================================
   НейроПолигон — общие утилиты: тема, шапка, тосты, результаты
   ============================================================ */
(function () {
  "use strict";
  const C = window.SITE_CONFIG || {};
  window.$ = (s, r) => (r || document).querySelector(s);
  window.$$ = (s, r) => Array.from((r || document).querySelectorAll(s));

  /* ---------- Тема ---------- */
  window.getTheme = () => document.documentElement.dataset.theme || "dark";
  window.setTheme = function (t) {
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem("np-theme", t); } catch (e) { /* приватный режим */ }
    window.dispatchEvent(new CustomEvent("themechange", { detail: t }));
  };

  /* ---------- Утилиты ---------- */
  window.escapeHtml = function (s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  };

  window.formatDate = function (iso) {
    try {
      return new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long", year: "numeric" })
        .format(new Date(iso + "T00:00:00"));
    } catch (e) { return iso; }
  };

  window.readingTime = function (text) {
    const words = String(text || "").trim().split(/\s+/).filter(Boolean).length;
    return Math.max(1, Math.round(words / 160));
  };

  window.plural = function (n, forms) {
    const m10 = n % 10, m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return forms[0];
    if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return forms[1];
    return forms[2];
  };

  window.debounce = function (fn, ms) {
    let t; return function () { clearTimeout(t); const a = arguments, self = this; t = setTimeout(() => fn.apply(self, a), ms); };
  };

  window.loadJSON = async function (path) {
    const res = await fetch(path, { cache: "no-cache" });
    if (!res.ok) throw new Error("HTTP " + res.status + " для " + path);
    return res.json();
  };

  const RU_MAP = { а:"a",б:"b",в:"v",г:"g",д:"d",е:"e",ё:"yo",ж:"zh",з:"z",и:"i",й:"y",к:"k",л:"l",м:"m",н:"n",о:"o",п:"p",р:"r",с:"s",т:"t",у:"u",ф:"f",х:"h",ц:"ts",ч:"ch",ш:"sh",щ:"sch",ъ:"",ы:"y",ь:"",э:"e",ю:"yu",я:"ya" };
  window.slugify = function (text) {
    return String(text || "").toLowerCase().split("")
      .map(c => (RU_MAP[c] !== undefined ? RU_MAP[c] : c)).join("")
      .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "post";
  };

  /* base64 <-> UTF-8 (для GitHub API) */
  window.b64encode = function (str) {
    const bytes = new TextEncoder().encode(str);
    let bin = ""; const CH = 0x8000;
    for (let i = 0; i < bytes.length; i += CH) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
    return btoa(bin);
  };
  window.b64decode = function (b64) {
    const bin = atob(String(b64).replace(/\s/g, ""));
    return new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0)));
  };

  window.copyText = async function (text) {
    try { await navigator.clipboard.writeText(text); return true; }
    catch (e) {
      try {
        const ta = document.createElement("textarea");
        ta.value = text; ta.style.cssText = "position:fixed;opacity:0";
        document.body.appendChild(ta); ta.select();
        const ok = document.execCommand("copy"); ta.remove(); return ok;
      } catch (e2) { return false; }
    }
  };

  /* ---------- Тосты ---------- */
  window.toast = function (msg, type) {
    let stack = $(".toast-stack");
    if (!stack) { stack = document.createElement("div"); stack.className = "toast-stack"; document.body.appendChild(stack); }
    const el = document.createElement("div");
    el.className = "toast" + (type ? " " + type : "");
    el.textContent = msg;
    stack.appendChild(el);
    setTimeout(() => { el.classList.add("out"); setTimeout(() => el.remove(), 350); }, type === "error" ? 6000 : 4000);
  };

  /* ---------- Обложки ---------- */
  window.COVER_PRESETS = [
    { from: "#6366f1", to: "#ec4899" },
    { from: "#8b5cf6", to: "#06b6d4" },
    { from: "#d946ef", to: "#f59e0b" },
    { from: "#10b981", to: "#22d3ee" },
    { from: "#f43f5e", to: "#f97316" },
    { from: "#3b82f6", to: "#8b5cf6" },
    { from: "#06b6d4", to: "#34d399" },
    { from: "#64748b", to: "#6366f1" }
  ];
  const HEX = /^#[0-9a-fA-F]{3,8}$/;
  window.safeCover = function (cover) {
    const c = cover || {};
    return {
      emoji: String(c.emoji || "📄").slice(0, 8),
      from: HEX.test(c.from || "") ? c.from : "#6366f1",
      to: HEX.test(c.to || "") ? c.to : "#ec4899"
    };
  };
  window.coverHTML = function (cover, category, extraClass) {
    const c = window.safeCover(cover);
    return '<div class="cover ' + (extraClass || "") + '" style="--c1:' + c.from + ';--c2:' + c.to + '">' +
      '<span class="cover-emoji">' + escapeHtml(c.emoji) + "</span>" +
      (category ? '<span class="cat-badge">' + escapeHtml(category) + "</span>" : "") +
      "</div>";
  };

  /* ---------- Блок результатов теста ---------- */
  window.renderResults = function (results, title) {
    if (!results || !Array.isArray(results.items) || !results.items.length) return "";
    const max = Number(results.max) > 0 ? Number(results.max) : 100;
    const best = Math.max.apply(null, results.items.map(i => Number(i.score) || 0));
    const rows = results.items.map(it => {
      const score = Number(it.score) || 0;
      const pct = Math.max(2, Math.min(100, (score / max) * 100));
      const win = score === best;
      return '<div class="result-row' + (win ? " winner" : "") + '">' +
        '<div class="result-top"><span class="result-model">' + escapeHtml(it.model) +
        (win ? '<span class="lead-badge">🏆 лидер</span>' : "") + "</span>" +
        '<span class="result-score">' + escapeHtml(String(score)) + "</span></div>" +
        (it.note ? '<div class="result-note">' + escapeHtml(it.note) + "</div>" : "") +
        '<div class="result-track"><div class="result-fill" data-w="' + pct.toFixed(1) + '"></div></div></div>';
    }).join("");
    return '<div class="results-card"><div class="results-head"><h2>📊 ' + escapeHtml(title || "Результаты теста") + "</h2>" +
      (results.label ? '<span class="results-label">' + escapeHtml(results.label) + "</span>" : "") +
      "</div>" + rows + "</div>";
  };
  window.animateResults = function (root) {
    const fills = $$(".result-fill", root);
    requestAnimationFrame(() => setTimeout(() => {
      fills.forEach(f => { f.style.width = f.dataset.w + "%"; });
    }, 80));
  };

  /* ---------- Карточка поста ---------- */
  window.postCardHTML = function (p, opts) {
    opts = opts || {};
    const rt = p.readingTime || 3;
    const tags = (p.tags || []).slice(0, 2).map(t => '<span class="tag">' + escapeHtml(t) + "</span>").join("");
    return '<a class="post-card' + (opts.featured ? " featured-card" : "") + '" href="post.html?id=' + encodeURIComponent(p.slug) + '">' +
      window.coverHTML(p.cover, opts.featured ? null : p.category) +
      '<div class="card-body">' +
      (opts.featured ? '<span class="fresh-badge">🔥 Свежий тест</span>' : "") +
      '<div class="card-meta">' +
      (opts.featured ? '<span class="cat-badge">' + escapeHtml(p.category || "") + "</span>" : "") +
      "<span>" + escapeHtml(formatDate(p.date)) + '</span><span class="dot"></span><span>' + rt + " мин чтения</span></div>" +
      '<h3 class="card-title">' + escapeHtml(p.title) + "</h3>" +
      '<p class="card-excerpt">' + escapeHtml(p.excerpt || "") + "</p>" +
      '<div class="card-foot"><div class="card-tags">' + tags + '</div><span class="read-link">Читать →</span></div>' +
      "</div></a>";
  };

  /* ---------- Шапка / подвал ---------- */
  function repoConfigured() { return C.repo && !/^your-name\//.test(C.repo); }

  function initHeader() {
    const header = $("#siteHeader");
    if (header) {
      const onScroll = () => header.classList.toggle("scrolled", window.scrollY > 8);
      window.addEventListener("scroll", onScroll, { passive: true }); onScroll();
      const menuBtn = $("#menuBtn");
      if (menuBtn) {
        menuBtn.addEventListener("click", () => {
          const open = header.classList.toggle("menu-open");
          menuBtn.setAttribute("aria-expanded", String(open));
        });
        $$(".main-nav a").forEach(a => a.addEventListener("click", () => header.classList.remove("menu-open")));
      }
    }
    const tt = $("#themeToggle");
    if (tt) tt.addEventListener("click", () => setTheme(getTheme() === "dark" ? "light" : "dark"));
    if (repoConfigured()) {
      $$("[data-gh-link]").forEach(a => { a.href = "https://github.com/" + C.repo; a.hidden = false; });
    }
    const year = $("#year"); if (year) year.textContent = new Date().getFullYear();
  }

  /* Копирование кода из блоков */
  document.addEventListener("click", async function (e) {
    const btn = e.target.closest(".copy-btn");
    if (!btn) return;
    const code = btn.closest(".codeblock") && btn.closest(".codeblock").querySelector("code");
    if (!code) return;
    const ok = await copyText(code.textContent);
    btn.textContent = ok ? "Скопировано ✓" : "Не вышло :(";
    setTimeout(() => { btn.textContent = "Копировать"; }, 1800);
  });

  document.addEventListener("DOMContentLoaded", initHeader);
})();
