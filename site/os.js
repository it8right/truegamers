/* TrueGamers — слайды, навигация, копирование адреса, мобильное меню. */
(function () {
  "use strict";

  var $  = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  var CFG = window.TRUEGAMERS_CONFIG || {};
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  if (CFG.telegram) $$("[data-telegram]").forEach(function (a) {
    a.href = CFG.telegram;
    a.target = "_blank";
    a.rel = "noopener";
  });
  if (CFG.telegramAdmin) $$("[data-telegram-admin]").forEach(function (a) {
    a.href = CFG.telegramAdmin;
    a.target = "_blank";
    a.rel = "noopener";
  });

  if (CFG.langame) {
    var play = $("[data-store='googleplay']");
    var apple = $("[data-store='appstore']");
    if (play && CFG.langame.googlePlay) play.href = CFG.langame.googlePlay;
    if (apple && CFG.langame.appStore) apple.href = CFG.langame.appStore;
  }

  if (CFG.maps && CFG.maps.route) {
    $$("[data-map-route]").forEach(function (a) { a.href = CFG.maps.route; });
  }
  if (CFG.phone) {
    $$("[data-phone-link]").forEach(function (a) {
      a.href = "tel:" + CFG.phone;
      if (CFG.phoneLabel && a.classList.contains("contact-link")) a.textContent = CFG.phoneLabel;
    });
  }
  // QR администратора (лёгкий внешний генератор). По нажатию код раскрывается.
  var qrAdmin = $("[data-qr-admin]");
  var qrAdminLg = $("[data-qr-admin-lg]");
  var qrOpenBtn = $("[data-qr-open]");
  var qrZoom = $("#qr-zoom");
  var qrCard = qrZoom && $(".qr-zoom-card", qrZoom);
  var qrBusy = false;
  var qrUrl = CFG.telegramAdmin || "";
  function qrSrc(size) {
    return "https://api.qrserver.com/v1/create-qr-code/?size=" + size + "x" + size +
      "&margin=8&color=0b1222&bgcolor=e8f2ff&data=" + encodeURIComponent(qrUrl);
  }
  if (qrAdmin && qrUrl) qrAdmin.src = qrSrc(160);
  if (qrAdminLg && qrUrl) qrAdminLg.src = qrSrc(512);

  function qrOpen() {
    return qrZoom && !qrZoom.hidden;
  }

  function qrInvert(from, to) {
    var dx = (from.left + from.width / 2) - (to.left + to.width / 2);
    var dy = (from.top + from.height / 2) - (to.top + to.height / 2);
    var s = Math.min(from.width / Math.max(to.width, 1), from.height / Math.max(to.height, 1));
    return "translate(" + dx + "px," + dy + "px) scale(" + s + ")";
  }

  function setQrZoom(open) {
    if (!qrZoom || !qrCard || !qrOpenBtn || qrBusy) return;
    if (open === qrOpen()) return;
    qrBusy = true;
    var from = qrOpenBtn.getBoundingClientRect();
    if (open) {
      qrZoom.hidden = false;
      qrCard.style.transition = "none";
      qrCard.style.transform = "none";
      var to = qrCard.getBoundingClientRect();
      qrCard.style.transform = reduce ? "none" : qrInvert(from, to);
      qrOpenBtn.classList.add("is-zoomed");
      document.body.classList.add("qr-open");
      requestAnimationFrame(function () {
        qrZoom.classList.add("is-open");
        qrCard.style.transition = reduce ? "none" : "transform 480ms cubic-bezier(.16, 1, .3, 1)";
        qrCard.style.transform = "none";
        qrCard.focus({ preventScroll: true });
        window.setTimeout(function () { qrBusy = false; }, reduce ? 0 : 500);
      });
      return;
    }
    var current = qrCard.getBoundingClientRect();
    qrZoom.classList.remove("is-open");
    if (reduce) {
      qrZoom.hidden = true;
      qrOpenBtn.classList.remove("is-zoomed");
      document.body.classList.remove("qr-open");
      qrBusy = false;
      qrOpenBtn.focus({ preventScroll: true });
      return;
    }
    qrCard.style.transition = "transform 380ms cubic-bezier(.4, 0, .2, 1)";
    qrCard.style.transform = qrInvert(from, current);
    window.setTimeout(function () {
      qrZoom.hidden = true;
      qrCard.style.transition = "none";
      qrCard.style.transform = "none";
      qrOpenBtn.classList.remove("is-zoomed");
      document.body.classList.remove("qr-open");
      qrBusy = false;
      qrOpenBtn.focus({ preventScroll: true });
    }, 390);
  }

  if (qrOpenBtn && qrZoom) {
    qrOpenBtn.addEventListener("click", function () { setQrZoom(true); });
    qrZoom.addEventListener("click", function (e) {
      if (e.target.closest("[data-qr-close]")) setQrZoom(false);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && qrOpen()) {
        e.preventDefault();
        setQrZoom(false);
      }
    });
  }

  function toast(msg) {
    var t = document.createElement("div");
    t.className = "toast";
    t.textContent = msg;
    document.body.appendChild(t);
    requestAnimationFrame(function () { t.classList.add("show"); });
    setTimeout(function () {
      t.classList.remove("show");
      setTimeout(function () { t.remove(); }, 280);
    }, 1600);
  }

  var address = CFG.address || "г. Тюмень, ул. Заречный проезд, 14";
  function copyAddress() {
    var done = function () { toast("Адрес скопирован"); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(address).then(done, function () {});
    } else {
      var ta = document.createElement("textarea");
      ta.value = address;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); done(); } catch (e) {}
      document.body.removeChild(ta);
    }
  }
  var copyBtn = $("#copy-address");
  if (copyBtn) copyBtn.addEventListener("click", copyAddress);

  var toggle = $("#nav-toggle");
  var panel = $("#nav-panel");

  function menuOpen() {
    return panel && !panel.hidden;
  }

  function setMenu(open) {
    if (!toggle || !panel) return;
    toggle.setAttribute("aria-expanded", open ? "true" : "false");
    toggle.setAttribute("aria-label", open ? "Закрыть меню" : "Открыть меню");
    panel.hidden = !open;
    document.body.classList.toggle("menu-open", open);
  }

  if (toggle && panel) {
    toggle.addEventListener("click", function () {
      setMenu(panel.hidden);
    });
    panel.addEventListener("click", function (e) {
      if (e.target.closest("a")) setMenu(false);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") setMenu(false);
    });
    window.addEventListener("resize", function () {
      if (window.matchMedia("(min-width: 981px)").matches) setMenu(false);
    });
  }

  var slides = $$(".slide");
  var main = $("main.slides");
  var index = 0;
  var lockUntil = 0;
  var numEl = $("#slide-num");
  var nameEl = $("#slide-name");
  var bar = $("#slide-bar");
  var prevBtn = $("#slide-prev");
  var nextBtn = $("#slide-next");
  var hashMap = { top: 0, hero: 0 };
  var SWITCH_MS = 950;

  slides.forEach(function (slide, i) {
    if (slide.id) hashMap[slide.id] = i;
  });

  // «Забронировать»: deep link LANGAME → стор по ОС → сайт на десктопе.
  function langameStoreUrl() {
    var L = CFG.langame || {};
    var ua = navigator.userAgent || "";
    if (/iPhone|iPad|iPod/i.test(ua) && L.appStore) return L.appStore;
    if (/Android/i.test(ua) && L.googlePlay) return L.googlePlay;
    return L.site || L.googlePlay || L.appStore || "#booking";
  }
  function openLangame(e) {
    if (e) e.preventDefault();
    var L = CFG.langame || {};
    var store = langameStoreUrl();
    var mobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent || "");
    if (L.deepLink && mobile) {
      var start = Date.now();
      var gone = false;
      var onHide = function () { gone = true; };
      document.addEventListener("visibilitychange", onHide);
      window.location.href = L.deepLink;
      setTimeout(function () {
        document.removeEventListener("visibilitychange", onHide);
        if (!gone && Date.now() - start < 1800) window.location.href = store;
      }, 1100);
      return;
    }
    if (store.charAt(0) === "#") {
      go(hashMap[store.slice(1)] || hashMap.booking || 0);
      return;
    }
    window.open(store, "_blank", "noopener");
  }
  $$("[data-book]").forEach(function (a) {
    a.href = langameStoreUrl();
    a.target = "_blank";
    a.rel = "noopener";
    a.addEventListener("click", openLangame);
  });

  function pad(n) {
    return (n + 1 < 10 ? "0" : "") + (n + 1);
  }
  function titleOf(i) {
    var s = slides[i];
    if (!s) return "";
    var h = s.querySelector("h2");
    return s.getAttribute("data-title") || (h ? h.textContent : "");
  }

  function setNav(i) {
    var id = slides[i] && slides[i].id;
    $$(".nav-links a, .nav-panel a").forEach(function (a) {
      var href = a.getAttribute("href") || "";
      a.classList.toggle("is-current", href === "#" + id);
    });
  }

  function go(next, instant) {
    if (!slides.length) return;
    next = Math.max(0, Math.min(slides.length - 1, next));
    if (next === index && slides[index].classList.contains("is-active")) {
      setNav(index);
      return;
    }
    var prev = slides[index];
    var cur = slides[next];
    var dir = next >= index ? 1 : -1;
    if (main) main.style.setProperty("--dir", String(dir));
    slides.forEach(function (slide) {
      slide.classList.remove("is-active", "is-exit");
    });
    if (prev && prev !== cur && !instant && !reduce) {
      prev.classList.add("is-exit");
      setTimeout(function () { prev.classList.remove("is-exit"); }, 800);
    }
    cur.classList.add("is-active");
    cur.scrollTop = 0;
    index = next;
    if (numEl) numEl.textContent = pad(index);
    if (nameEl) nameEl.textContent = titleOf(index);
    if (bar) bar.style.transform = "scaleX(" + ((index + 1) / slides.length) + ")";
    if (prevBtn) prevBtn.disabled = index === 0;
    if (nextBtn) nextBtn.disabled = index === slides.length - 1;
    setNav(index);
    document.body.classList.toggle("on-hero", index === 0);
    document.body.setAttribute("data-slide", cur.id || "hero");
    if (window.TRUEGAMERS_CORE && window.TRUEGAMERS_CORE.setSlide) {
      window.TRUEGAMERS_CORE.setSlide(index);
    }
    var id = cur.id || "top";
    if (history.replaceState) history.replaceState(null, "", location.pathname + location.search + "#" + id);
    lockUntil = Date.now() + (reduce || instant ? 80 : SWITCH_MS);
  }

  function canScroll(slide, dir) {
    if (!slide) return false;
    var oy = getComputedStyle(slide).overflowY;
    if (oy === "hidden" || oy === "clip" || oy === "visible") return false;
    var max = slide.scrollHeight - slide.clientHeight;
    if (max <= 6) return false;
    if (dir > 0) return slide.scrollTop < max - 4;
    return slide.scrollTop > 4;
  }

  // Колесо: один жест — один слайд. Жест — серия событий без паузы > 180 мс
  // (так инерция тачпада не перелистывает несколько слайдов). Если жест начался
  // с прокрутки длинного слайда, он слайд не переключает: у края нужен новый жест.
  var wheelLast = 0, wheelUsed = false, wheelAcc = 0, wheelDir = 0;
  function onWheel(e) {
    if (menuOpen() || qrOpen() || e.ctrlKey) return;
    var now = Date.now();
    var slide = slides[index];
    var dy = e.deltaY * (e.deltaMode === 1 ? 32 : (e.deltaMode === 2 ? 600 : 1));
    if (Math.abs(dy) < Math.abs(e.deltaX)) return;
    var dir = dy > 0 ? 1 : (dy < 0 ? -1 : 0);
    if (!dir) return;
    if (now - wheelLast > 180 || dir !== wheelDir) { wheelUsed = false; wheelAcc = 0; }
    wheelLast = now;
    wheelDir = dir;
    if (canScroll(slide, dir)) {
      wheelUsed = true;
      if (!slide.contains(e.target)) {
        slide.scrollTop += dy;
        e.preventDefault();
      }
      return;
    }
    e.preventDefault();
    if (now < lockUntil) return;
    if (wheelUsed) return;
    wheelAcc += dy;
    if (Math.abs(wheelAcc) < 20) return;
    wheelUsed = true;
    wheelAcc = 0;
    go(index + dir);
  }

  // Свайп: у края слайда (или на коротком слайде) вертикальный свайп листает.
  var touchY = 0, touchX = 0, touchT = 0, touchAtTop = true, touchAtBottom = true;
  window.addEventListener("touchstart", function (e) {
    if (!e.touches[0]) return;
    touchY = e.touches[0].clientY;
    touchX = e.touches[0].clientX;
    touchT = Date.now();
    var s = slides[index];
    touchAtTop = !s || !canScroll(s, -1);
    touchAtBottom = !s || !canScroll(s, 1);
  }, { passive: true });
  window.addEventListener("touchend", function (e) {
    if (menuOpen() || qrOpen() || !e.changedTouches[0]) return;
    var dy = touchY - e.changedTouches[0].clientY;
    var dx = touchX - e.changedTouches[0].clientX;
    if (Math.abs(dy) < 50 || Math.abs(dx) > Math.abs(dy) || Date.now() - touchT > 900) return;
    var dir = dy > 0 ? 1 : -1;
    if (dir > 0 && !touchAtBottom) return;
    if (dir < 0 && !touchAtTop) return;
    if (Date.now() < lockUntil) return;
    go(index + dir);
  }, { passive: true });

  if (prevBtn) prevBtn.addEventListener("click", function () { go(index - 1); });
  if (nextBtn) nextBtn.addEventListener("click", function () { go(index + 1); });

  window.addEventListener("wheel", onWheel, { passive: false });
  window.addEventListener("keydown", function (e) {
    if (menuOpen() || qrOpen()) return;
    var tag = (e.target && e.target.tagName) || "";
    if (/INPUT|TEXTAREA|SELECT/.test(tag)) return;
    if (e.key === "ArrowDown" || e.key === "PageDown") { e.preventDefault(); go(index + 1); }
    if (e.key === "ArrowUp" || e.key === "PageUp") { e.preventDefault(); go(index - 1); }
    if (e.key === "Home") { e.preventDefault(); go(0); }
    if (e.key === "End") { e.preventDefault(); go(slides.length - 1); }
  });

  document.addEventListener("click", function (e) {
    var a = e.target.closest("a[href^='#']");
    if (!a || a.hasAttribute("data-book")) return;
    var id = (a.getAttribute("href") || "").slice(1);
    if (!(id in hashMap) && id !== "") return;
    e.preventDefault();
    setMenu(false);
    go(hashMap[id] || 0);
  });

  var startId = (location.hash || "#hero").slice(1);
  go(hashMap[startId] || 0, true);

  function syncCore() {
    if (window.TRUEGAMERS_CORE && window.TRUEGAMERS_CORE.ok && window.TRUEGAMERS_CORE.setSlide) {
      window.TRUEGAMERS_CORE.setSlide(index);
      return;
    }
    setTimeout(syncCore, 90);
  }
  syncCore();

  // Прелоадер: тонкая линия-скан + мини-лог. Закрываем только когда шрифты,
  // ключевые ассеты и WebGL-сцена реально готовы (с таймаутом-страховкой).
  var pre = $("#preload");
  if (pre) {
    if (reduce) {
      pre.remove();
    } else {
      document.body.classList.add("is-booting");
      var preLog = $("#preload-log");
      var preCap = $("#preload-cap");
      var preT0 = performance.now();
      var STEPS = [
        { id: "fonts", label: "подключение шрифтов" },
        { id: "ui", label: "сборка интерфейса" },
        { id: "tex", label: "текстуры и обложки" },
        { id: "gl", label: "инициализация WebGL" },
        { id: "scene", label: "сборка арены" },
        { id: "done", label: "готово" }
      ];
      var stepEls = {};
      STEPS.forEach(function (s) {
        var li = document.createElement("li");
        li.textContent = s.label;
        li.setAttribute("data-step", s.id);
        if (preLog) preLog.appendChild(li);
        stepEls[s.id] = li;
      });
      var mark = function (id, state) {
        var el = stepEls[id];
        if (!el) return;
        el.classList.add("is-on");
        el.classList.toggle("is-active", state === "active");
        el.classList.toggle("is-done", state === "done");
        if (state === "active" && preCap) {
          preCap.textContent = STEPS.filter(function (s) { return s.id === id; })[0].label;
        }
      };
      var loadImg = function (src) {
        return new Promise(function (resolve) {
          var img = new Image();
          var done = function () { resolve(src); };
          img.onload = done;
          img.onerror = done;
          img.src = src;
        });
      };
      var waitFonts = function () {
        if (document.fonts && document.fonts.ready) return document.fonts.ready.catch(function () {});
        return Promise.resolve();
      };
      var waitAssets = function () {
        var urls = [
          "assets/logo-truegamers.svg",
          "assets/club-facade.jpg",
          "assets/games/cs2.jpg",
          "assets/games/dota2.jpg",
          "assets/games/valorant.jpg",
          "assets/langame-mark.svg"
        ];
        return Promise.all(urls.map(loadImg));
      };
      var waitCore = function () {
        return new Promise(function (resolve) {
          var start = performance.now();
          var tick = function () {
            var core = window.TRUEGAMERS_CORE;
            var ok = core && core.ready && (core.draws || 0) >= 2;
            var timeout = performance.now() - start > 9000;
            if (ok || timeout) { resolve(!!ok); return; }
            requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        });
      };
      var finish = function () {
        mark("done", "done");
        if (preCap) preCap.textContent = "готово";
        pre.classList.add("is-ready");
        document.body.classList.remove("is-booting");
        setTimeout(function () {
          pre.classList.add("is-done");
          setTimeout(function () { pre.remove(); }, 750);
        }, 380);
      };
      var waitFrames = function () {
        return new Promise(function (resolve) {
          requestAnimationFrame(function () { requestAnimationFrame(resolve); });
        });
      };
      mark("fonts", "active");
      waitFonts()
        .then(function () {
          mark("fonts", "done");
          mark("ui", "active");
          return waitFrames();
        })
        .then(function () {
          mark("ui", "done");
          mark("tex", "active");
          return waitAssets();
        })
        .then(function () {
          mark("tex", "done");
          mark("gl", "active");
          var poll = setInterval(function () {
            var c = window.TRUEGAMERS_CORE;
            if (c && c.ready) {
              mark("gl", "done");
              mark("scene", "active");
              clearInterval(poll);
            }
          }, 80);
          return waitCore().then(function () { clearInterval(poll); });
        })
        .then(function () {
          mark("gl", "done");
          mark("scene", "done");
          var left = Math.max(0, 1100 - (performance.now() - preT0));
          setTimeout(finish, left);
        })
        .catch(function () { finish(); });
    }
  }

  window.TRUEGAMERS_OS = {
    version: "5.0-slides",
    go: go,
    index: function () { return index; }
  };
})();
