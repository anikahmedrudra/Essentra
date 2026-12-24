const {createHash}=require('node:crypto');

const sharp=require('sharp');
const {readStoreData}=require('../lib/store-data');

module.exports=async function perfumeImage(req,res){
  const {id,field,v,size}=req.query;
  if(req.method!=='GET'||typeof id!=='string'||!/^\d{1,30}$/.test(id)||
    !['photo','cutoutPhoto'].includes(field)||(size!==undefined&&size!=='640')||typeof v!=='string'||!/^\p{ASCII_Hex_Digit}{32}$/u.test(v)){
    return res.status(400).end();
  }
  try{
    const [row]=await readStoreData('products',{id:'eq.'+id,select:'image:data->>'+field});
    const value=row?.image||'';
    const match=/^data:(image\/(?:png|jpe?g|webp|gif|avif));base64,([\w+/=]+)$/i.exec(value);
    if(!match||createHash('md5').update(value).digest('hex')!==v)return res.status(404).end();
    const original=Buffer.from(match[2],'base64');
    const image=size==='640'?await sharp(original,{limitInputPixels:20000000})
      .rotate().resize({width:640,height:640,fit:'inside',withoutEnlargement:true})
      .webp({quality:82,alphaQuality:95}).toBuffer():original;
    res.setHeader('Content-Type',size==='640'?'image/webp':match[1]);
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Cache-Control','public, max-age=86400');
    res.setHeader('Vercel-CDN-Cache-Control','public, s-maxage=604800');
    return res.status(200).end(image);
  }catch{
    return res.status(502).end();
  }
};
