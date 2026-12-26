const APP="https://dsssssz.github.io/xorus/";
const OG_IMAGE=APP+"og-image.png";
const SHARE="https://xorus-api.pitlane-taksimaga.workers.dev/task/";
const escape=(value:string)=>value.replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]!));

export const publicTaskAddress=(id:number)=>SHARE+id;

export function publicTaskPage(task?:{id:number;title:string;desc:string;cat:string;price:number;days:number}) {
  const title=task ? escape(task.title)+" · XORUS" : "Задача недоступна · XORUS";
  const ogTitle=task ? escape(task.title)+" — "+task.price.toLocaleString("ru-RU")+" ₽ · XORUS" : title;
  const summary=task ? escape(task.cat+" · "+task.days+" дн. · "+task.desc.slice(0,180)) : "Открой ленту, чтобы выбрать доступную задачу на XORUS.";
  const link=task ? APP+"#/task/"+task.id : APP;
  const url=task ? publicTaskAddress(task.id) : APP;
  const details=task ? `<p>${escape(task.cat)} · ${task.price.toLocaleString("ru-RU")} ₽ · ${task.days} дн.</p><p>${escape(task.desc)}</p><p>Безопасная сделка под защитой Купол</p>` : `<p>${summary}</p>`;
  return preview(title,ogTitle,summary,link,url,details,task?"Открыть задачу":"", "website");
}

export function publicUserPage(user?:{id:number;name:string;bio:string;completedDeals:number}) {
  const title=user ? escape(user.name)+" · XORUS" : "Профиль недоступен · XORUS";
  const summary=user ? escape(user.bio.slice(0,180) || "Завершённых сделок — "+user.completedDeals) : "Профиль недоступен";
  const link=user ? APP+"#/u/"+user.id : APP;
  const url=user ? "https://xorus-api.pitlane-taksimaga.workers.dev/u/"+user.id : APP;
  return preview(title,title,summary,link,url,`<p>${summary}</p>`,user?"Открыть профиль":"", "profile");
}

function preview(title:string,ogTitle:string,summary:string,link:string,url:string,details:string,action:string,type:string) {
  return new Response(`<!doctype html><html lang="ru"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title><meta name="description" content="${summary}">
<meta property="og:type" content="${type}"><meta property="og:site_name" content="XORUS"><meta property="og:locale" content="ru_RU">
<meta property="og:title" content="${ogTitle}"><meta property="og:description" content="${summary}">
<meta property="og:image" content="${OG_IMAGE}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="${ogTitle}">
<meta property="og:url" content="${url}">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${ogTitle}"><meta name="twitter:description" content="${summary}"><meta name="twitter:image" content="${OG_IMAGE}">
<link rel="canonical" href="${url}"><meta name="robots" content="${action?"index,follow":"noindex"}">
<style>body{font:16px/1.5 system-ui;background:#fafafa;color:#141414;margin:0}main{overflow-wrap:anywhere;max-width:42rem;margin:auto;padding:2rem}p{white-space:pre-wrap}a{color:inherit;display:inline-flex;align-items:center;min-height:44px}</style>
</head><body><main><p><a href="${APP}">XORUS</a></p><h1>${title}</h1>${details}
<a href="${link}">${action || "К ленте задач"}</a></main></body></html>`,{
    status:action?200:404,headers:{
      "Content-Type":"text/html; charset=utf-8",
      "Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
      "Cache-Control":"no-store","X-Content-Type-Options":"nosniff","X-Frame-Options":"DENY","Referrer-Policy":"no-referrer","Cross-Origin-Opener-Policy":"same-origin","Cross-Origin-Resource-Policy":"same-origin"
    },
  });
}
