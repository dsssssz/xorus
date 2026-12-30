const $ = (s) => document.querySelector(s),
  main = $("main");
if (location.hash) {
  sessionStorage.token = location.hash.slice(1);
  history.replaceState(null, "", "/");
}
const labels = {
  buyer: "Покупатель",
  rate: "Оставить отзыв",
  flag: "Пожаловаться",
  moderate: "Проверено · оставить отзыв",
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
  reserve: "Купить · тест",
  send: "Передать файл",
  download: "Скачать HTML",
  accept: "Принять сайт",
  fix: "Запросить правки",
  disputeAction: "Открыть спор",
  return: "Вернуть на правки",
  help: "Запросить помощь",
};
let data,
  tab = "Сайты",
  selected,
  q = "",
  filter = "",
  mobile = false;
const fav = JSON.parse(localStorage.fav || "[]"),
  compare = [];
async function api(action, p = {}) {
  const res = await fetch("/api", {
    method: "POST",
    headers: {
      Authorization: sessionStorage.token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ action, ...p }),
  });
  if (!res.ok)
    throw Error(
      p.file
        ? "Файл отклонён. Проверьте согласие, структуру по example.html и допустимые теги."
        : "Действие недоступно. Проверьте поля и обновите список.",
    );
  return action === "download" ? res.blob() : res.json();
}
const btn = (a, t = labels[a], on = false) =>
  `<button data-a="${a}" class="${on ? "primary" : ""}">${t}</button>`;
const options = (i = 0) =>
  data.designs
    .map(
      ([n, s], j) =>
        `<option value="${j}" ${i === j ? "selected" : ""}>${n} · ${s}</option>`,
    )
    .join("");
const picker =
  '<div id="picker" hidden><label>HTML до 32 КиБ · UTF-8 · без стилей, скриптов и внешних ресурсов<input type="file" id="file" accept=".html,text/html"></label></div>';
function bindPicker() {
  const el = $("#design") || $("[name=design]");
  if (!el) return;
  el.onchange = () => {
    $("#picker").hidden = el.value !== "4";
  };
  el.onchange();
}
async function attachment() {
  const file = $("#file").files[0];
  if (!file || file.type !== "text/html" || file.size > 32768)
    throw Error("Выберите .html до 32 КиБ");
  return {
    name: file.name,
    type: file.type,
    bytes: btoa(
      String.fromCharCode(...new Uint8Array(await file.arrayBuffer())),
    ),
  };
}
const date = (t) => new Date(t).toLocaleString("ru");
function card(x, full = false) {
  const { id, name, price, state, summary: s, design: d } = x;
  return `<article data-id="${id}">${x.upload ? "" : `<img class="${mobile ? "mobile" : ""}" src="/shot/${d}/${mobile ? 390 : 1366}" alt="Макет ${data.designs[d][0]}">`}
<small>ДЕМО · ${data.designs[d][1]} · ${labels[state]}</small>
<h2>${name} ${x.external ? "· Вне площадки" : "· " + price.toLocaleString("ru") + " ₽"}</h2>
<div>Исходник ${x.upload ? "HTML" : "HTML/CSS"} · Без поддержки</div><small>${x.license} · Без домена и хостинга</small>
<p>${s && !full ? `<em>${s.verified ? "✓ " : ""}${x.upload ? "Static" : "Standard"} · ${s.coverage} · ${new Date(s.date).toLocaleDateString("ru")}</em><br><small>${x.upload ? "Статика без запуска" : "HTML, ссылки, 5 ширин"} · ${s.manual ? "Рецензент" : "Автотест"}</small>` : s ? `<em>${s.verified ? "✓ " : ""}${x.status} · ${s.coverage}</em> · ${date(s.date)}<br><small>${s.scope} · ${s.manual ? "С рецензентом" : "Автотест демо"}</small>` : x.status}</p>
${
  full
    ? `<p>Поставка v${x.version} · index.html${x.upload ? " · " + x.upload.size + " Б · " + (x.upload.quarantine ? "Карантин" : "Статический файл") : " со стилями"}. Сохраните файл в корне статического хостинга. ${x.upload ? "Без запуска и превью. SHA256 " + x.upload.sha : "Демо доступно только как снимок. Сервера и формы нет."}</p>
${x.upload ? "" : btn("mobile", mobile ? "Десктоп" : "Мобильный вид")}
${s ? `<details><summary>Границы проверки</summary>SHA256 ${s.sha}<p>Не проверены лицензии, зависимости, скорость, данные и полная доступность. Без гарантий безопасности.</p></details>` : ""}${actions(x)}`
    : `<div class="row">${btn("open", "Подробнее", true)}${data.role === "buyer" && state === "live" ? btn("fav", fav.includes(id) ? "♥" : "♡") + btn("compare", "Сравнить", compare.includes(id)) : ""}</div>`
}</article>`;
}
function actions(x) {
  const { role } = data,
    a = [],
    s = x.state;
  let extra = "";
  if (s === "done" && x.rating) {
    extra = `<p>Демо-отзыв №${x.id} · ★ ${x.rating.score} · ${x.rating.text} ${x.flagged ? "· На рассмотрении" : ""}</p>`;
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
    a.push("submit", "edit");
    extra =
      '<label>Замена файла<select id="design">' +
      options(x.design) +
      "</select></label>" +
      picker +
      '<label><input type="checkbox" id="consent"> Подтверждаю права и согласие на проверку замены</label>';
  }
  if (role === "seller" && ["reserved", "revision"].includes(s)) a.push("send");
  if (role === "reviewer") {
    a.push("review");
    extra = `<label>Решение<select id="outcome"><option value="clear">Без дополнительных замечаний</option><option value="failed">Есть замечание</option><option value="na">Форма отсутствует · N/A</option></select></label><label>Важность<select id="severity"><option>Высокая</option><option>Средняя</option><option>Блокирует</option></select></label><label>Наблюдение или основание N/A · от 10 знаков, без секретов<input id="note" maxlength="240"></label><label><input type="checkbox"> Сверил ${x.upload ? "метаданные" : "оба снимка"}, состав и результаты</label>`;
  }
  if (role === "admin")
    a.push(x.flagged ? "moderate" : s === "dispute" ? "return" : "publish");
  if (role === "buyer") {
    if (s === "live") a.push("reserve");
    if (s === "sent") {
      a.push("download", "fix", "disputeAction", "accept");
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
    if (["reserved", "sent", "revision", "dispute"].includes(s) && !x.help)
      a.push("help");
  }
  return (
    [...(x.reports || []), ...(x.candidate ? [x.candidate] : [])]
      .reverse()
      .map(
        (r) =>
          `<details><summary>${r.controls[0].profile} v1 · ${r.coverage || "—"} · файл v${r.version} · ${date(r.date)}</summary>SHA256 ${r.sha}${r.controls.map((c) => `<p class="${c.result}">${c.id} · ${c.label} · ${c.method} · ${c.importance}<br><b>${c.result}</b> — ${c.evidence}</p>`).join("")}</details>`,
      )
      .join("") +
    extra +
    '<p>Только симуляция. Без платежа и эскроу. Правки означают повторную передачу того же файла. Помощь — отметка для продавца.</p><div class="row">' +
    a.map((k, i) => btn(k, labels[k], !i)).join("") +
    "</div>" +
    (x.help ? "<p>Запрошена помощь</p>" : "") +
    x.history
      .map(
        (h) =>
          `<p>${date(h.time)} · ${labels[h.role]} · ${labels[h.action]}</p>`,
      )
      .join("")
  );
}
function render() {
  const { role, items } = data,
    buyer = role === "buyer";
  $("#role").textContent = labels[role];
  const tabs = buyer
    ? ["Сайты", "♥", "Сравнить", "Сделки"]
    : role === "seller"
      ? ["Мои сайты", "Продать", "Verified"]
      : ["Очередь"];
  if (!tabs.includes(tab)) tab = tabs[0];
  $("nav").innerHTML = tabs.map((t) => btn("tab", t, tab === t)).join("");
  const x = items.find((i) => i.id === selected);
  if (x) {
    main.innerHTML =
      "<section>" + btn("back", "← Назад") + card(x, true) + "</section>";
    bindPicker();
    return;
  }
  const completed = items.filter((x) => x.state === "done"),
    reviews = completed.filter((x) => x.rating);
  const ext = tab === "Verified";
  main.innerHTML = `<h1>${tab === "Сайты" ? "Готовые сайты" : ext ? "XORUS Verified" : tab}</h1>`;
  if (buyer && tab === "Сайты")
    main.innerHTML += `<details><summary>Продавец · Studio Demo · ${reviews.length ? "★ " + (reviews.reduce((s, x) => s + x.rating.score, 0) / reviews.length).toFixed(1) : "Нет оценок"}</summary>Завершено сделок — ${completed.length}. В продаже — ${
      items
        .filter((x) => x.state === "live")
        .map((x) => x.name)
        .join(", ") || "нет"
    }.${reviews.map((x) => `<p>Демо · №${x.id} · ${x.name} · ★ ${x.rating.score} · ${x.rating.text}</p>`).join("")}</details>`;
  if (ext || tab === "Продать") {
    main.innerHTML += `<form><h2>${ext ? "Проверить сайт вне XORUS" : "Новый листинг"}</h2>Только синтетические файлы. 18+ · Без оплаты.
<label>Название<input name="name" required minlength="2" maxlength="45"></label>
<label>Файл<select name="design">${options()}</select></label>${picker}
${ext ? "" : '<label>Цена, ₽<input name="price" type="number" min="1" max="1000000" required></label>'}
<label>Лицензия<select name="license"><option>Один проект</option><option>Свободная адаптация</option></select></label>
index.html · статический хостинг · без домена, сервера и поддержки
<label><input required type="checkbox" name="rights"> Владею правами и разрешаю проверку</label><button class="primary">Создать черновик</button></form>`;
    bindPicker();
    const key = crypto.randomUUID();
    $("form").onsubmit = async (e) => {
      e.preventDefault();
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
      }
    };
    return;
  }
  main.innerHTML +=
    '<div class="row"><input type="search" placeholder="Поиск"><select id="filter"><option value="">Все ниши</option>' +
    data.designs.map((d) => "<option>" + d[1] + "</option>").join("") +
    '</select></div><div class="grid"></div>';
  function grid() {
    const list = items.filter(
      (x) =>
        (!buyer ||
          (tab === "Сделки" ? x.state !== "live" : x.state === "live")) &&
        (tab !== "♥" || fav.includes(x.id)) &&
        (tab !== "Сравнить" || compare.includes(x.id)) &&
        x.name.toLowerCase().includes(q.toLowerCase()) &&
        (!filter || data.designs[x.design][1] === filter),
    );
    $(".grid").innerHTML =
      tab === "Сравнить" && list.length < 2
        ? "Выберите 2–3 сайта в каталоге"
        : list.map((x) => card(x)).join("") || "Пока пусто";
  }
  $("input").value = q;
  $("#filter").value = filter;
  $("input").oninput = (e) => {
    q = e.target.value;
    grid();
  };
  $("#filter").onchange = (e) => {
    filter = e.target.value;
    grid();
  };
  grid();
}
async function load() {
  main.setAttribute("aria-busy", "true");
  try {
    data = await api("list");
  } finally {
    main.removeAttribute("aria-busy");
  }
  render();
}
$("#refresh").onclick = () =>
  load().catch(() => alert("Не удалось обновить. Проверьте локальный сервер."));
document.onclick = async (e) => {
  const a = e.target.dataset.a;
  if (!a) return;
  const id = Number(e.target.closest("article")?.dataset.id);
  try {
    if (a === "tab" || a === "back") {
      selected = null;
      mobile = false;
      q = filter = "";
      if (a === "tab") tab = e.target.textContent;
      await load();
    } else if (a === "open") selected = id;
    else if (a === "mobile") mobile = !mobile;
    else if (["fav", "compare"].includes(a)) {
      const list = a === "fav" ? fav : compare;
      if (list.includes(id)) list.splice(list.indexOf(id), 1);
      else if (a === "compare" && list.length === 3) return alert("Максимум 3");
      else list.push(id);
      localStorage.fav = JSON.stringify(fav);
    } else {
      const rev = data.items.find((x) => x.id === id).rev;
      if (a === "download") {
        const { key } = await api("ticket", { id }),
          el = document.createElement("a");
        el.href = URL.createObjectURL(await api("download", { key, id }));
        el.download = "index.html";
        el.click();
        setTimeout(() => URL.revokeObjectURL(el.href), 5000);
      } else
        await api(a === "disputeAction" ? "dispute" : a, {
          id,
          rev,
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
    if (["open", "tab", "back"].includes(a)) scrollTo(0, 0);
  } catch (e) {
    alert(e.message);
  }
};
if (sessionStorage.token)
  load().catch(
    () => (main.textContent = "Откройте свежую ссылку из терминала"),
  );
