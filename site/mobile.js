/* Телефонная оболочка. На широком экране ничего не меняет. */
(function () {
  "use strict";

  var mq = window.matchMedia("(max-width: 700px)");
  var dock = document.getElementById("m-dock");
  var priceRoot = null;
  var priceZone = "universe";
  var ruleBackup = [];

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }

  function syncDock() {
    if (!dock) return;
    var slide = document.body.getAttribute("data-slide") || "hero";
    var dockIds = { hero: 1, prices: 1, booking: 1, contacts: 1 };
    $$("a", dock).forEach(function (a) {
      var id = (a.getAttribute("href") || "").slice(1);
      a.classList.toggle("is-current", id === slide || (slide === "hero" && id === "hero"));
    });
    var more = dock.querySelector("[data-m-menu]");
    if (more) more.classList.toggle("is-current", !dockIds[slide]);
  }

  function zonePairs(tr) {
    var flat = [];
    $$("td", tr).forEach(function (td) {
      var span = parseInt(td.getAttribute("colspan") || "1", 10);
      var text = td.textContent.trim();
      for (var i = 0; i < span; i++) flat.push(text);
    });
    return {
      universe: [flat[0] || "—", flat[1] || flat[0] || "—"],
      bootcamp: [flat[2] || "—", flat[3] || flat[2] || "—"],
      vip: [flat[4] || "—", flat[5] || flat[4] || "—"]
    };
  }

  function readPrices() {
    var table = $("[data-ptable]");
    if (!table) return [];
    return $$("tbody tr", table).map(function (tr) {
      if (tr.classList.contains("pt-group")) {
        return { type: "group", title: tr.textContent.trim() };
      }
      var th = tr.querySelector("th");
      var pairs = zonePairs(tr);
      return {
        type: "row",
        label: th ? th.innerHTML : "",
        universe: pairs.universe,
        bootcamp: pairs.bootcamp,
        vip: pairs.vip
      };
    });
  }

  function renderPriceList() {
    if (!priceRoot) return;
    var list = $(".m-price-list", priceRoot);
    var rows = readPrices();
    list.innerHTML = rows.map(function (row) {
      if (row.type === "group") return '<p class="m-price-group">' + row.title + "</p>";
      var pair = row[priceZone] || ["—", "—"];
      var same = pair[0] === pair[1];
      return '<div class="m-price-row"><span>' + row.label + "</span>" +
        (same
          ? "<b>" + pair[0] + "</b><b></b>"
          : "<b>" + pair[0] + "</b><b>" + pair[1] + "</b>") +
        "</div>";
    }).join("");
    list.classList.remove("is-swap");
    void list.offsetWidth;
    list.classList.add("is-swap");
    $$(".m-price-tabs button", priceRoot).forEach(function (btn) {
      btn.setAttribute("aria-pressed", btn.getAttribute("data-zone") === priceZone ? "true" : "false");
    });
  }

  function mountPrice() {
    var panel = $("#prices .price");
    if (!panel || priceRoot) return;
    priceRoot = document.createElement("div");
    priceRoot.className = "m-price";
    priceRoot.innerHTML =
      '<div class="m-price-tabs" role="group" aria-label="Зона">' +
        '<button type="button" data-zone="universe" aria-pressed="true">Universe</button>' +
        '<button type="button" data-zone="bootcamp" aria-pressed="false">Bootcamp</button>' +
        '<button type="button" data-zone="vip" aria-pressed="false">VIP</button>' +
      "</div>" +
      '<div class="m-price-head m-price-row"><span>Будни / выходные</span><b>буд</b><b>вых</b></div>' +
      '<div class="m-price-list"></div>' +
      '<ul class="m-price-extra"></ul>';
    panel.appendChild(priceRoot);
    var extra = $(".m-price-extra", priceRoot);
    $$("#prices .price-extra li").forEach(function (li) {
      var item = document.createElement("li");
      item.innerHTML = li.innerHTML;
      extra.appendChild(item);
    });
    priceRoot.addEventListener("click", function (e) {
      var btn = e.target.closest("[data-zone]");
      if (!btn) return;
      priceZone = btn.getAttribute("data-zone");
      renderPriceList();
    });
    renderPriceList();
  }

  function unmountPrice() {
    if (!priceRoot) return;
    priceRoot.remove();
    priceRoot = null;
  }

  function mountRules() {
    if (ruleBackup.length) return;
    $$(".rules li").forEach(function (li, i) {
      ruleBackup.push(li.innerHTML);
      var text = li.textContent.trim();
      li.innerHTML =
        '<button class="m-rule-btn" type="button" aria-expanded="false">' +
          "<i>" + String(i + 1).padStart(2, "0") + "</i>" +
          "<span>" + text + "</span>" +
        "</button>" +
        '<div class="m-rule-body"><p>' + text + "</p></div>";
    });
    var rules = $(".rules");
    if (!rules || rules.getAttribute("data-m-rules")) return;
    rules.setAttribute("data-m-rules", "1");
    rules.addEventListener("click", function (e) {
      var btn = e.target.closest(".m-rule-btn");
      if (!btn || !mq.matches) return;
      var item = btn.parentElement;
      var open = !item.classList.contains("is-open");
      $$(".rules li").forEach(function (li) {
        li.classList.remove("is-open");
        var b = $(".m-rule-btn", li);
        if (b) b.setAttribute("aria-expanded", "false");
      });
      if (open) {
        item.classList.add("is-open");
        btn.setAttribute("aria-expanded", "true");
      }
    });
  }

  function unmountRules() {
    if (!ruleBackup.length) return;
    $$(".rules li").forEach(function (li, i) {
      li.classList.remove("is-open");
      li.innerHTML = ruleBackup[i];
    });
    ruleBackup = [];
  }

  function apply() {
    document.body.classList.toggle("is-phone", mq.matches);
    if (mq.matches) {
      mountPrice();
      mountRules();
      syncDock();
    } else {
      unmountPrice();
      unmountRules();
    }
  }

  if (dock) {
    dock.addEventListener("click", function (e) {
      var menu = e.target.closest("[data-m-menu]");
      if (!menu) return;
      var toggle = document.getElementById("nav-toggle");
      if (toggle) toggle.click();
    });
  }

  var slideWatch = new MutationObserver(syncDock);
  slideWatch.observe(document.body, { attributes: true, attributeFilter: ["data-slide"] });

  if (mq.addEventListener) mq.addEventListener("change", apply);
  else mq.addListener(apply);
  apply();
})();
