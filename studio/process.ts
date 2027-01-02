import { HttpError } from "../worker/src/payments";
import { blank, snapshot, validateDoc } from "../shared/studio";
import {
  actions,
  confirmations,
  money,
  bounds,
  calculate,
  checks,
  entries,
  extras,
  flow,
  milestones,
  notes,
  palettes,
  plans,
  previewTitles,
  questions,
  type Job,
  type Brief,
  type Quote,
  type Role,
  type Talent,
  type Action,
} from "./contract";

export function ensure(
  ok: unknown,
  msg = "Проверьте поля формы",
  status = 400,
): asserts ok {
  if (!ok) throw new HttpError(status, msg);
}
type Fields = Record<string, unknown>;
export function exact(v: unknown, keys: string[]): asserts v is Fields {
  ensure(
    v &&
      typeof v === "object" &&
      !Array.isArray(v) &&
      Object.keys(v).length === keys.length &&
      keys.every((k) => Object.hasOwn(v, k)),
  );
}
function number(v: unknown, min = 0, max = 10000000000): number {
  ensure(
    typeof v === "number" && Number.isSafeInteger(v) && v >= min && v <= max,
  );
  return v;
}
function option(v: unknown, values: string[]) {
  ensure(typeof v === "string" && values.includes(v));
  return v;
}
function parseBrief(sector: string, p: Fields) {
  exact(p, [...Object.keys(questions), ...Object.keys(bounds), "budget"]);
  const b = { sector } as Brief;
  for (const [k, choices] of entries(questions))
    b[k] = option(p[k], choices.slice(1));
  for (const [k, [min, max]] of entries(bounds)) b[k] = number(p[k], min, max);
  return b;
}
function price(j: Job, p: Fields) {
  exact(p, ["plan", "base", "add", "fee", "qa", "reserve", "split", "checked"]);
  const plan = option(p.plan, Object.keys(plans)) as Quote["plan"];
  exact(p.add, Object.keys(extras));
  const add = {} as Quote["add"];
  for (const [k] of entries(extras)) add[k] = number(p.add[k]);
  ensure(
    Array.isArray(p.split) &&
      p.split.length === 3 &&
      p.split.every((v) => number(v, 1, 98)) &&
      p.split.reduce((a, b) => a + b, 0) === 100,
    "Доли должны составлять 100%",
  );
  ensure(typeof p.checked === "boolean");
  const q: Quote = {
    plan,
    base: number(p.base, Math.max(100, plans[plan].base)),
    add,
    fee: number(p.fee, 1),
    qa: number(p.qa),
    reserve: number(p.reserve),
    split: p.split,
    checked: p.checked,
  };
  const b = j.brief!;
  if (plan === "start")
    ensure(
      (b.pages === 1 || add.pages > 0) && b.blocks <= 6 && !b.items,
      "Проверьте объём пакета Старт",
    );
  if (plan === "business")
    ensure(
      (b.pages <= 5 || add.pages > 0) && b.items <= 30,
      "Проверьте объём пакета Бизнес",
    );
  if (
    plan === "integrations" ||
    add.integration ||
    b.integration !== questions.integration[1]
  ) {
    ensure(q.checked, "Нужно проверить сервис и лицензии");
    ensure(
      plan === "integrations" || plan === "custom" || add.integration > 0,
      "Включите интеграцию в смету",
    );
  }
  const { total, parts, direct } = calculate(q);
  ensure(total <= j.budget!, "Цена выше бюджета. Пересогласуйте бриф");
  ensure(direct <= total, "Прямые затраты превышают цену");
  j.quote = q;
  j.offer = {
    plan,
    base: q.base,
    add,
    split: q.split,
    checked: q.checked,
    total,
    parts,
  };
}
const day = 86400000;
export function advance(
  j: Job,
  role: Role,
  raw: unknown,
  p: Fields,
  talent: Talent[],
  now: number,
) {
  const action = option(raw, Object.keys(actions)) as Action;
  const accounting = action === "payment" || action === "undo";
  ensure(
    accounting
      ? role === "manager" && j.paid && j.stage !== "closed"
      : flow[j.stage][role]?.includes(action),
    "Действие недоступно",
    403,
  );
  let note: string | undefined;
  if (confirmations[action]) {
    exact(p, ["confirmed"]);
    ensure(p.confirmed === true, "Подтвердите условия");
    note = confirmations[action];
    if (action === "agree")
      note += " · " + money(j.offer!.total) + " · " + j.brief!.days + " дн.";
    if (action === "take") note += " · " + money(j.quote!.fee);
  } else if (Object.hasOwn(notes, action)) {
    note = option(p.note, notes[action as keyof typeof notes]);
    if (action !== "submit") exact(p, ["note"]);
  } else if (
    !accounting &&
    !(["brief", "estimate", "assign", "deliver"] as Action[]).includes(action)
  )
    exact(p, []);
  switch (action) {
    case "qualify":
      j.stage = "qualified";
      break;
    case "skip":
      j.stage = "lost";
      break;
    case "brief":
      j.brief = parseBrief(j.sector, p);
      j.budget = number(p.budget, 100);
      j.stage = "brief";
      break;
    case "edit":
      delete j.offer;
      delete j.quote;
      j.stage = "qualified";
      break;
    case "estimate":
      price(j, p);
      j.stage = "estimate";
      break;
    case "propose":
      j.stage = "proposal";
      break;
    case "revise":
      delete j.offer;
      delete j.quote;
      j.stage = "brief";
      break;
    case "agree":
      j.stage = "approved";
      j.due = now + j.brief!.days * day;
      break;
    case "order":
      j.paid = [false, false, false];
      j.stage = "order";
      break;
    case "assign":
      exact(p, ["maker"]);
      ensure(
        talent.some((v) => v.id === p.maker),
        "Выберите проверенного взрослого исполнителя",
      );
      j.maker = number(p.maker, 1);
      j.stage = "assigned";
      break;
    case "decline":
      delete j.maker;
      j.stage = "order";
      break;
    case "take":
      j.stage = "work";
      break;
    case "submit": {
      exact(p, ["note", "title", "accent", "layout"]);
      const doc = blank("Проект №" + j.id);
      doc.title = option(p.title, previewTitles);
      doc.accent = option(p.accent, palettes);
      doc.format = option(p.layout, [
        "catalog",
        "editorial",
        "services",
      ]) as typeof doc.format;
      doc.subtitle = j.sector;
      doc.description = j.brief!.result;
      doc.services = j.brief!.form + "\n" + j.brief!.need;
      doc.cta = "Подробнее";
      j.versions.push({
        doc: snapshot(validateDoc(doc, 0)),
        n: j.versions.length + 1,
        approved: false,
      });
      j.stage = "review";
      break;
    }
    case "defect":
    case "change":
      if (j.stage === "warranty") ensure(now < j.end!, "Гарантия истекла", 409);
      if (action === "change") {
        ensure(j.rounds < j.brief!.rounds, "Лимит правок исчерпан", 409);
        j.rounds++;
      }
      j.stage = "fix";
      delete j.handoff;
      break;
    case "extra":
      break;
    case "pass":
      j.versions.at(-1)!.approved = true;
      j.stage = "acceptance";
      break;
    case "accept":
      j.stage = "accepted";
      break;
    case "deliver":
      exact(p, ["checks"]);
      ensure(
        Array.isArray(p.checks) &&
          p.checks.length === checks.length &&
          p.checks.every((v) => v === true),
        "Завершите проверку передачи",
      );
      j.handoff = true;
      j.stage = "delivered";
      break;
    case "receipt":
      j.end ??= now + j.brief!.warranty * day;
      j.stage = "warranty";
      break;
    case "close":
      ensure(j.end! <= now, "Срок гарантии ещё не истёк", 409);
      j.stage = "closed";
      break;
    case "payment":
    case "undo": {
      exact(p, ["index"]);
      const index = number(p.index, 0, 2);
      ensure(j.paid![index] !== (action === "payment"), "Этап уже учтён", 409);
      j.paid![index] = action === "payment";
      note = milestones[index];
      break;
    }
  }
  j.rev++;
  j.events.push({
    action,
    role,
    at: now,
    note,
    version: j.versions.length || undefined,
  });
}
export function project(
  j: Job,
  role: Role,
  uid: number,
  talent: Talent[],
): Job | null {
  const { id, stage, rev, sector, rounds, brief, due, end, handoff } = j;
  const summary = {
    id,
    stage,
    rev,
    sector,
    rounds,
    title: "Проект №" + id,
    versions: [],
    events: [],
  };
  if (role === "admin") return summary;
  if (role === "manager")
    return {
      ...j,
      talent,
      defaults:
        j.stage === "brief"
          ? {
              plan: "business",
              base: plans.business.base,
              add: Object.fromEntries(
                entries(extras).map(([k]) => [k, 0]),
              ) as Quote["add"],
              fee: 1400000,
              qa: 200000,
              reserve: 143000,
              split: [40, 40, 20],
              checked: false,
            }
          : undefined,
    };
  const delivery = { ...summary, brief, due, end, handoff };
  if (role === "maker") {
    if (j.maker !== uid || !talent.some((v) => v.id === uid)) return null;
    return {
      ...delivery,
      fee: j.quote!.fee,
      versions: j.versions,
      events: j.events.filter((e) =>
        [
          "take",
          "defect",
          "change",
          "pass",
          "submit",
          "accept",
          "deliver",
          "receipt",
          "close",
        ].includes(e.action),
      ),
    };
  }
  if (!j.offer || stage === "estimate" || stage === "lost") return null;
  return {
    ...delivery,
    title: j.title,
    offer: j.offer,
    versions: j.versions.filter((v) => v.approved),
    events: j.events.filter(
      (e) =>
        e.role === "client" ||
        ["propose", "offerSource", "revokeSource", "deliver", "close"].includes(
          e.action,
        ),
    ),
  };
}
