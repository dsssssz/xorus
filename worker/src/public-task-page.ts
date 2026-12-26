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
  return new Response(`<!doctype html><html lang="ru"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title><meta name="description" content="${summary}">
<meta property="og:type" content="website"><meta property="og:site_name" content="XORUS"><meta property="og:locale" content="ru_RU">
<meta property="og:title" content="${ogTitle}"><meta property="og:description" content="${summary}">
<meta property="og:image" content="${OG_IMAGE}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="${ogTitle}">
<meta property="og:url" content="${url}">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${ogTitle}"><meta name="twitter:description" content="${summary}"><meta name="twitter:image" content="${OG_IMAGE}">
<link rel="canonical" href="${url}"><meta name="robots" content="${task?"index,follow":"noindex"}">
<style>body{font:16px/1.5 system-ui;background:#f8f9fa;color:#131416;margin:0}main{max-width:42rem;margin:auto;padding:2rem}p{white-space:pre-wrap}a{color:inherit}</style>
</head><body><main><p><a href="${APP}">XORUS</a></p><h1>${title}</h1>${details}
<a href="${link}">${task?"Открыть задачу":"К ленте задач"}</a></main></body></html>`,{
    status:task?200:404,headers:{
      "Content-Type":"text/html; charset=utf-8",
      "Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
      "Cache-Control":"no-store","X-Content-Type-Options":"nosniff","X-Frame-Options":"DENY","Referrer-Policy":"no-referrer","Cross-Origin-Opener-Policy":"same-origin","Cross-Origin-Resource-Policy":"same-origin"
    },
  });
}
