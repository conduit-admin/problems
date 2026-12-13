/* Общее для страницы банков: смена темы
   нажатием на знак и золотой отклик на нажатие. Устроено как на
   «Лучезарности» (web/styles/bumaga.md в knowledge, «Ночь» и «Отклик»). */
(function () {
  "use strict";

  /* ── тема ────────────────────────────────────────────────

     Тему до отрисовки уже поставил скрипт в <head> — меткой data-theme
     на <html>; здесь её только меняют. Нажатие на знак запоминает выбор,
     и дальше он важнее системы; пока выбора нет, тема идёт за системой
     и на лету. Ключ общий для сайтов владельца: все они живут на одном
     адресе conduit-admin.github.io, localStorage у них один, и ночь,
     включённая на одном, включена на всех. */
  var THEME_KEY = "conduit-admin:theme";

  /* site-theme:start */
  function enableThemeSwitch(selector) {
    var btn = document.querySelector(selector);
    if (!btn) return;
    var root = document.documentElement;
    var meta = document.querySelector('meta[name="theme-color"]');
    var media = window.matchMedia("(prefers-color-scheme: dark)");

    function saved() {
      try { return localStorage.getItem(THEME_KEY); } catch (e) { return null; }
    }

    function show(theme) {
      root.setAttribute("data-theme", theme);
      if (meta) meta.content = theme === "dark" ? "#000000" : "#FFFFFF";
      btn.setAttribute("aria-pressed", String(theme === "dark"));
    }

    show(root.getAttribute("data-theme") === "dark" ? "dark" : "light");

    function reduced() {
      return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    }

    /* Новая тема раскрывается кругом из центра знака: браузер снимает кадр
       «до», ставит тему, и новый кадр открывается окружностью, пока не
       накроет экран. Где такого перехода нет или движение выключено
       в системе, тема меняется сразу.

       Центр и радиус считаются в координатах кадра, а не окна: на телефоне
       кадр больше окна — захватывает место под строкой адреса. Поэтому знак
       на время перехода снимается отдельным слоем: его место в кадре —
       точный центр круга, размер кадра даёт радиус. */
    var CIRCLE_MS = 550;
    var active = null;
    var wanted = root.getAttribute("data-theme");

    function switchTo(theme) {
      wanted = theme;
      // При повторном нажатии завершаем начатый круг. Даже если
      // снимок ещё не готов, его обработчик применит последний выбор.
      if (active) {
        active.skipTransition();
        show(wanted);
        return;
      }
      if (!document.startViewTransition || reduced()) { show(theme); return; }
      btn.style.viewTransitionName = "theme-origin";
      var vt = active = document.startViewTransition(function () {
        root.setAttribute("data-theme-changing", "");
        show(wanted);
      });
      vt.ready.then(function () {
        var c = circleFrom();
        var at = "px at " + c.x + "px " + c.y + "px)";
        root.animate(
          { clipPath: ["circle(0" + at, "circle(" + c.r + at] },
          { duration: CIRCLE_MS, easing: "cubic-bezier(.4, 0, .2, 1)",
            pseudoElement: "::view-transition-new(root)" });
      }).catch(function () { /* переход прерван — тема уже стоит */ });
      vt.finished.then(finish, finish);
    }

    function finish() {
      active = null;
      btn.style.viewTransitionName = "";
      root.removeAttribute("data-theme-changing");
    }

    function circleFrom() {
      var mark = getComputedStyle(root, "::view-transition-group(theme-origin)");
      var frame = getComputedStyle(root, "::view-transition-group(root)");
      var m = /matrix\(([^)]+)\)/.exec(mark.transform);
      var w = parseFloat(mark.width), h = parseFloat(mark.height);
      var W = parseFloat(frame.width), H = parseFloat(frame.height);
      var x, y;
      if (m && w && h) {
        var p = m[1].split(",");
        x = parseFloat(p[4]) + w / 2;
        y = parseFloat(p[5]) + h / 2;
      } else {
        var b = btn.getBoundingClientRect();
        x = b.left + b.width / 2;
        y = b.top + b.height / 2;
      }
      if (!W || !H) {
        W = window.innerWidth;
        H = Math.max(window.innerHeight, screen.height || 0);
      }
      var r = Math.hypot(Math.max(x, W - x), Math.max(y, H - y));
      return { x: x, y: y, r: Math.ceil(r) + 2 };
    }

    btn.addEventListener("click", function () {
      var next = wanted === "dark" ? "light" : "dark";
      try { localStorage.setItem(THEME_KEY, next); } catch (e) {}
      switchTo(next);
    });

    function follow(e) {
      var s = saved();
      if (s === "light" || s === "dark") return;
      wanted = e.matches ? "dark" : "light";
      show(wanted);
    }
    if (media.addEventListener) media.addEventListener("change", follow);
    else if (media.addListener) media.addListener(follow);
  }
  /* site-theme:end */

  function reduced() {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  /* ── отклик ──────────────────────────────────────────────

     Как на «Лучезарности» и кондуите кружка: контур кнопки на миг
     желтеет и гаснет, сама кнопка неподвижна. Только у маленьких
     кнопок — пилюль фильтров, «Выдать», «Решение», «Ещё».
     У строк, шапок карточек и стрелки «назад» отклика нет: им отвечает
     сама смена экрана или раскрытие.

     По нажатию, а не по касанию: пока палец лежит, ничего не горит.
     Слушатель на перехвате, раньше обработчика кнопки: тот может
     перерисовать страницу, и мерить стало бы нечего. Контур — отдельный
     слой поверх страницы: пилюля метки при нажатии перерисовывается,
     и анимация на ней самой обрывалась бы. */
  var STROKED = ".pill:not(.back), .file-pill";

  function enableStroke() {
    document.addEventListener("click", function (e) {
      var node = e.target.closest && e.target.closest(STROKED);
      if (node && !node.disabled) stroke(node);
    }, true);
  }

  function stroke(node) {
    if (reduced()) return;
    var r = node.getBoundingClientRect();
    if (!r.width || !r.height) return;
    var cs = getComputedStyle(node);
    var fx = document.createElement("i");
    fx.className = "stroke-fx";
    // на полпикселя шире кнопки: иначе из-под золота видна кромка её обводки
    var pad = .5;
    fx.style.left = (r.left + window.scrollX - pad) + "px";
    fx.style.top = (r.top + window.scrollY - pad) + "px";
    fx.style.width = (r.width + 2 * pad) + "px";
    fx.style.height = (r.height + 2 * pad) + "px";
    fx.style.borderRadius = "calc(" + cs.borderRadius.split(" ")[0] + " + " + pad + "px)";
    fx.addEventListener("animationend", function () { fx.remove(); });
    // вкладка в фоне анимаций не играет, и событие не придёт: убираем по времени
    setTimeout(function () { fx.remove(); }, 900);
    document.body.appendChild(fx);
  }

  function start() { enableThemeSwitch(".znak-btn"); enableStroke(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
