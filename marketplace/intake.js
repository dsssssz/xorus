import { pages, inspectBundle } from "./bundle.js";
import { parse } from "parse5";
import { hash } from "./fixtures.js";
import { matrix } from "./standard.js";

const allow = new Set(
  "html head title meta body main header footer nav section article aside div span h1 h2 h3 h4 p strong em b i small ul ol li br hr a form label input".split(
    " ",
  ),
);
const attrs = {
  html: ["lang"],
  meta: ["charset", "name", "content"],
  a: ["href"],
  label: ["for"],
  input: ["type", "name", "disabled"],
};
const check = (ok) => {
  if (!ok) throw Error("Unsupported standalone HTML");
};
export function decode(file) {
  check(
    file?.type === "text/html" &&
      typeof file.name === "string" &&
      /^[\p{L}0-9 _.-]{1,80}\.html$/iu.test(file.name),
  );
  check(typeof file.bytes === "string" && file.bytes.length <= 43692);
  const bytes = Buffer.from(file.bytes, "base64");
  check(bytes.length <= 32768 && bytes.toString("base64") === file.bytes);
  return bytes;
}
export function analyze(bytes, page) {
  const html = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  check(
    /^<!doctype html>\s*<html(?:\s+lang="[a-z-]+")?>\s*<head>\s*<meta charset="utf-8">/i.test(
      html,
    ) && !/[\x00-\x08\x0b\x0e-\x1f\x7f]/.test(html),
  );
  check((html.match(/</g) || []).length <= 600);
  const errors = [],
    doc = parse(html, {
      onParseError: (e) => errors.push(e.code),
      sourceCodeLocationInfo: true,
    });
  check(!errors.length);
  const nodes = [],
    ids = [],
    texts = [];
  function walk(n, depth) {
    check(depth <= 32);
    if (n.nodeName === "#text") {
      texts.push(n.value);
      return;
    }
    if (n.nodeName === "#documentType") return;
    if (n !== doc) {
      const tag = n.tagName;
      check(allow.has(tag) && n.sourceCodeLocation?.startTag);
      if (!["meta", "br", "hr", "input"].includes(tag))
        check(n.sourceCodeLocation.endTag);
      const a = Object.fromEntries(
        n.attrs.map(({ name, value }) => [name, value]),
      );
      for (const { name, value } of n.attrs) {
        check(name === "id" || attrs[tag]?.includes(name));
        texts.push(value);
      }
      if (a.id !== undefined) {
        check(/^[a-z][\w-]{0,63}$/i.test(a.id));
        ids.push(a.id);
      }
      if (tag === "meta")
        check(
          a.charset?.toLowerCase() === "utf-8" ||
            (a.name === "viewport" &&
              /^width=device-width(,\s*initial-scale=1)?$/.test(a.content)),
        );
      if (tag === "a") {
        check(typeof a.href === "string");
        const [target, anchor, ...extra] = a.href.split("#");
        check(
          !extra.length &&
            (target === "" || (page && pages.includes(target))) &&
            (anchor === undefined
              ? !!target
              : /^[a-z][\w-]{0,63}$/i.test(anchor)),
        );
      }
      if (tag === "input")
        check(
          ["text", "email"].includes(a.type) && Object.hasOwn(a, "disabled"),
        );
      nodes.push({
        tag,
        a,
        text: n.childNodes
          .map((c) => c.value || "")
          .join("")
          .trim(),
      });
    }
    for (const c of n.childNodes) walk(c, depth + 1);
  }
  walk(doc, 0);
  check(nodes.filter((n) => n.tag === "meta" && n.a.charset).length === 1);
  const by = (t) => nodes.filter((n) => n.tag === t),
    inputs = by("input"),
    links = by("a");
  const rows = [];
  function add(id, label, ok, evidence) {
    rows.push({
      id,
      label,
      version: 1,
      profile: "Static",
      applicable: ok !== null,
      method: "auto",
      importance: id === "S1" ? "Блокирует" : "Высокая",
      result: ok === null ? "not applicable" : ok ? "passed" : "failed",
      evidence,
    });
  }
  add(
    "H1",
    "Разбор HTML",
    true,
    "parse5 · UTF-8 · элементов " +
      nodes.length +
      " · " +
      [...new Set(nodes.map((n) => n.tag))]
        .map((t) => t + " × " + by(t).length)
        .join(", "),
  );
  add(
    "H2",
    "Структура",
    by("main").length === 1 &&
      by("h1").length === 1 &&
      by("h1")[0].text.length > 0,
    "Нужны один main и один h1 с текстом. Найдено " +
      by("main").length +
      " и " +
      by("h1").length,
  );
  add(
    "A1",
    "Язык и название",
    !!by("html")[0].a.lang && by("title").length === 1 && !!by("title")[0].text,
    "lang и непустой title · проверка наличия",
  );
  add(
    "F1",
    "Уникальность id",
    new Set(ids).size === ids.length,
    "Идентификаторов " + ids.length + " · уникальных " + new Set(ids).size,
  );
  if (page) {
    page.ids = ids;
    page.links = links.map((n) => ({ href: n.a.href, text: !!n.text }));
  }
  const missing = links.filter(
    (n) => !ids.includes(n.a.href.slice(1)) || !n.text,
  ).length;
  add(
    "F3",
    "Текст и цели ссылок",
    links.length ? !missing : null,
    "Ссылок " + links.length + " · без текста или цели " + missing,
  );
  const unnamed = inputs.filter(
    (n) =>
      !n.a.id ||
      !n.a.name ||
      !by("label").some((l) => l.a.for === n.a.id && l.text),
  ).length;
  add(
    "A3",
    "Имя и label полей",
    inputs.length ? !unnamed : null,
    "Полей " + inputs.length + " · без имени или подписи " + unnamed,
  );
  const content = [html, ...texts].join(" ");
  const secret =
    /(?:token|password|secret|api[_-]?key|пароль)["']?\s*[:=]\s*\S|bearer\s+\S|BEGIN [A-Z ]*PRIVATE KEY/i.test(
      content,
    );
  add(
    "S1",
    "Маркеры секретов",
    !secret,
    secret
      ? "Возможный секрет [скрыто]. Удалите значение"
      : "Совпадений по эвристике нет",
  );
  const debug = /debug["']?\s*[:=]\s*["']?(true|1|on)/i.test(content);
  add(
    "S4",
    "Маркер отладки",
    !debug,
    debug ? "Встречается включённый debug" : "Явного debug=true нет",
  );
  for (const c of matrix([]).filter((c) =>
    ["D1", "P1", "L1", "S2", "A2", "R1", "F2", "S3"].includes(c.id),
  )) {
    const absent = c.id === "S3" && !inputs.length && !by("form").length;
    rows.push({
      ...c,
      profile: "Static",
      applicable: !absent,
      result: absent ? "not applicable" : "not tested",
      evidence: absent
        ? "Нет форм и полей"
        : ["R1", "F2", "S3"].includes(c.id)
          ? "Файл не запускался. Сервер не проверялся"
          : c.evidence,
    });
  }
  return { sha: hash(bytes), date: new Date().toISOString(), controls: rows };
}

export function analyzeBundle(bytes, manifestSha) {
  const b = inspectBundle(bytes, manifestSha);
  const docs = new Map();
  for (const [name, body] of b.entries) {
    const page = {};
    page.controls = analyze(body, page).controls;
    docs.set(name, page);
  }
  for (const [name, page] of docs) {
    const row = page.controls.find((c) => c.id === "F3");
    const missing = page.links.filter(({ href, text }) => {
      const [target, id] = href.split("#"),
        dest = docs.get(target || name);
      return !text || !dest || (id !== undefined && !dest.ids.includes(id));
    }).length;
    row.result = !page.links.length
      ? "not applicable"
      : missing
        ? "failed"
        : "passed";
    row.evidence =
      "Ссылок " + page.links.length + ", без текста или цели " + missing;
  }
  const reachable = new Set(["index.html"]);
  for (const name of reachable) {
    for (const { href } of docs.get(name).links) {
      const target = href.split("#")[0];
      if (docs.has(target)) reachable.add(target);
    }
  }
  const controls = docs.get("index.html").controls.map((c) => {
    const rows = [...docs].map(([name, p]) => [
      name,
      p.controls.find((r) => r.id === c.id),
    ]);
    const result = ["failed", "not tested", "passed", "not applicable"].find(
      (k) => rows.some(([, r]) => r.result === k),
    );
    return {
      ...c,
      result,
      applicable: result !== "not applicable",
      evidence: rows.map(([name, r]) => name + " — " + r.evidence).join(". "),
    };
  });
  const absent = [...docs.keys()].filter((name) => !reachable.has(name));
  controls.push({
    id: "B1",
    label: "Переходы от index.html",
    applicable: true,
    method: "auto",
    importance: "Высокая",
    profile: "Static",
    version: 1,
    result: absent.length ? "failed" : "passed",
    evidence: absent.length
      ? "Нет пути к " + absent.join(", ")
      : "Связаны все страницы, всего " + docs.size,
  });
  return { sha: hash(bytes), date: new Date().toISOString(), controls };
}
