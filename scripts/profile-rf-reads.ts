import {Database} from "bun:sqlite";
import assert from "node:assert/strict";
import type {XorusDB} from "../worker/src/index";

// Run only on the disposable fixture, with the HTTP server stopped. Never persist SQL arguments.
export async function profileReads(api:XorusDB, pathToDb:string){
  const diagnostic=new Database(pathToDb,{readonly:true});
  assert.equal(api.one("SELECT COUNT(*) AS n FROM users WHERE login GLOB 'fixture[0-9]*'").n,1000);
  const calls=[
    ["feed","task-feed?page=1",2],
    ["filter","task-feed?cat=Тексты&minBudget=1000",1],
    ["search","task-feed?q=маяк",2],
    ["servicesBuyer","services?page=1",1],
    ["servicesArtist","services?page=1",2],
    ["chat","chats/1",1],
    ["state","deals/1",1],
    ["file","files/1",1],
  ] as const;
  const result:any={};
  const exec=api.sql.exec;
  try{
    for(const [tag,path,user] of calls){
      const session=api.one("SELECT token FROM sessions WHERE user_id=? ORDER BY created_at DESC LIMIT 1",user);
      const invoke=async()=>{
        const response=await api.fetch(new Request("http://127.0.0.1/api/"+path,{
          headers:{Authorization:"Bearer "+session.token,Origin:"http://127.0.0.1"}}));
        assert.equal(response.status,200,tag);
        await response.arrayBuffer();
      };
      for(let i=0;i<3;i++)await invoke();
      const timings=new Map<string,{n:number,total:number,args:unknown[]}>();
      api.sql.exec=(sql:string,...args:unknown[])=>{
        const t=performance.now();
        const response=exec(sql,...args);
        const dt=performance.now()-t;
        let timing=timings.get(sql);
        if(!timing){timing={n:0,total:0,args};timings.set(sql,timing)}
        timing.total+=dt;
        timing.n++;
        return response;
      };
      const times:number[]=[];
      for(let i=0;i<20;i++){
        const t=performance.now();
        await invoke();
        times.push(performance.now()-t);
      }
      api.sql.exec=exec;
      const top=[...timings.entries()].filter(([sql])=>/^\s*SELECT/i.test(sql))
        .sort((a,b)=>b[1].total-a[1].total).slice(0,5).map(([sql,{n,total,args}])=>({
          select:sql.replace(/\s+/g," ").slice(0,96),calls:n/20,us:Math.round(total*50),
          plan:diagnostic.query("EXPLAIN QUERY PLAN "+sql).all(...args as any[]).map((r:any)=>r.detail)
        }));
      result[tag]={us:Math.round(times.sort((a,b)=>a-b)[9]*1000),top};
    }
  }finally{api.sql.exec=exec;diagnostic.close()}
  return result;
}
