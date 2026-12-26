// QR version 4-L, byte mode, one RS block, mask 0. Profile URLs are ASCII.
export function profileQr(url:string) {
  const bytes = new TextEncoder().encode(url);
  if(bytes.length>78) throw new RangeError("Profile URL too long");
  const bits = (v:number,n:number)=>v.toString(2).padStart(n,"0");
  const stream="0100"+bits(bytes.length,8)+Array.from(bytes,b=>bits(b,8)).join("")+"0000";
  const data=stream.match(/.{8}/g)!.map(x=>parseInt(x,2));
  for(let i=0;data.length<80;i++) data.push(i%2?17:236);
  function mul(a:number,b:number){
    let out=0;
    while(b){
      if(b&1) out^=a;
      a=(a<<1)^((a&128)?285:0);
      b>>=1;
    }
    return out;
  }
  let poly=[1];
  for(let i=0,root=1;i<20;i++,root=mul(root,2)){
    const prev=poly;
    poly=[...prev,0].map((x,j)=>x^mul(prev[j-1]||0,root));
  }
  const rem=data.concat(Array(20).fill(0));
  for(let i=0;i<80;i++){
    const lead=rem[i];
    poly.forEach((v,j)=>rem[i+j]^=mul(lead,v));
  }
  const payload=data.concat(rem.slice(80)).map(v=>bits(v,8)).join("");
  const grid=Array.from({length:33},()=>Array<number>(33).fill(-1));
  for(let i=0;i<33;i++) grid[i][6]=grid[6][i]=1-i%2;
  for(const [x,y,r] of [[3,3,4],[29,3,4],[3,29,4],[26,26,2]]){
    for(let i=-r;i<=r;i++) for(let j=-r;j<=r;j++){
      const d=Math.max(Math.abs(i),Math.abs(j));
      if(grid[y+i]?.[x+j]!=null) grid[y+i][x+j]=+(r===2?d!==1:d!==2&&d!==4);
    }
  }
  for(let i=0;i<15;i++){
    const b=(0x77c4>>i)&1;
    if(i<8) grid[i<6?i:i+1][8]=b;
    else grid[8][i===8?7:14-i]=b;
    if(i<8) grid[8][32-i]=b;
    else grid[i+18][8]=b;
  }
  grid[25][8]=1;
  let k=0,up=true;
  for(let right=32;right>0;right-=2,up=!up){
    if(right===6) right--;
    for(let row=0;row<33;row++){
      const y=up?32-row:row;
      for(const x of [right,right-1]) if(grid[y][x]<0)
        grid[y][x]=+(payload[k++]==="1")^+((x+y)%2===0);
    }
  }
  return grid;
}
