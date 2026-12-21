export const beginnerPrefix = "Без опыта. ";
const beginnerPattern = /\bбез\s+опыта\b|для\s+новичк/i;
export function beginner(t: { title: string; desc: string }) {
  return t.desc.startsWith(beginnerPrefix) || beginnerPattern.test(`${t.title} ${t.desc}`);
}
type MatchTask = {id:number;cat:string;responded?:boolean;title?:string;desc?:string};
export const skillPatterns:Record<string,RegExp>={
  Figma:/figma|фигм/i,Canva:/canva|канв[аеу]/i,Photoshop:/photoshop|фотошоп/i,
  Python:/python|питон|пайтон/i,JavaScript:/javascript|typescript|node\.js|\bjs\b/i,
  "Монтаж видео":/монтаж|видеоролик|рилс|capcut|premiere/i,
  "Английский":/английск|english/i,"Работа с текстом":/редактир|рерайт|копирайт|корректур|текст|субтитр/i,
  "Таблицы":/excel|таблиц|sheets/i
};

export function recommendations(tasks: MatchTask[], interests: string[], saved: number[], experience:{cat:string;n:number}[]=[], novice=false,skills:string[]=[], searches:string[]=[]) {
  const score=new Map(experience.map(x=>[x.cat,Math.min(x.n,5)*3]));
  const favoriteCats=new Set<string>(), repliedCats=new Set<string>();
  for (const t of tasks) {
    if(saved.includes(t.id))favoriteCats.add(t.cat);
    if(t.responded)repliedCats.add(t.cat);
    if(saved.includes(t.id)||t.responded) score.set(t.cat,(score.get(t.cat)||0)+(t.responded?2:1));
  }
  const results:{id:number;points:number;reasons:string[]}[]=[];
  for(const t of tasks) {
    if(t.responded)continue;
    const hits=skills.filter(k=>skillPatterns[k]?.test(t.title+" "+t.desc+" "+t.cat));
    const easy=novice && beginner({title:t.title||"",desc:t.desc||""});
    const search=searches.indexOf(t.cat);
    const points=hits.length*100+(score.get(t.cat)||0)+(easy?4:0)+(search<0?0:6-search);
    if(interests.length && !interests.includes(t.cat) && !hits.length)continue;
    if(!interests.length && !skills.length && score.size && !points)continue;
    const reasons=[];
    if(hits.length)reasons.push("Подходящие навыки · "+hits.join(", "));
    if(interests.includes(t.cat))reasons.push("Категория в твоих интересах");
    if(search>=0)reasons.push("В недавнем поиске были задачи этой категории");
    if(experience.some(x=>x.cat===t.cat && x.n>0))reasons.push("У тебя есть выполненные заказы в этой категории");
    if(favoriteCats.has(t.cat))reasons.push("В избранном есть задачи этой категории");
    if(repliedCats.has(t.cat))reasons.push("Ты откликался на похожие задачи");
    if(easy)reasons.push("Можно начать без опыта");
    if(!reasons.length)reasons.push("Открытая задача из общей ленты. Выбери интересы для более точного подбора.");
    results.push({id:t.id,points,reasons});
  }
  results.sort((a,b)=>b.points-a.points);
  return new Map(results.map(item=>[item.id,item.reasons]));
}
