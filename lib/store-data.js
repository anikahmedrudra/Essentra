const supabaseUrl="https://ddcvstvgpswvzhvpcofm.supabase.co";
const publicKey="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRkY3ZzdHZncHN3dnpodnBjb2ZtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODYxMjM2NDMsImV4cCI6MjEwMTY5OTY0M30._kx24P-USB128SisMS3Bdf3_7_Z9h6DKAqXrANk0AgE";

async function readStoreData(table,query){
  const reply=await fetch(supabaseUrl+'/rest/v1/'+table+'?'+new URLSearchParams(query),{
    headers:{apikey:publicKey},signal:AbortSignal.timeout(8000)
  });
  if(!reply.ok)throw Error('Store data request failed');
  return reply.json();
}

module.exports={readStoreData};
