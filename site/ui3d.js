/* TrueGamers — 3D-интерфейс: карусель залов, полка игр, карта клуба, наклон панелей. */
(function () {
  "use strict";

  var $  = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function activeSlideId() {
    var s = $(".slide.is-active");
    return s ? s.id : "";
  }
  // Короткий путь по кругу: иначе на стыке последней и первой карточки
  // отпускание гонит transform через весь ряд.
  function wrapOffset(i, pos, n) {
    var o = i - pos;
    o -= Math.round(o / n) * n;
    return o;
  }
  function paintCard(c, o, n, transform, opacity, filter) {
    var jump = c._carO != null && Math.abs(o - c._carO) > n / 2 + 0.01;
    var prevTrans = "";
    if (jump) {
      prevTrans = c.style.transition;
      c.style.transition = "none";
    }
    c.style.transform = transform;
    c.style.opacity = opacity;
    c.style.filter = filter;
    if (jump) {
      void c.offsetWidth;
      c.style.transition = prevTrans;
    }
    c._carO = o;
  }
  // Карусель следует за курсором без переходной задержки,
  // на отпускании — длинный доезд к ближайшей карточке.
  function trackDrag(stage, unitFn, onDrag, onEnd) {
    var sx = 0, sid = null, drag = 0, moved = false;
    var begin = function (x, id) {
      sid = id; sx = x; drag = 0; moved = false;
      stage.classList.add("is-drag");
      stage.removeAttribute("data-dragged");
    };
    var move = function (x) {
      if (sid == null) return;
      var dx = x - sx;
      if (Math.abs(dx) > 3) moved = true;
      drag = Math.max(-4, Math.min(4, -dx / unitFn()));
      onDrag(drag);
    };
    var end = function (e) {
      if (sid == null) return;
      if (e && e.pointerId != null && e.pointerId !== sid && sid !== "touch") return;
      sid = null;
      stage.classList.remove("is-drag");
      var steps = Math.round(drag);
      drag = 0;
      // Клик после свайпа на таче приходит позже 40 мс и иначе перебивает доезд.
      if (moved) stage.setAttribute("data-dragged", "");
      if (moved && Math.abs(steps) >= 1) onEnd(steps);
      else onDrag(0);
    };
    stage.addEventListener("pointerdown", function (e) {
      if (e.pointerType !== "mouse" || e.button !== 0) return;
      begin(e.clientX, e.pointerId);
      stage.setPointerCapture(e.pointerId);
    });
    stage.addEventListener("pointermove", function (e) {
      if (e.pointerId !== sid) return;
      move(e.clientX);
    });
    stage.addEventListener("pointerup", end);
    stage.addEventListener("pointercancel", end);
    stage.addEventListener("touchstart", function (e) {
      if (!e.touches[0] || e.touches.length > 1) return;
      begin(e.touches[0].clientX, "touch");
    }, { passive: true });
    stage.addEventListener("touchmove", function (e) {
      if (sid !== "touch" || !e.touches[0]) return;
      move(e.touches[0].clientX);
    }, { passive: true });
    stage.addEventListener("touchend", end);
    var acc = 0, last = 0;
    stage.addEventListener("wheel", function (e) {
      if (Math.abs(e.deltaX) < 8 || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault();
      var now = Date.now();
      if (now - last > 320) acc = 0;
      last = now;
      acc += e.deltaX;
      if (Math.abs(acc) < 36) return;
      var dir = acc > 0 ? 1 : -1;
      acc = 0;
      onEnd(dir);
    }, { passive: false });
  }
  // Вызывает fn каждый раз, когда слайд с этим id становится активным.
  // Лёгкий наклон карточки за курсором (--ptx / --pty в градусах).
  function bindCardTilt(cards, repaint) {
    if (!fine || reduce) return;
    cards.forEach(function (c) {
      c.addEventListener("pointermove", function (e) {
        if (e.pointerType !== "mouse") return;
        var r = c.getBoundingClientRect();
        var x = (e.clientX - r.left) / r.width - 0.5;
        var y = (e.clientY - r.top) / r.height - 0.5;
        var k = c.classList.contains("is-active") || c.classList.contains("is-center") ? 1 : 0.72;
        c.style.setProperty("--ptx", (x * 16 * k).toFixed(2));
        c.style.setProperty("--pty", (-y * 11 * k).toFixed(2));
        c.classList.add("is-tilt-card");
        if (repaint) repaint();
      }, { passive: true });
      c.addEventListener("pointerleave", function () {
        c.classList.remove("is-tilt-card");
        c.style.removeProperty("--ptx");
        c.style.removeProperty("--pty");
        if (repaint) repaint();
      });
    });
  }

  function onSlideIn(id, fn) {
    var s = document.getElementById(id);
    if (!s) return;
    var was = s.classList.contains("is-active");
    if (was) fn();
    new MutationObserver(function () {
      var now = s.classList.contains("is-active");
      if (now && !was) fn();
      was = now;
    }).observe(s, { attributes: true, attributeFilter: ["class"] });
  }

  /* ---------- Залы: карусель карточек ---------- */
  var zf = $("[data-zf]");
  var zfGo = null;
  if (zf) {
    var zcards = $$(".zcard", zf);
    var zNum = $("[data-zf-num]", zf);
    var zCur = 0;
    var zDrag = 0;

    var zLayout = function () {
      var narrow = window.innerWidth < 700;
      var pos = zCur + zDrag;
      zcards.forEach(function (c, i) {
        var o = wrapOffset(i, pos, zcards.length);
        var a = Math.min(2.6, Math.abs(o));
        var x = o * c.offsetWidth * (narrow ? 0.6 : 0.8);
        var ptx = parseFloat(c.style.getPropertyValue("--ptx")) || 0;
        var pty = parseFloat(c.style.getPropertyValue("--pty")) || 0;
        paintCard(
          c, o, zcards.length,
          "translate3d(" + x.toFixed(1) + "px, " + (a * 14) + "px, " + (-a * 210) + "px) " +
          "rotateY(" + (-o * 34 + ptx).toFixed(2) + "deg) rotateX(" + pty.toFixed(2) + "deg)",
          String(Math.max(0, 1 - a * 0.34)),
          a < 0.05 ? "none" : "brightness(" + (1 - Math.min(1, a) * 0.5).toFixed(2) + ") saturate(" + (1 - Math.min(1, a) * 0.25).toFixed(2) + ")"
        );
        c.style.zIndex = String(10 - Math.round(a));
        c.style.pointerEvents = a > 1.6 ? "none" : "";
        c.classList.toggle("is-active", Math.abs(o) < 0.5);
      });
      if (zNum) zNum.textContent = pad(zCur + 1);
      document.body.setAttribute("data-zone", zcards[zCur].getAttribute("data-zone") || "");
    };
    zfGo = function (i) {
      zDrag = 0;
      zCur = (i + zcards.length) % zcards.length;
      zLayout();
    };
    var zStage = $(".zf-stage", zf);
    zcards.forEach(function (c, i) {
      c.addEventListener("click", function () {
        if (zStage.hasAttribute("data-dragged")) return;
        if (i !== zCur) zfGo(i);
      });
    });
    trackDrag(zStage, function () {
      return Math.max(160, zcards[0].offsetWidth * 0.72);
    }, function (d) {
      zDrag = d;
      zLayout();
    }, function (steps) { zfGo(zCur + steps); });
    bindCardTilt(zcards, zLayout);
    window.addEventListener("resize", zLayout);
    zLayout();
  }

  /* ---------- Игры: карусель как у залов (шире) ---------- */
  var gf = $("[data-gf]");
  var gfGo = null;
  var shelfStep = null;
  if (gf) {
    var gcards = $$(".gcard", gf);
    var gNum = $("[data-gf-num]", gf);
    var gBar = $("[data-gf-bar]", gf);
    var gCur = 0;
    var gStage = $(".gf-stage", gf);

    var drag = 0;
    var gLayout = function () {
      var narrow = window.innerWidth < 700;
      var pos = gCur + drag;
      gcards.forEach(function (c, i) {
        var o = wrapOffset(i, pos, gcards.length);
        var a = Math.min(2.6, Math.abs(o));
        var x = o * c.offsetWidth * (narrow ? 0.68 : 0.86);
        var ptx = parseFloat(c.style.getPropertyValue("--ptx")) || 0;
        var pty = parseFloat(c.style.getPropertyValue("--pty")) || 0;
        paintCard(
          c, o, gcards.length,
          "translate3d(" + x.toFixed(1) + "px, " + (a * 12) + "px, " + (-a * 200) + "px) " +
          "rotateY(" + (-o * 30 + ptx).toFixed(2) + "deg) rotateX(" + pty.toFixed(2) + "deg)",
          String(Math.max(0, 1 - a * 0.32)),
          a < 0.05 ? "none" : "brightness(" + (1 - Math.min(1, a) * 0.45).toFixed(2) + ") saturate(" + (1 - Math.min(1, a) * 0.2).toFixed(2) + ")"
        );
        c.style.zIndex = String(10 - Math.round(a));
        c.style.pointerEvents = a > 1.6 ? "none" : "";
        c.classList.toggle("is-active", Math.abs(o) < 0.5);
        c.classList.toggle("is-center", Math.abs(o) < 0.5);
      });
      if (gNum) gNum.textContent = pad(gCur + 1);
      if (gBar) gBar.style.transform = "scaleX(" + ((gCur + 1) / gcards.length).toFixed(3) + ")";
    };
    gfGo = function (i) {
      drag = 0;
      gCur = ((i % gcards.length) + gcards.length) % gcards.length;
      gLayout();
    };
    shelfStep = function (d) { gfGo(gCur + d); };

    gcards.forEach(function (c, i) {
      c.addEventListener("click", function () {
        if (gStage && gStage.hasAttribute("data-dragged")) return;
        if (i !== gCur) gfGo(i);
      });
    });
    if (gStage) {
      trackDrag(gStage, function () {
        return Math.max(140, (gcards[0] ? gcards[0].offsetWidth : 260) * 0.72);
      }, function (d) {
        drag = d;
        gLayout();
      }, function (steps) { gfGo(gCur + steps); });
    }
    var gp = $("[data-gf-prev]", gf), gn = $("[data-gf-next]", gf);
    if (gp) gp.addEventListener("click", function () { gfGo(gCur - 1); });
    if (gn) gn.addEventListener("click", function () { gfGo(gCur + 1); });
    bindCardTilt(gcards, gLayout);
    $$("img", gf).forEach(function (img) { img.draggable = false; });
    window.addEventListener("resize", gLayout);
    gLayout();
  }

  /* ---------- Бронь: карта клуба ---------- */
  var ZONES = {
    universe: {
      name: "Universe",
      rows: [["Места", "1–15"], ["Видеокарта", "RTX 3060 / RTX 4060"], ["Монитор", "27\" · 180 / 240 Гц"]]
    },
    bootcamp: {
      name: "Bootcamp",
      rows: [["Места", "16–20"], ["Видеокарта", "RTX 4060 / RTX 5060"], ["Монитор", "24.5\" · 240 / 310 Гц"]]
    },
    vip: {
      name: "Bootcamp VIP",
      rows: [["Места", "21–24"], ["Видеокарта", "RTX 4070"], ["Монитор", "27\" · 165 Гц"]]
    },
    ps5: {
      name: "Зона PS5",
      rows: [["Место", "TV5"], ["Консоль", "PlayStation 5"], ["Экран", "65\" QLED · 1–4 геймпада"]]
    }
  };

  var map = $("[data-map]");
  if (map) {
    var view = $("[data-map-view]", map);
    var fit = $("[data-map-fit]", map);
    var plane = $("[data-plane]", map);
    var seats = $$(".seat", map);
    var rooms = $$("[data-room]", map);
    var tabs = $$("[data-pick-zone]");
    var title = $("[data-pick-title]");
    var rowsEl = $("[data-pick-rows]");

    fit.style.position = "absolute";
    fit.style.left = "50%";
    fit.style.top = "50%";
    fit.style.width = "472px";
    fit.style.height = "624px";
    fit.style.margin = "-312px 0 0 -236px";

    // Углы совпадают с .plane в style.css (на узком экране поворот меньше).
    var narrowMq = window.matchMedia("(max-width: 520px)");
    var angles = function () { return narrowMq.matches ? [46, -8] : [54, -30]; };
    var contentBox = function () {
      var l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
      var add = function (el) {
        var x = el.getBoundingClientRect();
        if (!x.width && !x.height) return;
        l = Math.min(l, x.left); t = Math.min(t, x.top);
        r = Math.max(r, x.right); b = Math.max(b, x.bottom);
      };
      add(plane);
      $$(".seat, .room, .slab, .entry, .desk", plane).forEach(add);
      return { l: l, t: t, r: r, b: b, w: r - l, h: b - t };
    };
    var refit = function () {
      var w = view.clientWidth, h = view.clientHeight;
      if (!w || !h) return;
      var a = angles(), rx = a[0] * Math.PI / 180, rz = Math.abs(a[1]) * Math.PI / 180;
      var pw = 472 * Math.cos(rz) + 624 * Math.sin(rz);
      var ph = (472 * Math.sin(rz) + 624 * Math.cos(rz)) * Math.cos(rx);
      var hi = Math.max(0.16, Math.min(1.15, Math.min(w / pw, h / ph)));
      var lo = 0.16;
      var pad = 6;
      var fitsAt = function (scale) {
        fit.style.setProperty("--fit", scale.toFixed(3));
        var box = contentBox();
        var vr = view.getBoundingClientRect();
        if (!box.w || !box.h) return true;
        return box.l >= vr.left + pad && box.r <= vr.right - pad &&
          box.t >= vr.top + pad && box.b <= vr.bottom - pad;
      };
      // Позицию и окно не трогаем: берём наибольший масштаб, при котором модель ещё внутри.
      if (!fitsAt(hi)) {
        for (var i = 0; i < 12; i++) {
          var mid = (lo + hi) / 2;
          if (fitsAt(mid)) lo = mid;
          else hi = mid;
        }
        hi = lo;
      }
      fit.style.setProperty("--fit", hi.toFixed(3));
    };
    var refitSoon = function () {
      refit();
      requestAnimationFrame(refit);
      setTimeout(refit, 120);
    };
    if (window.ResizeObserver) new ResizeObserver(refitSoon).observe(view);
    window.addEventListener("resize", refitSoon);
    onSlideIn("booking", function () {
      refitSoon();
      setTimeout(refit, 900);
    });
    refitSoon();

    var select = function (seat) {
      var zone = seat.getAttribute("data-zone");
      var z = ZONES[zone];
      seats.forEach(function (s) {
        s.classList.remove("is-ping");
        s.classList.toggle("is-sel", s === seat);
        s.classList.toggle("is-dim", s.getAttribute("data-zone") !== zone);
        s.setAttribute("aria-pressed", s === seat ? "true" : "false");
      });
      void seat.offsetWidth;
      seat.classList.add("is-ping");
      rooms.forEach(function (r) { r.classList.toggle("is-on", r.getAttribute("data-room") === zone); });
      tabs.forEach(function (t) { t.setAttribute("aria-pressed", t.getAttribute("data-pick-zone") === zone ? "true" : "false"); });
      var label = seat.getAttribute("data-seat") || seat.textContent.trim();
      if (title) title.textContent = (zone === "ps5" ? label : "Место " + label) + " · " + z.name;
      if (rowsEl) {
        rowsEl.innerHTML = "";
        z.rows.forEach(function (r) {
          var d = document.createElement("div");
          var dt = document.createElement("dt");
          var dd = document.createElement("dd");
          dt.textContent = r[0];
          dd.textContent = r[1];
          d.appendChild(dt);
          d.appendChild(dd);
          rowsEl.appendChild(d);
        });
      }
    };

    seats.forEach(function (s) {
      s.setAttribute("aria-label", (s.getAttribute("data-seat") || "Место " + s.textContent.trim()) + ", " + ZONES[s.getAttribute("data-zone")].name);
    });
    // У Universe браузер не отдаёт hit-test по 3D-трансформу, поэтому и курсор,
    // и клик считаем по прямоугольнику места на экране.
    var seatAt = function (x, y) {
      var best = null, bestD = Infinity;
      for (var i = 0; i < seats.length; i++) {
        var s = seats[i];
        var r = s.getBoundingClientRect();
        if (x < r.left || x > r.right || y < r.top || y > r.bottom) continue;
        var dx = x - (r.left + r.width / 2);
        var dy = y - (r.top + r.height / 2);
        var d = dx * dx + dy * dy;
        if (d < bestD) { bestD = d; best = s; }
      }
      return best;
    };
    var paintCursor = function (x, y) {
      var on = seatAt(x, y) ? "pointer" : "";
      view.style.cursor = on;
      if (fit) fit.style.cursor = on;
      if (plane) plane.style.cursor = on;
    };
    view.addEventListener("pointermove", function (e) {
      if (e.pointerType && e.pointerType !== "mouse") return;
      paintCursor(e.clientX, e.clientY);
    });
    view.addEventListener("pointerleave", function () { paintCursor(-1, -1); });
    view.addEventListener("pointerdown", function (e) {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      var best = seatAt(e.clientX, e.clientY);
      if (best) select(best);
    });
    tabs.forEach(function (t) {
      t.addEventListener("click", function () {
        var zone = t.getAttribute("data-pick-zone");
        var first = seats.filter(function (s) { return s.getAttribute("data-zone") === zone; })
          .sort(function (a, b) { return (parseInt(a.textContent, 10) || 0) - (parseInt(b.textContent, 10) || 0); })[0];
        if (first) select(first);
      });
    });
    select(seats.filter(function (s) { return s.textContent.trim() === "7"; })[0] || seats[0]);
    refit();
  }

  /* ---------- Наклон стеклянных панелей за курсором ---------- */
  if (fine && !reduce) {
    var tilted = null;
    var release = function () {
      if (!tilted) return;
      tilted.classList.remove("is-tilt");
      tilted.style.removeProperty("--rx");
      tilted.style.removeProperty("--ry");
      tilted.style.setProperty("--go", "0");
      tilted = null;
    };
    document.addEventListener("pointermove", function (e) {
      if (e.pointerType !== "mouse") return;
      var p = e.target.closest ? e.target.closest(".glass-panel") : null;
      if (p !== tilted) release();
      if (!p || p.hasAttribute("data-map") || p.hasAttribute("data-place") || document.body.getAttribute("data-fx") === "low") return;
      var r = p.getBoundingClientRect();
      var x = (e.clientX - r.left) / r.width;
      var y = (e.clientY - r.top) / r.height;
      var k = 7 * Math.min(1, 380 / Math.max(r.width, r.height, 1));
      tilted = p;
      p.classList.add("is-tilt");
      p.style.setProperty("--ry", ((x - 0.5) * k).toFixed(2) + "deg");
      p.style.setProperty("--rx", ((0.5 - y) * k).toFixed(2) + "deg");
      p.style.setProperty("--gx", (x * 100).toFixed(1) + "%");
      p.style.setProperty("--gy", (y * 100).toFixed(1) + "%");
      p.style.setProperty("--go", "1");
    }, { passive: true });
    document.addEventListener("pointerleave", release);
    window.addEventListener("blur", release);
  }

  /* ---------- Контурные слова: буквы по одной и параллакс за курсором ---------- */
  var ghosts = $$(".ghost-word");
  ghosts.forEach(function (g) {
    var text = g.textContent;
    g.textContent = "";
    text.split("").forEach(function (ch, i) {
      var s = document.createElement("span");
      s.textContent = ch;
      s.style.setProperty("--i", String(i));
      s.style.setProperty("--d", (0.35 + ((i * 7) % 5) * 0.28).toFixed(2));
      g.appendChild(s);
    });
  });
  if (fine && !reduce && ghosts.length) {
    var gRaf = 0, gx = 0, gy = 0;
    window.addEventListener("pointermove", function (e) {
      if (e.pointerType !== "mouse") return;
      gx = (e.clientX / window.innerWidth) * 2 - 1;
      gy = (e.clientY / window.innerHeight) * 2 - 1;
      if (gRaf) return;
      gRaf = requestAnimationFrame(function () {
        gRaf = 0;
        ghosts.forEach(function (g) {
          g.style.setProperty("--gmx", gx.toFixed(3));
          g.style.setProperty("--gmy", gy.toFixed(3));
        });
      });
    }, { passive: true });
  }

  /* ---------- Бонусы: цифры набегают при входе на слайд ---------- */
  var promoNums = $$(".promo-big");
  promoNums.forEach(function (el) { el.setAttribute("data-v", el.textContent); });
  onSlideIn("bonuses", function () {
    if (reduce) return;
    promoNums.forEach(function (el, k) {
      var m = (el.getAttribute("data-v") || "").match(/^(\D*)(\d+)(.*)$/);
      if (!m) return;
      var n = parseInt(m[2], 10);
      var t0 = performance.now() + k * 60, dur = 1100;
      el.textContent = m[1] + "0" + m[3];
      var tick = function (now) {
        var t = Math.max(0, Math.min(1, (now - t0) / dur));
        el.textContent = m[1] + Math.round(n * (1 - Math.pow(1 - t, 3))) + m[3];
        if (t < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  });

  /* ---------- Прайс: крест-подсветка строки и зоны под курсором ---------- */
  var ptable = $("[data-ptable]");
  if (ptable && fine) {
    var zoneHeads = $$("thead th[data-z]", ptable);
    var hoverRow = null;
    var clearHover = function () {
      if (hoverRow) hoverRow.classList.remove("is-hover");
      hoverRow = null;
      ptable.removeAttribute("data-hz");
    };
    ptable.addEventListener("mousemove", function (e) {
      var row = e.target.closest ? e.target.closest("tbody tr") : null;
      if (!row || row.classList.contains("pt-group")) { clearHover(); return; }
      if (row !== hoverRow) {
        if (hoverRow) hoverRow.classList.remove("is-hover");
        hoverRow = row;
        row.classList.add("is-hover");
      }
      var hz = "";
      zoneHeads.forEach(function (th) {
        var r = th.getBoundingClientRect();
        if (e.clientX >= r.left && e.clientX < r.right) hz = th.getAttribute("data-z");
      });
      if (hz) ptable.setAttribute("data-hz", hz); else ptable.removeAttribute("data-hz");
    });
    ptable.addEventListener("mouseleave", clearHover);
  }

  /* ---------- Контакты: лёгкий наклон макета квартала ---------- */
  var place = $("[data-place]");
  if (place && fine && !reduce) {
    var placeScene = $(".bldg", place);
    var placeView = $(".place-view", place);
    if (placeScene && placeView) {
      placeView.addEventListener("pointermove", function (e) {
        if (e.pointerType !== "mouse") return;
        var r = placeView.getBoundingClientRect();
        var x = (e.clientX - r.left) / r.width - 0.5;
        var y = (e.clientY - r.top) / r.height - 0.5;
        placeScene.style.transform =
          "rotateX(" + (58 - y * 6).toFixed(1) + "deg) rotateZ(" + (-34 + x * 8).toFixed(1) + "deg) scale(1.08)";
      });
      placeView.addEventListener("pointerleave", function () { placeScene.style.transform = ""; });
    }
  }

  $$("#bonuses .promo").forEach(function (el, i) { el.style.setProperty("--i", String(i)); });
  bindCardTilt($$(".promo"));
  /* ---------- Правила: порядок появления карточек ---------- */
  $$("#rules .rules li").forEach(function (li, i) { li.style.setProperty("--i", String(i)); });
  bindCardTilt($$(".rules li"));

  /* ---------- Decode-текст: буквы собираются из символов ---------- */
  (function () {
    if (reduce) return;
    var GLYPHS = "АБВГДЕЖЗИКЛМНОПРСТУФХЦЧШЩЫЭЮЯ0123456789№?&#*%$@<>/\\|";
    // Hero не трогаем: там своя line-in анимация. Decode — только заголовки 2–8.
    var targets = $$(".slide:not(#hero) h2");
    targets.forEach(function (el) {
      if (el.getAttribute("data-decode") === "0") return;
      el.setAttribute("data-decode-ready", "1");
    });
    var run = function (el) {
      if (!el || el.getAttribute("data-decoding") === "1") return;
      var text = el.getAttribute("data-decode-text");
      if (!text) {
        text = el.textContent;
        el.setAttribute("data-decode-text", text);
      }
      if (!text || text.length > 56) return;
      var node = el.firstChild;
      if (!node || node.nodeType !== 3) return;
      // Переносы снимаем с готового текста и держим их на всё время скрембла.
      var range = document.createRange();
      var lines = [];
      var line = "";
      var lastTop = null;
      for (var c = 0; c < text.length; c++) {
        range.setStart(node, c);
        range.setEnd(node, c + 1);
        var top = range.getBoundingClientRect().top;
        if (lastTop !== null && top > lastTop + 2) {
          lines.push(line);
          line = "";
        }
        lastTop = top;
        line += text.charAt(c);
      }
      if (line) lines.push(line);
      if (!lines.length) return;
      el.setAttribute("data-decoding", "1");
      el.textContent = "";
      var slots = [];
      lines.forEach(function (ln) {
        var row = document.createElement("span");
        row.style.cssText = "display:block;white-space:nowrap;overflow:hidden";
        el.appendChild(row);
        ln.split("").forEach(function (ch) {
          var s = document.createElement("span");
          s.textContent = ch;
          row.appendChild(s);
          slots.push({ el: s, ch: ch, space: /\s/.test(ch) });
        });
      });
      var left = slots.filter(function (s) { return !s.space; }).length;
      var tick = 0;
      var step = function () {
        tick++;
        for (var i = 0; i < slots.length; i++) {
          var s = slots[i];
          if (s.space || s.done) continue;
          if (tick > 4 + i * 1.4) {
            s.done = true;
            left--;
            s.el.textContent = s.ch;
          } else {
            s.el.textContent = GLYPHS.charAt((Math.random() * GLYPHS.length) | 0);
          }
        }
        if (left > 0 && tick < 48) requestAnimationFrame(step);
        else {
          el.textContent = text;
          el.removeAttribute("data-decoding");
        }
      };
      requestAnimationFrame(step);
    };
    $$(".slide").forEach(function (slide) {
      onSlideIn(slide.id, function () {
        $$("[data-decode-ready]", slide).forEach(function (el, i) {
          setTimeout(function () { run(el); }, 120 + i * 90);
        });
      });
    });
  })();

  /* ---------- Стрелки влево/вправо на слайдах с каруселями ---------- */
  window.addEventListener("keydown", function (e) {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    var tag = (e.target && e.target.tagName) || "";
    if (/INPUT|TEXTAREA|SELECT/.test(tag)) return;
    var d = e.key === "ArrowRight" ? 1 : -1;
    var id = activeSlideId();
    if (id === "zones" && zfGo) { e.preventDefault(); zfGo(zfIndex() + d); }
    if (id === "games" && shelfStep) { e.preventDefault(); shelfStep(d); }
  });
  function zfIndex() {
    var all = $$(".zcard");
    for (var i = 0; i < all.length; i++) if (all[i].classList.contains("is-active")) return i;
    return 0;
  }
})();
