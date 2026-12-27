import sharp from "sharp";

// Decode on the RF host only. Store a capped, oriented WebP and a thumbnail, never the source.
export async function studioImage(bytes:Uint8Array,mime:string){
  const input=sharp(bytes,{limitInputPixels:16000000,failOn:"warning"});
  const meta=await input.metadata();
  if(!["png","jpeg","webp"].includes(meta.format)||mime!=="image/"+meta.format||
      (meta.pages??1)>1||!meta.width||!meta.height||Math.max(meta.width,meta.height)>10000)throw Error();
  const render=async(size:number)=>input.clone().rotate().resize(size,size,{fit:"inside",withoutEnlargement:true})
    .webp({quality:82}).toBuffer();
  const full=await render(1600);
  if(full.length>900000)throw Error();
  return {full:full.toString("base64"),small:(await render(560)).toString("base64")};
}
