/* ============================================================
   НейроПолигон — админ-панель.
   Публикует посты прямо в репозиторий через GitHub Contents API.
   Токен хранится только в localStorage этого браузера и
   отправляется исключительно на api.github.com.
   ============================================================ */
(function () {
  "use strict";
  const C = window.SITE_CONFIG || {};
  const LS = { token: "np-gh-token", repo: "np-gh-repo", branch: "np-gh-branch", draft: "np-admin-draft" };

  const state = {
    token: "", repo: "", branch: "main",
    manifest: [],
    editing: null,      // slug редактируемого поста (null = новый)
    coverIdx: 0,
    busy: false
  };

  /* ---------- GitHub API ---------- */
  async function gh(path, opts) {
    opts = opts || {};
    const res = await fetch("https://api.github.com" + path, {
      method: opts.method || "GET",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: "Bearer " + state.token,
        "X-GitHub-Api-Version": "2022-11-28"
      },
      body: opts.body ? JSON.stringify(opts.body) : undefined
    });
    if (res.status === 404) return null;
    if (!res.ok) {
      let msg = "HTTP " + res.status;
      try { const j = await res.json(); if (j.message) msg = j.message; } catch (e) {}
      throw new Error(msg);
    }
    return res.status === 204 ? null : res.json();
  }

  const postsPath = () => (C.postsPath || "posts").replace(/\/+$/, "");
  const enc = encodeURIComponent;

  async function getFile(path) {
    return gh("/repos/" + state.repo + "/contents/" + path.split("/").map(enc).join("/") + "?ref=" + enc(state.branch));
  }
  async function putFile(path, text, sha, message) {
    const body = { message: message, content: b64encode(text), branch: state.branch };
    if (sha) body.sha = sha;
    return gh("/repos/" + state.repo + "/contents/" + path.split("/").map(enc).join("/"), { method: "PUT", body: body });
  }
  async function deleteFile(path, sha, message) {
    return gh("/repos/" + state.repo + "/contents/" + path.split("/").map(enc).join("/"), {
      method: "DELETE", body: { message: message, sha: sha, branch: state.branch }
    });
  }

  /* ---------- Вход ---------- */
  function setStatus(msg, cls) {
    const el = $("#statusLine");
    el.textContent = msg || "";
    el.className = "status-line" + (cls ? " " + cls : "");
  }

  async function connect(silent) {
    const token = $("#ghToken").value.trim() || state.token;
    const repo = $("#ghRepo").value.trim();
    const branch = $("#ghBranch").value.trim() || "main";
    const msg = $("#loginMsg");
    msg.className = "login-msg";
    if (!token) { msg.textContent = "Вставьте персональный токен GitHub."; msg.classList.add("err"); return; }
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) { msg.textContent = "Репозиторий должен быть в формате владелец/репозиторий."; msg.classList.add("err"); return; }

    state.token = token; state.repo = repo; state.branch = branch;
    msg.textContent = "Проверяем доступ…";
    $("#connectBtn").disabled = true;
    try {
      const info = await gh("/repos/" + repo);
      if (!info) throw new Error("Репозиторий не найден или нет доступа");
      try {
        localStorage.setItem(LS.token, token);
        localStorage.setItem(LS.repo, repo);
        localStorage.setItem(LS.branch, branch);
      } catch (e) {}
      $("#repoLabel").textContent = repo + " · " + branch;
      $("#loginView").hidden = true;
      $("#appView").hidden = false;
      await refreshManifest();
      if (!silent) toast("Подключено к " + repo, "success");
    } catch (err) {
      state.token = "";
      msg.textContent = "Ошибка: " + err.message + ". Проверьте токен (права Contents: Read and write) и имя репозитория.";
      msg.classList.add("err");
      $("#loginView").hidden = false;
      $("#appView").hidden = true;
    } finally {
      $("#connectBtn").disabled = false;
    }
  }

  function logout() {
    state.token = "";
    try { localStorage.removeItem(LS.token); } catch (e) {}
    $("#ghToken").value = "";
    $("#appView").hidden = true;
    $("#loginView").hidden = false;
    $("#loginMsg").textContent = "Токен удалён из браузера.";
    $("#loginMsg").className = "login-msg ok";
  }

  /* ---------- Список постов ---------- */
  async function refreshManifest() {
    const listMsg = $("#listMsg");
    listMsg.textContent = "Загружаем список…";
    try {
      const f = await getFile(postsPath() + "/index.json");
      state.manifest = f ? JSON.parse(b64decode(f.content)) : [];
      if (!Array.isArray(state.manifest)) state.manifest = [];
    } catch (err) {
      // fallback — локальная копия на сайте
      try { state.manifest = await loadJSON("posts/index.json"); }
      catch (e) { state.manifest = []; }
      listMsg.textContent = "Не удалось прочитать список через API: " + err.message;
    }
    sortManifest();
    renderList();
    if (state.manifest.length) listMsg.textContent = "";
    else if (!listMsg.textContent) listMsg.textContent = "Постов пока нет — создайте первый!";
  }

  function sortManifest() {
    state.manifest.sort((a, b) => (b.date || "").localeCompare(a.date || "") || (a.slug || "").localeCompare(b.slug || ""));
  }

  function renderList() {
    const list = $("#postsList");
    list.innerHTML = state.manifest.map(p => {
      const c = safeCover(p.cover);
      return '<button class="post-item' + (state.editing === p.slug ? " active" : "") + '" type="button" data-slug="' + escapeHtml(p.slug) + '">' +
        '<span class="pi-emoji" style="--c1:' + c.from + ';--c2:' + c.to + '">' + escapeHtml(c.emoji) + "</span>" +
        '<span><span class="pi-title">' + escapeHtml(p.title) + '</span><br><span class="pi-date">' + escapeHtml(formatDate(p.date)) + " · " + escapeHtml(p.category || "") + "</span></span></button>";
    }).join("");
  }

  $("#postsList").addEventListener("click", function (e) {
    const item = e.target.closest(".post-item");
    if (item) loadPost(item.dataset.slug);
  });

  /* ---------- Форма ---------- */
  const F = {};
  ["fTitle","fSlug","fDate","fCategory","fEmoji","fTags","fExcerpt","fContent","resultsLabel","resultsMax"].forEach(id => { F[id] = $("#" + id); });

  function todayISO() {
    const d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  function renderCoverPicker() {
    $("#coverPicker").innerHTML = COVER_PRESETS.map((p, i) =>
      '<button class="cover-swatch' + (i === state.coverIdx ? " active" : "") + '" type="button" data-idx="' + i + '" style="--c1:' + p.from + ';--c2:' + p.to + '" aria-label="Градиент ' + (i + 1) + '"></button>'
    ).join("");
  }
  $("#coverPicker").addEventListener("click", function (e) {
    const sw = e.target.closest(".cover-swatch");
    if (!sw) return;
    state.coverIdx = Number(sw.dataset.idx);
    renderCoverPicker();
    saveDraft();
  });

  function addResultRow(model, score, note) {
    const row = document.createElement("div");
    row.className = "result-edit-row";
    row.innerHTML =
      '<input class="r-model" placeholder="Модель, например GPT-5.2" value="' + escapeHtml(model || "") + '">' +
      '<input class="r-score" type="number" step="any" placeholder="Балл" value="' + escapeHtml(score == null ? "" : String(score)) + '">' +
      '<input class="r-note" placeholder="Комментарий (необязательно)" value="' + escapeHtml(note || "") + '">' +
      '<button class="rm-btn" type="button" title="Удалить строку">✕</button>';
    row.querySelector(".rm-btn").addEventListener("click", () => { row.remove(); saveDraft(); });
    $("#resultsRows").appendChild(row);
  }

  function collectResults() {
    const rows = $$("#resultsRows .result-edit-row").map(r => ({
      model: r.querySelector(".r-model").value.trim(),
      score: parseFloat(r.querySelector(".r-score").value),
      note: r.querySelector(".r-note").value.trim()
    })).filter(r => r.model && isFinite(r.score));
    if (!rows.length) return null;
    const res = { label: F.resultsLabel.value.trim() || "Баллы", items: rows };
    const max = parseFloat(F.resultsMax.value);
    if (isFinite(max) && max > 0 && max !== 100) res.max = max;
    return res;
  }

  function collectForm() {
    const preset = COVER_PRESETS[state.coverIdx] || COVER_PRESETS[0];
    const content = F.fContent.value;
    return {
      slug: F.fSlug.value.trim(),
      title: F.fTitle.value.trim(),
      excerpt: F.fExcerpt.value.trim(),
      category: F.fCategory.value.trim() || "Блог",
      tags: F.fTags.value.split(",").map(t => t.trim()).filter(Boolean).slice(0, 8),
      date: F.fDate.value || todayISO(),
      cover: { emoji: F.fEmoji.value.trim() || "📄", from: preset.from, to: preset.to },
      results: collectResults(),
      readingTime: readingTime(content),
      content: content
    };
  }

  function fillForm(p) {
    F.fTitle.value = p.title || "";
    F.fSlug.value = p.slug || "";
    F.fDate.value = p.date || todayISO();
    F.fCategory.value = p.category || (C.categories || ["LLM"])[0];
    F.fEmoji.value = (p.cover && p.cover.emoji) || "🧠";
    F.fTags.value = (p.tags || []).join(", ");
    F.fExcerpt.value = p.excerpt || "";
    F.fContent.value = p.content || "";
    const idx = COVER_PRESETS.findIndex(pr => p.cover && pr.from === p.cover.from && pr.to === p.cover.to);
    state.coverIdx = idx >= 0 ? idx : 0;
    renderCoverPicker();
    $("#resultsRows").innerHTML = "";
    F.resultsLabel.value = (p.results && p.results.label) || "";
    F.resultsMax.value = (p.results && p.results.max) || 100;
    ((p.results && p.results.items) || []).forEach(it => addResultRow(it.model, it.score, it.note));
    updateEditingUI();
  }

  function resetForm() {
    state.editing = null;
    fillForm({ date: todayISO(), cover: { emoji: "🧠" }, category: (C.categories || ["LLM"])[0] });
    try { localStorage.removeItem(LS.draft); } catch (e) {}
    renderList();
    setStatus("");
    switchTab("editor");
  }

  function updateEditingUI() {
    $("#editingBadge").hidden = !state.editing;
    $("#deleteBtn").hidden = !state.editing;
    $("#publishBtn").innerHTML = state.editing ? "💾 Обновить пост" : "🚀 Опубликовать на GitHub";
    $("#editorTitle").textContent = state.editing ? "Редактирование поста" : "Новый пост";
  }

  /* ---------- Черновик (автосохранение) ---------- */
  const saveDraft = debounce(function () {
    if (state.editing) return; // редактирование существующего не трогаем
    try {
      const d = collectForm();
      d._coverIdx = state.coverIdx;
      localStorage.setItem(LS.draft, JSON.stringify(d));
    } catch (e) {}
  }, 600);

  function restoreDraft() {
    try {
      const raw = localStorage.getItem(LS.draft);
      if (!raw) return false;
      const d = JSON.parse(raw);
      if (!d.title && !d.content) return false;
      state.coverIdx = d._coverIdx || 0;
      fillForm(d);
      toast("Черновик восстановлен");
      return true;
    } catch (e) { return false; }
  }

  /* ---------- Загрузка поста для редактирования ---------- */
  async function loadPost(slug) {
    setStatus("Загружаем пост «" + slug + "»…");
    try {
      const f = await getFile(postsPath() + "/" + slug + ".json");
      if (!f) throw new Error("файл не найден в репозитории");
      const p = JSON.parse(b64decode(f.content));
      state.editing = slug;
      fillForm(p);
      renderList();
      switchTab("editor");
      setStatus("Редактируется «" + p.title + "». Сохранение перезапишет файл в репозитории.");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      toast("Не удалось загрузить пост: " + err.message, "error");
      setStatus("");
    }
  }

  /* ---------- Публикация ---------- */
  async function publish() {
    if (state.busy) return;
    const p = collectForm();
    if (!p.title) { toast("Укажите заголовок", "error"); F.fTitle.focus(); return; }
    if (!p.slug) p.slug = slugify(p.title);
    if (!/^[a-z0-9-]+$/.test(p.slug)) { toast("Slug: только латиница в нижнем регистре, цифры и дефис", "error"); F.fSlug.focus(); return; }
    if (!p.content.trim()) { toast("Напишите текст поста", "error"); F.fContent.focus(); return; }
    F.fSlug.value = p.slug;

    const exists = state.manifest.some(m => m.slug === p.slug);
    if (exists && state.editing !== p.slug) {
      if (!confirm("Пост со slug «" + p.slug + "» уже существует. Перезаписать его?")) return;
    }

    state.busy = true;
    $("#publishBtn").disabled = true;
    try {
      setStatus("1/2 · Публикуем файл поста…");
      const postPath = postsPath() + "/" + p.slug + ".json";
      const oldPost = await getFile(postPath);
      const postJson = JSON.stringify(p, null, 2);
      await putFile(postPath, postJson, oldPost && oldPost.sha, (oldPost ? "post: update " : "post: add ") + p.slug);

      setStatus("2/2 · Обновляем список постов…");
      const idxPath = postsPath() + "/index.json";
      const oldIdx = await getFile(idxPath);
      let manifest = [];
      try { manifest = oldIdx ? JSON.parse(b64decode(oldIdx.content)) : []; } catch (e) { manifest = []; }
      if (!Array.isArray(manifest)) manifest = [];
      const entry = { slug: p.slug, title: p.title, excerpt: p.excerpt, category: p.category, tags: p.tags, date: p.date, cover: p.cover, readingTime: p.readingTime };
      manifest = manifest.filter(m => m.slug !== p.slug);
      manifest.unshift(entry);
      manifest.sort((a, b) => (b.date || "").localeCompare(a.date || ""));
      await putFile(idxPath, JSON.stringify(manifest, null, 2), oldIdx && oldIdx.sha, "posts: update index (" + p.slug + ")");

      state.manifest = manifest;
      state.editing = p.slug;
      try { localStorage.removeItem(LS.draft); } catch (e) {}
      sortManifest(); renderList(); updateEditingUI();
      const url = new URL("post.html?id=" + p.slug, location.href).href;
      setStatus("Готово! GitHub Pages обновит сайт в течение ~1 минуты.", "ok");
      toast("Пост опубликован 🎉", "success");
      window.open(url, "_blank", "noopener");
    } catch (err) {
      setStatus("Ошибка публикации: " + err.message, "err");
      toast("Ошибка: " + err.message, "error");
    } finally {
      state.busy = false;
      $("#publishBtn").disabled = false;
    }
  }

  async function removePost() {
    if (!state.editing || state.busy) return;
    const slug = state.editing;
    const meta = state.manifest.find(m => m.slug === slug);
    if (!confirm("Удалить пост «" + (meta ? meta.title : slug) + "»?\nФайл будет удалён из репозитория. Действие нельзя отменить.")) return;
    state.busy = true;
    $("#deleteBtn").disabled = true;
    try {
      setStatus("Удаляем файл поста…");
      const f = await getFile(postsPath() + "/" + slug + ".json");
      if (f) await deleteFile(postsPath() + "/" + slug + ".json", f.sha, "post: delete " + slug);
      setStatus("Обновляем список…");
      const idx = await getFile(postsPath() + "/index.json");
      let manifest = [];
      try { manifest = idx ? JSON.parse(b64decode(idx.content)) : []; } catch (e) {}
      manifest = (Array.isArray(manifest) ? manifest : []).filter(m => m.slug !== slug);
      await putFile(postsPath() + "/index.json", JSON.stringify(manifest, null, 2), idx && idx.sha, "posts: remove " + slug + " from index");
      state.manifest = manifest;
      resetForm();
      renderList();
      setStatus("Пост удалён. Pages обновится через ~1 минуту.", "ok");
      toast("Пост удалён", "success");
    } catch (err) {
      setStatus("Ошибка удаления: " + err.message, "err");
      toast("Ошибка: " + err.message, "error");
    } finally {
      state.busy = false;
      $("#deleteBtn").disabled = false;
    }
  }

  /* ---------- Экспорт / импорт ---------- */
  function exportJSON() {
    const p = collectForm();
    if (!p.slug) p.slug = slugify(p.title || "post");
    const blob = new Blob([JSON.stringify(p, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = p.slug + ".json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast("JSON скачан — его можно положить в posts/ вручную");
  }

  function importJSON(file) {
    const reader = new FileReader();
    reader.onload = function () {
      try {
        const p = JSON.parse(reader.result);
        if (!p.title || !p.content) throw new Error("в файле нет title/content");
        state.editing = null;
        fillForm(p);
        renderList();
        toast("Пост импортирован в редактор", "success");
      } catch (err) { toast("Не удалось импортировать: " + err.message, "error"); }
    };
    reader.readAsText(file);
  }

  /* ---------- Markdown-тулбар ---------- */
  function wrapSel(before, after, placeholder) {
    const ta = F.fContent;
    const s = ta.selectionStart, e = ta.selectionEnd;
    const sel = ta.value.slice(s, e) || placeholder || "";
    ta.setRangeText(before + sel + after, s, e, "select");
    ta.focus();
    saveDraft();
  }
  function insertBlock(text) {
    const ta = F.fContent;
    const s = ta.selectionStart;
    const needsNL = s > 0 && ta.value[s - 1] !== "\n";
    ta.setRangeText((needsNL ? "\n\n" : "") + text + "\n", s, ta.selectionEnd, "end");
    ta.focus();
    saveDraft();
  }
  const MD_ACTIONS = {
    h2: () => insertBlock("## Заголовок раздела"),
    h3: () => insertBlock("### Подзаголовок"),
    bold: () => wrapSel("**", "**", "жирный текст"),
    italic: () => wrapSel("*", "*", "курсив"),
    strike: () => wrapSel("~~", "~~", "зачёркнуто"),
    code: () => wrapSel("`", "`", "код"),
    codeblock: () => insertBlock("```python\nprint('Привет, ИИ!')\n```"),
    link: () => wrapSel("[", "](https://example.com)", "текст ссылки"),
    ul: () => insertBlock("- Первый пункт\n- Второй пункт\n- Третий пункт"),
    ol: () => insertBlock("1. Первый шаг\n2. Второй шаг\n3. Третий шаг"),
    quote: () => insertBlock("> Вердикт: ваша цитата или вывод."),
    table: () => insertBlock("| Модель | Балл |\n| --- | --- |\n| GPT-5.2 | 90 |\n| Claude Opus 4.5 | 92 |"),
    hr: () => insertBlock("---")
  };
  $("#mdToolbar").addEventListener("click", function (e) {
    const btn = e.target.closest("button[data-md]");
    if (btn && MD_ACTIONS[btn.dataset.md]) MD_ACTIONS[btn.dataset.md]();
  });

  /* ---------- Вкладки и предпросмотр ---------- */
  function switchTab(tab) {
    $("#tabEditor").classList.toggle("active", tab === "editor");
    $("#tabPreview").classList.toggle("active", tab === "preview");
    $("#editorPane").hidden = tab !== "editor";
    $("#previewPane").hidden = tab !== "preview";
    if (tab === "preview") renderPreview();
  }
  function renderPreview() {
    const p = collectForm();
    $("#pvCover").innerHTML = coverHTML(p.cover, p.category);
    $("#pvTitle").textContent = p.title || "Без заголовка";
    $("#pvMeta").innerHTML = "<span>" + escapeHtml(formatDate(p.date)) + "</span><span>·</span><span>" + p.readingTime + " мин чтения</span>";
    $("#pvLead").textContent = p.excerpt || "";
    $("#pvResults").innerHTML = renderResults(p.results, "Результаты теста");
    $("#pvContent").innerHTML = renderMarkdown(p.content) || '<p style="color:var(--text-3)">Текст пока пуст…</p>';
    animateResults($("#pvResults"));
  }

  /* ---------- Инициализация ---------- */
  function init() {
    // категории
    const cats = C.categories || ["LLM", "Код", "Изображения", "Бенчмарки", "Гайды"];
    F.fCategory.innerHTML = cats.map(c => '<option value="' + escapeHtml(c) + '">' + escapeHtml(c) + "</option>").join("");
    F.fDate.value = todayISO();
    renderCoverPicker();

    // значения из конфига / localStorage
    let stored = {};
    try {
      stored = {
        token: localStorage.getItem(LS.token) || "",
        repo: localStorage.getItem(LS.repo) || "",
        branch: localStorage.getItem(LS.branch) || ""
      };
    } catch (e) {}
    const cfgRepo = C.repo && !/^your-name\//.test(C.repo) ? C.repo : "";
    $("#ghRepo").value = stored.repo || cfgRepo;
    $("#ghBranch").value = stored.branch || C.branch || "main";
    state.token = stored.token;

    $("#connectBtn").addEventListener("click", () => connect(false));
    $("#ghToken").addEventListener("keydown", e => { if (e.key === "Enter") connect(false); });
    $("#logoutBtn").addEventListener("click", logout);
    $("#newPostBtn").addEventListener("click", resetForm);
    $("#publishBtn").addEventListener("click", publish);
    $("#deleteBtn").addEventListener("click", removePost);
    $("#exportBtn").addEventListener("click", exportJSON);
    $("#importBtn").addEventListener("click", () => $("#importFile").click());
    $("#importFile").addEventListener("change", function () { if (this.files[0]) importJSON(this.files[0]); this.value = ""; });
    $("#addResultBtn").addEventListener("click", () => { addResultRow("", "", ""); saveDraft(); });
    $("#tabEditor").addEventListener("click", () => switchTab("editor"));
    $("#tabPreview").addEventListener("click", () => switchTab("preview"));

    // авто-slug из заголовка (пока slug не тронут вручную)
    let slugTouched = false;
    F.fSlug.addEventListener("input", () => { slugTouched = true; saveDraft(); });
    F.fTitle.addEventListener("input", () => {
      if (!slugTouched && !state.editing) F.fSlug.value = slugify(F.fTitle.value);
      saveDraft();
    });
    $("#editorPane").addEventListener("input", saveDraft);

    // Ctrl+S — сохранить черновик
    document.addEventListener("keydown", function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        try { localStorage.setItem(LS.draft, JSON.stringify(Object.assign(collectForm(), { _coverIdx: state.coverIdx }))); } catch (err) {}
        toast("Черновик сохранён в браузере", "success");
      }
    });

    updateEditingUI();
    if (!restoreDraft()) resetForm();

    // автовход по сохранённому токену
    if (stored.token && $("#ghRepo").value) {
      $("#ghToken").value = stored.token;
      connect(true);
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
