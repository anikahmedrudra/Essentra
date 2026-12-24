const {readStoreData}=require('../lib/store-data');

module.exports=async function catalogue(req,res){
  if(req.method!=='GET')return res.status(405).end();
  try{
    const [rows,settings]=await Promise.all([
      readStoreData('store_catalogue',{select:'id,data'}),
      readStoreData('store_preferences',{select:'bannerIds:data->bannerPerfumeIds'})
    ]);
    const bannerIds=Array.isArray(settings[0]?.bannerIds)?settings[0].bannerIds:[];
    const hero=rows.find(row=>String(row.id)===String(bannerIds[0]))?.data;
    res.setHeader('Cache-Control','public, max-age=0, must-revalidate');
    res.setHeader('Vercel-CDN-Cache-Control','public, s-maxage=15, stale-while-revalidate=15');
    return res.status(200).json({rows,bannerIds,heroImage:hero?.cutoutPhoto||hero?.photo||''});
  }catch{
    res.setHeader('Cache-Control','no-store');
    return res.status(502).end();
  }
};
