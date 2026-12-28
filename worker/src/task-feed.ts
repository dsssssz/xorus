import {alternateKeyboardWord} from "../../shared/search-layout";
const TASK_FILTERS: Record<string, string> = {
  lt1: "t.price<1000",
  "1-3": "t.price>=1000 AND t.price<3000",
  gt3: "t.price>=3000",
};
const TASK_ORDER: Record<string, string> = {
  new: "t.created_at DESC,t.id DESC",
  price: "t.price DESC,t.created_at DESC,t.id DESC",
  cheap: "t.price ASC,t.created_at DESC,t.id DESC",
  fast: "t.days ASC,t.created_at DESC,t.id DESC",
};

export function matchWord(word: string) {
  return "*" + Array.from(word, letter => {
    if (letter === "е" || letter === "ё") return "[еёЕЁ]";
    const uppercase = letter.toUpperCase();
    return letter === uppercase ? letter : "[" + letter + uppercase + "]";
  }).join("") + "*";
}

export function taskFeedQuery(params: URLSearchParams, account?: {id:number;role:string}) {
  const conditions = [
    "t.private_teen IS NULL", "t.status='open'", "(t.expires_at IS NULL OR t.expires_at>?)",
    account ? "u.status IN ('active','review')" : "u.status='active' AND u.role IN ('customer','teen')",
  ];
  const args: (string|number)[] = [Date.now()];
  if (account?.role === "teen") {
    conditions.push(`NOT EXISTS(SELECT 1 FROM blocks b
      WHERE (b.owner=? AND b.peer=t.customer_id) OR (b.peer=? AND b.owner=t.customer_id))`);
    args.push(account.id, account.id);
  }

  const category = params.get("cat")?.trim().slice(0, 100);
  if (category) { conditions.push("t.cat=?"); args.push(category); }
  const maxDays = Number(params.get("days"));
  if ([1, 3, 7, 14].includes(maxDays)) { conditions.push("t.days<=?"); args.push(maxDays); }
  for(const [key,op] of [["minBudget",">="],["maxBudget","<="]]){
    const amount=Number(params.get(key));
    if(Number.isSafeInteger(amount)&&amount>0){conditions.push("t.price"+op+"?");args.push(amount)}
  }
  if(params.has("ids")){
    const ids=params.get("ids")!.split(",").slice(0,200).map(Number).filter(n=>Number.isSafeInteger(n)&&n>0);
    conditions.push("t.id IN (SELECT value FROM json_each(?))");args.push(JSON.stringify(ids));
  }
  const budget = params.get("budget") || "";
  if (Object.hasOwn(TASK_FILTERS,budget)) conditions.push(TASK_FILTERS[budget]);

  const tokens = (params.get("q") || "").slice(0,100).toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
  const corpus = "(t.title||' '||t.descr||' '||t.cat||' '||u.name)";
  for (const word of [...new Set(tokens)].slice(0,8)) {
    const alternate=alternateKeyboardWord(word);
    if(alternate===word) {
      conditions.push(corpus + " GLOB ?");
      args.push(matchWord(word));
    }else{
      conditions.push("(" + corpus + " GLOB ? OR " + corpus + " GLOB ?)");
      args.push(matchWord(word),matchWord(alternate));
    }
  }
  if (params.get("easy") === "1") {
    conditions.push("(t.descr LIKE 'Без опыта. %' OR " + corpus + " GLOB ? OR " + corpus + " GLOB ?)");
    args.push(matchWord("без опыта"),matchWord("для новичк"));
  }

  const sort = params.get("sort") || "";
  const requested = Number(params.get("page") || "1");
  const page = Number.isSafeInteger(requested) && requested >= 1 ? Math.min(requested,5000) : 1;
  return {where:conditions.join(" AND "),args,order:Object.hasOwn(TASK_ORDER,sort) ? TASK_ORDER[sort] : TASK_ORDER.new,page,size:24};
}
