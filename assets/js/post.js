/* ============================================================
   НейроПолигон — страница поста: рендер, результаты, giscus
   ============================================================ */
(function () {
  "use strict";
  const C = window.SITE_CONFIG || {};

  function giscusTheme() { return getTheme() === "dark" ? "dark" : "light"; }

  function noticeHTML(title, text, btn) {
    return '<div class="giscus-notice"><div class="big">💬</div><h3>' + escapeHtml(title) + "</h3><p>" + text + "</p>" + (btn || "") + "</div>";
  }

  function initComments(slug) {
    const box = $("#giscusBox");
    const g = C.giscus || {};
    const configured = g.repo && g.repoId && g.categoryId && !/^your-name\//.test(g.repo);
    if (!configured) {
      box.innerHTML = noticeHTML(
        "Комментарии через giscus",
        "Владелец сайта ещё не подключил giscus. Настройка занимает 5 минут: включите Discussions в репозитории, установите приложение giscus и заполните <code>assets/js/config.js</code> (инструкция в README.md).",
        '<a class="btn btn-grad-border btn-sm" href="https://giscus.app" target="_blank" rel="noopener"><span class="grad-text">Открыть giscus.app →</span></a>'
      );
      return;
    }
    const s = document.createElement("script");
    s.src = "https://giscus.app/client.js";
    s.async = true;
    s.crossOrigin = "anonymous";
    const attrs = {
      "data-repo": g.repo,
      "data-repo-id": g.repoId,
      "data-category": g.category || "Announcements",
      "data-category-id": g.categoryId,
      "data-mapping": "specific",
      "data-term": slug,
      "data-strict": "1",
      "data-reactions-enabled": g.reactionsEnabled || "1",
      "data-emit-metadata": "0",
      "data-input-position": g.inputPosition || "top",
      "data-theme": giscusTheme(),
      "data-lang": g.lang || "ru",
      "data-loading": "lazy"
    };
    Object.keys(attrs).forEach(k => s.setAttribute(k, attrs[k]));
    s.onerror = function () {
      box.innerHTML = noticeHTML(
        "Не удалось загрузить комментарии",
        "giscus требует доступа к интернету и github.com. Проверьте соединение и настройки в <code>assets/js/config.js</code>.",
        '<button class="btn btn-grad-border btn-sm" type="button" onclick="location.reload()"><span class="grad-text">Попробовать снова</span></button>'
      );
    };
    box.appendChild(s);

    // Синхронизация темы с сайтом
    window.addEventListener("themechange", function () {
      const frame = document.querySelector("iframe.giscus-frame");
      if (frame) frame.contentWindow.postMessage({ giscus: { setConfig: { theme: giscusTheme() } } }, "https://giscus.app");
    });
  }

  function renderShare(post) {
    const url = location.href;
    const t = encodeURIComponent(post.title + " — " + (C.name || "НейроПолигон"));
    const u = encodeURIComponent(url);
    $("#shareTg").href = "https://t.me/share/url?url=" + u + "&text=" + t;
    $("#shareX").href = "https://twitter.com/intent/tweet?url=" + u + "&text=" + t;
    $("#shareCopy").addEventListener("click", async function () {
      const ok = await copyText(url);
      toast(ok ? "Ссылка скопирована" : "Не удалось скопировать", ok ? "success" : "error");
    });
  }

  function renderRelated(post, manifest) {
    const others = manifest.filter(p => p.slug !== post.slug);
    let related = others.filter(p => p.category === post.category);
    if (related.length < 3) {
      related = related.concat(others.filter(p => p.category !== post.category));
    }
    related = related.slice(0, 3);
    if (!related.length) { $("#relatedSection").hidden = true; return; }
    $("#relatedGrid").innerHTML = related.map(p => postCardHTML(p)).join("");
  }

  function showNotFound() {
    $("#postSkeleton").hidden = true;
    $("#postArticle").hidden = true;
    $("#relatedSection").hidden = true;
    $("#comments").hidden = true;
    $("#notFound").hidden = false;
    document.title = "Пост не найден — " + (C.name || "НейроПолигон");
  }

  async function init() {
    const slug = new URLSearchParams(location.search).get("id");
    if (!slug || !/^[a-z0-9-]+$/i.test(slug)) { showNotFound(); return; }

    let post;
    try {
      post = await loadJSON("posts/" + encodeURIComponent(slug) + ".json");
    } catch (e) { console.error(e); showNotFound(); return; }

    document.title = post.title + " — " + (C.name || "НейроПолигон");
    const md = $('meta[name="description"]'); if (md) md.setAttribute("content", post.excerpt || "");

    const rt = post.readingTime || readingTime(post.content);
    $("#postMeta").innerHTML =
      '<span class="cat-badge">' + escapeHtml(post.category || "Блог") + "</span>" +
      "<span>" + escapeHtml(formatDate(post.date)) + "</span><span>·</span><span>" + rt + " мин чтения</span>";
    $("#postTitle").textContent = post.title;
    $("#postLead").textContent = post.excerpt || "";
    $("#postCover").outerHTML = coverHTML(post.cover, null, "post-cover");

    const resultsHTML = renderResults(post.results, "Результаты теста");
    $("#postResults").innerHTML = resultsHTML;

    $("#postContent").innerHTML = renderMarkdown(post.content);
    animateResults($("#postResults"));

    $("#postTags").innerHTML = (post.tags || []).map(t => '<span class="tag">#' + escapeHtml(t) + "</span>").join("");

    const author = C.author || {};
    $("#authorAva").textContent = author.emoji || "🤖";
    $("#authorName").textContent = author.name || "Редакция";
    $("#authorBio").textContent = author.bio || "";

    renderShare(post);
    initComments(slug);

    $("#postSkeleton").hidden = true;
    $("#postArticle").hidden = false;

    try {
      const manifest = await loadJSON("posts/index.json");
      renderRelated(post, manifest);
    } catch (e) { $("#relatedSection").hidden = true; }

    // Прогресс чтения
    const bar = $("#progressBar");
    const onScroll = function () {
      const h = document.documentElement;
      const max = h.scrollHeight - h.clientHeight;
      bar.style.width = (max > 0 ? (h.scrollTop / max) * 100 : 0) + "%";
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
