/* ============================================================
   НейроПолигон — лёгкий Markdown-рендерер (без зависимостей)
   Поддержка: заголовки, списки, таблицы, цитаты, код-блоки,
   изображения, ссылки, жирный/курсив/зачёркнутый, inline-код.
   Весь HTML экранируется — сырой HTML в постах не исполняется.
   ============================================================ */
(function () {
  "use strict";

  function sanitizeUrl(u) {
    const url = String(u || "").trim();
    if (/^data:image\//i.test(url)) return url;
    try {
      const parsed = new URL(url, location.href);
      if (["http:", "https:", "mailto:"].includes(parsed.protocol)) return url;
    } catch (e) { /* невалидный URL */ }
    return "#";
  }

  function inline(text, stash) {
    let s = escapeHtml(text);
    // inline-код защищаем от дальнейшего форматирования
    s = s.replace(/`([^`\n]+)`/g, function (m, code) {
      stash.push("<code>" + code + "</code>");
      return "\u0000C" + (stash.length - 1) + "\u0000";
    });
    // изображения
    s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;[^&]*&quot;)?\)/g, function (m, alt, url) {
      return '<img src="' + escapeHtml(sanitizeUrl(url)) + '" alt="' + alt + '" loading="lazy">';
    });
    // ссылки
    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+&quot;[^&]*&quot;)?\)/g, function (m, label, url) {
      const safe = escapeHtml(sanitizeUrl(url));
      const external = /^https?:/i.test(safe) && !safe.startsWith(location.origin);
      return '<a href="' + safe + '"' + (external ? ' target="_blank" rel="noopener"' : "") + ">" + label + "</a>";
    });
    s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    s = s.replace(/__([^_]+)__/g, "<strong>$1</strong>");
    s = s.replace(/\*([^*\n]+)\*/g, "<em>$1</em>");
    s = s.replace(/(^|[\s(])_([^_\n]+)_(?=$|[\s).,!?;:])/g, "$1<em>$2</em>");
    s = s.replace(/~~([^~]+)~~/g, "<del>$1</del>");
    return s;
  }

  function restore(s, stash) {
    return s.replace(/\u0000C(\d+)\u0000/g, function (m, i) { return stash[Number(i)]; });
  }

  function headingId(text) {
    return "h-" + slugify(text.replace(/[*_`~]/g, ""));
  }

  function splitRow(row) {
    let r = row.trim();
    if (r.startsWith("|")) r = r.slice(1);
    if (r.endsWith("|")) r = r.slice(0, -1);
    return r.split("|").map(c => c.trim());
  }

  window.renderMarkdown = function (src) {
    if (!src) return "";
    src = String(src).replace(/\r\n?/g, "\n");

    // 1. Вырезаем fenced-код до экранирования
    const blocks = [];
    src = src.replace(/```([\w+#.-]*)[ \t]*\n([\s\S]*?)```/g, function (m, lang, code) {
      blocks.push({ lang: lang || "", code: code.replace(/\n$/, "") });
      return "\u0000B" + (blocks.length - 1) + "\u0000";
    });

    const lines = src.split("\n");
    const out = [];
    const stash = [];
    let para = [];
    let i = 0;

    function flushPara() {
      if (!para.length) return;
      const html = restore(inline(para.join("\n"), stash), stash).replace(/\n/g, "<br>");
      out.push("<p>" + html + "</p>");
      para = [];
    }

    while (i < lines.length) {
      const line = lines[i];

      // код-блок
      let m = line.match(/^\u0000B(\d+)\u0000\s*$/);
      if (m) {
        flushPara();
        const b = blocks[Number(m[1])];
        out.push('<div class="codeblock"><div class="codeblock-head"><span>' +
          escapeHtml(b.lang || "code") +
          '</span><button class="copy-btn" type="button">Копировать</button></div><pre><code>' +
          escapeHtml(b.code) + "</code></pre></div>");
        i++; continue;
      }

      // пустая строка
      if (/^\s*$/.test(line)) { flushPara(); i++; continue; }

      // заголовок
      m = line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
      if (m) {
        flushPara();
        const level = Math.max(2, Math.min(m[1].length, 6)); // ## → h2; # тоже h2 (h1 занят заголовком поста)
        const text = restore(inline(m[2], stash), stash);
        const id = headingId(m[2]);
        out.push("<h" + level + ' id="' + id + '">' + text +
          '<a class="h-anchor" href="#' + id + '" aria-label="Ссылка на раздел">#</a></h' + level + ">");
        i++; continue;
      }

      // горизонтальная линия
      if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) { flushPara(); out.push("<hr>"); i++; continue; }

      // цитата
      if (/^\s*>\s?/.test(line)) {
        flushPara();
        const buf = [];
        while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
          buf.push(lines[i].replace(/^\s*>\s?/, "")); i++;
        }
        const html = restore(inline(buf.join("\n"), stash), stash).replace(/\n/g, "<br>");
        out.push("<blockquote><p>" + html + "</p></blockquote>");
        continue;
      }

      // таблица
      if (line.includes("|") && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}[-\s:|]*\|?\s*$/.test(lines[i + 1]) && lines[i + 1].includes("-")) {
        flushPara();
        const head = splitRow(line);
        i += 2;
        const rows = [];
        while (i < lines.length && lines[i].includes("|") && !/^\s*$/.test(lines[i])) {
          rows.push(splitRow(lines[i])); i++;
        }
        let t = '<div class="table-wrap"><table><thead><tr>' +
          head.map(c => "<th>" + restore(inline(c, stash), stash) + "</th>").join("") +
          "</tr></thead><tbody>" +
          rows.map(r => "<tr>" + head.map((_, ci) => "<td>" + restore(inline(r[ci] || "", stash), stash) + "</td>").join("") + "</tr>").join("") +
          "</tbody></table></div>";
        out.push(t);
        continue;
      }

      // списки
      m = line.match(/^\s*([-*+]|\d+[.)])\s+(.+)$/);
      if (m) {
        flushPara();
        const ordered = /\d/.test(m[1]);
        const items = [];
        while (i < lines.length) {
          const lm = lines[i].match(/^\s*([-*+]|\d+[.)])\s+(.+)$/);
          if (!lm || /\d/.test(lm[1]) !== ordered) break;
          items.push(lm[2]); i++;
        }
        const tag = ordered ? "ol" : "ul";
        out.push("<" + tag + ">" + items.map(it => "<li>" + restore(inline(it, stash), stash) + "</li>").join("") + "</" + tag + ">");
        continue;
      }

      // обычная строка → абзац
      para.push(line);
      i++;
    }
    flushPara();
    return out.join("\n");
  };
})();
