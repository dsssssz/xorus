import {fixture} from "./test-feed";
import {studioImage} from "../server/studio-image";
import {formats,blank,ink} from "../shared/studio";
import assert from "node:assert/strict";
import sharp from "sharp";
const db=await fixture();
const raw=(path:string,token="",b?:any,method?:string)=>db.fetch(new Request("http://localhost"+path,{method:method??(b?"POST":"GET"),headers:{Authorization:"Bearer "+token},body:b?JSON.stringify(b):undefined}));
async function request(path:string,token="",b?:any,status=200,method?:string){
  const res=await raw("/api"+path,token,b,method);
  const x:any=await res.json();
  assert.equal(res.status,status,path+" "+(x.error||""));
  return x;
}
const a=(await request("/auth/demo","",{role:"teen14"})).token,b=(await request("/auth/demo","",{role:"customer"})).token;
const company=async(token:string)=>(await request("/radar/companies",token,{name:"Макет",city:"Омск",niche:"Кафе",notes:"ТАЙНА",issues:"Скрыто",address:"Улица",contactName:"Контакт",phone:"1234567"})).id;
const base="/radar/companies/"+await company(a),other="/radar/companies/"+await company(b)+"/studio";
const path=base+"/studio";
const legacy=(await request(base+"/previews",a,{})).preview.token;
db.run("UPDATE radar_companies SET name='Правка'");
const old=await (await raw("/preview/"+legacy)).text();
assert(old.includes("Макет")&&!/ТАЙНА|Скрыто|Улица|Правка/.test(old));
await request(path,a,{},404);
db.env.XORUS_STUDIO="1";db.env.studioImage=studioImage;
await request(base+"/previews",a,{},409);
const init=await request(path,a,{});
assert(!/ТАЙНА|Скрыто|Улица/.test(JSON.stringify(init)));
await request(other,b,{});
for(const op of ["","/save","/publish","/revoke","/asset"])await request(path+op,b,{},404);
const photo=await sharp({create:{width:24,height:18,channels:3,background:"#eeeeee"}}).withMetadata().png().toBuffer();
const upload={mime:"image/png",data:photo.toString("base64")};
await request(path+"/asset",a,{...upload,mime:"image/jpeg"},400);
await request(path+"/asset",a,{...upload,data:upload.data.slice(0,40)},400);
const image=await request(path+"/asset",a,upload);
await request(path+"/asset/"+image.id,b,undefined,404);
const doc={...blank("Бренд"),cover:{id:image.id,alt:"Изображение"},title:"Заголовок",services:"Первая\nВторая",reviews:"Скрыто"};
await request(other+"/save",b,{revision:0,document:doc},400);
for(const value of [{format:"custom"},{bg:"red"},{title:"<script>"},{cta:"javascript:run"},{unknown:1},{gallery:Array(7).fill(doc.cover)}]){
  await request(path+"/save",a,{revision:0,document:{...doc,...value}},400);
}
assert.equal(ink("#000000"),"#ffffff");
for(const format of Object.keys(formats)){
  const rev=(await request(path,a)).revision;
  const document={...doc,format};
  await request(path+"/save",a,{revision:rev,document});
  assert.deepEqual((await request(path,a)).document,document);
  await request(path+"/save",a,{revision:rev,document:{...doc,title:"Новый"}},409);
  const body={key:crypto.randomUUID(),ttl:72,revision:rev+1};
  const link=(await request(path+"/publish",a,body)).links[0];
  assert.equal((await request(path+"/publish",a,body)).id,link.id);
  const uri="/preview/"+link.token;
  const media="/api/studio-media/"+link.token+"/"+image.id;
  const res=await raw(uri);
  assert.equal(res.status,200);
  assert.match(res.headers.get("content-security-policy")!,/default-src 'none'/);
  const html=await res.text();
  assert(!/ТАЙНА|Скрыто|Улица|<script/.test(html)&&html.includes("Заголовок"));
  assert.equal((await raw(media+"9")).status,404);
  assert.equal((await sharp(await (await raw(media)).arrayBuffer()).metadata()).exif,undefined);
  await request(path+"/save",a,{revision:rev+1,document:{...doc,title:"Новый"}});
  assert.equal(await (await raw(uri)).text(),html);
  if(format==="presentation")break;
  if(format==="catalog")db.run("UPDATE studio_links SET expires=0 WHERE id=?",link.id);
  else await request(path+"/revoke",a,{id:link.id});
  for(const u of [uri,media])assert.equal((await raw(u)).status,410);
}
const last=(await request(path,a)).links[0];
await request(base,a,undefined,200,"DELETE");
assert.equal((await raw("/preview/"+last.token)).status,404);
assert.equal(db.one("SELECT count(*) n FROM studio_assets").n,0);
console.log("OK studio, legacy, isolation, images, 8 formats, conflicts, snapshot, TTL, revoke, deletion");

// Simulate pre-studio v12 copies using only the ephemeral SQLite test fixture.
const kv=new Map<string,string>();
db.env.PRIV={get:async(k:string)=>kv.get(k)??null,put:async(k:string,v:string)=>{kv.set(k,v)}};
db.env.ISOLATED_TEST="1";
db.env.XORUS_STUDIO="0";
const prev=(await request(other.replace("/studio","/previews"),b,{})).preview.token;
db.sql.exec("ALTER TABLE radar_previews DROP COLUMN public_name");
for(const t of ["studio_links","studio_versions","studio_assets","studio_projects"])db.sql.exec("DROP TABLE "+t);
const {key}=await db.backup();
const {buildChunkedBackup}=await import("../worker/src/backup-chunks");
const v3=await buildChunkedBackup(db,{schemaVersion:12});
kv.set(key,JSON.stringify({...JSON.parse(kv.get(key)!),schema:12}));
db.recreateSchema();
for(const restore of [()=>db.restore(key),()=>db.restoreChunked(v3)]){
  await restore();
  db.run("UPDATE radar_companies SET name='Другой бренд'");
  const restored=await raw("/preview/"+prev);
  assert.equal(restored.status,200);
  const html=await restored.text();
  assert(html.includes("Правка")&&!/Другой бренд|ТАЙНА|Скрыто/.test(html));
}
console.log("OK pre-studio legacy and chunked copies retain frozen links");

// Exercise the Cloudflare adapter contract without sending fixture images off the test machine.
const {cloudStudioImage,probeStudioImages}=await import("../worker/src/studio-image");
const {default:entry}=await import("../worker/src/index");
const images:Parameters<typeof cloudStudioImage>[0]={
  async info(input){
    const data=await new Response(input).arrayBuffer();
    try{
      const meta=await sharp(data).metadata();
      return {format:"image/"+meta.format,width:meta.width,height:meta.height};
    }catch{throw Object.assign(new Error("invalid image"),{code:9412})}
  },
  input(input){
    const body=new Response(input).arrayBuffer();
    let size=0;
    return {
      transform(options){size=options.width;assert.equal(options.fit,"scale-down");return this},
      async output(options){
        assert.equal(options.anim,false);
        const result=await sharp(await body).resize(size,size,{fit:"inside",withoutEnlargement:true})
          .withMetadata().webp().toBuffer();
        return {contentType:()=>options.format,response:()=>new Response(result)};
      },
    };
  },
};
await probeStudioImages(images);
const cloudPhoto=await cloudStudioImage(images,photo,"image/png");
assert.equal((await sharp(Buffer.from(cloudPhoto.full,"base64")).metadata()).exif,undefined);
assert.equal((await sharp(Buffer.from(cloudPhoto.small,"base64")).metadata()).format,"webp");
await assert.rejects(cloudStudioImage(images,photo,"image/jpeg"),/размеры/);
await assert.rejects(cloudStudioImage(images,new Uint8Array(24),"image/png"),/прочитать/);
const edge=await entry.fetch(new Request("https://xorus.test/preview/"+prev),{
  ...db.env,DB:{idFromName:()=>1,get:()=>({fetch:(req:Request)=>db.fetch(req)})},
});
assert.equal(edge.status,200);
assert.equal(edge.headers.get("Referrer-Policy"),"no-referrer");
console.log("OK Worker image adapter, WebP metadata removal and edge preview policy");
