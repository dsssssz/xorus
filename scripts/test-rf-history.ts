import assert from "node:assert/strict";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {openRfDatabase} from "../server/rf-server";

// Oracle for the former window expression. Mix roles, deleted/held rows, system
// senders, reversed timestamps, repeated turns and multiple chats in one card.
const root=mkdtempSync(tmpdir()+"/rf-history-");
const options={dataDir:root+"/db",backupDir:root+"/kv",env:{XORUS_PILOT:"1",PAYMENTS_MODE:"test"}};
const db=await openRfDatabase(options);
try{
  const a=db.api;
  const ids=Array.from({length:64},(_,i)=>i+1);
  a.tx(()=>{
    let chat=0;
    for(const id of ids){
      a.run("INSERT INTO users(id,role,status,login,demo) VALUES(?,'customer','active',?,0)",id,"fixture"+id);
      for(let i=0;i<id%5;i++){
        ++chat;
        const artist=1000+chat;
        a.run("INSERT INTO chats(id,task_id,customer_id,teen_id) VALUES(?,?,?,?)",chat,chat,id,artist);
        for(let j=0;j<(id*7+i*13)%101;j++){
          const sender=(j+chat)%9===0?null:(j+i)%8===0?999:[artist,artist,id,id][j%4];
          const ts=(j%11===0?1:j)*61000+i*30000;
          a.run("INSERT INTO messages(chat_id,sender_id,deleted,held,created_at) VALUES(?,?,?,?,?)",
            chat,sender,Number((id+j)%13===0),Number((j+i)%7===0),ts);
        }
      }
    }
  });
  const cards=a.customerCards(ids);
  assert.equal(cards.size,ids.length);
  for(const id of ids){
    const reference=a.one(`SELECT CAST(ROUND(AVG(delay)/60000.0) AS INTEGER) AS minutes FROM (
      SELECT m.sender_id,c.teen_id,LAG(m.sender_id) OVER w AS previous,
        m.created_at-LAG(m.created_at) OVER w AS delay
      FROM chats c JOIN messages m ON m.chat_id=c.id
      WHERE c.customer_id=? AND m.sender_id IN (c.teen_id,c.customer_id) AND m.deleted=0 AND m.held=0
      WINDOW w AS (PARTITION BY c.id ORDER BY m.id)
    ) WHERE previous=teen_id AND sender_id=? AND delay>=0`,id,id);
    assert.equal(cards.get(id).customerAvgReplyMin,reference.minutes);
  }
  console.log("PASS reply-time equivalence for",cards.size,"cards and",a.one("SELECT COUNT(*) n FROM messages").n,"messages");
}finally{
  await db.close();
  rmSync(root,{recursive:true,force:true});
}
