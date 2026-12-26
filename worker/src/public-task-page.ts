const APP="https://dsssssz.github.io/xorus/";
const SHARE="https://xorus-api.pitlane-taksimaga.workers.dev/task/";
const escape=(value:string)=>value.replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]!));

export const publicTaskAddress=(id:number)=>SHARE+id;

export function publicTaskPage(task?:{id:number;title:string;desc:string;cat:string;price:number;days:number}) {
  const title=task ? escape(task.title)+" · XORUS" : "Задача недоступна · XORUS";
  const summary=task ? escape(task.desc.slice(0,200)) : "Открой ленту, чтобы выбрать доступную задачу.";
  const link=task ? APP+"#/task/"+task.id : APP;
  const url=task ? publicTaskAddress(task.id) : APP;
  const details=task ? `<p>${escape(task.cat)} · ${task.price.toLocaleString("ru-RU")} ₽ · ${task.days} дн.</p><p>${escape(task.desc)}</p><p>Тестовый режим · реальных выплат нет</p>` : `<p>${summary}</p>`;
  return new Response(`<!doctype html><html lang="ru"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title><meta name="description" content="${summary}">
<meta property="og:title" content="${title}"><meta property="og:description" content="${summary}">
<meta property="og:image" content="${APP}icons/icon-512.png"><meta property="og:url" content="${url}">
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
