const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function randomBase32(bytes:number) {
  let bits=0, value=0, out="";
  for(const byte of crypto.getRandomValues(new Uint8Array(bytes))){
    value=(value<<8)|byte;
    bits+=8;
    while(bits>=5) out+=alphabet[(value >>> (bits-=5)) & 31];
  }
  return out;
}

export function setupTotp(account:string){
  const secret=randomBase32(20);
  return {secret,otpauthUri:`otpauth://totp/XORUS:${encodeURIComponent(account)}?secret=${secret}&issuer=XORUS&algorithm=SHA1&digits=6&period=30`};
}

export async function totp(secret:string, now=Date.now()){
  const raw=new Uint8Array(20);
  if(!/^[A-Z2-7]{32}$/.test(secret)) throw Error("Invalid TOTP secret");
  let value=0,bits=0,i=0;
  for(const c of secret){
    value=(value<<5)|alphabet.indexOf(c);
    bits+=5;
    if(bits>=8) raw[i++]=value >>> (bits-=8);
  }
  const key=await crypto.subtle.importKey("raw",raw,{name:"HMAC",hash:"SHA-1"},false,["sign"]);
  const counter=new DataView(new ArrayBuffer(8));
  counter.setBigUint64(0,BigInt(Math.floor(now/30000)));
  const mac=new DataView(await crypto.subtle.sign("HMAC",key,counter.buffer));
  const n=mac.getUint32(mac.getUint8(19)&15)&0x7fffffff;
  return String(n%1000000).padStart(6,"0");
}

function equal(a:string,b:string){
  let diff=a.length^b.length;
  for(let i=0;i<a.length;i++) diff|=a.charCodeAt(i)^b.charCodeAt(i);
  return diff===0;
}

export async function verifyTotp(secret:string,code:string, now=Date.now()){
  if(!/^\d{6}$/.test(code)) return false;
  const codes=await Promise.all([-1,0,1].map(step=>totp(secret,now+step*30000)));
  return codes.reduce((ok,c)=>ok | Number(equal(c,code)),0)!==0;
}

export async function recoveryHash(code:string){
  const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(code));
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("");
}

export async function recoverySet(){
  const unique=new Set<string>();
  while(unique.size<8) unique.add(randomBase32(5).replace(/^(.{4})/,"$1-"));
  const codes=[...unique];
  return {codes,hashes:await Promise.all(codes.map(recoveryHash))};
}

export function recoveryIndex(hashes:string[],digest:string){
  let index=-1;
  hashes.forEach((hash,i)=>{if(equal(hash,digest)) index=i;});
  return index;
}
