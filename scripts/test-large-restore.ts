// Local RF adapter only, two new temporary databases, no deployment environment.
import {openRfDatabase} from "../server/rf-server";
import {studioImage} from "../server/studio-image";
import {mkdtempSync,rmSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {randomBytes,createHash} from "node:crypto";
import sharp from "sharp";
import assert from "node:assert/strict";
const root=mkdtempSync(join(tmpdir(),"xorus-large-"));
const options={backupDir:join(root,"copies"),env:{ISOLATED_TEST:"1",PAYMENTS_MODE:"test"}};
const hashes:string[]=[];
let id="";
const png=await sharp({create:{width:120,height:60,channels:3,background:"#451110"}}).png().toBuffer();
const asset=await studioImage(png,"image/png");
try{
 const original=await openRfDatabase({...options,dataDir:join(root,"original")});
 try{
  const {api}=original;
  const uid=api.run("INSERT INTO users(login,name,role,consent,created_at) VALUES('local','Стенд','customer',1,?)",Date.now());
  const company=api.run("INSERT INTO radar_companies(user_id,name,city,niche,created_at,updated_at) VALUES(?,'Тест','Омск','Кафе',1,1)",uid);
  const project=api.run("INSERT INTO studio_projects(owner,company,version,revision,document,updated) VALUES(?,?,1,0,'{}',1)",uid,company);
  api.run("INSERT INTO studio_assets(owner,project,full,small,created) VALUES(?,?,?,?,1)",uid,project,asset.full,asset.small);
  for(let i=0;i<3;i++){
    const bytes=17*1024*1024;
    const fid=api.run("INSERT INTO files(owner_id,kind,ref_id,mime,size,created_at) VALUES(?,'deal_file',?,'application/octet-stream',?,?)",uid,i,bytes,Date.now());
    const hash=createHash("sha256");
    api.tx(()=>{for(let j=0;j<68;j++){
      const buf=randomBytes(262144);hash.update(buf);
      api.run("INSERT INTO file_chunks(file_id,idx,data) VALUES(?,?,?)",fid,j,buf);
    }});
    hashes.push(hash.digest("hex"));
  }
  const {manifest}=await api.exportChunkedBackup(512*1024);
  id=manifest.backupId;
  console.log("51 MiB synthetic binary data + WebP, chunks",manifest.chunks.length);
 }finally{await original.close()}
 Bun.gc(true);
 const restored=await openRfDatabase({...options,dataDir:join(root,"restored")});
 try{
  const {api}=restored;
  await api.restoreChunked({backupId:id});
  assert.deepEqual(api.one("SELECT full,small FROM studio_assets"),asset);
  assert.deepEqual(api.q("SELECT id FROM files ORDER BY id").map(f=>{
    const hash=createHash("sha256");
    for(const c of api.q("SELECT data FROM file_chunks WHERE file_id=? ORDER BY idx",f.id))hash.update(new Uint8Array(c.data));
    return hash.digest("hex");
  }),hashes);
  console.log("Restored every attachment and the studio image, exact match");
 }finally{await restored.close()}
}finally{rmSync(root,{recursive:true,force:true})}
