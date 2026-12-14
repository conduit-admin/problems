/* Банки задач — подборка задач по фильтрам.

   Сборки нет: страница читает data/banki.json, который пишет скрипт
   выкладки в knowledge (.claude/meta/push-banki.py) из папок
   tutoring/bank/<тема>/; здесь всё только показывается.

   С 01.12.2026 (владелец) сайт — одна страница: фильтры и кнопка
   «Выдать», под ней список задач. Разделов по банкам и вкладок больше нет.
   Фильтры:
     Откуда     перечневые олимпиады, ВсОШ или сборники — поле gruppa банка;
     Источник   в перечнях — олимпиада (банк), во ВсОШ — этап (поле etap
                источника), в сборниках — сборник (банк);
     Класс      поле klassy записи; задача без классов подходит к любому;
     Годы       поле year записи — год конца учебного года;
     Мысли     номера из поля «Мысль», хотя бы один или все выбранные;
     Тема, Сложность — поля tema и slozhnost записи; пока не проставлены,
                фильтр скрыт.
   Внутри строки выбранное складывается через «или», строки между собой —
   через «и». Ничего не выбрано — значит, любое.

   Адрес помнит выданную подборку и открывает её же:
     #?g=vsosh&o=final,regional&k=10,11&y=2015-2026&t=…&s=…
     #ФТ-2026-в1-7          одна задача по ссылке, раскрыта
   Старые адреса — «#parametr», «#parametr/ommo», «#parametr/<код>» —
   ведут в ту же подборку или к той же задаче.

   Формулы — KaTeX, разметка — marked, как на «Лучезарности» и сайте курса:
   формулы вынимаются до разбора markdown, иначе подчёркивания в них marked
   принял бы за курсив. */
(function () {
  "use strict";

  var DATA = null, TASKS = [], BYCODE = Object.create(null);
  var PAGE = 30;

  var GROUPS = [
    ["perechen", "Перечни", "Олимпиада"],
    ["vsosh", "ВсОШ", "Этап"],
    ["sborniki", "Сборники", "Сборник"]
  ];
  var ETAPY = ["школьный", "муниципальный", "региональный", "заключительный"];
  var ETAP_KEY = { "школьный": "school", "муниципальный": "municipal",
                   "региональный": "regional", "заключительный": "final" };

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function plural(n, one, few, many) {
    var m10 = n % 10, m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return one;
    if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
    return many;
  }

  function cnt(n, one, few, many) { return n + " " + plural(n, one, few, many); }

  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  /* ── markdown с формулами ──────────────────────────────── */
  function splitCode(src) {
    return src.split(/(```[\s\S]*?```|`[^`\n]*`)/);
  }

  function attr(s) {
    return s.replace(/&/g, "&amp;").replace(/"/g, "&quot;")
      .replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  /* Формула уходит в атрибут пустого span: внутри тега marked её
     не трогает. Текстом span заполняется уже после разбора. */
  function extractMath(text) {
    text = text.replace(/\$\$([\s\S]+?)\$\$/g, function (_, tex) {
      return '<span class="math" data-d="1" data-tex="' + attr(tex) + '"></span>';
    });
    return text.replace(/\$([^\$\n]+?)\$/g, function (_, tex) {
      return '<span class="math" data-tex="' + attr(tex) + '"></span>';
    });
  }

  /* Пока карточка далеко от экрана, формула лежит исходником, «$…$»:
     так её находит поиск браузера по странице. KaTeX верстает её, когда
     карточка подъезжает к экрану (см. later). */
  function rawMath(host) {
    host.querySelectorAll("span.math").forEach(function (node) {
      var d = node.dataset.d ? "$$" : "$";
      node.textContent = d + node.dataset.tex + d;
    });
  }

  function typeset(root) {
    if (!window.katex) return;
    root.querySelectorAll("span.math:not(.done)").forEach(function (node) {
      node.classList.add("done");
      try {
        window.katex.render(node.dataset.tex, node,
          { displayMode: !!node.dataset.d, throwOnError: false });
      } catch (e) { /* остаётся исходник */ }
    });
  }

  var watcher = "IntersectionObserver" in window ? new IntersectionObserver(function (list) {
    list.forEach(function (en) {
      if (!en.isIntersecting) return;
      typeset(en.target);
      watcher.unobserve(en.target);
    });
  }, { rootMargin: "1500px 0px" }) : null;

  function later(node) {
    if (watcher) watcher.observe(node);
    else typeset(node);
  }

  function prepare(src) {
    var parts = splitCode(src);
    for (var i = 0; i < parts.length; i += 2) parts[i] = extractMath(parts[i]);
    return parts.join("");
  }

  /* Рисунок, который ещё не перенесён в банк картинкой, стоит в тексте
     пометкой «[рисунок: файл.pdf, с. 2 — что на нём]». Имя файла
     и страница читателю сайта ни к чему: остаётся плашка «Рисунок»
     и описание, если оно есть. */
  function figMarks(src) {
    return src.replace(/\[рисун[а-я]*:\s*([^\]]*)\]/g, function (_, inner) {
      var i = inner.indexOf(" — ");
      var what = i >= 0 ? inner.slice(i + 3).replace(/\s+/g, " ").trim() : "";
      return '<span class="fig-miss"><span class="fig-miss-tag">рисунок</span>' +
        (what ? " " + what : "") + "</span>";
    });
  }

  function md(src, cls) {
    var host = el("div", cls || "md");
    if (!window.marked) {
      host.appendChild(el("pre", "md-raw", src));
      return host;
    }
    host.innerHTML = window.marked.parse(prepare(figMarks(src)), { gfm: true, breaks: false });
    rawMath(host);
    /* Рисунки задач — файлы data/img/<тема>/, грузятся, когда карточка
       подъезжает к экрану. */
    host.querySelectorAll("img").forEach(function (im) {
      im.loading = "lazy";
      im.decoding = "async";
      if (!im.alt) im.alt = "Рисунок к задаче";
      if (im.closest("a")) return;
      var zoom = el("button", "bz-zoom");
      zoom.type = "button";
      zoom.setAttribute("aria-label", "Увеличить рисунок. " + im.alt);
      im.replaceWith(zoom);
      zoom.appendChild(im);
      zoom.addEventListener("click", function () {
        var dialog = el("dialog", "bz-picture");
        dialog.setAttribute("aria-label", im.alt);
        var close = el("button", "pill pill-sm", "Закрыть");
        close.type = "button";
        var picture = im.cloneNode();
        picture.loading = "eager";
        dialog.append(close, picture);
        document.body.appendChild(dialog);
        dialog.addEventListener("click", function () { dialog.close(); });
        dialog.addEventListener("close", function () { dialog.remove(); });
        dialog.showModal();
      });
    });
    host.querySelectorAll("table").forEach(function (t) {
      var wrap = el("div", "tbl");
      t.parentNode.insertBefore(wrap, t);
      wrap.appendChild(t);
    });
    host.querySelectorAll("a[href^='http']").forEach(function (a) {
      a.target = "_blank";
      a.rel = "noopener";
    });
    return host;
  }

  /* Одна строка без абзаца вокруг — для справки внизу карточки. */
  function mdLine(src, host) {
    if (!window.marked) { host.textContent = src; return; }
    host.innerHTML = window.marked.parseInline(prepare(figMarks(src.replace(/\n/g, " "))), { gfm: true });
    rawMath(host);
  }

  /* ── данные ─────────────────────────────────────────────── */

  // Названия из указателя «Теория чисел: мысли».
  var THOUGHTS = {
    "М1": "Чётность",
    "М2": "Двойной подсчёт",
    "М3": "Исключение неизвестного",
    "М4": "Границы кратного или остатка",
    "М5": "Произведение",
    "М6": "Одинаковые остатки",
    "М7": "Инвариант по модулю",
    "М8": "Число групп по остаткам",
    "М9": "Степени по малому модулю",
    "М10": "Замена сравнимым",
    "М11": "Период остатков",
    "М12": "Спуск",
    "М13": "Парные делители"
  };

  function thoughts(entry) {
    var codes = new Set();
    entry.pole.forEach(function (field) {
      if (field[0] !== "Мысль") return;
      // После названия модуля могут идти несколько номеров и пояснение.
      field[1].split(/[^\p{L}\p{N}]+/u).forEach(function (word) {
        if (Object.hasOwn(THOUGHTS, word)) codes.add(word);
      });
    });
    return Array.from(codes);
  }

  /* Все задачи всех банков — одним списком. У задачи: банк, источник,
     запись и вычисленное для фильтров. «Другие источники» темы
     (ДВИ, problems.ru у параметров) идут в тот же сборник. Задачи книг
     и конспекты пока не показываются (владелец, 01.12.2026). */
  function flatten() {
    var order = {};
    GROUPS.forEach(function (g, i) { order[g[0]] = i; });
    DATA.banki.forEach(function (b) {
      var g = order[b.gruppa] != null ? b.gruppa : "sborniki";
      b.gruppa = g;
      (b.sources || []).concat(b.drugie || []).forEach(function (s) {
        s.entries.forEach(function (e, i) {
          var t = {
            b: b, s: s, e: e, i: TASKS.length,
            g: g,
            o: g === "vsosh" ? (ETAP_KEY[s.etap] || s.etap || b.id) : b.id,
            year: e.year || 0,
            k: e.klassy || [],
            tema: e.tema || [],
            m: thoughts(e),
            sl: e.slozhnost || ""
          };
          TASKS.push(t);
          BYCODE[e.code] = t;
        });
      });
    });
  }

  /* Значения второй строки фильтра: олимпиады, этапы или сборники
     выбранной группы, по порядку первого появления; этапы — по ходу ВсОШ. */
  function optionsO(g) {
    var seen = {}, out = [];
    TASKS.forEach(function (t) {
      if (t.g !== g || seen[t.o]) return;
      seen[t.o] = 1;
      var name = t.b.razdel || t.b.title;
      if (g === "vsosh") name = cap(t.s.etap || name);
      out.push([t.o, name]);
    });
    if (g === "vsosh") {
      out.sort(function (x, y) {
        return ETAPY.indexOf(x[1].toLowerCase()) - ETAPY.indexOf(y[1].toLowerCase());
      });
    }
    return out;
  }

  function distinct(pick) {
    var seen = {}, out = [];
    TASKS.forEach(function (t) {
      [].concat(pick(t)).forEach(function (v) {
        if (v === "" || v == null || seen[v]) return;
        seen[v] = 1;
        out.push(v);
      });
    });
    return out;
  }

  /* ── фильтр ─────────────────────────────────────────────── */
  function blankF() { return { q: "", g: "", o: [], k: [], y1: 0, y2: 0, t: [], s: [], m: [], all: false }; }

  var F = blankF();

  function anyIn(list, sel) {
    if (!sel.length) return true;
    for (var i = 0; i < list.length; i++) if (sel.indexOf(list[i]) >= 0) return true;
    return false;
  }

  function normalize(value) {
    return value.toLowerCase().replace(/ё/g, "е").replace(/[‐‑–—−]/g, "-");
  }

  // Кэшируем совпадение для всех счётчиков одного запроса.
  function matches(t, query) {
    if (t.query !== query) {
      if (!t.search) t.search = normalize([t.e.code, t.s.name, t.b.title, t.e.cond].join(" "));
      var q = normalize(query).replace(/^#/, "");
      t.match = q.split(/\s+/).every(function (word) { return t.search.includes(word); });
      t.query = query;
    }
    return t.match;
  }

  /* Подходит ли задача к фильтру; skip — какую строку не учитывать
     (для чисел на её же пилюлях). */
  function fits(t, f, skip) {
    if (f.q && !matches(t, f.q)) return false;
    if (skip !== "g" && f.g && t.g !== f.g) return false;
    if (skip !== "g" && skip !== "o" && f.o.length && f.o.indexOf(t.o) < 0) return false;
    if (skip !== "k" && f.k.length && t.k.length && !anyIn(t.k, f.k)) return false;
    if (skip !== "y") {
      if (f.y1 && t.year && t.year < f.y1) return false;
      if (f.y2 && t.year && t.year > f.y2) return false;
    }
    if (skip !== "m" && f.m.length) {
      if (f.all ? !f.m.every(function (v) { return t.m.includes(v); }) : !anyIn(t.m, f.m)) return false;
    }
    if (skip !== "t" && f.t.length && !anyIn(t.tema, f.t)) return false;
    if (skip !== "s" && f.s.length && f.s.indexOf(t.sl) < 0) return false;
    return true;
  }

  function pick(f) {
    var out = TASKS.filter(function (t) { return fits(t, f); });
    /* Сначала новое: подборку обычно собирают из свежих лет. */
    out.sort(function (x, y) { return (y.year - x.year) || (x.i - y.i); });
    return out;
  }

  /* ── адрес ─────────────────────────────────────────────── */
  function dec(s) {
    try { return decodeURIComponent(s); } catch (e) { return s; }
  }

  function hashOfF(f) {
    var p = [];
    if (f.q) p.push("q=" + encodeURIComponent(f.q));
    if (f.g) p.push("g=" + f.g);
    if (f.o.length) p.push("o=" + f.o.map(encodeURIComponent).join(","));
    if (f.k.length) p.push("k=" + f.k.join(","));
    if (f.y1 || f.y2) p.push("y=" + (f.y1 || "") + "-" + (f.y2 || ""));
    if (f.t.length) p.push("t=" + f.t.map(encodeURIComponent).join(","));
    if (f.s.length) p.push("s=" + f.s.map(encodeURIComponent).join(","));
    if (f.m.length) {
      p.push("m=" + f.m.map(function (v) { return v.slice(1); }).join(","));
      if (f.all) p.push("all=1");
    }
    return "#?" + p.join("&");
  }

  function parseF(q) {
    var f = blankF();
    q.split("&").forEach(function (kv) {
      var i = kv.indexOf("=");
      if (i < 0) return;
      var k = kv.slice(0, i), v = kv.slice(i + 1);
      var list = v ? v.split(",").map(dec).filter(Boolean) : [];
      if (k === "q") f.q = dec(v).trim();
      else if (k === "g" && GROUPS.some(function (g) { return g[0] === v; })) f.g = v;
      else if (k === "o") f.o = list;
      else if (k === "k") f.k = list.map(Number).filter(Boolean);
      else if (k === "y") {
        var y = v.split("-");
        f.y1 = +y[0] || 0;
        f.y2 = +y[1] || 0;
      }
      else if (k === "m") {
        f.m = Array.from(new Set(list.map(function (v) { return "М" + v; })))
          .filter(function (v) { return Object.hasOwn(THOUGHTS, v); });
      }
      else if (k === "all") f.all = v === "1";
      else if (k === "t") f.t = list;
      else if (k === "s") f.s = list;
    });
    if (!f.g) f.o = [];
    return f;
  }

  /* Что показать по адресу: подборку, одну задачу или ничего. */
  function parseHash() {
    var raw = location.hash.replace(/^#/, "");
    if (!raw) return { view: "none" };
    if (raw.charAt(0) === "?") return { view: "list", f: parseF(raw.slice(1)) };
    var segs = raw.split("/").map(dec).filter(Boolean);
    for (var i = segs.length - 1; i >= 0; i--) {
      if (BYCODE[segs[i]]) return { view: "task", code: segs[i] };
    }
    /* старый адрес темы: «#parametr», «#vsosh/…» */
    var b = DATA.banki.filter(function (x) { return x.id === segs[0]; })[0];
    if (b) {
      var f = blankF();
      f.g = b.gruppa;
      if (b.gruppa !== "vsosh") f.o = [b.id];
      else {
        var os = {};
        TASKS.forEach(function (t) { if (t.b === b) os[t.o] = 1; });
        f.o = Object.keys(os);
      }
      return { view: "list", f: f };
    }
    return { view: "none" };
  }

  function setHash(h) {
    if (location.hash === h || (!h && !location.hash)) return;
    history.replaceState(null, "", h || location.pathname + location.search);
  }

  /* ── карточка задачи ───────────────────────────────────────

     Сверху подписи — то же, по чему фильтруют: источник, год, класс,
     тема, сложность. Под ними условие. Внизу кнопка «Решение» и код
     задачи — ссылка на неё. Кнопка раскрывает ответ, пару, решение
     и справку. Откуда решение — «своё, по официальному…» — в банке
     остаётся, на сайте не показывается (владелец, 01.12.2026).
     «Проверка» и «Теги» — рабочая кухня банка, тоже не показываются. */
  var HIDE = ["Проверка", "Теги", "Ответ", "Пара", "Решение"];

  function yearText(y) {
    if (!y) return "";
    return (y - 1) + "/" + String(y).slice(2);
  }

  function klassText(k) {
    if (!k.length) return "";
    if (k.length === 1) return k[0] + " класс";
    var run = k.every(function (v, i) { return !i || v === k[i - 1] + 1; });
    return (run ? k[0] + "–" + k[k.length - 1] : k.join(", ")) + " классы";
  }

  function tags(t) {
    var box = el("div", "bz-tags");
    function tag(text, cls) {
      if (text) box.appendChild(el("span", "bz-tag" + (cls ? " " + cls : ""), text));
    }
    tag(t.s.name, "bz-tag-src");
    var y = yearText(t.year);
    if (y && t.s.name.indexOf(y) < 0) tag(y);
    tag(klassText(t.k));
    t.tema.forEach(function (x) { tag(x); });
    tag(t.sl);
    return box;
  }

  /* Решение — первая строка поля говорит, откуда оно, дальше текст.
     Первая строка не показывается; текста нет — решения нет. */
  function solutionText(v) {
    if (!v) return "";
    var cut = v.search(/\n\s*\n/);
    return cut >= 0 ? v.slice(cut).trim() : "";
  }

  function part(label, text) {
    var box = el("div", "bz-part");
    box.appendChild(el("div", "bz-label", label));
    box.appendChild(md(text, "md bz-text"));
    return box;
  }

  function more(t, pole, sol) {
    var box = el("div", "bz-more");
    if (pole["Ответ"]) box.appendChild(part("Ответ", pole["Ответ"]));
    if (pole["Пара"]) box.appendChild(part("Пара", pole["Пара"]));
    if (sol && pole["Ответ"]) {
      var details = el("details", "bz-proof");
      details.appendChild(el("summary", null, "Решение"));
      details.appendChild(md(sol, "md bz-text"));
      box.appendChild(details);
    } else if (sol) box.appendChild(part("Решение", sol));
    var info = el("dl", "bz-meta");
    function line(k, fill) {
      var r = el("div");
      r.appendChild(el("dt", null, k));
      var dd = el("dd");
      fill(dd);
      r.appendChild(dd);
      info.appendChild(r);
    }
    t.e.pole.forEach(function (p) {
      if (HIDE.indexOf(p[0]) >= 0) return;
      line(p[0], function (dd) { mdLine(p[1], dd); });
    });
    if (t.e.note) line("Примечание", function (dd) { dd.appendChild(md(t.e.note)); });
    if (info.children.length) box.appendChild(info);
    return box;
  }

  function card(t) {
    var box = el("article", "bz");
    box.id = t.e.code;
    box.appendChild(tags(t));
    box.appendChild(md(t.e.cond, "md bz-text bz-cond"));

    var pole = {};
    t.e.pole.forEach(function (p) { pole[p[0]] = p[1]; });
    var sol = solutionText(pole["Решение"]);
    var label = pole["Ответ"] ? "Ответ" : sol ? "Решение" : "Подробнее";

    var foot = el("div", "bz-foot");
    var btn = el("button", "pill pill-sm bz-open");
    btn.type = "button";
    btn.setAttribute("aria-expanded", "false");
    btn.appendChild(el("span", null, label));
    btn.appendChild(el("span", "chev"));
    foot.appendChild(btn);
    var code = el("a", "bz-code", t.e.code);
    code.href = "#" + encodeURIComponent(t.e.code);
    code.title = "Ссылка на эту задачу";
    foot.appendChild(code);
    box.appendChild(foot);

    var extra = null;
    function toggle(open) {
      if (open && !extra) {
        extra = more(t, pole, sol);
        box.appendChild(extra);
        typeset(extra);
      }
      box.classList.toggle("open", open);
      if (extra) {
        extra.hidden = !open;
        if (!open) extra.querySelectorAll("details").forEach(function (d) { d.open = false; });
      }
      btn.setAttribute("aria-expanded", String(open));
    }
    btn.addEventListener("click", function () { toggle(!box.classList.contains("open")); });
    box.expand = function () {
      toggle(true);
      var proof = extra.querySelector("details");
      if (proof) proof.open = true;
    };
    later(box);
    return box;
  }

  /* ── страница ──────────────────────────────────────────── */
  var ui = {};

  function blockHead(title, count) {
    var head = el("div", "block-head");
    head.appendChild(el("h2", null, title));
    var c = el("span", "block-count");
    if (count != null) c.textContent = String(count);
    else c.hidden = true;
    head.appendChild(c);
    return head;
  }

  /* Строка фильтра: подпись слева, пилюли справа; на телефоне подпись
     над пилюлями. */
  function fRow(label, field) {
    var r = el("div", "flt-row");
    var l = el(field ? "label" : "div", "flt-label", label);
    if (field) l.htmlFor = field;
    var body = el("div", "flt-body");
    r.appendChild(l);
    r.appendChild(body);
    return { row: r, label: l, body: body };
  }

  /* Число на пилюле меняется с фильтрами, и пилюля не должна от этого
     менять ширину, а строки — переноситься иначе (владелец, 01.12.2026).
     Поэтому медальон сразу шириной под самое большое своё число — то,
     что выходит без фильтров: с фильтрами меньше не бывает. Цифры одной
     ширины (tabular-nums), так что хватает их числа в «ch». */
  function fixWidth(node, max, pad) {
    node.style.minWidth = "calc(" + String(max).length + "ch + " + pad + "px)";
  }

  function chipBtn(text, max) {
    var b = el("button", "pill pill-sm");
    b.type = "button";
    b.appendChild(el("span", null, text));
    var c = el("span", "pill-count");
    fixWidth(c, max, 12);
    b.appendChild(c);
    return { b: b, c: c };
  }

  function toggleIn(list, v) {
    var i = list.indexOf(v);
    if (i >= 0) list.splice(i, 1);
    else list.push(v);
  }

  /* Пилюли многозначной строки. Число на пилюле — сколько задач
     даст это значение при остальных выбранных фильтрах; с нулём пилюля
     бледнеет, но остаётся нажатой, если выбрана. */
  function multi(host, key, values, name, test) {
    var chips = el("div", "chips flt-chips");
    var items = values.map(function (v) {
      var max = 0;
      TASKS.forEach(function (t) { if (test(t, v)) max++; });
      var x = chipBtn(name(v), max);
      x.v = v;
      x.b.addEventListener("click", function () { toggleIn(F[key], v); refresh(); });
      chips.appendChild(x.b);
      return x;
    });
    host.appendChild(chips);
    return function () {
      var base = TASKS.filter(function (t) { return fits(t, F, key); });
      items.forEach(function (x) {
        var on = F[key].indexOf(x.v) >= 0;
        var n = 0;
        base.forEach(function (t) { if (test(t, x.v)) n++; });
        x.b.setAttribute("aria-pressed", String(on));
        x.c.textContent = String(n);
        x.b.disabled = !on && n === 0;
      });
    };
  }

  function thoughtFilter(panel, ups) {
    var row = fRow("Мысли");
    var box = el("details", "flt-thoughts");
    var summary = el("summary");
    box.appendChild(summary);
    var modes = el("div", "chips flt-modes");
    modes.setAttribute("role", "group");
    modes.setAttribute("aria-label", "Как учитывать мысли");
    var buttons = ["Хотя бы одна", "Все выбранные"].map(function (text, i) {
      var button = el("button", "pill pill-sm", text);
      button.type = "button";
      button.addEventListener("click", function () { F.all = !!i; refresh(); });
      modes.appendChild(button);
      return button;
    });
    box.appendChild(modes);
    var update = multi(box, "m", Object.keys(THOUGHTS),
      function (v) { return v + ". " + THOUGHTS[v]; },
      function (t, v) { return t.m.includes(v); });
    row.body.appendChild(box);
    panel.appendChild(row.row);
    ups.push(function () {
      summary.textContent = !F.m.length ? "Выбрать" :
        F.m.join(F.all ? " и " : " или ");
      buttons.forEach(function (b, i) { b.setAttribute("aria-pressed", String(F.all === !!i)); });
      update();
    });
    ui.thoughts = box;
  }

  function renderFilters(main) {
    var sec = el("section", "block");
    /* Плашки над фильтрами нет (владелец, 01.12.2026): заголовок — только
       для экранного диктора. */
    sec.appendChild(el("h2", "sr-only", "Подборка задач"));
    var panel = el("div", "flt");
    var ups = [];

    var search = fRow("Поиск", "task-search");
    var input = el("input", "flt-search");
    input.type = "search";
    input.id = "task-search";
    input.placeholder = "Код, источник, условие";
    input.setAttribute("aria-label", "Поиск по коду, источнику или условию");
    input.enterKeyHint = "search";
    input.addEventListener("input", function () {
      F.q = input.value.trim();
      refresh();
    });
    input.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter" && !ev.isComposing) go.click();
    });
    search.body.appendChild(input);
    panel.appendChild(search.row);
    ups.push(function () { if (input.value.trim() !== F.q) input.value = F.q; });
    panel.tabIndex = -1;
    ui.panel = panel;

    /* Откуда: одна группа или все. */
    var rg = fRow("Откуда");
    var seg = el("div", "chips flt-chips");
    var gBtns = [["", "Все"]].concat(GROUPS).map(function (g) {
      var x = chipBtn(g[1], g[0] ? TASKS.filter(function (t) { return t.g === g[0]; }).length : TASKS.length);
      x.g = g[0];
      x.b.addEventListener("click", function () {
        if (F.g === g[0]) return;
        F.g = g[0];
        F.o = [];
        showO();
        refresh();
      });
      seg.appendChild(x.b);
      return x;
    });
    rg.body.appendChild(seg);
    panel.appendChild(rg.row);
    ups.push(function () {
      // Смена группы снимает и зависимый фильтр источника.
      var base = TASKS.filter(function (t) { return fits(t, F, "g"); });
      gBtns.forEach(function (x) {
        var n = x.g ? base.filter(function (t) { return t.g === x.g; }).length : base.length;
        x.b.setAttribute("aria-pressed", String(F.g === x.g));
        x.c.textContent = String(n);
      });
    });

    /* Класс. */
    var rk = fRow("Класс");
    var ks = distinct(function (t) { return t.k; }).sort(function (a, b) { return a - b; });
    ups.push(multi(rk.body, "k", ks, String, function (t, v) { return !t.k.length || t.k.indexOf(v) >= 0; }));
    panel.appendChild(rk.row);

    /* Годы — «с» и «по», учебными годами. */
    var ry = fRow("Годы");
    var years = distinct(function (t) { return t.year; }).sort(function (a, b) { return a - b; });
    function sel(label, key) {
      var w = el("label", "flt-year");
      w.appendChild(el("span", null, label));
      var s = el("select");
      var any = el("option", null, "любой");
      any.value = "";
      s.appendChild(any);
      years.forEach(function (y) {
        var o = el("option", null, yearText(y));
        o.value = String(y);
        s.appendChild(o);
      });
      s.addEventListener("change", function () { F[key] = +s.value || 0; refresh(); });
      w.appendChild(s);
      ry.body.appendChild(w);
      return s;
    }
    var s1 = sel("с", "y1"), s2 = sel("по", "y2");
    ry.body.classList.add("flt-years");
    ups.push(function () {
      s1.value = F.y1 ? String(F.y1) : "";
      s2.value = F.y2 ? String(F.y2) : "";
    });
    panel.appendChild(ry.row);

    /* Тема и сложность появятся вместе с первыми значениями в банках. */
    [["Тема", "t", function (t) { return t.tema; },
      function (t, v) { return t.tema.indexOf(v) >= 0; }],
     ["Сложность", "s", function (t) { return t.sl; },
      function (t, v) { return t.sl === v; }]].forEach(function (d) {
      var r = fRow(d[0]);
      var vals = distinct(d[2]).sort(function (a, b) { return String(a).localeCompare(String(b), "ru"); });
      if (!vals.length) return;
      ups.push(multi(r.body, d[1], vals, String, d[3]));
      panel.appendChild(r.row);
    });

    /* Зависимый фильтр идёт последним, чтобы смена источника
       не двигала класс и годы. Списки создаём при первом выборе. */
    var ro = fRow("Олимпиада");
    panel.appendChild(ro.row);
    var lists = new Map();
    function showO() {
      var group = GROUPS.find(function (g) { return g[0] === F.g; });
      ro.row.hidden = !group;
      if (!group) return;
      ro.label.textContent = group[2];
      if (!lists.has(F.g)) {
        var box = el("div");
        var opts = optionsO(F.g), names = {};
        opts.forEach(function (o) { names[o[0]] = o[1]; });
        var up = multi(box, "o", opts.map(function (o) { return o[0]; }),
          function (v) { return names[v]; },
          function (t, v) { return t.o === v; });
        lists.set(F.g, { box: box, up: up });
      }
      ro.body.replaceChildren(lists.get(F.g).box);
    }
    showO();
    ups.push(function () { if (!ro.row.hidden) lists.get(F.g).up(); });

    thoughtFilter(panel, ups);

    /* Выдать и сбросить. Число на «Выдать» — сколько задач выйдет. */
    var act = el("div", "flt-act");
    var go = el("button", "pill flt-go");
    go.type = "button";
    go.appendChild(el("span", null, "Выдать"));
    var goN = el("span", "pill-count");
    fixWidth(goN, TASKS.length, 14);
    goN.setAttribute("aria-live", "polite");
    go.appendChild(goN);
    go.addEventListener("click", function () {
      setHash(hashOfF(F));
      showList(pick(F), true);
    });
    var reset = el("button", "pill pill-sm flt-reset", "Сбросить");
    reset.type = "button";
    reset.addEventListener("click", function () {
      F = blankF();
      input.value = "";
      ui.thoughts.open = false;
      setHash("");
      ui.res.hidden = true;
      ui.res.replaceChildren();
      showO();
      refresh();
    });
    act.appendChild(go);
    act.appendChild(reset);
    var status = el("span", "flt-status");
    status.setAttribute("role", "status");
    act.appendChild(status);
    panel.appendChild(act);
    ups.push(function () {
      var n = TASKS.filter(function (t) { return fits(t, F); }).length;
      goN.textContent = String(n);
      var reversed = F.y1 && F.y2 && F.y1 > F.y2;
      go.disabled = !n || !!reversed;
      status.textContent = reversed ? "Начальный год позже конечного." :
        !n ? "Задач нет. Измените запрос или снимите фильтр." : "";
      if (ui.res && ui.res.hasChildNodes()) {
        ui.res.hidden = ui.applied !== hashOfF(F);
      }
    });

    sec.appendChild(panel);
    main.appendChild(sec);
    ui.showO = showO;
    ui.ups = ups;
  }

  function refresh() { ui.ups.forEach(function (u) { u(); }); }

  /* Список задач — порциями по PAGE: все четыре тысячи карточек разом
     на телефоне — секунды и десятки тысяч узлов страницы. */
  function showList(list, scroll, title) {
    var sec = ui.res;
    ui.applied = hashOfF(F);
    if (watcher) watcher.disconnect();
    sec.textContent = "";
    sec.hidden = false;
    var head = blockHead(title || "Задачи", list.length);
    var back = el("button", "pill pill-sm", "К фильтрам");
    back.type = "button";
    back.addEventListener("click", function () {
      ui.panel.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    });
    head.appendChild(back);
    sec.appendChild(head);
    var stack = el("div", "stack");
    sec.appendChild(stack);
    if (!list.length) {
      stack.appendChild(el("div", "empty", "Таких задач нет. Снимите часть фильтров."));
    }
    var shown = 0;
    var moreBtn = el("button", "pill flt-more");
    moreBtn.type = "button";
    function next() {
      var end = Math.min(list.length, shown + PAGE);
      for (; shown < end; shown++) stack.insertBefore(card(list[shown]), moreBtn.parentNode ? moreBtn : null);
      var left = list.length - shown;
      moreBtn.textContent = "Показать ещё " + Math.min(left, PAGE) + " из " + left;
      if (!left) moreBtn.remove();
    }
    moreBtn.addEventListener("click", next);
    stack.appendChild(moreBtn);
    next();
    if (scroll) {
      head.tabIndex = -1;
      head.focus({ preventScroll: true });
      sec.scrollIntoView({ block: "start" });
    }
    return stack;
  }

  function showTask(code) {
    var t = BYCODE[code];
    showList([t], false, "Задача по ссылке");
    var node = document.getElementById(code);
    node.expand();
    typeset(node);
    node.scrollIntoView({ block: "start" });
  }

  function route() {
    var r = parseHash();
    if (r.view === "list") {
      F = r.f;
      ui.showO();
      refresh();
      showList(pick(F), true);
    } else if (r.view === "task") {
      showTask(r.code);
    } else {
      F = blankF();
      ui.showO();
      refresh();
      ui.res.hidden = true;
      ui.res.textContent = "";
    }
  }

  function render() {
    var main = document.getElementById("main");
    main.textContent = "";
    document.title = "Банки задач";
    renderFilters(main);
    ui.res = el("section", "block flt-res");
    ui.res.hidden = true;
    main.appendChild(ui.res);
    refresh();
  }

  function fail(text) {
    var main = document.getElementById("main");
    main.textContent = "";
    main.appendChild(el("div", "empty", text));
  }

  /* Поворот к свету. У исходного рисунка экватор слегка
     асимметричен. Вращаем пары противоположных вершин вокруг их
     середин, сохраняя смещение каждой пары и неподвижные полюса. */
  function enableCrystal(button) {
    var svg = button.querySelector(".oktaedr");
    var faces = Array.from(svg.querySelectorAll("polygon[class^='okt-f']"));
    var lines = svg.querySelectorAll("polyline");
    var outline = svg.querySelector(".okt-kontur");
    var reduced = matchMedia("(prefers-reduced-motion: reduce)");
    var running = false;
    var fills = faces.map(function (f) { return f.getAttribute("fill"); });
    var points = Array.from(svg.querySelectorAll("[points]")).map(function (node) {
      return [node, node.getAttribute("points")];
    });

    var rgb = fills.map(function (fill) {
      return fill.slice(1).match(/../g).map(function (hex) { return parseInt(hex, 16); });
    });

    function draw(angle) {
      var c = Math.cos(angle), s = Math.sin(angle);
      // Полуоси проекции — (38, −1) вправо и (−11, 9) к зрителю.
      var x = 38*c + 11*s, y = -c - 9*s;
      var u = -11*c + 38*s, v = 9*c + s;
      var left = [50-x, 47-y], right = [50+x, 47+y];
      var front = [51+u, 49+v], back = [51-u, 49-v];
      var top = [50,8], bottom = [50,92];
      function set(node, vertices) {
        node.setAttribute("points", vertices.join(" "));
      }
      set(faces[0], [top,left,front]);
      set(faces[1], [top,front,right]);
      set(faces[2], [left,front,bottom]);
      set(faces[3], [front,right,bottom]);
      set(lines[0], [left,back,right]);
      set(lines[1], [top,front,bottom]);
      set(lines[2], [left,front,right]);
      set(outline, [top,right,bottom,left]);

      // Свет слева сверху. На середине поворота левая грань ловит свет.
      var light = Math.sin(angle * 2);
      faces.forEach(function (face, i) {
        var channels = rgb[i].map(function (k) {
          return Math.round(k + [0,-57,58,-26][i] * light);
        });
        face.setAttribute("fill", "rgb(" + channels.join(",") + ")");
      });
    }
    button.addEventListener("click", function () {
      if (running || reduced.matches) return;
      running = true;
      var start = performance.now();
      function frame(now) {
        var t = Math.max(0, (now - start) / 900);
        if (t >= 1 || reduced.matches) {
          points.forEach(function (p) { p[0].setAttribute("points", p[1]); });
          faces.forEach(function (f, i) { f.setAttribute("fill", fills[i]); });
          running = false;
          return;
        }
        var phase = t < .42 ? t / .42 : (1 - t) / .58;
        draw(.66 * (1 - Math.cos(Math.PI * phase)) / 2);
        requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    });
  }
  enableCrystal(document.querySelector(".oktaedr-btn"));

  /* Вспышка лучей справа. Смена темы — в assets/site.js. */
  document.querySelectorAll(".znak-btn").forEach(function (btn) {
    btn.addEventListener("click", function () {
      btn.classList.remove("tap");
      void btn.offsetWidth;
      btn.classList.add("tap");
    });
    btn.addEventListener("animationend", function () {
      btn.classList.remove("tap");
    });
  });

  fetch("data/banki.json", { cache: "no-cache" })
    .then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); })
    .then(function (d) {
      DATA = d;
      if (!DATA.banki || !DATA.banki.length) return fail("Банков пока нет.");
      flatten();
      render();
      route();
      window.addEventListener("hashchange", route);
    })
    .catch(function () { fail("Банки не загрузились."); });
})();
