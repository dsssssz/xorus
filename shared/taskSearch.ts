export type SearchItem = {title:string; desc:string; cat:string; customer?:string};
export type TaskHit = SearchItem & {id:number; price:number; days:number};

const fold=(s:string)=>s.toLowerCase().replace(/ё/g,"е").replace(/[^\p{L}\p{N}]+/gu," ").trim();
const latin="qwertyuiop[]asdfghjkl;'zxcvbnm,.";
const russian="йцукенгшщзхъфывапролджэячсмитьбю";
function alternative(word:string){
  return /^[a-z]{3,}$/.test(word)?Array.from(word,c=>russian[latin.indexOf(c)]).join(""):word;
}

// Match only fields visible in the current feed. Keep feed order for equally relevant items.
export function searchItems<T extends SearchItem>(items:T[],query:string) {
  const clean=fold(query);
  if(!clean)return items;
  const terms=Array.from(new Set(clean.split(" ")),word=>[word,alternative(word)]);
  const ranked:{item:T;score:number}[]=[];
  for(const item of items){
    const title=fold(item.title),cat=fold(item.cat),name=fold(item.customer||""),desc=fold(item.desc);
    const score=(word:string)=>title.startsWith(word)?9:title.includes(word)?7:cat.includes(word)?5:name.includes(word)?3:desc.includes(word)?1:0;
    let points=title.includes(clean)?10:0;
    let ok=true;
    for(const [term,other] of terms){
      const value=score(term)||(term!==other?score(other)*.7:0);
      if(!value){ok=false;break;}
      points+=value;
    }
    if(ok)ranked.push({item,score:points});
  }
  return ranked.sort((a,b)=>b.score-a.score).map(x=>x.item);
}
