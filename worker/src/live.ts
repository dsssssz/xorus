// Mobile and desktop clients only receive an invalidation. Chat data still requires HTTP auth.
type Peer = {uid:number; session:string; expires:number};
type Socket = WebSocket & {serializeAttachment(data:Peer):void;deserializeAttachment():Peer};
declare const WebSocketPair:new()=>{0:Socket;1:Socket};
type Runtime = {
  storage:{get<T>(key:string):Promise<T|undefined>;put(key:string,value:unknown):Promise<void>};
  upgradeWebSocket?(req:Request,tag:string,peer:Peer):Response;
  acceptWebSocket(socket:Socket,tags:string[]):void;
  getWebSockets(tag:string):Socket[];
  waitUntil(p:Promise<unknown>):void;
};
type Keys={pub:string;privateKey:JsonWebKey};
const encode=(buf:ArrayBuffer)=>btoa(String.fromCharCode(...new Uint8Array(buf))).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
const part=(value:object)=>encode(new TextEncoder().encode(JSON.stringify(value)).buffer);
const curve={name:"ECDSA",namedCurve:"P-256"};

export function validEndpoint(input:unknown):input is string{
  if(typeof input!=="string"||input.length>2048)return false;
  try{
    const u=new URL(input);
    return u.protocol==="https:"&&!u.port&&!u.username&&!u.password&&!u.hash&&u.pathname.length>5&&
      (["fcm.googleapis.com","updates.push.services.mozilla.com","web.push.apple.com"].includes(u.hostname)
       ||u.hostname.endsWith(".push.apple.com")||u.hostname.endsWith(".notify.windows.com"));
  }catch{return false;}
}

// No message body or user identifiers are sent to a push provider.
export async function pushHeaders(keys:Keys,endpoint:string){
  const payload=part({typ:"JWT",alg:"ES256"})+"."+part({aud:new URL(endpoint).origin,exp:Math.floor(Date.now()/1000)+3600,sub:"https://xoruswork.ru/"});
  const key=await crypto.subtle.importKey("jwk",keys.privateKey,curve,false,["sign"]);
  const sig=await crypto.subtle.sign({name:"ECDSA",hash:"SHA-256"},key,new TextEncoder().encode(payload));
  return {Authorization:"vapid t="+payload+"."+encode(sig)+", k="+keys.pub,TTL:"900",Topic:"xorus"};
}

export class Live {
  private tickets=new Map<string,Peer>();
  private keys?:Promise<Keys>;
  private recent=new Map<number,number>();
  constructor(private state:Runtime,private sql:any){}
  supported(){return !!this.state.acceptWebSocket;}
  private async createKeys(){
    const saved=await this.state.storage.get<Keys>("webpush-v1");
    if(saved)return saved;
    const pair=await crypto.subtle.generateKey(curve,true,["sign","verify"]) as CryptoKeyPair;
    const keys={pub:encode(await crypto.subtle.exportKey("raw",pair.publicKey)),privateKey:await crypto.subtle.exportKey("jwk",pair.privateKey)};
    await this.state.storage.put("webpush-v1",keys);
    return keys;
  }
  private keyPair(){
    return this.keys??=this.createKeys().catch(e=>{this.keys=undefined;throw e;});
  }
  async publicKey(){return (await this.keyPair()).pub;}
  ticket(uid:number,session:string){
    const now=Date.now();
    for(const [key,v] of this.tickets)if(v.expires<now)this.tickets.delete(key);
    if(this.tickets.size>=4096){const oldest=this.tickets.keys().next().value;if(oldest)this.tickets.delete(oldest);}
    const key=crypto.randomUUID();
    this.tickets.set(key,{uid,session,expires:now+30000});
    return key;
  }
  private allowed({uid,session}:Peer){
    return this.sql.exec(`SELECT 1 FROM sessions s JOIN users u ON s.user_id=u.id
      WHERE s.live_id=? AND s.user_id=? AND s.expires_at>? AND u.status NOT IN ('deleted','banned')
      AND (u.role<>'moderator' OR s.mfa=1)`,session,uid,Date.now()).toArray().length>0;
  }
  upgrade(req:Request){
    const [protocol,key]=(req.headers.get("Sec-WebSocket-Protocol")||"").split(/,\s*/);
    const peer=this.tickets.get(key);
    this.tickets.delete(key);
    if(protocol!=="xorus"||!peer||peer.expires<Date.now()||!this.allowed(peer))return new Response(null,{status:403});
    const tag="u"+peer.uid;
    const sockets=this.state.getWebSockets(tag);
    if(sockets.length>=8)sockets[0].close(1000,"limit");
    if(this.state.upgradeWebSocket)return this.state.upgradeWebSocket(req,tag,peer);
    const pair=new WebSocketPair();
    this.state.acceptWebSocket(pair[1],[tag]);
    pair[1].serializeAttachment(peer);
    return new Response(null,{status:101,webSocket:pair[0],headers:{"Sec-WebSocket-Protocol":"xorus"}} as ResponseInit);
  }
  close(uid:number,session?:string){
    if(!this.supported())return;
    for(const ws of this.state.getWebSockets("u"+uid))if(!session||ws.deserializeAttachment().session===session){try{ws.send("logout");}catch{}try{ws.close(1000,"logout");}catch{}}
  }
  closeExcept(uid:number,keepSession?:string){
    if(!this.supported())return;
    for(const ws of this.state.getWebSockets("u"+uid))if(!keepSession||ws.deserializeAttachment().session!==keepSession){try{ws.send("logout");}catch{}try{ws.close(1000,"logout");}catch{}}
  }
  emit(uid:number,push=false){
    if(!this.supported()||!uid)return;
    for(const ws of this.state.getWebSockets("u"+uid)){
      try{if(this.allowed(ws.deserializeAttachment()))ws.send("sync");else ws.close(1000,"expired");}catch{}
    }
    if(!push||(this.recent.get(uid)||0)>Date.now()-10000)return;
    if(this.recent.size>5000)this.recent.clear();
    this.recent.set(uid,Date.now());
    this.state.waitUntil(this.deliver(uid).catch(()=>{}));
  }
  private async deliver(uid:number){
    const rows=this.sql.exec("SELECT push_url,live_id FROM sessions WHERE user_id=? AND expires_at>? AND push_url IS NOT NULL ORDER BY created_at DESC LIMIT 8",uid,Date.now()).toArray();
    if(!rows.length)return;
    const keys=await this.keyPair();
    for(const row of rows){
      const url=row.push_url;
      if(!validEndpoint(url))continue;
      try{
        const headers=await pushHeaders(keys,url);
        if(!this.sql.exec("SELECT 1 FROM sessions WHERE live_id=? AND push_url=?",row.live_id,url).toArray().length)continue;
        const res=await fetch(url,{method:"POST",headers,redirect:"manual",body:"",signal:AbortSignal.timeout(6000)});
        if(res.status>=300&&res.status<400){await res.body?.cancel();continue;}
        if([404,410].includes(res.status))this.sql.exec("UPDATE sessions SET push_url=NULL WHERE live_id=? AND push_url=?",row.live_id,url);
        await res.body?.cancel();
      }catch{}
    }
  }
}
