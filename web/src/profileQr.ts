// QR versions 4/6/8-H, byte mode, mask 0. Profile URLs are ASCII.
export function profileQr(url:string) {
  const bytes = new TextEncoder().encode(url);
  if(bytes.length>84) throw new RangeError("Profile URL too long");
  const version=bytes.length<=34?4:bytes.length<=58?6:8;
  const size=17+4*version;
  const lengths=version===4?[9,9,9,9]:version===6?[15,15,15,15]:[14,14,14,14,15,15];
  const ecc=version===4?16:version===6?28:26;
  const capacity=lengths.reduce((a,b)=>a+b);
  const bits = (v:number,n:number)=>v.toString(2).padStart(n,"0");
  const stream="0100"+bits(bytes.length,8)+Array.from(bytes,b=>bits(b,8)).join("")+"0000";
  const data=stream.match(/.{8}/g)!.map(x=>parseInt(x,2));
  for(let i=0;data.length<capacity;i++) data.push(i%2?17:236);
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
  for(let i=0,root=1;i<ecc;i++,root=mul(root,2)){
    const prev=poly;
    poly=[...prev,0].map((x,j)=>x^mul(prev[j-1]||0,root));
  }
  const blocks=lengths.map(n=>data.splice(0,n));
  const parity=blocks.map(block=>{
    const rem=block.concat(Array(ecc).fill(0));
    for(let i=0;i<block.length;i++){
      const lead=rem[i];
      poly.forEach((v,j)=>rem[i+j]^=mul(lead,v));
    }
    return rem.slice(block.length);
  });
  let payload="";
  for(const rows of [blocks,parity])
    for(let i=0;i<rows[rows.length-1].length;i++)
      for(const row of rows) if(i<row.length) payload+=bits(row[i],8);
  const grid=Array.from({length:size},()=>Array<number>(size).fill(-1));
  for(let i=0;i<size;i++) grid[i][6]=grid[6][i]=1-i%2;
  const end=size-7;
  const patterns=[[3,3,4],[size-4,3,4],[3,size-4,4],[end,end,2]];
  if(version===8){
    patterns.push([6,24,2],[24,6,2],[24,24,2],[24,end,2],[end,24,2]);
    for(let i=0;i<18;i++){
      const x=size-11+i%3,y=Math.floor(i/3);
      grid[y][x]=grid[x][y]=(0x085bc>>i)&1;
    }
  }
  for(const [x,y,r] of patterns){
    for(let i=-r;i<=r;i++) for(let j=-r;j<=r;j++){
      const d=Math.max(Math.abs(i),Math.abs(j));
      if(grid[y+i]?.[x+j]!=null) grid[y+i][x+j]=+(r===2?d!==1:d!==2&&d!==4);
    }
  }
  for(let i=0;i<15;i++){
    const b=(0x1689>>i)&1;
    if(i<8) grid[i<6?i:i+1][8]=b;
    else grid[8][i===8?7:14-i]=b;
    if(i<8) grid[8][size-1-i]=b;
    else grid[i+size-15][8]=b;
  }
  grid[size-8][8]=1;
  let k=0,up=true;
  for(let right=size-1;right>0;right-=2,up=!up){
    if(right===6) right--;
    for(let row=0;row<size;row++){
      const y=up?size-1-row:row;
      for(const x of [right,right-1]) if(grid[y][x]<0)
        grid[y][x]=+(payload[k++]==="1")^+((x+y)%2===0);
    }
  }
  return grid;
}
