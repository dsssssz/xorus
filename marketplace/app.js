const $ = (s) => document.querySelector(s),
  main = $("main");
const signup = location.hash.startsWith("#new.");
const invite = location.hash.slice(signup ? 5 : 1);
if (invite) {
  sessionStorage.removeItem("token");
  history.replaceState(null, "", "/");
}
const labels = {
  buyer: "Покупатель",
  invited: "Приглашение",
  join: "Открыть условия",
  revokeOffer: "Отозвать приглашение",
  hold: "Продажи остановлены",
  complain: "Пожаловаться на лот",
  withdraw: "Отозвать проверку",
  rate: "Оставить отзыв",
  flag: "Пожаловаться",
  moderate: "Проверено, оставить отзыв",
  seller: "Продавец",
  reviewer: "Рецензент",
  admin: "Модератор",
  draft: "Черновик",
  queue: "На проверке",
  issues: "Есть замечания",
  approved: "На модерации",
  checked: "Отчёт готов",
  live: "В продаже",
  reserved: "Резерв",
  sent: "На приёмке",
  revision: "Правки",
  dispute: "Спор",
  done: "Принято",
  edit: "Заменить исходник",
  submit: "Запросить проверку",
  review: "Подписать отчёт",
  publish: "Опубликовать",
  reserve: "Купить (тест)",
  send: "Передать файл",
  download: "Скачать HTML",
  accept: "Принять сайт",
  fix: "Запросить правки",
  disputeAction: "Открыть спор",
  return: "Вернуть на правки",
  help: "Обратиться в поддержку",
  resolve: "Ответить на заявку",
  cancel: "Отменить резерв",
  refund: "Оформить тестовый возврат",
  cancelled: "Отменено",
  refunded: "Тестовый возврат",
  archive: "Снять и архивировать",
  archived: "В архиве",
  restore: "Вернуть в черновики",
  reject: "Отклонить",
};
let data,
  tab = "Сайты",
  selected,
  q = "",
  filter = "",
  order = 0,
  mobile = false;
let fav = [],
  compare = [];
async function api(action, p = {}) {
  const res = await fetch("/api", {
    signal: AbortSignal.timeout(30000),
    method: "POST",
    headers: {
      Authorization: action === "login" ? invite : sessionStorage.token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ action, mode: sessionStorage.mode, ...p }),
  }).catch(() => {
    throw Error(
      "Нет ответа сервера. Результат неизвестен. Обновите список перед повтором.",
    );
  });
  if (!res.ok)
    throw Error(
      p.file
        ? "Файл отклонён. Проверьте согласие, структуру по example.html и допустимые теги."
        : "Действие недоступно. Проверьте данные. Обновите список.",
    );
  if (action === "download")
    return { file: await res.blob(), receipt: res.headers.get("X-Receipt") };
  return ["copyFile", "note"].includes(action) ? res.blob() : res.json();
}
const destructive = new Set([
  "archive",
  "disputeAction",
  "refund",
  "revokeOffer",
  "withdraw",
  "reject",
  "cancel",
  "flag",
  "complain",
]);
const btn = (a, t = labels[a], on = false) =>
  `<button data-a="${a}" class="${destructive.has(a) ? "danger" : on ? "primary" : ""}">${a === "copy" ? icon("save") : a === "proof" ? icon("paper") : ""}${t}</button>`;
const options = (i = 0) =>
  data.designs
    .map(
      ([n, s], j) =>
        `<option value="${j}" ${i === j ? "selected" : ""}>${n}, ${s}</option>`,
    )
    .join("");
const picker =
  '<div id="picker" hidden><label>Один HTML до 32 КиБ или 2–4 страницы по 16 КиБ, всего до 32 КиБ. В пакете нужен index.html, дополнительно about.html, catalog.html или contact.html. UTF-8 без стилей, скриптов и внешних ресурсов.<input type="file" multiple id="file" accept=".html,text/html"></label></div>';
function bindPicker() {
  const el = $("#design") || $("[name=design]");
  if (!el) return;
  el.onchange = () => {
    $("#picker").hidden = el.value !== "4";
  };
  el.onchange();
}
async function attachment() {
  const files = [...$("#file").files];
  if (
    !files.length ||
    files.length > 4 ||
    files.some(
      (f) =>
        f.type !== "text/html" ||
        !f.size ||
        f.size > (files.length === 1 ? 32768 : 16384),
    ) ||
    files.reduce((n, f) => n + f.size, 0) > 32768
  )
    throw Error("Проверьте тип и размер HTML");
  const encoded = await Promise.all(
    files.map(async (f) => ({
      name: f.name,
      type: f.type,
      bytes: btoa(
        String.fromCharCode(...new Uint8Array(await f.arrayBuffer())),
      ),
    })),
  );
  return files.length === 1 ? encoded[0] : encoded;
}
function checksum(sha, title = "SHA256") {
  if (!sha) return "Нет контрольной суммы";
  return `<details class="hash"><summary>${title} ${sha.slice(0, 8)}…${sha.slice(-6)}</summary><code>${sha}</code>${btn("clipboard", "Скопировать")}</details>`;
}
function packageInfo(m, download = false) {
  if (!m?.manifest) return "";
  return `<details class="package"><summary>Страницы пакета (${m.manifest.files.length})</summary>${m.manifest.files.map((f, i) => `<div class="fileRow"><div><b>${f.name}</b><small>${f.size} Б</small>${checksum(f.sha256)}</div>${download ? `<button data-a="part" data-index="${i}" aria-label="Скачать ${f.name}">${icon("save")}</button>` : ""}</div>`).join("")}${checksum(m.manifestSha, "Манифест SHA256")}</details>`;
}
const date = (t) => new Date(t).toLocaleString("ru");
function sellerProfile(full, uid) {
  const { name, sales: completed } = data.profiles.find((m) => m.uid === uid);
  const reviews = completed
    .filter((x) => x.score)
    .map((x) => ({ ...x, rating: x }));
  if (!full && !reviews.length && !completed.length) return "";
  const rating = reviews.length
    ? "★ " +
      (
        reviews.reduce((s, x) => s + x.rating.score, 0) / reviews.length
      ).toFixed(1)
    : completed.length
      ? "Сделок " + completed.length
      : "";
  return `<details class="profile"><summary>${full ? "Продавец " : ""}${name} <b>${rating}</b></summary><p>Завершено сделок — ${completed.length}</p><p>В продаже — ${
    data.items
      .filter((x) => x.owner === uid && !x.recipient && x.state === "live")
      .map((x) => x.name)
      .join(", ") || "нет"
  }</p>${reviews.map((x) => `<p>Демо №${x.id}<br>${x.name}　★ ${x.rating.score}<br>${x.rating.text}</p>`).join("")}</details>`;
}
// Tabler via Iconify, MIT. See Tabler-LICENSE.txt.
const icons = {
  layers:
    '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.75" d="M12 4L4 8l8 4l8-4zm-8 8l8 4l8-4M4 16l8 4l8-4"/>',
  message:
    '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.75" d="m3 20l1.3-3.9C1.976 12.663 2.874 8.228 6.4 5.726c3.526-2.501 8.59-2.296 11.845.48c3.255 2.777 3.695 7.266 1.029 10.501S11.659 20.922 7.7 19z"/>',
  tiles:
    '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.75" d="M4 5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zm10 0a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1zM4 15a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zm10 0a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1z"/>',
  bag: '<path d="M4 7h16l1 12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2L4 7Z M8 9V6a4 4 0 0 1 8 0v3 M9 14l2 2 4-4"/>',
  add: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.75" d="M12 5v14m-7-7h14"/>',
  shield:
    '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.75" d="M11.46 20.846A12 12 0 0 1 3.5 6A12 12 0 0 0 12 3a12 12 0 0 0 8.5 3a12 12 0 0 1-.09 7.06M15 19l2 2l4-4"/>',
  culture:
    '<path d="M9 17V6l11-3v11 M9 10l11-3"/><ellipse cx="6" cy="17.5" rx="3" ry="2.5"/><ellipse cx="17" cy="14.5" rx="3" ry="2.5"/>',
  interior:
    '<path d="M5 11V7q0-3 3-3h8q3 0 3 3v4 M5 19v2m14-2v2 M6 14h12v-2a2 2 0 0 1 4 0v4q0 3-3 3H5q-3 0-3-3v-4a2 2 0 0 1 4 0Z"/>',
  study: '<path d="m2 9 10-5 10 5-10 5Z M6 11v6q6 5 12 0v-6M22 9v7"/>',
  code: '<path d="m7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16"/>',

  heart:
    '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.75" d="M19.5 12.572L12 20l-7.5-7.428A5 5 0 1 1 12 6.006a5 5 0 1 1 7.5 6.572"/>',
  compare:
    '<path d="M3.5 8h16m-4.3-4.3L19.5 8l-4.3 4.3"/><path d="M20.5 16h-16m4.3-4.3L4.5 16l4.3 4.3"/>',
  save: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
  paper: '<path d="M5 3h10l4 4v14H5zM9 11h6m-6 5h5"/>',
  refresh: '<path d="M20 10a8 8 0 1 0-1 7M20 4v6h-6"/>',
  leave: '<path d="M10 4H4v16h6m-1-8h12m-5-5 5 5-5 5"/>',
  mode: '<path d="M3 8h18l-4-4m4 12H3l4 4"/>',
  find: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.75" d="M3 10a7 7 0 1 0 14 0a7 7 0 1 0-14 0m18 11l-6-6"/>',
  arrow:
    '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.75" d="M5 12h14m-6 6l6-6m-6-6l6 6"/>',
  chevron:
    '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.75" d="m6 9l6 6l6-6"/>',
  tune: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.75" d="M12 6a2 2 0 1 0 4 0a2 2 0 1 0-4 0M4 6h8m4 0h4M6 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0m-2 0h2m4 0h10m-5 6a2 2 0 1 0 4 0a2 2 0 1 0-4 0M4 18h11m4 0h1"/>',
  check:
    '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.75" d="m5 12l5 5L20 7"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
};
const icon = (k) =>
  `<svg class="${k}" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${icons[k]}</svg>`;
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
function motion(el, frames, duration = 210) {
  el.getAnimations().forEach((a) => a.cancel());
  if (!reduced.matches && !document.hidden)
    return el.animate(frames, {
      duration,
      easing: "cubic-bezier(.2,.7,.25,1)",
    });
}
function react(button, on) {
  button.setAttribute("aria-pressed", String(on));
  const heart = button.querySelector(".heart");
  if (heart)
    motion(
      heart,
      {
        transform: (on ? [0.78, 1.24, 0.93, 1] : [1, 0.78, 1]).map(
          (v) => "scale(" + v + ")",
        ),
      },
      250,
    );
  else
    button.querySelectorAll("path").forEach((path, i) =>
      motion(
        path,
        {
          transform: [0, (i ? -4 : 4) * (on ? 1 : -1), 0].map(
            (v) => "translateX(" + v + "px)",
          ),
        },
        230,
      ),
    );
}
const orders = ["Новые", "Дешевле", "Дороже"];
const nicheIcons = {
  Культура: "culture",
  Образование: "study",
  Интерьер: "interior",
  Статика: "code",
  Тест: "shield",
};
const separate = (text) => text.replaceAll(" · ", "<br>");

let facets = {};
const dimensions = [
  [
    "delivery",
    "Передача",
    (x) => (x.upload ? "Самостоятельный HTML" : "Исходник со стилями"),
  ],
  ["license", "Лицензия", (x) => x.license],
  ["stack", "Стек", (x) => (x.upload ? "HTML" : "HTML и CSS")],
  [
    "verified",
    "Проверка",
    (x) =>
      x.summary?.verified
        ? "Проверено в объёме профиля"
        : x.summary
          ? "Только автотест"
          : x.status,
  ],
];
function matching(x) {
  return (
    (!facets.min || x.price >= Number(facets.min)) &&
    (!facets.max || x.price <= Number(facets.max)) &&
    dimensions.every(
      ([key, , value]) => !facets[key] || facets[key] === value(x),
    )
  );
}
function moreFilters(items) {
  return `<details id="more"><summary>Цена, передача и проверка</summary><div class="prices">${["min", "max"].map((k, i) => `<label>Цена ${i ? "до" : "от"}, ₽<input data-facet="${k}" type="number" min="1" max="1000000" value="${facets[k] || ""}"></label>`).join("")}</div>
 ${dimensions.map(([key, label, value]) => `<label>${label}<select data-facet="${key}"><option value="">Все</option>${[...new Set(items.map(value))].map((v) => `<option ${facets[key] === v ? "selected" : ""}>${v}</option>`).join("")}</select></label>`).join("")}
 <button id="apply">Применить</button></details>`;
}
function filters(grid) {
  const trigger = $("#filter"),
    panel = $("#filters");
  function sync() {
    const count =
      Number(!!filter) +
      Number(!!order) +
      Object.values(facets).filter(Boolean).length;
    trigger.querySelector("span").textContent = count || "";
    trigger.classList.toggle("chosen", !!count);
    trigger.setAttribute(
      "aria-description",
      [count ? "Выбрано: " + count : "", filter, orders[order]]
        .filter(Boolean)
        .join(", "),
    );
    main
      .querySelectorAll("[data-category]")
      .forEach((el) =>
        el.setAttribute("aria-pressed", String(el.dataset.category === filter)),
      );
    panel
      .querySelectorAll("[data-niche]")
      .forEach((el) =>
        el.setAttribute("aria-pressed", String(el.dataset.niche === filter)),
      );
    panel
      .querySelectorAll("[data-order]")
      .forEach((el) =>
        el.setAttribute("aria-pressed", String(+el.dataset.order === order)),
      );
  }
  function position() {
    const box = trigger.getBoundingClientRect();
    panel.style.setProperty(
      "--right",
      Math.max(12, innerWidth - box.right) + "px",
    );
    panel.style.setProperty(
      "--top",
      Math.max(
        8,
        Math.min(box.bottom + 8, innerHeight - panel.offsetHeight - 8),
      ) + "px",
    );
  }
  function dismiss() {
    panel.close();
    trigger.setAttribute("aria-expanded", "false");
    trigger.focus({ preventScroll: true });
    window.removeEventListener("resize", position);
  }
  if ($("#more")) {
    $("#more").ontoggle = position;
    $("#more").addEventListener("transitionend", () => {
      if (panel.open) position();
    });
  }
  trigger.onclick = () => {
    for (const field of panel.querySelectorAll("[data-facet]"))
      field.value = facets[field.dataset.facet] || "";
    panel.showModal();
    position();
    window.addEventListener("resize", position);
    trigger.setAttribute("aria-expanded", "true");
    panel
      .querySelector("[data-niche][aria-pressed=true]")
      .focus({ preventScroll: true });
    motion(
      panel,
      {
        transform: [
          innerWidth < 650 ? "translateY(100%)" : "translateY(-6px) scale(.97)",
          "none",
        ],
        opacity: [0.4, 1],
      },
      240,
    );
  };
  panel.oncancel = (e) => {
    e.preventDefault();
    dismiss();
  };
  panel.onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) {
      if (e.target !== panel || !e.detail) return;
      const rect = panel.getBoundingClientRect();
      if (
        e.clientX < rect.left ||
        e.clientX > rect.right ||
        e.clientY < rect.top ||
        e.clientY > rect.bottom
      )
        dismiss();
      return;
    }
    if (b.id === "closeFilters") return dismiss();
    if (b.id === "apply") {
      const fields = [...panel.querySelectorAll("[data-facet]")];
      if (fields.some((el) => !el.reportValidity())) return;
      const next = Object.fromEntries(
        fields.map((el) => [el.dataset.facet, el.value]),
      );
      if (next.min && next.max && +next.min > +next.max)
        return alert("Укажите максимальную цену не ниже минимальной.");
      facets = next;
    } else if (b.id === "resetFilters") {
      facets = {};
      if ($("#more")) $("#more").open = false;
      order = 0;
      filter = "";
      q = "";
      $(".search input").value = "";
    } else if (b.hasAttribute("data-order")) order = +b.dataset.order;
    else filter = b.dataset.niche;
    sync();
    dismiss();
    grid();
    motion(
      $("main .grid"),
      { opacity: [0.45, 1], transform: ["translateY(4px)", "none"] },
      180,
    );
  };
  main.querySelectorAll("[data-category]").forEach((el) => {
    el.onclick = () => {
      if (filter === el.dataset.category) return;
      filter = el.dataset.category;
      sync();
      grid();
    };
  });
  sync();
}
let purchases = false;
function purchaseCard(x) {
  const c = x.contract;
  return `<article data-id="${x.id}"><small>Покупка №${x.id} / ${date(x.acceptance.stamp)}</small>
 <h2>${x.name} <span>${c.total.toLocaleString("ru")} ₽</span></h2>
 <p>${c.delivery} v${c.version}<br>${c.license}<br>${c.support}</p>
 <div class="row">${btn("copy", c.manifest ? "Скачать комплект" : "Скачать версию", true)}${btn("proof", "Документ JSON")}</div>
 <small>Тестовое подтверждение Ed25519. Не счёт и не юридический сертификат.</small>
 ${packageInfo(c, true)}
 <details><summary>Состав и инструкция</summary>${c.manifest ? "В site.json входят все страницы. Сохраните их рядом под исходными именами." : "Только index.html."} Домен и хостинг не входят. Сверьте файл с документом и открытым ключом оператора. До проверки кода не открывайте HTML. Для размещения согласованной копии нужен корень статического хостинга с UTF-8. Обновления требуют отдельного соглашения.</details>
 <details><summary>Версия и проверка</summary>${separate(c.scope)}<br>${c.complete ? "Проверено в указанном объёме" : "Автотест"} ${c.coverage}<br>${c.checkedAt ? date(c.checkedAt) : ""}<br>${checksum(c.sha)}<p>Подпись фиксирует содержимое, не гарантирует права или безопасность.</p>${x.history
   .filter((h) => ["edit", "reserve", "send", "accept"].includes(h.action))
   .map((h) => `<p>v${h.version}　${labels[h.action]}<br>${date(h.time)}</p>`)
   .join("")}</details>
 <div class="row">${btn("write", "Диалог")}${btn("purchase", "Сделка и поддержка")}</div>
 <small>${x.help ? (x.help.status === "open" ? "Заявка открыта" : "Есть ответ") : "Заявок нет"}</small></article>`;
}
async function drive(x, button) {
  const demo = await api("drive", { id: x.id, rev: x.rev });
  if (
    !button.isConnected ||
    demo.sha !== x.summary?.sha ||
    demo.version !== x.version
  )
    return;
  const dialog = document.createElement("dialog");
  dialog.id = "drive";
  dialog.setAttribute("aria-label", "Тест-драйв");
  dialog.innerHTML = `<div class="row"><b>Тест-драйв v${demo.version}</b><button id="dismiss">Закрыть</button></div>
 <small>Снимки проверенной версии. Без отправки данных. Видимое можно скопировать.</small>
 <div class="row"><button data-size="390">Телефон</button><button data-size="1366">Компьютер</button></div>
 <iframe title="Кадр демонстрации" sandbox="" referrerpolicy="no-referrer"></iframe>
 <div class="row"><button data-view="full">Главная</button><button data-view="contact">Контакты</button></div>`;
  document.body.append(dialog);
  const frame = dialog.querySelector("iframe");
  let size = "390",
    view = "full";
  function paint() {
    const png = demo.frames[size + view];
    if (!/^[a-zA-Z0-9+/]+=*$/.test(png)) throw Error("Неверный кадр");
    frame.className = size === "390" ? "phone" : "desktop";
    frame.srcdoc = `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; form-action 'none'; base-uri 'none'"><body marginwidth="0" marginheight="0"><img alt="Демо ${size} px" width="100%" src="data:image/png;base64,${png}">`;
    for (const b of dialog.querySelectorAll("[data-view],[data-size]"))
      b.setAttribute(
        "aria-pressed",
        String(b.dataset.size === size || b.dataset.view === view),
      );
  }
  dialog.onclick = (e) => {
    if (e.target.id === "dismiss") return dialog.close();
    if (e.target.dataset.size || e.target.dataset.view) {
      size = e.target.dataset.size || size;
      view = e.target.dataset.view || view;
      paint();
    }
  };
  const lifetime = setTimeout(
    () => dialog.close(),
    Math.min(60000, (x.inviteUntil || Infinity) - Date.now()),
  );
  dialog.onclose = () => {
    clearTimeout(lifetime);
    dialog.remove();
    button.focus({ preventScroll: true });
  };
  paint();
  dialog.showModal();
}
// Render only the same authorized snapshot as the card. No source, report or URL input.
function showRay(item, trigger) {
  if (document.querySelector("#ray")) return;
  const dialog = document.createElement("dialog");
  dialog.id = "ray";
  dialog.setAttribute("aria-labelledby", "rayTitle");
  const summary = item?.summary;
  const image = item && !item.upload && summary;
  dialog.innerHTML = `<div class="panelHead"><strong>${icon("layers")} X-Ray</strong><button autofocus aria-label="Закрыть">${icon("close")}</button></div>
    <h2 id="rayTitle">${item ? item.name + " / v" + item.version : "Как читать паспорт"}</h2>
    ${
      image
        ? `<div class="reveal" aria-hidden="true"><img src="/shot/${item.design}/1366" alt=""><div><b>${summary.coverage}</b>Пройдено<br>${summary.manual ? "С экспертом" : "Автотест"}</div></div>
    <label>Раскрыть данные проверки<input type="range" min="0" max="100" step="1" value="62"></label>`
        : ""
    }
    ${item ? `<h3>${item.status}</h3>` : ""}
    ${
      summary
        ? `<p>Обязательные проверки <b>${summary.coverage}</b><br>${date(summary.date)}</p><p>${separate(summary.scope)}</p>${checksum(summary.sha)}`
        : item
          ? "<p>Для этой версии нет доступной сводки.</p>"
          : "<p>Откройте X-Ray у сайта. Первое число показывает, сколько проверок пройдено. Второе — сколько проверок требуется. Автотест не заменяет проверку эксперта.</p>"
    }
    <p>Результат относится только к указанной версии и объёму проверки. Он не гарантирует безопасность.</p>
    ${item?.upload ? "<small>Загруженные страницы не запускаются. Превью недоступно.</small>" : ""}`;
  const slider = dialog.querySelector("input");
  if (slider)
    slider.oninput = () =>
      dialog
        .querySelector(".reveal")
        .style.setProperty("--reveal", slider.value + "%");
  dialog.querySelector("button").onclick = () => dialog.close();
  dialog.onclick = (e) => {
    if (e.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    if (
      e.clientX < box.left ||
      e.clientX > box.right ||
      e.clientY < box.top ||
      e.clientY > box.bottom
    )
      dialog.close();
  };
  dialog.onclose = () => {
    dialog.remove();
    if (document.activeElement === document.body) trigger.focus({ preventScroll: true });
  };
  document.body.append(dialog);
  dialog.showModal();
}

$("#rayHelp").insertAdjacentHTML("afterbegin", icon("layers"));
$("#rayHelp").onclick = (e) => showRay(null, e.currentTarget);
function card(x, full = false) {
  const { id, name, price, state, summary: s, design: d } = x;
  if (state === "invited" && data.role === "buyer")
    return `<article data-id="${id}"><b>Приватная сделка №${id}</b><p>Приглашение до ${date(x.inviteUntil)}. Просмотр не создаёт резерв.</p>${btn("join")}</article>`;
  const preview = x.upload
    ? '<div class="file">HTML, ' + x.upload.size + " Б</div>"
    : `<img class="${full && mobile ? "mobile" : ""}" src="/shot/${d}/${full && mobile ? 390 : 1366}" alt="Макет ${data.designs[d][0]}">`;
  const cost = x.external ? "Вне площадки" : price.toLocaleString("ru") + " ₽";
  const seller = data.role === "buyer" ? sellerProfile(full, x.owner) : "";
  const scope = x.upload ? "HTML без запуска" : "HTML, 5 ширин";
  const brief = s
    ? `<b>${s.verified ? "✓ Проверено" : "Автотест"} ${s.coverage}</b><small>${scope} <time>${new Date(s.date).toLocaleDateString("ru", { day: "2-digit", month: "2-digit" })}</time></small>`
    : x.status;
  const marks =
    data.role === "buyer" && !x.recipient && state === "live"
      ? `<div class="marks"><button data-a="ray" aria-haspopup="dialog" aria-label="X-Ray: ${name}">${icon("layers")}X-Ray</button><button data-a="compare" aria-label="Сравнить" aria-pressed="${compare.includes(id)}" title="Сравнить">${icon("compare")}</button><button data-a="fav" aria-label="Избранное" aria-pressed="${fav.includes(id)}" title="Избранное">${icon("heart")}</button></div>`
      : "";
  const terms = `Исходник ${x.upload ? "HTML" : "HTML/CSS"} без поддержки<br>${x.license}<br>Без домена и хостинга`;
  if (!full)
    return `<article data-id="${id}"><button class="lot" data-a="open" aria-label="Подробнее" aria-description="${name}">${preview}<small class="category">${data.designs[d][1]} <span>${state === "live" ? "Демо" : labels[state]}</span></small><b>${name}</b><strong>${cost}${icon("arrow")}</strong></button><div class="brief">${brief}</div>${tab === "Сравнить" ? "<small>" + terms + "</small>" : ""}${seller}${marks}</article>`;
  const currentReport = x.candidate || x.reports?.at(-1);
  const meta =
    currentReport?.version === x.version
      ? ""
      : s || x.upload
        ? `<details><summary>Версия и границы проверки</summary>${s ? separate(s.scope) + "<br>" + date(s.date) : "Файл в карантине"}${checksum((s || x.upload).sha)}Лицензии, зависимости, скорость и полная доступность не проверены.</details>`
        : "";
  return `<article data-id="${id}">${x.upload ? "" : preview}<small><span>${x.recipient ? "Приватно / Демо" : "Демо"}</span>　${data.designs[d][1]}　${labels[state]}</small>
 <h2>${name} <span>${cost}</span></h2>${s ? '<button data-a="ray" aria-haspopup="dialog">' + icon("layers") + "X-Ray</button>" : ""}${seller}
 <div>${terms}</div>
 ${x.upload ? "<small>Тест-драйв недоступен. Только статическая проверка.</small>" : x.offer && s ? btn("drive", "Тест-драйв") : ""}
 <details><summary>Права и развёртывание</summary>Лицензия по заявлению продавца. ${x.license === "Один проект" ? "Разрешено использовать в одном проекте." : "Разрешена адаптация для собственных проектов."} Перепродажа не включена. Нужен статический хостинг с UTF-8. Сборка, сервер и база не входят. Неисключительная лицензия. Обновления и сопровождение отсутствуют.</details>
 <p>${s ? `<em>${s.verified ? "✓ " : ""}${x.status} ${s.coverage}</em><br>${scope}<br>${date(s.date)}` : x.status}</p>
 <p>Поставка v${x.version}, ${x.upload?.manifest ? "site.json" : "index.html"}${x.upload ? ", " + x.upload.size + " Б, " + (x.upload.quarantine ? "Карантин" : "Статический файл") + ". Без запуска и превью" : " со стилями"}. Сохраните в корне статического хостинга.</p>
 ${packageInfo(x.upload)}
 ${x.upload ? "" : btn("mobile", mobile ? "Десктоп" : "Мобильный вид")}${meta}${actions(x)}</article>`;
}
function passport(r) {
  const groups = [
    ["failed", "Ошибки"],
    ["passed", "Пройдено"],
    ["not tested", "Не проверено"],
    ["not applicable", "Не применимо"],
  ];
  const sets = groups.map(([key, title]) => ({
    key,
    title,
    rows: r.controls.filter((c) => c.result === key),
  }));
  const severity = ["Блокирует", "Высокая", "Средняя"];
  sets[0].rows.sort(
    (a, b) => severity.indexOf(a.importance) - severity.indexOf(b.importance),
  );
  return `<div class="passport"><h3>Технический паспорт v${r.version}${r.extended ? " / Extended" : ""}</h3>
 ${r.extended ? "<p>Приложение не запускалось. Расширенная проверка не завершена.</p>" : ""}
 <small>${r.controls[0].profile}　${r.manual ? "Рецензент" : "Автотест"}<br>Обязательные проверки <b>${r.coverage || "—"}</b></small>
 <p>${r.controls[0].profile === "Static" ? "Только разметка. Файл не запускался." : "Локальное демо на пяти ширинах."} Без оценки полной безопасности.</p>
 ${sets.map(({ key, title, rows }) => `<details class="group ${key === "failed" && rows.length ? "failed" : ""}" ${key === "failed" && rows.length ? "open" : ""}><summary>${title} <span>${rows.length}</span></summary>${rows.map((c) => `<p><b>${c.label}</b>${separate(c.evidence)}<small>${c.id}　${c.method === "auto" ? "Автоматически" : "Вручную"}　${c.importance}<br>${c.required ? "Обязательный" : "Дополнительный"}　${c.source || ""} ${c.date ? date(c.date) : ""}</small></p>`).join("")}</details>`).join("")}
 <details class="group meta"><summary>Технические данные</summary>${separate(r.scope)}<br>${r.matrixVersion || "Архив"}<p>${date(r.date)}</p>${checksum(r.sha)}</details></div>`;
}
function reports(x) {
  return [...(x.reports || []), ...(x.candidate ? [x.candidate] : [])]
    .reverse()
    .map((r, i) =>
      !i && r.version === x.version
        ? passport(r)
        : `<details><summary>Архив v${r.version}, ${date(r.date)}</summary>${passport(r)}</details>`,
    )
    .join("");
}
function actions(x) {
  const { role } = data,
    a = [],
    s = x.state;
  let extra = "";
  if (s === "done" && x.rating) {
    extra = `<p>Демо-отзыв №${x.id}　★ ${x.rating.score}<br>${x.rating.text} ${x.flagged ? "На рассмотрении" : ""}</p>`;
    if (role === "seller" && !x.flagged && !x.resolved) a.push("flag");
  }
  if (role === "buyer" && s === "done" && !x.rating) {
    extra =
      '<label>Оценка<select id="score"><option>1</option><option>2</option><option>3</option><option>4</option><option>5</option></select></label><input id="text" maxlength="160" placeholder="Демо-отзыв">';
    a.push("rate");
  }
  if (
    role === "seller" &&
    ["draft", "issues", "live", "checked", "approved"].includes(s)
  ) {
    a.push("submit", "edit", "archive");
    extra =
      `<details><summary>Название, лицензия и цена</summary><label>Название<input id="title" maxlength="45" value="${x.name}"></label><label>Цена<input type="number" id="amount" value="${x.price}"></label><label>Лицензия<select id="terms">${["Один проект", "Свободная адаптация"].map((t) => `<option ${x.license === t ? "selected" : ""}>${t}</option>`).join("")}</select></label></details><label>Замена файла<select id="design">` +
      options(x.design) +
      "</select></label>" +
      picker +
      '<label><input type="checkbox" id="consent"> Подтверждаю права и согласие на проверку замены</label>';
  }
  if (role === "seller" && x.recipient && ["invited", "live"].includes(s)) {
    a.length = 0;
    a.push("revokeOffer");
    extra = "<p>Приватно до " + date(x.inviteUntil) + "</p>";
  }
  if (role === "seller" && s === "archived") a.push("restore");
  if (role === "seller" && s === "queue") a.push("archive");
  if (
    role === "seller" &&
    ["reserved", "revision"].includes(s) &&
    (!x.deadline || Date.now() <= x.deadline)
  )
    a.push("send");
  if (role === "reviewer") {
    a.push("review");
    extra = `<label>Решение<select id="outcome"><option value="clear">Без дополнительных замечаний</option><option value="failed">Есть замечание</option><option value="na">Форма отсутствует, N/A</option></select></label><label>Важность<select id="severity"><option>Высокая</option><option>Средняя</option><option>Блокирует</option></select></label><label>Наблюдение или основание N/A, от 10 знаков, без секретов<input id="note" maxlength="240"></label><label><input type="checkbox"> Сверил ${x.upload ? "метаданные" : "оба снимка"}, состав и результаты</label>`;
  }
  if (role === "admin") {
    if (s === "hold") {
      a.push("withdraw");
      extra = "<p>" + escapeText(x.complaint.reason) + "</p>";
    }
    if (x.flagged) a.push("moderate");
    if (s === "dispute") a.push("return", "refund");
    if (s === "approved") a.push("publish", "reject");
    if (x.help?.status === "open") a.push("resolve");
  }
  if (role === "buyer") {
    if (s === "live" && x.offer) a.push("reserve");
    if (s === "reserved") a.push("cancel");
    if (["reserved", "revision"].includes(s)) a.push("disputeAction");
    if (s === "sent") {
      if (Date.now() <= x.due) {
        if (x.downloaded) a.push("accept");
        a.push("download");
      }
      a.push("fix", "disputeAction");
      extra = [
        "Получил исходник",
        "Домен и хостинг исключены",
        "Лицензия понятна",
        "Инструкция получена",
        "Проверка изучена",
      ]
        .map((t) => '<label><input type="checkbox"> ' + t + "</label>")
        .join("");
    }
  }
  if (
    role !== "admin" &&
    x.contract &&
    (!x.help || x.help.status === "answered")
  )
    a.push("help");
  const limit =
    s === "sent"
      ? x.due
      : ["reserved", "revision", "dispute"].includes(s)
        ? x.deadline
        : null;
  const terms = x.offer || x.contract;
  const quote = terms
    ? `<div class="quote"><b>${terms.legacy ? "Старый заказ" : x.offer ? "Условия тестовой покупки" : "Условия заказа"} №${x.id}</b><dl><dt>Поставка</dt><dd>${terms.delivery} v${terms.version}</dd><dt>Лицензия</dt><dd>${terms.license}</dd><dt>Поддержка</dt><dd>${terms.support}</dd><dt>Комиссия</dt><dd>${terms.fee} ₽</dd><dt>Итого</dt><dd>${terms.total.toLocaleString("ru")} ₽</dd></dl><small>На приёмку ${terms.hours} ч с момента передачи. После срока доступны правки и спор. Списаний нет.</small><details><summary>Проверяемая версия</summary>${separate(terms.scope || "Нет отчёта")}<br>Покрытие ${terms.coverage}<br>${checksum(terms.sha)}</details>${x.offer ? '<label><input type="checkbox" id="agree"> Принимаю условия теста</label>' : ""}</div>`
    : "";
  const support = x.help
    ? `<p class="support">Заявка №${x.id} / ${x.help.status === "open" ? "Открыта" : "Есть ответ"}<br>${x.help.stamp ? date(x.help.stamp) : ""} ${x.help.question}<br>${x.help.answer ? date(x.help.answered) + " " + x.help.answer : ""}</p>`
    : "";
  if (
    a.some((k) =>
      ["help", "resolve", "reject", "refund", "return", "withdraw"].includes(k),
    )
  )
    extra +=
      '<label>Опишите ситуацию без личных данных. От 5 до 350 знаков.<textarea id="reason" rows="2" maxlength="350"></textarea></label>';
  return (
    (role === "buyer" && s === "live"
      ? '<details><summary>Жалоба на лот</summary><label>Причина без личных данных<input id="reason" maxlength="350"></label>' +
        btn("complain") +
        "</details>"
      : "") +
    reports(x) +
    quote +
    (x.pastHelp || [])
      .map(
        (h) =>
          `<details><summary>Заявка от ${date(h.stamp)}</summary>${h.question}<br>${h.answer}</details>`,
      )
      .join("") +
    support +
    (x.rejection ? "<p>Причина отказа — " + x.rejection + "</p>" : "") +
    (x.refund
      ? "<p>Симуляция возврата " +
        x.refund.amount +
        " ₽. " +
        x.refund.reason +
        "</p>"
      : "") +
    (limit
      ? "<p>" +
        (Date.now() > limit
          ? "Срок истёк. Нужен ручной разбор через поддержку. "
          : "Следующий этап до ") +
        date(limit) +
        "</p>"
      : "") +
    extra +
    (role === "buyer"
      ? "<small>Тест без оплаты и эскроу. Правки — повторная выдача файла. Заявку видят стороны и куратор.</small>"
      : "") +
    '<div class="row">' +
    a
      .map((k, i) =>
        btn(
          k,
          k === "download" && x.contract?.manifest
            ? "Скачать пакет"
            : labels[k],
          !i,
        ),
      )
      .join("") +
    (role === "buyer" ? btn("write", "Написать продавцу") : "") +
    "</div>" +
    "<details><summary>Частые вопросы</summary>Деньги не списываются. Продавец передаёт HTML или комплект страниц. До конца приёмки можно скачать ещё раз. После приёмки откройте «Мои покупки». До передачи можно отменить резерв. После передачи спор разбирает куратор. Срок ответа не гарантируется.</details>" +
    x.history
      .map(
        (h) =>
          `<p class="history"><time>${date(h.time)}</time>${labels[h.role]} — ${labels[h.action]}</p>`,
      )
      .join("")
  );
}
// The decorative layer never writes into the input or triggers a search.
let disposeHints;
function searchHints(input, layer) {
  const events = new AbortController(),
    opts = { signal: events.signal };
  let timer,
    visible = true,
    composing = false,
    examples = [];
  function restart() {
    clearTimeout(timer);
    layer.textContent = "";
    layer.classList.remove("cycling");
    if (
      !visible ||
      !examples.length ||
      document.hidden ||
      reduced.matches ||
      composing ||
      input.value ||
      input.matches(":focus")
    )
      return;
    layer.classList.add("cycling");
    const phrases = ["Найти сайт", ...examples];
    let i = 0,
      count = 0,
      erasing = false;
    function step() {
      if (
        input.value ||
        input.matches(":focus") ||
        document.hidden ||
        reduced.matches ||
        composing ||
        !input.isConnected
      ) {
        layer.textContent = "";
        layer.classList.remove("cycling");
        return;
      }
      const letters = Array.from(phrases[i]);
      count += erasing ? -1 : 1;
      layer.textContent = letters.slice(0, count).join("");
      let delay = erasing ? 45 : 70;
      if (count === letters.length) {
        erasing = true;
        delay = 1800;
      } else if (count === 0) {
        erasing = false;
        i = (i + 1) % phrases.length;
        delay = 140;
      }
      timer = setTimeout(step, delay);
    }
    step();
  }
  for (const event of [
    "focus",
    "blur",
    "input",
    "compositionstart",
    "compositionend",
  ]) {
    input.addEventListener(
      event,
      (e) => {
        if (e.type === "compositionstart") composing = true;
        if (e.type === "compositionend") composing = false;
        restart();
      },
      opts,
    );
  }
  document.addEventListener("visibilitychange", restart, opts);
  reduced.addEventListener("change", restart, opts);
  const observer =
    typeof IntersectionObserver === "function"
      ? new IntersectionObserver(([entry]) => {
          if (visible === entry.isIntersecting || events.signal.aborted) return;
          visible = entry.isIntersecting;
          restart();
        })
      : null;
  observer?.observe(input);
  disposeHints = () => {
    observer?.disconnect();
    events.abort();
    clearTimeout(timer);
  };
  return (list) => {
    examples = [
      ...new Set(
        list
          .filter(
            (x) =>
              !x.recipient &&
              x.state === "live" &&
              Array.from(x.name).length <= 10,
          )
          .map((x) => "Найти " + x.name),
      ),
    ].slice(0, 6);
    restart();
  };
}
const escapeText = (text) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
let thread = null,
  inbox = false;
let moreMail = true;
function earlier() {
  return moreMail && data.mail.length >= 250
    ? btn("older", "Загрузить ранние события")
    : "";
}
function openInbox() {
  const groups = new Map(),
    events = [];
  for (const m of data.mail) {
    if (m.peer === "system") events.push(m);
    else if (!groups.has(m.item + "/" + m.peer))
      groups.set(m.item + "/" + m.peer, m);
  }
  const unread = (m) => m.recipient === data.me.uid && !m.seen;
  const conversation = (m) =>
    `<button data-a="thread" data-mid="${m.mid}"><b>${m.title} / ${m.name}</b> ${m.unread ? "Новых " + m.unread : ""}<br><small>${date(m.stamp)}</small></button>`;
  main.innerHTML = `<section class="messages">${btn("back", "← Назад")}<h1>Входящие</h1><p>Последние 250 событий</p>${earlier()}${btn("seen", "Отметить прочитанными")}<h2>Диалоги</h2>${[...groups.values()].map(conversation).join("") || "Нет сообщений"}<h2>Уведомления</h2>${events.map((m) => `<p>${unread(m) ? "<b>Новое</b> " : ""}${m.title} v${m.version}<br>${notices[m.body] || labels[m.body]}<br><small>${date(m.stamp)}</small></p>`).join("") || "Пока пусто"}</section>`;
}
const notices = {
  submit: "Запрошена проверка",
  review: "Отчёт готов",
  publish: "Опубликовано",
  reserve: "Сайт зарезервирован",
  send: "Файл передан",
  download: "Файл выдан",
  fix: "Запрошены правки",
  accept: "Приёмка подтверждена",
  rate: "Получен отзыв",
  return: "Возврат на правки",
  help: "Открыта заявка",
  reject: "Публикация отклонена",
  refund: "Тестовый возврат",
  cancel: "Заказ отменён",
  resolve: "Поддержка ответила",
};
function historyFor(item, peer) {
  return data.mail.filter((m) => m.item === item && m.peer === peer).reverse();
}
function bubbles(messages, name) {
  return `${messages.map((m) => `<p class="bubble ${m.sender === data.me.uid ? "mine" : ""}"><b>${m.sender === data.me.uid ? "Вы" : name}</b>${escapeText(m.body)}${m.filename ? `<br><button data-a="note" data-mid="${m.mid}">Скачать ${escapeText(m.filename)}</button>` : ""}<small>v${m.version}　${date(m.stamp)}　${m.seen ? "Прочитано" : "Не прочитано"}</small></p>`).join("")}`;
}
function badge() {
  const count = data.unread;
  $("#inbox").hidden = false;
  $("#inbox").innerHTML =
    icon("message") + "Входящие" + (count ? " " + Number(count) : "");
}
let timer,
  pending,
  delay = 2000,
  stopped = false;
function pause() {
  clearTimeout(timer);
  pending?.abort();
  pending = null;
}
function schedule() {
  pause();
  if (!stopped && data && sessionStorage.token && !document.hidden)
    timer = setTimeout(syncMail, delay);
}
async function syncMail() {
  if (stopped || document.hidden || !sessionStorage.token) return;
  const task = (pending = new AbortController());
  const timeout = setTimeout(() => task.abort(), 8000);
  try {
    const response = await fetch("/api", {
      method: "POST",
      headers: {
        Authorization: sessionStorage.token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ action: "mail" }),
      signal: task.signal,
    });
    if (task !== pending) return;
    if (response.status === 403) {
      if (++denied >= 3) {
        stopped = true;
        sessionStorage.clear();
        location.reload();
        return;
      }
    }
    if (!response.ok) throw Error();
    const { messages: mail, unread } = await response.json();
    if (task !== pending || document.hidden) return;
    delay = 2000;
    denied = 0;
    if (
      JSON.stringify(mail) === JSON.stringify(data.mail.slice(0, 250)) &&
      data.unread === unread
    )
      return;
    data.unread = unread;
    const tail =
      mail.length === 250 && data.mail.some((m) => m.mid === mail.at(-1).mid)
        ? data.mail.filter((m) => m.mid < mail.at(-1).mid)
        : [];
    data.mail = mail.concat(tail);
    badge();
    if (!thread && !inbox) return;
    const top = main.scrollTop;
    if (thread) {
      const history = $("#history");
      const html = bubbles(historyFor(thread.item, thread.peer), thread.name);
      if (history && history.innerHTML !== html) history.innerHTML = html;
    } else {
      const focused = document.activeElement?.dataset;
      openInbox();
      if (focused?.a) {
        const next = focused.mid
          ? main.querySelector('[data-mid="' + focused.mid + '"]')
          : main.querySelector('[data-a="' + focused.a + '"]');
        next?.focus({ preventScroll: true });
      }
    }
    main.scrollTop = top;
  } catch {
    if (task === pending) delay = Math.min(30000, delay * 2);
  } finally {
    clearTimeout(timeout);
    if (task === pending) schedule();
  }
}
let denied = 0;
document.addEventListener("visibilitychange", schedule);
addEventListener("pagehide", pause);
addEventListener("pageshow", schedule);
function conversation() {
  const { item, peer, title, name } = thread;
  const messages = historyFor(item, peer);
  const listing = data.items.find((x) => x.id === item);
  const canSend = listing
    ? listing.state === "live" ||
      (!["cancelled", "refunded"].includes(listing.state) &&
        listing.buyer === (listing.owner === data.me.uid ? peer : data.me.uid))
    : messages.at(-1)?.canReply;
  main.innerHTML = `<section class="messages">${btn("back", "← Назад")}<h2>${title} / ${name}</h2>${earlier()}<div id="history" aria-live="polite">${bubbles(messages, name)}</div>${canSend ? '<form><label>Сообщение<textarea required maxlength="700" rows="3"></textarea></label><details><summary>Приложить TXT</summary><label>Синтетический текст до 8 КиБ, без разметки и ссылок. Например info.txt<input type="file" id="noteFile" accept=".txt,text/plain"></label></details><button class="primary">Отправить</button></form>' : "Переписка закрыта"}</section>`;
  if (!canSend) return;
  const nonce = crypto.randomUUID();
  $("form").onsubmit = async (e) => {
    e.preventDefault();
    const button = e.currentTarget.querySelector("button");
    busy(button, true);
    try {
      const f = $("#noteFile").files[0];
      if (f && f.size > 8192) throw Error("Лимит 8 КиБ");
      const note = f
        ? {
            name: f.name,
            type: f.type,
            bytes: btoa(
              String.fromCharCode(...new Uint8Array(await f.arrayBuffer())),
            ),
          }
        : undefined;
      await api("message", {
        note,
        id: item,
        peer,
        version: listing?.version || thread.currentVersion,
        message: $("textarea").value,
        nonce,
      });
      await load();
    } catch (error) {
      busy(button, false);
      alert(error.message);
    }
  };
}
function moveBar() {
  const nav = $("nav"),
    active = $("nav [aria-current]");
  const width = active ? Math.min(48, active.offsetWidth * 0.6) : 0;
  nav.style.setProperty("--bar", width + "px");
  if (active)
    nav.style.setProperty(
      "--left",
      active.offsetLeft + (active.offsetWidth - width) / 2 + "px",
    );
}
window.addEventListener("resize", moveBar);
document.fonts.ready.then(moveBar);
const menu = $("#demo"),
  summary = $("#demo summary");
for (const [id, k] of [
  ["refresh", "refresh"],
  ["logout", "leave"],
])
  $("#" + id).insertAdjacentHTML("afterbegin", icon(k));
function closeMenu() {
  menu.open = false;
  summary.focus({ preventScroll: true });
}
menu.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && menu.open) {
    e.preventDefault();
    closeMenu();
  }
  if (!["ArrowDown", "ArrowUp"].includes(e.key)) return;
  e.preventDefault();
  menu.open = true;
  const rows = [...menu.querySelectorAll("button:not([hidden])")];
  const index = rows.indexOf(document.activeElement);
  rows[
    (index + (e.key === "ArrowDown" ? 1 : index < 0 ? 0 : -1) + rows.length) %
      rows.length
  ].focus();
});
document.addEventListener("click", (e) => {
  if (menu.open && !menu.contains(e.target)) {
    if (
      document.activeElement === document.body ||
      menu.contains(document.activeElement)
    )
      closeMenu();
    else menu.open = false;
  }
});
menu.addEventListener("focusout", (e) => {
  if (e.relatedTarget && !menu.contains(e.relatedTarget)) menu.open = false;
});
function busy(button, on) {
  button.disabled = on;
  button.setAttribute("aria-busy", String(on));
}
let feedback;
function notify(message) {
  clearTimeout(feedback);
  $(".notice").textContent = message;
  feedback = setTimeout(() => ($(".notice").textContent = ""), 1600);
}
function render() {
  schedule();
  disposeHints?.();
  disposeHints = undefined;
  const { role, items } = data,
    buyer = role === "buyer";
  $("#role").textContent = data.me.name + " / " + labels[role];
  $("#mode").hidden = !data.me.member;
  $("#mode").innerHTML = icon("mode") + (buyer ? "Мои продажи" : "К покупкам");
  const tabs = buyer
    ? ["Сайты", "Избранное", "Сравнить", "Сделки"]
    : role === "seller"
      ? ["Мои сайты", "Продать", "Verified"]
      : ["Очередь"];
  if (!tabs.includes(tab)) tab = tabs[0];
  $("nav").hidden = tabs.length === 1;
  const symbols = buyer
    ? ["tiles", "heart", "compare", "bag"]
    : ["tiles", "add", "shield"];
  $("nav").innerHTML = tabs
    .map(
      (t, i) =>
        `<button data-a="tab" data-tab="${t}" ${tab === t ? 'aria-current="page"' : ""}>${icon(symbols[i])}<span>${t}</span></button>`,
    )
    .join("");

  $("nav").insertAdjacentHTML(
    "beforeend",
    '<span class="track" aria-hidden="true"></span>',
  );
  moveBar();
  badge();
  if (thread) return conversation();
  if (inbox) return openInbox();
  const x = items.find((i) => i.id === selected);
  if (x) {
    main.innerHTML =
      "<section>" + btn("back", "← Назад") + card(x, true) + "</section>";
    bindPicker();
    return;
  }
  const ext = tab === "Verified";
  main.innerHTML = `<h1>${tab === "Сайты" ? "Готовые сайты" : ext ? "XORUS Verified" : tab}</h1>`;
  if (buyer && tab === "Сделки") {
    const library = items.filter((x) => x.owned);
    main.innerHTML += `<div class="row">${btn("library", purchases ? "Все сделки" : "Мои покупки (" + library.length + ")")}</div>`;
    if (purchases) {
      $("main h1").textContent = "Мои покупки";
      main.innerHTML +=
        library.map(purchaseCard).join("") ||
        "<p>Здесь появятся версии после приёмки.</p>";
      main.innerHTML +=
        "<small>При отмене или возврате выдача закрыта. Уже сохранённые копии отозвать нельзя. Старые сделки без снимка доступны в истории сделок.</small>";
      return;
    }
  }
  if (ext || tab === "Продать") {
    main.innerHTML += `<form><h2>${ext ? "Проверить сайт вне XORUS" : "Новый листинг"}</h2>Только синтетические файлы. 18+. Без оплаты.
${ext ? '<label>Объём<select name="profile"><option value="base">Приёмка HTML</option><option value="sensitive">Данные и расчёты — ручной план</option><option value="extended">Extended — план проверки приложения</option></select></label><small>В Extended модули входа, данных и оплаты остаются непроверенными. Знак не выдаётся.</small>' : ""}
<label>Название<input name="name" required minlength="2" maxlength="45"></label>
<label>Файл<select name="design">${options()}</select></label>${picker}
${ext ? "" : '<label>Цена, ₽<input name="price" type="number" min="1" max="1000000" required></label>'}
<label>Лицензия<select name="license"><option>Один проект</option><option>Свободная адаптация</option></select></label>
${
  ext
    ? ""
    : `<label>Кому доступно<select name="recipient"><option value="">Общий каталог</option>${data.profiles
        .filter((x) => x.uid !== data.me.uid)
        .map((x) => `<option value="${x.uid}">Приватно / ${x.name}</option>`)
        .join(
          "",
        )}</select></label><small>Приглашение на 30 минут после модерации. Одна продажа, неисключительная лицензия. Приёмка 72 часа, комиссия 0 ₽.</small>`
}
HTML для статического хостинга, без домена, сервера и поддержки
<label><input required type="checkbox" name="rights"> Владею правами и разрешаю проверку. Нет паролей, аккаунтов, личных данных или чужих материалов</label><button class="primary">Создать черновик</button></form>`;
    bindPicker();
    const key = crypto.randomUUID();
    $("form").onsubmit = async (e) => {
      e.preventDefault();
      const submit = e.currentTarget.querySelector("button");
      if (submit.disabled) return;
      busy(submit, true);
      const p = Object.fromEntries(new FormData(e.target));
      try {
        selected = (
          await api("create", {
            ...p,
            design: +p.design,
            file: p.design === "4" ? await attachment() : undefined,
            price: +p.price || 1,
            external: ext,
            rights: !!p.rights,
            key,
          })
        ).id;
        tab = "Мои сайты";
        await load();
      } catch (e) {
        alert(e.message);
      } finally {
        busy(submit, false);
      }
    };
    return;
  }
  if (
    filter &&
    !items.some((x) => inTab(x) && data.designs[x.design][1] === filter)
  )
    filter = "";
  const niches = [
    "",
    ...new Set(items.filter(inTab).map((x) => data.designs[x.design][1])),
  ];
  main.innerHTML += `<div class="row search"><div class="query">${icon("find")}<input type="search" aria-label="Найти сайт" placeholder="Найти сайт"><span aria-hidden="true" class="hint"></span></div>
 <button id="filter" aria-label="Фильтры" aria-haspopup="dialog" aria-controls="filters" aria-expanded="false">${icon("tune")}<span aria-hidden="true"></span></button></div>
 ${buyer && tab === "Сайты" && niches.length > 1 ? `<div id="categories" role="group" aria-label="Ниши">${niches.map((n) => `<button data-category="${n}">${n || "Все"}</button>`).join("")}</div>` : ""}
 <dialog id="filters" aria-label="Фильтры">
 <div class="panelHead"><h2 id="filterTitle">Ниши</h2><button id="closeFilters" aria-label="Закрыть">${icon("close")}</button></div>
 <div class="niches" role="group" aria-labelledby="filterTitle">
 ${niches.map((n) => `<button data-niche="${n}">${icon(nicheIcons[n] || "tiles")}<span>${n || "Все ниши"}</span>${icon("check")}</button>`).join("")}</div>
 <h3 id="sortTitle">Сортировка</h3>
 <div class="sort" role="group" aria-labelledby="sortTitle">${orders.map((name, i) => `<button data-order="${i}">${name}</button>`).join("")}</div>
 ${buyer && tab !== "Сделки" ? moreFilters(items.filter(inTab)) : ""}
 <button id="resetFilters">Сбросить всё</button></dialog>
 <div class="grid" aria-live="polite"></div><p id="total"></p>`;
  const updateHints =
    buyer && tab === "Сайты"
      ? searchHints($(".query input"), $(".hint"))
      : null;
  function inTab(x) {
    return (
      (!buyer ||
        (tab === "Сделки"
          ? x.state !== "live" || !!x.recipient
          : x.state === "live" && !x.recipient)) &&
      (tab !== "Избранное" || fav.includes(x.id)) &&
      (tab !== "Сравнить" || compare.includes(x.id))
    );
  }
  function grid() {
    const list = items.filter(
      (x) =>
        inTab(x) &&
        matching(x) &&
        x.name.toLowerCase().includes(q.toLowerCase()) &&
        (!filter || data.designs[x.design][1] === filter),
    );
    if (order)
      list.sort((a, b) => (a.price - b.price) * (order === 1 ? 1 : -1));
    updateHints?.(list);
    $("#total").textContent =
      "Найдено " + list.length + " из " + items.filter(inTab).length;
    $("main .grid").innerHTML =
      tab === "Сравнить" && list.length < 2
        ? "Выберите 2–3 сайта в каталоге"
        : list.map((x) => card(x)).join("") ||
          "<div class=empty>Пока пусто. " +
            btn("reset", "Очистить фильтры") +
            "</div>";
  }
  $("input").value = q;
  filters(grid);
  $("input").oninput = (e) => {
    q = e.target.value;
    grid();
  };
  grid();
}
async function load() {
  pause();
  main.setAttribute("aria-busy", "true");
  if (!data) main.textContent = "Загрузка каталога…";
  try {
    data = await api("list");
    moreMail = true;
    fav = JSON.parse(localStorage.getItem("fav-" + data.me.uid) || "[]");
  } finally {
    main.removeAttribute("aria-busy");
    schedule();
  }
  render();
}
$("#refresh").onclick = () => {
  closeMenu();
  load().catch(() => alert("Не удалось обновить. Проверьте локальный сервер."));
};
let interaction = 0;
document.onclick = async (e) => {
  const button = e.target.closest("button");
  const a = button?.dataset.a;
  if (!a || button.disabled) return;
  if (a === "ray") {
    const item = data.items.find(
      (x) => x.id === Number(button.closest("article")?.dataset.id),
    );
    if (item) showRay(item, button);
    return;
  }
  if (
    a === "tab" &&
    button.dataset.tab === tab &&
    !thread &&
    !inbox &&
    !selected &&
    !purchases
  )
    return;
  if (destructive.has(a) && !confirm(button.textContent.trim() + "?")) return;
  const current = ++interaction;
  const showBusy = ![
    "tab",
    "open",
    "back",
    "fav",
    "compare",
    "mobile",
    "reset",
    "drive",
    "thread",
  ].includes(a);
  if (showBusy) busy(button, true);
  const id = Number(e.target.closest("article")?.dataset.id);
  try {
    if (a === "clipboard") {
      const code = button.previousElementSibling;
      try {
        await navigator.clipboard.writeText(code.textContent);
        notify("Скопировано");
      } catch {
        window.getSelection().selectAllChildren(code);
        notify("Скопируйте выделенный текст");
      }
      return;
    }
    if (a === "older") {
      const view = thread;
      const older = await api("older", { id: data.mail.at(-1).mid });
      if (view !== thread || !e.target.isConnected) return;
      moreMail = older.length === 250;
      data.mail.push(...older);
      if (thread) {
        $("#history").innerHTML = bubbles(
          historyFor(thread.item, thread.peer),
          thread.name,
        );
        if (!moreMail) e.target.hidden = true;
      } else openInbox();
      return;
    }
    if (a === "note") {
      const mid = +e.target.dataset.mid;
      const m = data.mail.find((m) => m.mid === mid);
      const bytes = await api("note", { id: mid });
      const digest = Array.from(
        new Uint8Array(
          await crypto.subtle.digest("SHA-256", await bytes.arrayBuffer()),
        ),
        (b) => b.toString(16).padStart(2, "0"),
      ).join("");
      if (m.sha !== digest) throw Error("Контрольная сумма не совпала");
      const link = document.createElement("a");
      link.download = "note.txt";
      link.href = URL.createObjectURL(bytes);
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 5000);
      return;
    }
    if (a === "drive")
      return await drive(
        data.items.find((x) => x.id === id),
        e.target.closest("button"),
      );
    if (a === "join") {
      await api("join", { id, rev: data.items.find((x) => x.id === id).rev });
      selected = id;
      await load();
      return;
    }
    if (a === "library") {
      purchases = !purchases;
      await load();
      main.scrollTop = 0;
      return;
    }
    if (a === "purchase") {
      selected = id;
      render();
      main.scrollTop = 0;
      return;
    }
    if (a === "reset") {
      q = filter = "";
      order = 0;
      facets = {};
      render();
      return;
    }
    if (a === "inbox" || a === "seen") {
      inbox = true;
      thread = null;
      if (a === "seen") await api("seen", { until: data.mail[0]?.mid || 0 });
      await load();
    } else if (a === "write" || a === "thread") {
      const x = data.items.find((x) => x.id === id);
      thread =
        a === "write"
          ? {
              item: id,
              peer: x.owner,
              title: x.name,
              name: data.profiles.find((m) => m.uid === x.owner).name,
            }
          : data.mail.find(
              (m) => m.mid === Number(e.target.closest("button").dataset.mid),
            );
      if (a === "thread") render();
      else await load();
    } else if (a === "back" && (thread || inbox)) {
      if (thread) thread = null;
      else inbox = false;
      await load();
    } else if (a === "tab" || a === "back") {
      thread = null;
      inbox = false;
      selected = null;
      mobile = false;
      if (a === "tab") {
        facets = {};
        q = filter = "";
        order = 0;
      }
      if (a === "tab") {
        purchases = false;
        tab = e.target.closest("button").dataset.tab;
      }
      await load();
    } else if (a === "open") {
      const button = e.target.closest("button");
      const cue = motion(
        button.querySelector(".arrow"),
        { transform: ["none", "translateX(5px)", "translateX(3px)"] },
        160,
      );
      if (cue) await cue.finished.catch(() => {});
      if (current !== interaction || !button.isConnected) return;
      selected = id;
    } else if (a === "mobile") mobile = !mobile;
    else if (["fav", "compare"].includes(a)) {
      const list = a === "fav" ? fav : compare;
      if (list.includes(id)) list.splice(list.indexOf(id), 1);
      else if (a === "compare" && list.length === 3)
        return alert("Можно сравнить до трёх сайтов.");
      else list.push(id);
      localStorage.setItem("fav-" + data.me.uid, JSON.stringify(fav));
      react(e.target.closest("button"), list.includes(id));
      if (
        (tab === "Избранное" && a === "fav") ||
        (tab === "Сравнить" && a === "compare")
      ) {
        render();
        ($(".marks button[data-a=" + a + "]") || $("#filter")).focus();
      }
      return;
    } else {
      const currentItem = data.items.find((x) => x.id === id),
        rev = currentItem.rev;
      if (a === "reserve" && !$("#agree").checked)
        return alert("Подтвердите условия теста");
      if (["proof", "copy", "part"].includes(a)) {
        const index = Number(e.target.closest("button").dataset.index);
        let filename = currentItem.contract.delivery;
        const doc = await api("proof", { id, rev });
        let file = new Blob([JSON.stringify(doc, null, 2)], {
          type: "application/json",
        });
        if (a !== "proof") {
          const { key } = await api("copyTicket", { id, rev });
          file = await api("copyFile", { id, rev, key });
          const digest = Array.from(
            new Uint8Array(
              await crypto.subtle.digest("SHA-256", await file.arrayBuffer()),
            ),
            (b) => b.toString(16).padStart(2, "0"),
          ).join("");
          if (
            digest !== doc.manifest.sha256 ||
            digest !== currentItem.contract.sha
          )
            throw Error("Версия не совпала");
          if (a === "part") {
            const entry = currentItem.contract.manifest.files[index];
            const raw = Uint8Array.from(
              atob(JSON.parse(await file.text()).sources[index]),
              (c) => c.charCodeAt(0),
            );
            const fileHash = Array.from(
              new Uint8Array(await crypto.subtle.digest("SHA-256", raw)),
              (b) => b.toString(16).padStart(2, "0"),
            ).join("");
            if (entry.sha256 !== fileHash || entry.size !== raw.length)
              throw Error("Контрольная сумма страницы не совпала");
            file = new Blob([raw], { type: "application/octet-stream" });
            filename = entry.name;
          }
        }
        const link = document.createElement("a");
        link.href = URL.createObjectURL(file);
        link.download = a === "proof" ? "purchase-" + id + ".json" : filename;
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 5000);
        return;
      }
      if (a === "download") {
        const { key } = await api("ticket", { id }),
          el = document.createElement("a");
        const { file, receipt } = await api("download", { key, id });
        const digest = Array.from(
          new Uint8Array(
            await crypto.subtle.digest("SHA-256", await file.arrayBuffer()),
          ),
          (x) => x.toString(16).padStart(2, "0"),
        ).join("");
        if (digest !== currentItem.contract.sha)
          throw Error("Файл не совпал с согласованной версией");
        if (!currentItem.downloaded)
          await api("received", { id, rev, sha: digest, receipt });
        el.href = URL.createObjectURL(file);
        el.download = currentItem.contract.delivery;
        el.click();
        setTimeout(() => URL.revokeObjectURL(el.href), 5000);
      } else
        await api(a === "disputeAction" ? "dispute" : a, {
          id,
          rev,
          digest: currentItem.offer?.digest,
          agreed: $("#agree")?.checked,
          checks: [
            ...document.querySelectorAll("article input[type=checkbox]"),
          ].map((el) => el.checked),
          reason: $("#reason")?.value,
          title: $("#title")?.value,
          amount: Number($("#amount")?.value),
          license: $("#terms")?.value,
          design: Number($("#design")?.value),
          file:
            a === "edit" && $("#design")?.value === "4"
              ? await attachment()
              : undefined,
          rights: $("#consent")?.checked,
          outcome: $("#outcome")?.value,
          severity: $("#severity")?.value,
          evidence: $("#note")?.value,
          score: Number($("#score")?.value),
          text: $("#text")?.value,
          checked: !$("input[type=checkbox]:not(:checked)"),
        });
      await load();
    }
    render();
    if (["open", "tab", "back", "thread", "write", "inbox"].includes(a)) {
      scrollTo(0, 0);
      main.scrollTop = 0;
    }
    if (a === "tab") {
      const active = $("nav [aria-current]");
      active.focus({ preventScroll: true });
      motion(
        active.querySelector("svg"),
        { transform: ["scale(.88)", "translateY(-2px)", "none"] },
        200,
      );
    }
    if (a === "open") $("button[data-a=back]").focus({ preventScroll: true });
  } catch (e) {
    alert(e.message);
  } finally {
    if (showBusy) busy(button, false);
  }
};
$("#mode").onclick = () => {
  stopped = true;
  pause();
  sessionStorage.mode = data.role === "buyer" ? "seller" : "buyer";
  location.reload();
};
$("#logout").onclick = async () => {
  if (!confirm("Выйти из тестового профиля? Понадобится новое приглашение."))
    return;
  stopped = true;
  pause();
  try {
    await api("logout");
  } finally {
    sessionStorage.clear();
    location.reload();
  }
};
async function start() {
  if (invite) {
    let profile;
    if (signup) {
      main.innerHTML =
        '<h1>Тестовый профиль</h1><form><label>Псевдоним<select name="alias"><option>Ирис</option><option>Маяк</option><option>Кедр</option><option>Луна</option></select></label><label><input type="checkbox" required> Я старше 18 лет и использую только синтетические данные</label><button class="primary">Создать профиль</button></form>';
      profile = await new Promise(
        (resolve) =>
          ($("form").onsubmit = (e) => {
            e.preventDefault();
            resolve({ alias: $("select").value, adult: true });
          }),
      );
    }
    const { token, mode } = await api("login", { profile });
    sessionStorage.token = token;
    sessionStorage.mode = mode;
  }
  if (sessionStorage.token) await load();
}
start().catch(
  () =>
    (main.textContent =
      "Вход недоступен. Откройте новую ссылку из закрытого файла доступа."),
);
