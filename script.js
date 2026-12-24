// ── SECURITY HELPERS ────────────────────────────────────────────────────────
// jsId: for ids that end up inside inline onclick="…('ID')". Keeps only characters that cannot break out of a JS string/identifier.
// jsIdL: id as a JS literal for UNQUOTED inline handler args. Numbers stay bare numbers; strings (UUID, slug, digit-strings) become quoted strings so strict === lookups match.
function jsIdL(v){ return typeof v==='number'&&isFinite(v)?String(v):"'"+jsId(v)+"'"; }
function jsId(v){ return String(v==null?'':v).replace(/[^\w.\-@:]/g,'').slice(0,80); }
// jsq: for free TEXT (names, emails, categories) inside inline onclick="…('TEXT')". Escapes for the JS string first, then for the HTML attribute — the only order that is safe.
function jsq(v){ return String(v==null?'':v).replace(/\\/g,'\\\\').replace(/'/g,"\\'").replace(/"/g,'\\"').replace(/\n/g,'\\n').replace(/\r/g,'\\r').replace(/</g,'\\x3c').replace(/>/g,'\\x3e').replace(/&/g,'\\x26').replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];}); }
// itemPhoto: orders do not carry the (large) product picture, so look it up from the live catalogue.
// Matches by every id spelling an order line may carry, then by the cart key ("<id>-<ml>"), then by a normalised name.
function _itemNm(v){ return String(v==null?'':v).toLowerCase().replace(/\(.*?\)/g,' ').replace(/\b\d+(\.\d+)?\s*ml\b/g,' ').replace(/[^a-z0-9\u0980-\u09ff]+/g,' ').trim(); }
function findProductForItem(i){
  const L=(typeof products!=='undefined' && Array.isArray(products))?products:[]; if(!i||!L.length) return null;
  const ids=[i.id,i.productId,i.product_id,i.pid,i.pId].filter(v=>v!==undefined&&v!==null&&v!=='');
  if(i.key){ const m=String(i.key).match(/^(.+)-[^-]*$/); if(m) ids.push(m[1]); }
  for(const id of ids){ const pr=L.find(x=>String(x.id)===String(id)); if(pr) return pr; }
  const n=_itemNm(i.name); if(!n) return null;
  const b=_itemNm(i.brand);
  let pr=L.find(x=>_itemNm(x.name)===n && (!b||_itemNm(x.brand)===b)) || L.find(x=>_itemNm(x.name)===n);
  if(pr) return pr;
  const part=L.filter(x=>{ const m=_itemNm(x.name); return m && (n.indexOf(m)===0 || m.indexOf(n)===0); });
  return part.length===1?part[0]:null;
}
function itemPhoto(i){
  if(!i) return '';
  let p=i.photo;
  if(!p){
    if(i.atomizer){ try{ const a=getAtomizers().find(x=>x&&String(x.id)===String(i.atomizerId)); p=a&&a.photo; }catch(e){} }
    else { const pr=findProductForItem(i); p=pr&&pr.photo; }
  }
  return safeImg(p);
}
function itemImgTag(i,fallback){ const u=itemPhoto(i); return u?`<img alt="" src="${esc(u)}"/>`:(fallback||''); }
function orderLineImg(i){ const u=itemPhoto(i); return u?`<img alt="" src="${esc(u)}"/>`:`<span class="cust-order-item-img">🧴</span>`; }
function itemThumb(i){ return `<span class="cust-order-item-img">${itemImgTag(i,'🧴')}</span>`; }
// safeUrl: only http(s)/mailto/tel links are ever put into href attributes (blocks javascript: URLs).
function safeUrl(u){ u=String(u||'').trim(); return /^(https?:\/\/|mailto:|tel:)[^\s"'<>`]*$/i.test(u)?u:''; }
// safeImg: image sources must be an embedded png/jpeg/webp/gif, an https URL, or one of our own /images files.
function safeImg(u){ u=String(u==null?'':u).trim(); if(/^\/api\/perfume-image\?id=\d+&field=(?:photo|cutoutPhoto)&v=[a-f0-9]{32}$/.test(u))return u+'&size=640'; if(/^data:image\/(png|jpe?g|webp|gif|avif|svg\+xml);base64,[A-Za-z0-9+\/=]+$/.test(u)) return u; if(/^https:\/\/[^\s"'<>`\\]+$/.test(u)) return u; if(/^(?![a-zA-Z][a-zA-Z0-9+.-]*:)(?!\/\/)[^\s"'<>`\\]+$/.test(u)) return u; return ''; }
// secLog: tell the server about suspicious activity (rate-limited and whitelisted there). Never throws.
function secLog(kind,detail){ try{ if(typeof sb!=='undefined' && sb) Promise.resolve(sb.rpc('log_security_event',{p_kind:kind,p_detail:detail||{}})).catch(function(){}); }catch(e){} }
// Admin state is NEVER taken from localStorage. It is true only after Supabase confirms the signed-in user is in admin_users.
let adminVerified=false;
function isAdminSession(){ return adminVerified===true && !!session && session.type==='admin'; }
// Resize/validate an uploaded picture: png/jpeg/webp only (no SVG), size-capped, re-encoded (also strips hidden metadata).
function readImageSafe(file,opts){
  opts=opts||{}; const maxBytes=opts.maxBytes||3*1024*1024, maxDim=opts.maxDim||1000, q=opts.quality||0.82;
  return new Promise(function(resolve,reject){
    if(!file) return reject(new Error('No file selected.'));
    if(!/^image\/(png|jpeg|webp)$/.test(file.type)){ secLog('upload_rejected',{reason:'type',t:String(file.type).slice(0,30)}); return reject(new Error('Please choose a PNG, JPG or WebP image.')); }
    if(file.size>maxBytes){ secLog('upload_rejected',{reason:'size',n:file.size}); return reject(new Error('That image is too large (max '+Math.round(maxBytes/1048576)+' MB).')); }
    const url=URL.createObjectURL(file), img=new Image();
    img.onload=function(){
      try{
        let w=img.naturalWidth, h=img.naturalHeight; if(!w||!h) throw new Error('bad');
        const k=Math.min(1,maxDim/Math.max(w,h)); w=Math.max(1,Math.round(w*k)); h=Math.max(1,Math.round(h*k));
        const cv=document.createElement('canvas'); cv.width=w; cv.height=h;
        const cx=cv.getContext('2d'); cx.drawImage(img,0,0,w,h);
        const out=opts.transparent?cv.toDataURL('image/png'):cv.toDataURL('image/jpeg',q); URL.revokeObjectURL(url);
        if(!/^data:image\/(?:jpeg|png);base64,/.test(out)) throw new Error('bad');
        resolve(out);
      }catch(e){ URL.revokeObjectURL(url); reject(new Error('We could not read that image.')); }
    };
    img.onerror=function(){ URL.revokeObjectURL(url); reject(new Error('We could not read that image.')); };
    img.src=url;
  });
}
// pwPolicyError: one rule for every place a password is chosen (register, change, reset). Returns '' when OK.
// The server (Supabase Auth password settings + edge functions) must enforce the same rule — this is only the friendly first check.
function pwPolicyError(pw){
  pw=String(pw==null?'':pw);
  if(pw.length<10) return 'Password must be at least 10 characters.';
  if(pw.length>72) return 'Password must be 72 characters or fewer.';
  if(!/[A-Za-z]/.test(pw)||!/\d/.test(pw)) return 'Password must include at least one letter and one number.';
  if(new Set(pw).size<5||/^(password|12345678|essentra|qwerty)/i.test(pw)) return 'That password is too easy to guess.';
  return '';
}
// ── CONFIG ──────────────────────────────────────────────────────────────────
const TYPE_LABELS = {edp:'Eau de Parfum',edt:'Eau de Toilette',parfum:'Parfum / Extrait',edc:'Eau de Cologne'};
const MASTER_BRANDS = ["Abdul Samad Al Qurashi","Acqua di Parma","Adidas","Afnan","Ahmed Al Maghribi","Ajmal","Al Haramain","Al Rehab","Al Wataniah","Alexandre.J","Amouage","Antonio Banderas","Arabian Oud","Arabiyat Prestige","Ard Al Zaafaran","Ariana Grande","Armaf","Armani Privé","Aromatix","Asdaaf","Atelier Cologne","Atralia","Azzaro","Bentley","Bharara","Bottega Veneta","Boucheron","Brandy","Burberry","Bvlgari","Byredo","Cacharel","Calvin Klein","Carolina Herrera","Cartier","Chanel","Chloé","Chopard","Clive Christian","Coach","Creed","Davidoff","Diesel","Dior","DKNY","Dolce & Gabbana","Dunhill","Elie Saab","Elizabeth Arden","Emper","Emporio Armani","Escada","Estée Lauder","Fendi","Ferragamo","Ferrari","Fragrance World","Frederic Malle","French Avenue","Giorgio Armani","Givenchy","Gucci","Guerlain","Gulf Orchid","Hermès","Hind Al Oud","Hugo Boss","Ibraheem Al Qurashi","Initio","Issey Miyake","Jaguar","Jean Paul Gaultier","Jimmy Choo","Jo Malone","Kayaan","Kayali","Kenneth Cole","KENZO","Khadlaj","Kilian","Lacoste","Lalique","Lancôme","Lanvin","Lattafa","Le Labo","Louis Vuitton","Maison Alhambra","Maison Asrar","Maison Francis Kurkdjian","Maison Margiela","Mancera","Marc Jacobs","Memo Paris","Mercedes-Benz","Michael Kors","Montale","Montblanc","Moschino","Mugler","Mykonos","Nabeel","Narciso Rodriguez","Nasomatto","Nautica","Nina Ricci","Nishane","Nusuk","Orientica","Oscar de la Renta","Paco Rabanne","Parfums de Marly","Paris Corner","Penhaligon's","Police","Prada","Raayhan","Ralph Lauren","Rasasi","Rayhaan","Riffs","Roberto Cavalli","Rochas","Roja Parfums","Surrati","Swiss Arabian","Thierry Mugler","Tiziana Terenzi","Tom Ford","Tommy Hilfiger","Trussardi","Valentino","Versace","Victor & Rolf","Xerjoff","Yves Saint Laurent","Zimaya","Others"];
const STORE_BRAND_IMAGES = {
  "Emporio Armani":"images/brand-emporioarmani.svg",
  "Mykonos":"images/brand-mykonos.jpg",
  "Nusuk":"images/brand-nusuk.jpg",
  "Rayhaan":"images/brand-raayhan.jpg",
  "Ahmed Al Maghribi": "images/brand-ahmedalmaghribi.jpg",
  "Arabiyat Prestige": "images/brand-arabiyatprestige.jpg",
  "French Avenue": "images/brand-frenchavenue.jpg",
  "Ibraheem Al Qurashi": "images/brand-ibraheemalqurashi.jpg",
  "Lattafa": "images/brand-lattafa.jpg",
  "Raayhan": "images/brand-raayhan.jpg",
  "Rasasi": "images/brand-rasasi.jpg"
};
const CATEGORY_IMAGES = {
  "Men": "images/img1.jpg",
  "Unisex": "images/img2.jpg",
  "Women": "images/img3.jpg"
};
const SHOP_CATEGORIES = ["Men","Unisex","Women"];
const CATEGORY_IMAGE_SWAP = {"Men":"Unisex","Unisex":"Men"};
let testimonialIndex = 0;
const BOTTLE_SVG = `<svg width="70" height="115" viewBox="0 0 80 130" fill="none"><rect x="34" y="4" width="12" height="5" rx="1" fill="#C9A882" opacity=".5"/><rect x="35" y="9" width="10" height="12" rx="1" fill="#C9A882" opacity=".4"/><path d="M28 24 L52 24 L55 114 Q55 118 51 118 L29 118 Q25 118 25 114 Z" fill="url(#bs)" opacity=".65"/><defs><linearGradient id="bs" x1="25" y1="24" x2="55" y2="118" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#3d3650"/><stop offset="100%" stop-color="#1a1720"/></linearGradient></defs></svg>`;

const ATOMIZER_SVG=`<svg width="34" height="54" viewBox="0 0 40 64" fill="none" aria-hidden="true"><rect x="15" y="2" width="10" height="6" rx="1.5" fill="#C9A882" opacity=".7"/><rect x="17" y="8" width="6" height="8" rx="1" fill="#C9A882" opacity=".5"/><rect x="9" y="16" width="22" height="44" rx="5" fill="#2a2536" stroke="#C9A882" stroke-opacity=".6"/><rect x="13" y="26" width="14" height="26" rx="2" fill="#C9A882" opacity=".18"/></svg>`;

// ── STATE ───────────────────────────────────────────────────────────────────
// Fresh start: wipe any old/corrupted product catalogue from previous versions
let storageWarned=false;
const DATA_VERSION = 'v3-fresh';
if(load('essentra_data_version') !== DATA_VERSION){
  localStorage.removeItem('essentra_products');
  save('essentra_data_version', DATA_VERSION);
}
let products = (load('essentra_products') || []).filter(p=>p && p.sizes && p.sizes.length).map(p=>{
  // Migrate legacy single product-level stock into a per-size stock figure
  let legacyStock=null;
  if(p.stock==='no'){ legacyStock=0; }
  else if(p.stock==='yes' || p.stock===undefined || p.stock===null || p.stock===''){ legacyStock=null; }
  else { legacyStock=parseInt(p.stock)||0; }
  p.sizes=(p.sizes||[]).map(s=>({
    ml:s.ml, price:s.price,
    stock:(s.stock!==undefined && s.stock!==null && s.stock!=='') ? (parseInt(s.stock)||0) : (legacyStock!==null?legacyStock:50)
  }));
  delete p.stock;
  return p;
});
function productTotalStock(p){ return (p.sizes||[]).reduce((s,x)=>s+(Number(x.stock)||0),0); }
function productInStock(p){ return productTotalStock(p)>0||Number(p.costSheetBottleStock)>0; }
function sourceBottleUnits(product){
  const count=Number(product?.costSheetBottleStock??product?.sourceBottleStock??0);
  return Number.isInteger(count)&&count>0?count:0;
}
function offlineBottleStock(product){
  const sealed=(product.sizes||[]).find(size=>size.intact);
  const sealedCount=Number(sealed?.stock)||0;
  if(product.costSheetBottleStock!=null&&sourceBottleUnits(product)>0)return {kind:'source',count:sourceBottleUnits(product)};
  if(sealedCount>0)return {kind:'sealed',count:sealedCount};
  if(product.costSheetBottleStock!=null||product.sourceBottleStock!=null)return {kind:'source',count:sourceBottleUnits(product)};
  return {kind:'legacy',count:!sealed&&productInStock(product)?1:0};
}
function sizeStock(p,idx){ return (p.sizes && p.sizes[idx]) ? (Number(p.sizes[idx].stock)||0) : 0; }
function cartKey(){
  const s=load('essentra_session');
  if(s && s.type==='customer' && s.email) return 'essentra_cart_'+s.email;
  if(s && s.type==='admin') return 'essentra_cart_admin';
  return 'essentra_cart';
}
function saveCart(){
  // Product and atomizer thumbnails resolve from the catalogue through itemPhoto().
  save(cartKey(),cart.map(({photo,...line})=>line));
}
let cart     = load(cartKey())     || [];
// call after login / register / logout so each account sees only its own cart
function switchCart(mergeGuest){
  const guest=load('essentra_cart')||[];
  cart=load(cartKey())||[];
  if(mergeGuest && cartKey()!=='essentra_cart' && !(session&&session.type==='admin')){
    guest.forEach(g=>{ const ex=cart.find(i=>i.key===g.key); if(ex) ex.qty+=g.qty; else cart.push(g); });
    if(guest.length){ save('essentra_cart',[]); saveCart(); }
  }
  appliedCoupon=null; appliedPoints=0;
  if(typeof renderCart==='function') renderCart();
}
let orders   = load('essentra_orders')   || [];
let coupons  = load('essentra_coupons')  || [];
let reviews  = load('essentra_reviews')  || [];
let appliedCoupon = null;
let appliedPoints = 0;
let settings = load('essentra_settings') || {siteName:'Essentra',bkash:'',nagad:'',rocket:'',phone:'',email:'',address:'',facebook:'',whatsapp:'',instagram:'',deliveryInside:80,deliveryOutside:140,freeabove:0,pointsMinSpend:500,pointsPerAmount:100,pointsValue:1};
if(settings.pointsMinSpend===undefined) settings.pointsMinSpend=500;
if(settings.pointsPerAmount===undefined) settings.pointsPerAmount=100;
if(settings.pointsValue===undefined) settings.pointsValue=1;

// PRICES. Every size has a regular `price` and, optionally, an admin-typed `salePrice` (the price AFTER discount).
// The "% OFF" is never typed: it is worked out from the two prices and always shown as a whole number (rounded up).
// Older products that still carry a product-wide `discount` % keep working until they are edited and saved.
function legacyDiscountPct(p){ const n=Number(p&&p.discount); return (n>0&&n<=100)?n:0; }
function sizeSale(s,p){                    // what the customer actually pays for one unit of this size
  const price=Number(s&&s.price)||0, sale=Number(s&&s.salePrice);
  if(sale>=1 && sale<price) return Math.round(sale);
  const pct=legacyDiscountPct(p);
  return pct>0 ? Math.round(price*(100-pct)/100) : Math.round(price);
}
function sizePct(s,p){                     // whole-number % off for this size (rounded up), 0 if not discounted
  const price=Number(s&&s.price)||0; if(price<=0) return 0;
  const eff=sizeSale(s,p); if(eff>=Math.round(price)) return 0;
  return Math.min(99,Math.max(1,Math.ceil(((price-eff)/price)*100-1e-9)));
}
function productDiscountPct(p){ return ((p&&p.sizes)||[]).reduce((m,s)=>Math.max(m,sizePct(s,p)),0); }
function priceHTML(s,mlLabel,p){           // s = a size object {ml,price,salePrice}
  const orig=Math.round(Number(s&&s.price)||0), eff=sizeSale(s,p);
  const ml=mlLabel?` <span>/ ${esc(mlLabel)}ml</span>`:'';
  if(Number(s?.stock)>0 && eff<orig) return `৳${eff.toLocaleString()} <span style="text-decoration:line-through;color:var(--muted);font-size:.75rem;font-weight:400">৳${orig.toLocaleString()}</span>${ml}`;
  return `৳ ${orig.toLocaleString()}${ml}`;
}
function productImageBadge(size,p){
  if(!size)return '';
  if(!(Number(size.stock)>0))return 'Sold out';
  const pct=sizePct(size,p);
  return pct?pct+'% OFF':'';
}
function productImageBadgeHTML(p,size){
  const label=productImageBadge(size,p);
  return `<div class="disc-badge${label==='Sold out'?' sold-out-badge':''}"${label?'':' hidden'}>${label}</div>`;
}
// ── PREMIUM ATOMIZERS ────────────────────────────────────────────────────────
// Optional paid extras configured by the admin (settings.atomizers = [{id,ml,price,photo,active}]).
// They are NEVER discounted: no site-wide %, no coupon, no points redemption applies to them.
function getAtomizers(){ return Array.isArray(settings.atomizers)?settings.atomizers:[]; }
function getAtomizerForMl(ml){
  return getAtomizers().find(a=>a && a.active!==false && String(a.ml)===String(ml) && a.price!==''&&a.price!==null&&a.price!==undefined && Number(a.price)>=0) || null;
}
// Cart total WITHOUT atomizer lines — the only part discounts/coupons/points may touch
function cartMerchSubtotal(){ return cart.reduce((s,i)=>i.atomizer?s:s+i.price*i.qty,0); }
// Keep atomizer lines in sync with the admin's live list; returns true if one was removed or re-priced
function refreshAtomizerLines(){
  let changed=false;
  cart=cart.filter(i=>{
    if(!i.atomizer) return true;
    const a=getAtomizers().find(x=>x && String(x.id)===String(i.atomizerId) && x.active!==false && String(x.ml)===String(i.ml));
    if(!a){ changed=true; return false; }
    const price=Math.round(Number(a.price)||0);
    if(i.price!==price){ i.price=price; changed=true; }
    i.photo=a.photo||null;
    return true;
  });
  if(changed) saveCart();
  return changed;
}
// Re-price perfume lines from the live product (covers old carts and admin discount changes); true if any price moved
function refreshCartPrices(){
  let changed=false;
  cart.forEach(i=>{
    if(i.atomizer) return;
    const prod=products.find(pr=>pr.id===i.id);
    const size=prod && prod.sizes ? prod.sizes.find(s=>String(s.ml)===String(i.ml)) : null;
    if(!size) return;
    const np=sizeSale(size,prod);
    if(i.price!==np){ i.price=np; changed=true; }
  });
  if(changed) saveCart();
  return changed;
}
let users    = load('essentra_users')    || [];
let monthlyTarget = load('essentra_monthly_target') || null; // null = auto-calculated
let costSheet = Array.isArray(load('essentra_costsheet')) ? load('essentra_costsheet') : [];   // ADMIN-ONLY purchase costs (never part of products/settings 'main')
let offlineSales=[], salesReadError=false, saleRevision=0;
let offlineSalesReady=Promise.resolve();
let costSheetCloudBad = false, costEditId = null;
let session  = load('essentra_session')  || null; // {type:'customer', email, name}. An 'admin' value stored here is IGNORED until the server confirms it.
if(session && session.type==='admin') session=null;
// Display profile only (name/photo). There is no admin username or password in the browser any more — sign-in is Supabase Auth.
let adminCreds = {name:'Administrator', avatar:null};
try{ localStorage.removeItem('essentra_admin_creds'); localStorage.removeItem('essentra_admin_pass'); localStorage.removeItem('essentra_cart_admin'); }catch(e){}
let selectedSizes = {};
let currentModalProduct = null;
let currentModalSizeIdx = 0;
let modalAtomizerOn = false;
let uploadedPhoto = null;
let cutoutPhoto=null, cutoutVersion=0, cutoutPending=false;
function setCutout(value){
  cutoutVersion++;
  cutoutPending=false;
  cutoutPhoto=value||null;
  const preview=document.getElementById('cutoutPreview');
  if(value) preview.src=value;
  else preview.removeAttribute('src');
  preview.hidden=!value;
  document.getElementById('cutoutClear').hidden=!value;
  document.getElementById('cutoutFile').value='';
}
async function uploadCutout(input){
  const file=input.files[0];
  if(!file) return;
  const version=++cutoutVersion;
  cutoutPending=true;
  try{
    const data=await readImageSafe(file,{maxDim:800,transparent:true,maxBytes:5242880});
    if(version===cutoutVersion) setCutout(data);
  }catch(error){
    if(version===cutoutVersion){setCutout(cutoutPhoto);showToast(error.message,'error')}
  }
}
let selectedPayment = 'bkash';
let editingProductId = null;
let collectionStockFilter = 'all';
let selectedBrands = [];
let selectedCategories = [];
let selectedSeasons = [];
let shopSearchQuery = '';
let shopSortMode = 'default';
let shopPriceMin = 0;
let shopPriceMax = 10000;
let brandShowAll = false;
const SHOP_SEASONS = ["Summer","Spring","Autumn","Winter"];
const BRAND_COLLAPSED_COUNT = 5;
// Promo constants must be declared before INIT (loadSettings uses them)
const PROMO_ICON='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20.59 13.41 11 3.83A2 2 0 0 0 9.59 3.24L4 3a1 1 0 0 0-1 1l.24 5.59a2 2 0 0 0 .59 1.41l9.58 9.59a2 2 0 0 0 2.83 0l4.35-4.35a2 2 0 0 0 0-2.83Z"/><circle cx="7.5" cy="7.5" r="1.5"/></svg>';
const PROMO_INTERVAL=2500; // default (ms)

function load(k){ try{return JSON.parse(localStorage.getItem(k))}catch{return null} }

function save(k,v){
  // Never let a full / blocked browser storage crash the action that called us
  // (this used to abort "Add to Collection" half-way: no toast, no form reset).
  try{ localStorage.setItem(k,JSON.stringify(v)); return true; }
  catch(e){
    console.warn('localStorage save failed for '+k, e);
    if(!storageWarned){
      storageWarned=true;
      setTimeout(()=>{ try{ showToast('This browser could not save its local copy.','error'); }catch(_){} storageWarned=false; },300);
    }
    return false;
  }
}
const rotationDefaults={heroInterval:3500,heroDuration:900,heroFocus:true,heroBlur:6};
const rotationLimits={heroInterval:[1500,30000],heroDuration:[250,1400],heroBlur:[0,12]};
function rotationValue(key){
  const value=settings[key],fallback=rotationDefaults[key];
  if(typeof fallback==='boolean')return typeof value==='boolean'?value:fallback;
  const [min,max]=rotationLimits[key];
  return Number.isFinite(value)?Math.min(max,Math.max(min,value)):fallback;
}
const RECENT_KEY_GUEST='essentra_recent_guest', RECENT_MAX=8;
try{ localStorage.removeItem('essentra_recent'); }catch(e){}  // old shared key (mixed admin + customer history)

// ── SUPABASE SYNC ────────────────────────────────────────────────────────────
// `sb` comes from supabase-config.js. The browser holds only the PUBLIC key; what each visitor may read or
// write is decided by Row Level Security in the database (see sql/01_security_lockdown.sql), not by this file.
//   • visitors  → products, public settings, approved reviews
//   • customers → + their own profile row and their own orders
//   • admin     → everything (and only after the server confirms the signed-in user is in admin_users)
let cloudReadyResolve; const cloudReady=new Promise(r=>{cloudReadyResolve=r;});
let publicCatalogueReady=Promise.resolve();
const cloudOK={}, cloudErr={}, cloudSnap={};
function cloudFail(label, err){
  console.error('Supabase '+label+' failed:', err);
  const msg=(err&&err.message)||String(err||'unknown error');
  // Database error text can reveal table/policy names — only the signed-in admin ever sees it.
  try{ showToast(isAdminSession() ? ('⚠ Cloud save failed ('+label+'): '+msg) : 'Something went wrong saving your changes. Please try again.'); }catch(e){}
}
const tableWrites=new Map();
function syncTable(table,getArr,getId){
  const previous=tableWrites.get(table)||Promise.resolve();
  const next=previous.then(()=>writeTable(table,getArr,getId));
  tableWrites.set(table,next.catch(()=>false));
  return next;
}
async function writeTable(table, getArr, getId){
  if(!sb) return;
  await cloudReady;
  if(!isAdminSession()) return;      // only a verified admin may write catalogue / order / coupon / customer tables
  const arr=getArr();   // read the CURRENT list after cloud load, never a stale copy
  if(!cloudOK[table]){ cloudFail(table, cloudErr[table]||'table not reachable'); return; }
  try{
    const snap=cloudSnap[table]||(cloudSnap[table]={});
    const ids=new Set(), rows=[];
    arr.forEach(item=>{
      const id=String(getId(item)); ids.add(id);
      const js=JSON.stringify(item);
      if(snap[id]!==js) rows.push({id:id,data:item,js:js});
    });
    if(rows.length){
      const payload=rows.map(r=>({id:r.id,data:r.data}));
      if(table==='products')for(const item of payload){
        const {costSheetBottleStock,...editable}=item.data;
        item.data=editable;
      }
      if(table==='products'){
        const needsImages=payload.filter(item=>['photo','cutoutPhoto'].some(field=>String(item.data[field]||'').startsWith('/api/perfume-image?')));
        if(needsImages.length){
          const original=await sb.from('products').select('id,photo:data->>photo,cutoutPhoto:data->>cutoutPhoto').in('id',needsImages.map(item=>item.id));
          if(original.error)throw original.error;
          const originals=new Map(original.data.map(row=>[String(row.id),row]));
          for(const item of needsImages){
            const stored=originals.get(item.id);
            if(!stored)throw Error('Could not recover the original product images.');
            for(const field of ['photo','cutoutPhoto']){
              if(String(item.data[field]||'').startsWith('/api/perfume-image?')){
                item.data={...item.data,[field]:stored[field]};
              }
            }
          }
        }
      }
      const {error}=await sb.from(table).upsert(payload);
      if(error) throw error;
      rows.forEach(r=>{ snap[r.id]=r.js; });
    }
    const gone=Object.keys(snap).filter(id=>!ids.has(id));
    if(gone.length){
      const {error}=await sb.from(table).delete().in('id',gone);
      if(error) throw error;
      gone.forEach(id=>{ delete snap[id]; });
    }
    return true;
  }catch(e){ cloudFail(table,e);return false; }
}
function getSeasons(p){ const s=p&&p.season; if(Array.isArray(s)) return s.filter(Boolean); return s&&s!=='All Seasons'?[s]:[]; }
function getCats(p){ return Array.isArray(p.categories)&&p.categories.length ? p.categories : [p.category||'Unisex']; }
function getSelectedProdCategories(){ return [...document.querySelectorAll('#prodCategoryGroup input:checked')].map(i=>i.value); }
function setProdCategories(arr){ document.querySelectorAll('#prodCategoryGroup input').forEach(i=>{ i.checked=arr.includes(i.value); }); }
function getSelectedProdSeasons(){ return [...document.querySelectorAll('#prodSeasonGroup input:checked')].map(i=>i.value); }
function setProdSeasons(arr){ document.querySelectorAll('#prodSeasonGroup input').forEach(i=>{ i.checked=arr.includes(i.value); }); }
function syncProducts(){
  if(!sb) return save('essentra_products',products);
  return syncTable('products',()=>products,p=>p.id);
}
function syncOrders(){ save('essentra_orders',orders); syncTable('orders',()=>orders,o=>o.id); }
function syncReviews(){ save('essentra_reviews',reviews); syncTable('reviews',()=>reviews,r=>r.id); }
function syncCouponsCloud(){ save('essentra_coupons',coupons); syncTable('coupons',()=>coupons,c=>c.code); }
function syncUsersCloud(){
  save('essentra_users',users);
  if(isAdminSession()) syncTable('users',()=>users,u=>normEmail(u.email));
  else syncOwnUserRow();
}
// A customer may only ever write THEIR OWN row (the database also enforces this and ignores any attempt to change points).
let __ownUserTimer=null;
function syncOwnUserRow(){
  if(!sb || !session || session.type!=='customer') return;
  clearTimeout(__ownUserTimer);
  __ownUserTimer=setTimeout(async function(){
    const me=users.find(u=>normEmail(u.email)===normEmail(session.email)); if(!me) return;
    const row=Object.assign({},me); delete row.password;
    try{ const {error}=await sb.from('users').upsert({id:normEmail(me.email),data:row}); if(error) throw error; }
    catch(e){ cloudFail('profile',e); }
  },300);
}
// Re-read my own profile row (points are changed by the server when an order is placed).
async function refreshOwnUser(){
  if(!sb || !session || session.type!=='customer') return;
  try{
    const {data}=await sb.from('users').select('id,data').eq('id',normEmail(session.email)).maybeSingle();
    if(data && data.data){
      const i=users.findIndex(u=>normEmail(u.email)===normEmail(session.email));
      if(i>-1) users[i]=Object.assign({},users[i],{points:data.data.points,pointsHistory:data.data.pointsHistory}); else users.push(data.data);
      save('essentra_users',users);
    }
  }catch(e){ console.warn('profile refresh failed',e); }
}
async function syncSettingsCloud(publicOnly=false){
  save('essentra_settings',settings);
  if(!sb) return;
  await cloudReady;
  if(!isAdminSession()) return;
  try{
    // The public row never carries business-private values (monthly target, admin profile).
    const pub=Object.assign({},settings); delete pub.monthlyTarget; delete pub.adminProfile;
    const r1=await sb.from('settings').upsert({id:'main',data:pub}); if(r1.error) throw r1.error;
    if(!publicOnly && !costSheetCloudBad){ const r2=await sb.from('settings').upsert({id:'admin',data:{monthlyTarget:settings.monthlyTarget===undefined?null:settings.monthlyTarget,adminProfile:{name:adminCreds.name||'Administrator',avatar:adminCreds.avatar||null},costSheet:costSheet}}); if(r2.error) throw r2.error; }
    return true;
  }catch(e){ cloudFail('settings',e); return false; }
}
function syncAdminCredsCloud(){ return syncSettingsCloud(); }   // admin display name/photo live in the private 'admin' settings row

// Who is signed in, according to the SERVER. The browser's own flags are never trusted for this.
async function resolveRole(){
  adminVerified=false;
  let authSession=null;
  try{ const r=await sb.auth.getSession(); authSession=r&&r.data&&r.data.session; }catch(e){}
  if(!authSession){ if(session){ session=null; saveSession(); } return; }
  let adm=false;
  try{ const r=await sb.rpc('is_admin'); adm=!!(r&&r.data===true); }catch(e){}
  if(adm){
    adminVerified=true;
    adminCreds.email=authSession.user&&authSession.user.email||'';
    session={type:'admin',name:adminCreds.name||'Administrator',authUserId:authSession.user&&authSession.user.id};
  } else if(session && session.type==='admin'){ session=null; saveSession(); }
}
// Drop anything that only an admin/customer should hold (called on logout and for visitors)
function purgePrivateData(keepOwn){
  if(!keepOwn) document.getElementById('invoicePreview')?.close();
  ['orders','coupons','users'].forEach(n=>{ cloudSnap[n]={}; cloudOK[n]=false; });
  if(!keepOwn){ orders=[]; coupons=[]; users=[]; }
  offlineSales=[]; salesReadError=false; purchaseBottleBalances=null;
  document.getElementById('saleEntries').replaceChildren();
  for(const id of ['dashStatsGrid','dashAreaChart','dashTargetGauge','dashBarChart','dashDonutChart','dashManualSales','dashRecentOrders','dashRecentCustomers']){
    document.getElementById(id)?.replaceChildren();
  }
  document.getElementById('sellPaper').replaceChildren();
  document.getElementById('offlineSaleForm').reset();
  delete document.getElementById('offlineSaleForm').saleAttempt;
  costSheet=[]; costEditId=null;
  try{ ['essentra_orders','essentra_coupons','essentra_users','essentra_monthly_target','essentra_costsheet'].forEach(k=>{ if(!keepOwn||k!=='essentra_orders'&&k!=='essentra_users') localStorage.removeItem(k); }); }catch(e){}
}
async function loadCloudData(){
  if(!sb) return;
  // Public catalogue can paint while session verification and reviews are in flight.
  let paintQueued=false;
  function refreshStorefront(){
    if(paintQueued)return;
    paintQueued=true;
    requestAnimationFrame(()=>{
      paintQueued=false;
      if(document.getElementById('collectionPage').style.display==='block')renderCollection();
      renderProducts();
    });
  }
  const publicSettings=Promise.resolve(sb.from('store_preferences').select('data').maybeSingle()).then(result=>
    result.error?sb.from('settings').select('data').eq('id','main').maybeSingle():result
  ).then(config=>{
    cloudOK.settings=!config.error;
    cloudErr.settings=config.error;
    if(!config.error && config.data?.data){
      settings={pointsMinSpend:500,pointsPerAmount:100,pointsValue:1,...config.data.data};
      save('essentra_settings',settings);
      if(currentModalProduct && document.getElementById('productModal').classList.contains('open')){
        renderModalLogo(currentModalProduct.brand);
        updateModalPrice();
      }
      if(document.getElementById('checkoutOverlay').classList.contains('open'))renderCheckoutSummary();
      if(products.length || cloudOK.products)refreshStorefront();
      else paintFirstBanner();
    }
  }).catch(error=>{console.warn('Store settings refresh failed',error)});
  const fetchLiveCatalogue=()=>Promise.resolve(sb.from('store_catalogue').select('id,data'))
    .then(result=>result.error?sb.from('products').select('id,data'):result);
  const bootRequest=window.essentraCatalogueRequest;
  window.essentraCatalogueRequest=null;
  const catalogue=Promise.resolve(bootRequest).then(data=>{
    if(!data)return fetchLiveCatalogue();
    if(!cloudOK.settings&&data.bannerIds.length)settings.bannerPerfumeIds=data.bannerIds;
    return {data:data.rows,error:null};
  }).then(rows=>{
    cloudOK.products=!rows.error;
    cloudErr.products=rows.error;
    if(!rows.error){
      products=(rows.data||[]).map(row=>row.data).sort((a,b)=>Number(b.id)-Number(a.id));
      cacheCatalogue(products);
      if(document.getElementById('searchOverlay').classList.contains('open'))liveSearch(document.getElementById('searchOverlayInput').value);
      try{localStorage.removeItem('essentra_products')}catch{}
    }
    refreshStorefront();
    return rows;
  }).catch(error=>{console.warn('Catalogue refresh failed',error);return null});
  publicCatalogueReady=catalogue;
  try{
    await resolveRole();
    const isAdm=isAdminSession(), isCust=!isAdm && !!session && session.type==='customer';
    const names=['reviews'];
    if(isAdm) names.push('orders','coupons','users');
    const queries=names.map(n=>sb.from(n).select('id,data'));
    let iAdmin=-1, iMe=-1, iMyOrders=-1;
    if(isAdm){ iAdmin=queries.length; queries.push(sb.from('settings').select('data').eq('id','admin').maybeSingle()); }
    if(isCust){
      iMe=queries.length; queries.push(sb.from('users').select('id,data').eq('id',normEmail(session.email)).maybeSingle());
      iMyOrders=queries.length; queries.push(sb.from('orders').select('id,data'));
    }
    if(isAdm){
      // Sales history can take several paginated reads. Let other admin pages open while it loads.
      offlineSalesReady=loadOfflineSales().then(()=>{
        if(!isAdminSession())return;
        const visibleTab=document.querySelector('#admin .tab-content.active')?.id;
        if(visibleTab==='tab-dashboard')renderDashboard();
        else if(visibleTab==='tab-sellSheet')renderSellSheet();
        else if(visibleTab==='tab-sellDetails')renderSellDetails();
        else if(visibleTab==='tab-investmentOverview')renderInvestmentReports();
      }).catch(error=>console.warn('Could not refresh sales totals',error));
    }
    const legacyBannerData=isAdm?sb.from('settings').select('images:data->bannerImages').eq('id','main').maybeSingle():null;
    const liveAdminCatalogue=isAdm&&bootRequest?fetchLiveCatalogue():catalogue;
    const [res,catalogueRows,,legacy]=await Promise.all([Promise.all(queries),liveAdminCatalogue,publicSettings,legacyBannerData,catalogue]);
    if(isAdm&&legacy&&!legacy.error&&legacy.data?.images)settings.bannerImages=legacy.data.images;
    if(isAdm){
      cloudOK.products=!!catalogueRows && !catalogueRows.error;
      if(cloudOK.products){
        cloudSnap.products=Object.fromEntries(catalogueRows.data.map(row=>[String(row.id),JSON.stringify(row.data)]));
        if(bootRequest){
          products=catalogueRows.data.map(row=>row.data).sort((a,b)=>Number(b.id)-Number(a.id));
          refreshStorefront();
        }
      }
    }
    names.forEach((n,i)=>{
      const r=res[i];
      if(r.error){ cloudOK[n]=false; cloudErr[n]=r.error; console.warn('Supabase read failed: '+n, r.error); return; }
      cloudOK[n]=true;
      const rows=r.data||[];
      cloudSnap[n]={}; rows.forEach(x=>{ cloudSnap[n][String(x.id)]=JSON.stringify(x.data); });
      const arr=rows.map(x=>x.data);
      if(n==='reviews') reviews=arr;
      else if(n==='orders') orders=arr;
      else if(n==='coupons') coupons=arr;
      else if(n==='users') users=arr;
    });
    save('essentra_reviews',reviews);
    if(isAdm){
      ['orders','coupons','users'].forEach(n=>{ if(cloudOK[n]===undefined) cloudOK[n]=false; });
      save('essentra_orders',orders); save('essentra_coupons',coupons); save('essentra_users',users);
      const aRes=res[iAdmin];
      costSheetCloudBad=!!(aRes && aRes.error);
      if(aRes && !aRes.error && aRes.data && aRes.data.data){
        const a=aRes.data.data;
        if(Array.isArray(a.costSheet)){ costSheet=a.costSheet; save('essentra_costsheet',costSheet); }
        if(a.monthlyTarget!==undefined){ settings.monthlyTarget=a.monthlyTarget; monthlyTarget=a.monthlyTarget||null; }
        if(a.adminProfile){ if(a.adminProfile.name) adminCreds.name=a.adminProfile.name; adminCreds.avatar=a.adminProfile.avatar||null; }
      }
      cloudOK.settings=cloudOK.settings!==false;
    } else {
      purgePrivateData(isCust);
      if(isCust){
        const me=res[iMe], mo=res[iMyOrders];
        users=(me && !me.error && me.data && me.data.data)?[me.data.data]:users.filter(u=>normEmail(u.email)===normEmail(session.email));
        orders=(mo && !mo.error && mo.data)?mo.data.map(x=>x.data):[];
        for(const order of orders) resumeInvoiceMail(order.id);
        save('essentra_users',users); save('essentra_orders',orders);
      }
    }
  }catch(e){ console.warn('Cloud load failed, staying on local data', e); }
  
  // re-render everything now that fresh cloud data is in
  try{
    renderCart(); loadSettings(); updateOrderBadge(); renderTestimonials(); updateReviewBadge();
    applyBranding(); updateContactInfo(); updatePromoBanner(); updateDeliveryZoneLabels(); updatePointsRuleBox();
    if(typeof renderReviews==='function') renderReviews();
    updatePaymentInstructions(); updateNavAccountUI(); updateWishlistBadge();
    if(isAdminSession()){
      const tab=document.querySelector('#admin .tab-content.active')?.id;
      const render={'tab-bannerPerfumes':()=>renderBannerPerfumes(true),'tab-sellSheet':renderSellSheet,'tab-sellDetails':renderSellDetails,'tab-manageProducts':renderManageGrid,'tab-inventory':renderInventory,'tab-orders':renderOrders,'tab-dashboard':renderDashboard,'tab-coupons':renderCoupons};
      render[tab]?.();
    }
    if(isAdminSession() && document.querySelector('#tab-costSheet.active')) renderCostSheet();
    if(isAdminSession() && document.querySelector('#tab-investmentOverview.active'))renderInvestmentReports();
    if(typeof renderMyOrders==='function' && session && session.type==='customer') renderMyOrders();
  }catch(e){ console.warn('Render after cloud load failed', e); }
}
async function cloudInit(){
  try{ await loadCloudData(); } finally { cloudReadyResolve(); }
  try{
    if(sb) sb.auth.onAuthStateChange(function(evt){
      if(evt==='SIGNED_OUT' && session){ session=null; adminVerified=false; saveSession(); purgePrivateData(); try{ clearAccountTraces(); }catch(e){} try{ updateNavAccountUI(); }catch(e){} }
    });
  }catch(e){}
  // If the page was opened on /admin/... re-apply the route now that the server has confirmed who we are.
  try{ if(isAdminSession() && window.EssentraRouter){ var _pr=window.__pendingAdminRoute||''; if(/^\/admin/.test(location.pathname)) _pr=location.pathname; window.__pendingAdminRoute=''; if(/^\/?admin(\/|$)/.test(_pr)) window.EssentraRouter.restore(_pr.charAt(0)==='/'?_pr:'/'+_pr); } }catch(e){}
}

// ── SCROLL-REVEAL ANIMATION SYSTEM ─────────────────────────────────────────
const revealObserver = ('IntersectionObserver' in window) ? new IntersectionObserver((entries)=>{
  entries.forEach(entry=>{
    if(entry.isIntersecting){
      entry.target.classList.add('in');
      revealObserver.unobserve(entry.target);
    }
  });
},{threshold:0.12,rootMargin:'0px 0px -40px 0px'}) : null;

function observeReveals(root){
  const scope = root || document;
  const els = scope.querySelectorAll('.reveal:not(.in), .reveal-scale:not(.in)');
  if(!revealObserver){
    els.forEach(el=>el.classList.add('in'));
    return;
  }
  els.forEach(el=>revealObserver.observe(el));
}

// ── INIT ────────────────────────────────────────────────────────────────────
populateBrandSelect();
paintFirstBanner();
if(sb)cacheCatalogue();
renderProducts();
renderTestimonials();
renderCart();
loadSettings();
updateOrderBadge();
updateReviewBadge();
updatePaymentInstructions();
updateNavAccountUI();
updateWishlistBadge();
setActiveNavLink('navLinkHome');
observeReveals();
/* start cloud sync after first paint so it never blocks the hero */
cloudInit().finally(()=>window.dispatchEvent(new Event('essentra:ready')));
function scrollToSection(id){ document.getElementById(id).scrollIntoView({behavior:'smooth'}) }
function getAllBrands(){
  const set=new Map();
  MASTER_BRANDS.forEach(b=>{ if(b && b!=='Others') set.set(b.toLowerCase(),b); });
  (Array.isArray(products)?products:[]).forEach(p=>{ const b=(p&&p.brand||'').trim(); if(b && b!=='Others' && !set.has(b.toLowerCase())) set.set(b.toLowerCase(),b); });
  const list=[...set.values()].sort((a,b)=>a.localeCompare(b,'en',{sensitivity:'base'}));
  list.push('Others');
  return list;
}
function populateBrandSelect(){
  const sel=document.getElementById('prodBrand');
  if(!sel) return;
  const cur=sel.value; sel.innerHTML=getAllBrands().map(b=>`<option value="${esc(b)}">${esc(b)}</option>`).join('');
  if(cur && [...sel.options].some(o=>o.value===cur)) sel.value=cur;
}
function matchesFragrance(p,query){
  const text=[p.name,p.brand,...getCats(p),p.gender,p.accords,p.topNotes,p.middleNotes,p.baseNotes,p.notes].join(' ').toLowerCase();
  return query.toLowerCase().trim().split(/\s+/).every(word=>text.includes(word));
}
function renderSearchSuggestions(){
  const panel=document.getElementById('searchSuggestions');
  panel.replaceChildren();
  function group(title,values,limit){
    const counts=new Map();
    for(const value of values){
      const label=String(value||'').trim();
      if(label&&label!=='Others')counts.set(label,(counts.get(label)||0)+1);
    }
    if(!counts.size)return;
    const heading=document.createElement('h3');
    heading.textContent=title;
    panel.append(heading);
    const list=document.createElement('div');
    for(const [label] of [...counts].sort((a,b)=>b[1]-a[1]).slice(0,limit)){
      const button=document.createElement('button');
      button.textContent=label;
      button.onclick=()=>{
        document.getElementById('searchOverlayInput').value=label;
        doNavSearch();
      };
      list.append(button);
    }
    panel.append(list);
  }
  group('Popular brands',products.map(p=>p.brand),8);
  group('Popular notes',products.flatMap(p=>[p.topNotes,p.middleNotes,p.baseNotes,p.notes].join(',').split(/[,;|\n]+/)),6);
}
function openSearchOverlay(){
  const overlay=document.getElementById('searchOverlay');
  overlay.classList.add('open');
  const input=document.getElementById('searchOverlayInput');
  input.value=document.getElementById('collectionPage').style.display==='block'?shopSearchQuery:'';
  liveSearch(input.value);
  input.focus();
  if(input.value)input.select();
}
function closeSearchOverlay(){
  document.getElementById('searchOverlay').classList.remove('open');
  document.getElementById('searchOverlayInput').value='';
  const sr=document.getElementById('searchResults'); if(sr){ sr.classList.remove('show'); sr.innerHTML=''; }
}
function openContactOverlay(){
  document.getElementById('contact').style.display='block';
  document.getElementById('contactOverlay').classList.add('open');
}
function closeContactOverlay(){
  document.getElementById('contactOverlay').classList.remove('open');
}
function liveSearch(val){
  const box=document.getElementById('searchResults'); if(!box) return;
  const q=(val||'').trim().toLowerCase();
  document.getElementById('searchSuggestions').hidden=!!q;
  if(!q){ box.classList.remove('show'); box.innerHTML=''; renderSearchSuggestions(); return; }
  const hits=products.filter(p=>matchesFragrance(p,q));
  box.classList.add('show');
  if(!hits.length){ box.innerHTML='<div class="search-result-empty">No products found.</div>'; return; }
  box.innerHTML=hits.slice(0,6).map(p=>{
    const prices=(p.sizes||[]).map(s=>Number(sizeSale(s,p))).filter(n=>n>0);
    const from=prices.length?'৳ '+Math.min(...prices).toLocaleString():'';
    return `<div class="search-result-item" onclick="openSearchResult(${jsIdL(p.id)})">
      <div class="search-result-img">${p.photo?`<img src="${esc(safeImg(p.photo))}" alt=""/>`:'🧴'}</div>
      <div class="search-result-info"><div class="search-result-brand">${esc(p.brand||'')}</div><div class="search-result-name">${esc(p.name||'')}</div></div>
      <div class="search-result-price">${from}</div></div>`;
  }).join('')+(hits.length>6?`<div class="search-result-all" onclick="doNavSearch()">See all ${hits.length} results</div>`:'');
}
function openSearchResult(id){
  closeSearchOverlay();
  openModal(id);
}
function doNavSearch(){
  const input=document.getElementById('searchOverlayInput');
  const q=input.value.trim();
  input.value='';
  closeSearchOverlay();
  if(document.getElementById('collectionPage').style.display==='block'){
    shopSearchQuery=q;
    renderCollection();
    window.scrollTo(0,0);
  }else{
    browseStore({query:q});
  }
}
function setActiveNavLink(id){
  document.querySelectorAll('.nav-links a').forEach(a=>a.classList.remove('active'));
  const el=document.getElementById(id);
  if(el) el.classList.add('active');
}
function hideAllMainPages(){
  document.getElementById('toast')?.classList.remove('show');
  ['homePage','collectionPage','accountPage','scentFinderPage','notFoundPage','policyPage_privacy','policyPage_terms','policyPage_return','policyPage_shipping','contact'].forEach(id=>{
    const el=document.getElementById(id); if(el) el.style.display='none';
  });
  document.getElementById('admin').style.display='none';
  document.querySelectorAll('.nav-links a.active').forEach(a=>a.classList.remove('active'));
  closeAuthOverlay();
  closeSearchOverlay();
  closeContactOverlay();
}
function animatePageIn(el){
  if(!el) return;
  el.classList.add('page-fade-in');
}
function showCollectionPage(){
  hideAllMainPages();
  const el=document.getElementById('collectionPage');
  el.style.display='block';
  animatePageIn(el);
  renderCollection();
  setActiveNavLink('navLinkCollection');
  window.scrollTo({top:0,left:0,behavior:'instant'});
}
function restartHome(){
  toggleMobileMenu(false);
  showHomePage();
  window.scrollTo({top:0,behavior:'instant'});
}
function showHomePage(){
  hideAllMainPages();
  const home=document.getElementById('homePage');
  const _wasHidden=home.style.display==='none';
  home.style.display='block';
  moveShowcase(0);
  if(_wasHidden) window.scrollTo({top:0,left:0,behavior:'instant'});
  animatePageIn(home);
  document.getElementById('contact').style.display='block';
  setActiveNavLink('navLinkHome');
}
function showAuthPage(){ openAuthOverlay(); }
function openAuthOverlay(){
  document.getElementById("cartSidebar").classList.remove("open");
  document.getElementById("productModal").classList.remove("open");
  document.getElementById('authOverlay').classList.add('open');
  switchAuthTab('login');
  setAuthNotice('loginNotice','');
  pwResetAll();
  clearAuthFields();
  document.body.style.overflow='hidden';
}
let checkoutAuthPending=false;
function openMembershipGate(){
  document.getElementById("cartSidebar").classList.remove("open");
  checkoutAuthPending=true;
  document.getElementById('membershipOverlay').classList.add('open');
  document.body.style.overflow='hidden';
}
function closeMembershipGate(){
  document.getElementById('membershipOverlay').classList.remove('open');
  if(!document.getElementById('authOverlay').classList.contains('open')) document.body.style.overflow='';
}
function openMembershipAuth(tab){
  closeMembershipGate();
  openAuthOverlay();
  switchAuthTab(tab);
}
function setAuthButtonLoading(id, loading, label){
  const btn=document.getElementById(id); if(!btn) return;
  if(loading){ btn.dataset.label=btn.textContent; btn.textContent=label; btn.classList.add('is-loading'); btn.disabled=true; }
  else { btn.textContent=btn.dataset.label||btn.textContent; btn.classList.remove('is-loading'); btn.disabled=false; }
}
async function getMembershipCustomer(){
  if(!sb) return null;
  const {data:{session:authSession}}=await sb.auth.getSession();
  if(!authSession) return null;
  const {data:profile,error}=await sb.from('customer_profiles').select('id,full_name,username,email,phone_normalized,created_at').maybeSingle();
  if(error || !profile) return null;
  return {authSession,profile};
}
async function completeCustomerAuthentication(){
  const member=await getMembershipCustomer();
  if(!member) throw new Error('Your account could not be verified. Please try again.');
  const p=member.profile;
  const found=users.find(u=>normEmail(u.email)===normEmail(p.email));
  if(found){ Object.assign(found,{name:p.full_name,username:p.username,email:p.email,phone:p.phone_normalized}); if(!found.createdAt) found.createdAt=p.created_at||new Date().toISOString(); }
  else users.push({id:p.id,name:p.full_name,username:p.username,email:p.email,phone:p.phone_normalized,avatar:null,addresses:[],wishlist:[],points:0,pointsHistory:[],createdAt:p.created_at||new Date().toISOString()});
  saveUsers(); // persist the customer row to the database (was missing: new accounts never reached the users table)
  session={type:'customer',email:p.email,name:p.full_name,authUserId:p.id};
  saveSession(); switchCart(true); updateNavAccountUI(); updateWishlistBadge();
  closeAuthOverlay();
  if(checkoutAuthPending){ checkoutAuthPending=false; await openCheckout(); }
  else showAccountPage();
}
function clearAuthFields(){
  const _t=document.getElementById('reg-terms'); if(_t) _t.checked=false;
  const _tw=document.getElementById('regTermsWrap'); if(_tw) _tw.classList.remove('auth-terms-err');
  ['login-email','login-password','reg-name','reg-username','reg-email','reg-phone','reg-password','reg-confirm','forgot-identifier','forgot-otp','forgot-newpass','forgot-confirm'].forEach(id=>{
    const el=document.getElementById(id);
    if(el) el.value='';
  });
}
function closeAuthOverlay(){
  const el=document.getElementById('authOverlay');
  if(el) el.classList.remove('open');
  document.body.style.overflow='';
  stopVerifyCooldown();
  pwResetAll();
  clearAuthFields();
}
// ── EMAIL VERIFICATION (sign-up sends a link; the account opens only after it is clicked) ──
let pendingVerifyIdentifier='';
let verifyCooldownTimer=null;
function setAuthNotice(id,msg,type){
  const el=document.getElementById(id); if(!el) return;
  if(!msg){ el.style.display='none'; el.textContent=''; return; }
  el.textContent=msg; el.className='auth-notice '+(type||'info'); el.style.display='block';
}
function stopVerifyCooldown(){
  if(verifyCooldownTimer){ clearInterval(verifyCooldownTimer); verifyCooldownTimer=null; }
  const b=document.getElementById('verifyResendBtn');
  if(b){ b.disabled=false; b.textContent='Resend Verification Email'; }
}
function startVerifyCooldown(seconds){
  stopVerifyCooldown();
  const b=document.getElementById('verifyResendBtn'); if(!b||seconds<=0) return;
  let left=seconds; b.disabled=true; b.textContent='Resend in '+left+'s';
  verifyCooldownTimer=setInterval(function(){
    left--; if(left<=0){ stopVerifyCooldown(); return; }
    b.textContent='Resend in '+left+'s';
  },1000);
}
// identifier = the email or username used to re-send; opts: {email, emailSent, notice}
function showVerifyPanel(identifier,opts){
  opts=opts||{};
  pendingVerifyIdentifier=identifier||'';
  ['authForm_login','authForm_register','authForm_forgot'].forEach(function(id){ const f=document.getElementById(id); if(f) f.style.display='none'; });
  document.getElementById('authTab_login').classList.remove('active');
  document.getElementById('authTab_register').classList.remove('active');
  document.getElementById('authForm_verify').style.display='block';
  const sub=document.getElementById('verifySub');
  sub.innerHTML=opts.email
    ? `We've sent a verification link to <strong>${esc(opts.email)}</strong>. Click it to verify your account, then sign in.`
    : `Click the verification link we emailed you to verify your account, then sign in.`;
  setAuthNotice('verifyNotice',opts.notice||'',opts.noticeType||'info');
  startVerifyCooldown(opts.emailSent===false?0:60);
}
async function resendVerificationEmail(){
  if(!pendingVerifyIdentifier){ setAuthNotice('verifyNotice','Please sign in again to request a new link.','error'); return; }
  if(!sb){ setAuthNotice('verifyNotice','Email service is not configured yet. Please try again later.','error'); return; }
  const btn=document.getElementById('verifyResendBtn'); if(btn) btn.disabled=true;
  try{
    const {error}=await sb.functions.invoke('resend-verification',{body:{identifier:pendingVerifyIdentifier}});
    if(error) throw error;
    setAuthNotice('verifyNotice','A new verification link is on its way. It may take a minute to arrive.','success');
    startVerifyCooldown(60);
  }catch(e){
    console.error('Resend verification failed',e);
    setAuthNotice('verifyNotice','We could not send the email right now. Please try again shortly.','error');
    if(btn) btn.disabled=false;
  }
}
// Runs when the customer lands from the emailed link (?verify_email=TOKEN)
async function handleEmailVerificationLink(token){
  openAuthOverlay();
  setAuthNotice('loginNotice','Verifying your email…','info');
  if(!sb){ setAuthNotice('loginNotice','Verification is unavailable right now. Please try again later.','error'); return; }
  try{
    const {data,error}=await sb.functions.invoke('verify-email',{body:{token}});
    if(error||!data||!data.ok) throw error||new Error('INVALID_OR_EXPIRED_LINK');
    setAuthNotice('loginNotice',data.already?'Your email is already verified. You can sign in.':'✓ Email verified! You can now sign in to your account.','success');
  }catch(e){
    console.error('Email verification failed',e);
    setAuthNotice('loginNotice','This verification link is invalid or has expired. Sign in with your details and we can send you a new one.','error');
  }
}
function switchAuthTab(which){
  document.getElementById('authTab_login').classList.toggle('active',which==='login');
  document.getElementById('authTab_register').classList.toggle('active',which==='register');
  document.getElementById('authForm_login').style.display=which==='login'?'block':'none';
  document.getElementById('authForm_register').style.display=which==='register'?'block':'none';
  const forgotForm=document.getElementById('authForm_forgot');
  if(forgotForm) forgotForm.style.display='none';
  const verifyForm=document.getElementById('authForm_verify');
  if(verifyForm) verifyForm.style.display='none';
  stopVerifyCooldown();
  document.getElementById('loginError').style.display='none';
  document.getElementById('registerError').style.display='none';
  pwResetAll();
}
function showForgotPassword(){
  document.getElementById('authTab_login').classList.remove('active');
  document.getElementById('authTab_register').classList.remove('active');
  document.getElementById('authForm_login').style.display='none';
  document.getElementById('authForm_register').style.display='none';
  const _vf=document.getElementById('authForm_verify'); if(_vf) _vf.style.display='none';
  stopVerifyCooldown();
  document.getElementById('authForm_forgot').style.display='block';
  document.getElementById('forgotStep1').style.display='block';
  document.getElementById('forgotStep2').style.display='none';
  document.getElementById('forgotSub').textContent='Enter the email or username linked to your account.';
  document.getElementById('forgot-identifier').value='';
  document.getElementById('forgotError').style.display='none';
  document.getElementById('forgotResetError').style.display='none';
  forgotTargetType=null; forgotTargetEmail=null;
  pwResetAll();
}
let forgotTargetType=null;
let forgotTargetEmail=null;
// (the old in-browser forgotIdentify()/forgotReset() were removed: they let anyone reset any password, including the admin's, without proof.)
let passwordResetIdentifier='';
async function requestPasswordReset(){
  const identifier=document.getElementById('forgot-identifier').value.trim();
  const err=document.getElementById('forgotError');
  if(!identifier){ err.textContent='Please enter your email or username.'; err.style.display='block'; return; }
  if(!sb){ err.textContent='Password reset is not configured yet.'; err.style.display='block'; return; }
  setAuthButtonLoading('forgotRequestBtn',true,'Sending code…'); err.style.display='none';
  try{
    // The endpoint deliberately returns the same result for unknown accounts.
    await sb.functions.invoke('request-password-reset',{body:{identifier}});
    passwordResetIdentifier=identifier;
    document.getElementById('forgotStep1').style.display='none'; document.getElementById('forgotStep2').style.display='block';
    document.getElementById('forgotSub').textContent='If an account matches those details, a six-digit code has been sent. It expires in 5 minutes.';
    document.getElementById('forgot-otp').value=''; document.getElementById('forgot-newpass').value=''; document.getElementById('forgot-confirm').value='';
  }catch(e){ console.error('Password reset request failed',e); err.textContent='We could not start password reset. Please try again.'; err.style.display='block'; }
  finally{ setAuthButtonLoading('forgotRequestBtn',false); }
}
async function verifyPasswordReset(){
  const code=document.getElementById('forgot-otp').value.trim(); const password=document.getElementById('forgot-newpass').value; const confirm=document.getElementById('forgot-confirm').value; const err=document.getElementById('forgotResetError');
  if(!/^\d{6}$/.test(code)){ err.textContent='Enter the 6-digit code from your email.'; err.style.display='block'; return; }
  { const pe=pwPolicyError(password); if(pe){ err.textContent=pe; err.style.display='block'; return; } }
  if(password!==confirm){ err.textContent='Passwords do not match.'; err.style.display='block'; return; }
  setAuthButtonLoading('forgotVerifyBtn',true,'Resetting…'); err.style.display='none';
  try{
    const {data,error}=await sb.functions.invoke('verify-password-reset',{body:{identifier:passwordResetIdentifier,code,password}});
    if(error || !data?.ok) throw error||new Error(data?.error||'Invalid code');
    switchAuthTab('login'); document.getElementById('login-email').value=passwordResetIdentifier.includes('@')?passwordResetIdentifier:''; showToast('✓ Password reset. Please sign in.');
  }catch(e){ err.textContent='That code is invalid or expired. Request a new one and try again.'; err.style.display='block'; }
  finally{ setAuthButtonLoading('forgotVerifyBtn',false); }
}
function showAccountPage(){
  hideAllMainPages();
  const el=document.getElementById('accountPage');
  el.style.display='block';
  animatePageIn(el);
  renderAccountPage();
  window.scrollTo({top:0,left:0,behavior:'instant'});
}
function showScentFinderPage(){
  hideAllMainPages();
  const el=document.getElementById('scentFinderPage');
  el.style.display='block';
  animatePageIn(el);
  document.getElementById('scentFinderResults').innerHTML='';
  window.scrollTo({top:0,left:0,behavior:'instant'});
}
function showNotFoundPage(){
  hideAllMainPages();
  const el=document.getElementById('notFoundPage');
  if(el){ el.style.display='block'; animatePageIn(el); }
  window.scrollTo({top:0,left:0,behavior:'instant'});
}
function showPolicyPage(which){
  hideAllMainPages();
  const el=document.getElementById('policyPage_'+which);
  if(el){ el.style.display='block'; animatePageIn(el); }
  window.scrollTo({top:0,left:0,behavior:'instant'});
}
/* Register form: open OUR OWN Terms & Conditions page in a new tab (keeps the sign-up form data intact) */
function openTermsInNewTab(e){
  if(e){ e.stopPropagation(); e.preventDefault(); }
  var url=/^https?:$/.test(location.protocol) ? '/policy/terms' : (location.pathname+'#/policy/terms');
  var w=window.open(url,'_blank','noopener');
  if(!w){ showPolicyPage('terms'); }   // popup blocked → show it in this tab instead
  return false;
}
function resetScentFinder(){
  ['sfGender','sfSeason','sfOccasion','sfScent','sfLongevity'].forEach(id=>{ document.getElementById(id).value=''; });
  document.getElementById('sfBudget').value='0';
  document.getElementById('scentFinderResults').innerHTML='';
}
function longevityForType(type){
  if(type==='parfum') return 'Long-lasting (7+ hrs)';
  if(type==='edp') return 'Moderate (4-6 hrs)';
  return 'Light (1-3 hrs)'; // edt, edc
}
function findMyFragrance(){
  const gender=document.getElementById('sfGender').value;
  const scent=document.getElementById('sfScent').value;
  const longevity=document.getElementById('sfLongevity').value;
  const budget=Number(document.getElementById('sfBudget').value)||0;
  const resultsEl=document.getElementById('scentFinderResults');

  if(!gender){ showToast('Please select a gender to continue.'); return; }

  let list=products.filter(p=>productInStock(p));

  list=list.filter(p=>getCats(p).includes(gender) || getCats(p).includes('Unisex') || gender==='Unisex');

  if(scent){
    const matches=list.filter(p=>{
      const hay=((p.topNotes||'')+' '+(p.middleNotes||'')+' '+(p.baseNotes||'')+' '+(p.notes||'')+' '+(p.desc||'')+' '+(p.name||'')).toLowerCase();
      return hay.includes(scent.toLowerCase());
    });
    if(matches.length) list=matches;
  }

  if(longevity){
    const matches=list.filter(p=>longevityForType(p.type)===longevity);
    if(matches.length) list=matches;
  }

  const sfSeason=document.getElementById('sfSeason').value;
  if(sfSeason && sfSeason!=='All Seasons'){
    const matches=list.filter(p=>{ const ss=getSeasons(p); return !ss.length || ss.includes(sfSeason); });
    if(matches.length) list=matches;
  }

  if(budget>0){
    const matches=list.filter(p=>Math.min(...p.sizes.map(s=>s.price))<=budget);
    if(matches.length) list=matches;
  }

  list=list.slice(0,12);

  if(!list.length){
    resultsEl.innerHTML=`<div style="text-align:center;color:var(--muted);font-size:.85rem;padding:2rem 0">No exact matches found — try adjusting your preferences, or <a href="/collection" onclick="showCollectionPage();return false;" style="color:var(--gold);text-decoration:none">browse the full collection</a>.</div>`;
    return;
  }

  resultsEl.innerHTML=`<h3 style="font-family:'Cormorant Garant',serif;font-weight:300;font-size:1.5rem;text-align:center;margin-bottom:1.5rem">Recommended For <em style="font-style:italic;color:var(--gold)">You</em></h3>
    <div class="product-grid">${list.map((p,idx)=>buildProductCard(p,idx)).join('')}</div>`;
  list.forEach(p=>{ if(selectedSizes[p.id]===undefined) selectedSizes[p.id]=0; });
  observeReveals(resultsEl);
  document.getElementById('scentFinderResults').scrollIntoView({behavior:'smooth',block:'nearest'});
}
let __toastTimer=null;
function showToast(msg,type){
  const t=document.getElementById('toast'); if(!t) return;
  if(!type) type=/^\s*⚠|fail|error|could not|can't|cannot|not found|invalid|out of stock|no more stock/i.test(String(msg))?'error':(/^\s*✓/.test(String(msg))?'success':'info');
  t.textContent=msg;
  t.setAttribute('role','status'); t.setAttribute('aria-live','polite');
  t.classList.remove('success','error','info','show');
  void t.offsetWidth;
  t.classList.add(type,'show');
  clearTimeout(__toastTimer);
  __toastTimer=setTimeout(()=>t.classList.remove('show'), type==='error'?4600:3000);
}
function calcDelivery(subtotal,zone){
  const d=zone==='outside'?(Number(settings.deliveryOutside)||140):(Number(settings.deliveryInside)||80);
  const fa=Number(settings.freeabove)||0;
  if(fa>0 && subtotal>=fa) return 0;
  return d;
}
function updateDeliveryZoneLabels(){
  const inOpt=document.getElementById('co-zoneInsideOpt');
  const outOpt=document.getElementById('co-zoneOutsideOpt');
  const inside=Number(settings.deliveryInside)||80;
  const outside=Number(settings.deliveryOutside)||140;
  if(inOpt) inOpt.textContent=`Inside Dhaka — ৳${inside.toLocaleString()}`;
  if(outOpt) outOpt.textContent=`Outside Dhaka — ৳${outside.toLocaleString()}`;
  const hint=document.getElementById('co-zoneHint');
  if(hint) hint.textContent=`Delivery charge: Inside Dhaka ৳${inside.toLocaleString()} · Outside Dhaka ৳${outside.toLocaleString()}`;
}

// ── CHECKOUT LOCATION (City → Zone → Area) ──────────────────────────────────
// Data lives in locations.js (all 64 districts → zones → areas). Edit that file to add/fix places.
// Dhaka-city zones are 'inside' (cheaper delivery); everything else is 'outside'.
const BD_LOCATIONS=window.ESSENTRA_LOCATIONS||{};
const DHAKA_OUTSIDE_ZONES=window.ESSENTRA_OUTSIDE_DHAKA_ZONES||[];
if(!Object.keys(BD_LOCATIONS).length){ BD_LOCATIONS['Dhaka']={'Dhaka City':[]}; }   // safety net if locations.js failed to load
const coSort=(a,b)=>String(a).localeCompare(String(b),'en',{numeric:true,sensitivity:'base'});
function coLocCities(){
  return Object.keys(BD_LOCATIONS).sort((a,b)=>a==='Dhaka'?-1:b==='Dhaka'?1:coSort(a,b));   // Dhaka first, rest A–Z
}
function coLocZones(city){
  if(!city) return [];
  if(BD_LOCATIONS[city]) return Object.keys(BD_LOCATIONS[city]).sort(coSort);
  return ['District Sadar','Other Upazila'];
}
function coLocAreas(city,zone){ return ((BD_LOCATIONS[city]&&BD_LOCATIONS[city][zone])||[]).slice().sort(coSort); }
function coFillSelect(el,items,placeholder,keep){
  const prev=keep?el.value:'';
  el.innerHTML='';
  const o0=document.createElement('option'); o0.value=''; o0.textContent=placeholder; el.appendChild(o0);
  items.forEach(t=>{ const o=document.createElement('option'); o.value=t; o.textContent=t; el.appendChild(o); });
  if(prev && items.indexOf(prev)>-1) el.value=prev;
}
let deliveryAreasRequest;
function loadDeliveryAreas(){
  deliveryAreasRequest ||= fetch('/delivery-areas.json')
    .then(response=>{ if(!response.ok)throw Error('Delivery areas unavailable');return response.json(); })
    .then(districts=>{
      for(const [district,zones] of Object.entries(districts)){
        if(district==='Dhaka'){
          for(const zone of Object.keys(zones)){
            if(!Object.hasOwn(BD_LOCATIONS.Dhaka,zone))DHAKA_OUTSIDE_ZONES.push(zone);
          }
        }
        Object.assign(BD_LOCATIONS[district] ||= {},zones);
      }
      const city=document.getElementById('co-city').value;
      const zone=document.getElementById('co-zoneSel');
      if(city){
        coFillSelect(zone,coLocZones(city),'Select upazila / thana',true);
        if(zone.value)fillDeliveryAreas(city,zone.value,true);
      }
    }).catch(()=>{ deliveryAreasRequest=null; });
}
function fillDeliveryAreas(city,zone,keep=false){
  const field=document.getElementById('co-area');
  coFillSelect(field,zone?[...coLocAreas(city,zone),'Other / enter area']:[],'Select union / area',keep);
  field.disabled=!zone;
  showCustomDeliveryArea();
}
function showCustomDeliveryArea(){
  document.getElementById('co-custom-area-wrap').hidden=document.getElementById('co-area').value!=='Other / enter area';
}
function coInitLocation(){
  loadDeliveryAreas();
  const citySel=document.getElementById('co-city'); if(!citySel) return;
  if(citySel.options.length<=1){
    coFillSelect(citySel,coLocCities(),'Select district / city',false);
  }
  updateDeliveryZoneLabels();
  coSyncZoneType();
}
function onCityChange(){
  const city=document.getElementById('co-city').value;
  const zoneSel=document.getElementById('co-zoneSel');
  coFillSelect(zoneSel,coLocZones(city),'Select upazila / thana',false);
  zoneSel.disabled=!city;
  fillDeliveryAreas(city,'');
  coSyncZoneType();
}
function onZoneChange(){
  const city=document.getElementById('co-city').value;
  const zone=document.getElementById('co-zoneSel').value;
  fillDeliveryAreas(city,zone);
  coSyncZoneType();
}
// sets the hidden #co-zone ('inside' | 'outside' | '') that delivery pricing already reads
function coSyncZoneType(){
  const city=document.getElementById('co-city').value;
  const zone=document.getElementById('co-zoneSel').value;
  const hid=document.getElementById('co-zone');
  if(!city||!zone) hid.value='';
  else hid.value=(city==='Dhaka' && DHAKA_OUTSIDE_ZONES.indexOf(zone)===-1)?'inside':'outside';
  renderCheckoutSummary();
}
// qty / remove straight from the checkout list
function coUpdateQty(key,delta){
  updateQty(key,delta);
  if(!cart.length){ closeCheckout(); return; }
  renderCheckoutSummary();
}
function coRemove(key){
  cart=cart.filter(i=>i.key!==key && i.key!==key+'_atz'); saveCart(); renderCart();
  if(!cart.length){ closeCheckout(); showToast('Your cart is empty.','info'); return; }
  renderCheckoutSummary();
}

// ── PRODUCTS ─────────────────────────────────────────────────────────────────
// One row of the "sizes & prices" table: ML | regular price | price after discount (optional) | stock | live % | remove
function sizeRowHTML(s){
  s=s||{}; const v=x=>(x!==undefined&&x!==null&&x!=='')?esc(x):'';
  const field=(name,label,value,mode)=>`<label class="size-field"><span>${label}</span><input autocomplete="off" class="form-input" name="${name}" inputmode="${mode}" ${name==='size-stock'?'type="number" min="0" step="1"':''} value="${v(value)}"/></label>`;
  return field('size-ml','Size (ml)',s.ml,'decimal')+field('size-price','Regular price ৳',s.price,'decimal')
    +field('size-sale','After discount ৳',s.sale,'decimal')+field('size-stock','Stock (units)',s.stock,'numeric')
    +`<span class="size-pct" aria-live="polite" style="display:none"></span>`
    +`<button type="button" class="remove-size-btn" aria-label="Remove this size" onclick="removeSizeRow(this)"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg></button>`
    +`<div class="size-move"><button type="button" aria-label="Move size up" onclick="moveSizeRow(this,-1)"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m6 15 6-6 6 6"/></svg></button><button type="button" aria-label="Move size down" onclick="moveSizeRow(this,1)"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg></button></div>`;
}
function moveSizeRow(btn,dir){
  const row=btn.closest('.size-row'); if(!row) return;
  const sib=dir<0?row.previousElementSibling:row.nextElementSibling; if(!sib) return;
  if(dir<0) row.parentNode.insertBefore(row,sib); else row.parentNode.insertBefore(sib,row);
}
function sortSizeRows(){
  const wrap=document.getElementById('sizePricingRows'); if(!wrap) return;
  const rows=[...wrap.querySelectorAll('.size-row')];
  const ml=r=>{ const e=r.querySelector('[name="size-ml"]'); const n=parseFloat(e&&e.value); return isNaN(n)?1e9:n; };
  rows.sort((a,b)=>ml(a)-ml(b)).forEach(r=>wrap.appendChild(r));
}
// ── Intact (sealed) bottle: stored as one extra size flagged intact:true, so cart/stock/orders keep working unchanged ──
function toggleIntact(){
  const on=document.getElementById('prodIntactOn'), f=document.getElementById('intactFields');
  if(f) f.style.display=(on&&on.checked)?'grid':'none';
}
function setIntactForm(s){
  const on=document.getElementById('prodIntactOn'); if(!on) return;
  on.checked=!!s;
  const v=x=>(x===undefined||x===null)?'':x;
  document.getElementById('prodIntactMl').value=s?v(s.ml):'';
  document.getElementById('prodIntactPrice').value=s?v(s.price):'';
  document.getElementById('prodIntactSale').value=(s&&s.salePrice)?s.salePrice:'';
  document.getElementById('prodIntactStock').value=s?v(s.stock):'';
  toggleIntact();
}
// returns null (no intact bottle), {error}, or the size object
function readIntactForm(otherSizes){
  const on=document.getElementById('prodIntactOn'); if(!on||!on.checked) return null;
  const g=id=>document.getElementById(id).value.trim();
  const ml=g('prodIntactMl'), price=parseFloat(g('prodIntactPrice')), sl=g('prodIntactSale'), st=g('prodIntactStock');
  const stock=parseInt(st,10), sale=sl===''?null:parseFloat(sl);
  if(!ml || isNaN(price) || price<0 || (st!=='' && (isNaN(stock)||stock<0))) return {error:'Intact bottle: ML, a valid price and stock are needed (or switch it off).'};
  if(sale!==null && (isNaN(sale) || sale<1 || Math.round(sale)>=Math.round(price))) return {error:'Intact bottle: the after-discount price must be lower than the regular price.'};
  if(otherSizes.some(s=>String(s.ml)===String(ml))) return {error:'Intact bottle ML matches another size. Use a different ML.'};
  const s={ml,price,stock:isNaN(stock)?0:stock,intact:true};
  if(sale!==null) s.salePrice=Math.round(sale);
  return s;
}
function sizeLabel(s){ return esc(s.ml)+' ml · '+(s.intact?'Intact':'Decant'); }
// live "% OFF" label — worked out from the two prices, whole number, rounded up
function updateSizePctRow(row){
  const out=row.querySelector('.size-pct'); if(!out) return;
  const g=n=>{ const e=row.querySelector('[name="'+n+'"]'); return e?e.value.trim():''; };
  const price=parseFloat(g('size-price')), sale=parseFloat(g('size-sale'));
  const show=(txt,color)=>{ out.textContent=txt; out.style.cssText=txt?('display:block;font-size:.66rem;font-weight:600;letter-spacing:.03em;color:'+color):'display:none'; };
  if(g('size-sale')===''){ show('',''); return; }
  if(!(sale>=1) || !(price>0) || Math.round(sale)>=Math.round(price)){ show('Must be lower than regular price','#933c30'); return; }
  show(Math.min(99,Math.max(1,Math.ceil(((price-Math.round(sale))/price)*100-1e-9)))+'% OFF','#27553c');
}
function updateAllSizePct(){ document.querySelectorAll('#sizePricingRows .size-row').forEach(updateSizePctRow); }
function addSizeRow(){
  const r=document.createElement('div');r.className='size-row';
  r.innerHTML=sizeRowHTML({});
  document.getElementById('sizePricingRows').appendChild(r);
}
function removeSizeRow(btn){ const rows=document.getElementById('sizePricingRows').querySelectorAll('.size-row');if(rows.length>1)btn.closest('.size-row').remove(); }

function compressImage(file,maxDim,cb){
  const reader=new FileReader();
  reader.onerror=()=>cb(null);
  reader.onload=ev=>{
    const src=ev.target.result;
    if(!/^image\//.test(file.type)||/svg/.test(file.type)){ cb(src); return; }
    const img=new Image();
    img.onerror=()=>cb(null);
    img.onload=()=>{
      try{
        let w=img.naturalWidth||img.width, h=img.naturalHeight||img.height;
        const k=Math.min(1,maxDim/Math.max(w,h));
        w=Math.max(1,Math.round(w*k)); h=Math.max(1,Math.round(h*k));
        const c=document.createElement('canvas'); c.width=w; c.height=h;
        const ctx=c.getContext('2d'); ctx.drawImage(img,0,0,w,h);
        const keepAlpha=/png|webp|gif/.test(file.type);
        let out=keepAlpha?c.toDataURL('image/webp',0.86):c.toDataURL('image/jpeg',0.86);
        if(keepAlpha && !/^data:image\/webp/.test(out)){            // browser can't encode webp (older Safari)
          const c2=document.createElement('canvas'); const k2=Math.min(1,700/Math.max(w,h));
          c2.width=Math.round(w*k2); c2.height=Math.round(h*k2); c2.getContext('2d').drawImage(c,0,0,c2.width,c2.height);
          out=c2.toDataURL('image/png');
        }
        cb(out.length<src.length||k<1?out:src);
      }catch(err){ cb(src); }
    };
    img.src=src;
  };
  reader.readAsDataURL(file);
}
function handlePhoto(e){
  const f=e.target.files[0]; if(!f) return;
  readImageSafe(f,{maxBytes:5*1024*1024,maxDim:900}).then(function(data){
    uploadedPhoto=data;
    document.getElementById('photoPreview').src=uploadedPhoto;
    document.getElementById('photoZone').style.display='none';
    document.getElementById('photoPreviewWrap').style.display='block';
  }).catch(function(err){ showToast(err.message||'Could not read that image.','error'); e.target.value=''; });
}
function removePhoto(){
  uploadedPhoto=null;
  document.getElementById('photoPreview').src='';
  document.getElementById('photoInput').value='';
  document.getElementById('photoZone').style.display='flex';
  document.getElementById('photoPreviewWrap').style.display='none';
}

function parseLegacyNotes(str){
  const map={top:'',heart:'',base:''};
  if(!str) return map;
  const parts=str.split(/(top|heart|middle|base)\s*:\s*/i);
  for(let i=1;i<parts.length-1;i+=2){
    const key=parts[i].toLowerCase();
    const val=(parts[i+1]||'').replace(/[,;]\s*$/,'').trim();
    if(val) map[key==='middle'?'heart':key]=val;
  }
  return map;
}

const PF_ORDER=['basic','notes','pricing'];
function pfShowSection(name){
  document.querySelectorAll('#tab-addProduct .pf-section').forEach(e=>e.classList.toggle('active',e.dataset.pf===name));
  document.querySelectorAll('#pfTabs .pf-tab').forEach(e=>e.classList.toggle('active',e.dataset.pf===name));
  const i=PF_ORDER.indexOf(name);
  const pv=document.getElementById('pfPrevBtn'), nx=document.getElementById('pfNextBtn');
  if(pv) pv.style.visibility=i>0?'visible':'hidden';
  if(nx) nx.style.visibility=i<PF_ORDER.length-1?'visible':'hidden';
}
function pfStep(d){
  const cur=(document.querySelector('#pfTabs .pf-tab.active')||{dataset:{pf:'basic'}}).dataset.pf;
  const n=PF_ORDER[Math.min(Math.max(PF_ORDER.indexOf(cur)+d,0),PF_ORDER.length-1)];
  pfShowSection(n);
}
function flashProduct(id){
  // Highlight the card that was just added/updated so the change is obvious
  setTimeout(()=>{
    const el=document.querySelector('#manageGrid .pm-card[data-pid="'+id+'"]');
    if(!el) return;
    el.classList.remove('pm-flash'); void el.offsetWidth; el.classList.add('pm-flash');
    el.scrollIntoView({behavior:'smooth',block:'center'});
    setTimeout(()=>el.classList.remove('pm-flash'),2600);
  },80);
}
let __submitting=false;
function submitProduct(){
  if(__submitting) return;
  if(cutoutPending){showToast('Please wait for the showcase photo to finish loading.');return}
  const name=document.getElementById('prodName').value.trim();
  if(!name){ pfShowSection('basic'); showToast('Enter a fragrance name.','error'); return; }
  const rows=document.getElementById('sizePricingRows').querySelectorAll('.size-row');
  const sizes=[]; let badRow=false, badSale=false;
  rows.forEach(r=>{
    const g=n=>{ const e=r.querySelector('[name="'+n+'"]'); return e?e.value.trim():''; };
    const ml=g('size-ml'), pr=g('size-price'), sl=g('size-sale'), st=g('size-stock');
    if(!ml && !pr && !sl && !st) return;
    const price=parseFloat(pr), stock=parseInt(st,10), sale=sl===''?null:parseFloat(sl);
    if(!ml || !(price>=0) || isNaN(price) || (st!=='' && (isNaN(stock)||stock<0))){ badRow=true; return; }
    if(sale!==null && (isNaN(sale) || sale<1 || Math.round(sale)>=Math.round(price))){ badSale=true; return; }
    const size={ml,price,stock:isNaN(stock)?0:stock};
    if(sale!==null) size.salePrice=Math.round(sale);      // the exact amount the customer pays; the % is derived from it
    sizes.push(size);
  });
  if(badSale){ pfShowSection('pricing'); showToast('The after-discount price must be a number lower than the regular price.','error'); return; }
  if(badRow || !sizes.length){ pfShowSection('pricing'); showToast(badRow?'Check the size rows: ML, a valid price and stock are needed.':'Add at least one size, price & stock.','error'); return; }
  const intactSize=readIntactForm(sizes);
  if(intactSize && intactSize.error){ pfShowSection('pricing'); showToast(intactSize.error,'error'); return; }
  if(intactSize) sizes.push(intactSize);
  const bottleInput=document.getElementById('prodSourceBottleStock');
  if(!bottleInput.checkValidity()){pfShowSection('pricing');bottleInput.reportValidity();return}
  const sourceBottleStock=bottleInput.readOnly?(products.find(p=>p.id===editingProductId)?.sourceBottleStock??null)
    :bottleInput.value===''?null:Number(bottleInput.value);
  const discount=0;   // the old product-wide % is retired: discounts now live in each size's after-discount price
  const brand=document.getElementById('prodBrand').value.trim()||'Others';
  const categories=getSelectedProdCategories();
  if(!categories.length){ pfShowSection('basic'); showToast('Please select at least one category.','error'); return; }
  const category=categories[0];
  const season=getSelectedProdSeasons();
  const type=document.getElementById('prodType').value;
  const desc=document.getElementById('prodDesc').value.trim()||'A remarkable fragrance.';
  const topNotes=document.getElementById('prodTopNotes').value.trim();
  const middleNotes=document.getElementById('prodMiddleNotes').value.trim();
  const baseNotes=document.getElementById('prodBaseNotes').value.trim();
  const bestseller=document.getElementById('prodBestseller').checked;
  const batch=document.getElementById('prodBatch').value.trim();

  __submitting=true;
  const btn=document.getElementById('productSubmitBtn');
  const oldLabel=btn?btn.textContent:'';
  if(btn){ btn.disabled=true; btn.textContent='Saving…'; }
  let savedId=null, msg='';
  try{
    if(editingProductId!==null){
      const idx=products.findIndex(p=>p.id===editingProductId);
      if(idx===-1){ showToast('Could not find product to update.','error'); editingProductId=null; resetForm(); return; }
      const existing=products[idx];
      products[idx]={
        ...existing,
        brand,category,categories,season,name,type,desc,topNotes,middleNotes,baseNotes,bestseller,batch,sizes,discount,sourceBottleStock,
        cutoutPhoto, photo: uploadedPhoto||null,   // form is pre-filled with the current photo, so removing it really removes it
      };
      delete products[idx].notes;
      savedId=products[idx].id; msg='✓ “'+name+'” updated.';
    } else {
      const p={
        id:Date.now(),
        brand,category,categories,season,name,type,desc,topNotes,middleNotes,baseNotes,bestseller,batch,discount,sourceBottleStock,
        sizes, cutoutPhoto, photo:uploadedPhoto||null,
      };
      products.unshift(p);
      savedId=p.id; msg='✓ “'+name+'” added to collection.';
    }
    syncProducts();
    editingProductId=null;
    resetForm();
    try{ renderProducts(); renderCollection(); renderManageGrid(); renderInventory(); }
    catch(re){ console.error('Render after save failed', re); }
    switchTab('manageProducts');
    showToast(msg,'success');
    flashProduct(savedId);
  }catch(err){
    console.error('Saving product failed', err);
    showToast('⚠ Could not save the product: '+((err&&err.message)||'unknown error'),'error');
  }finally{
    __submitting=false;
    if(btn){ btn.disabled=false; if(btn.textContent==='Saving…') btn.textContent=oldLabel; }
  }
}

function editProduct(id){
  const p=products.find(pr=>pr.id===id); if(!p) return;
  editingProductId=id;
  populateBrandSelect();
  switchTab('addProduct');
  pfShowSection('basic');
  document.getElementById('prodBrand').value=p.brand||'Others';
  setProdCategories(getCats(p));
  setProdSeasons(getSeasons(p));
  document.getElementById('prodName').value=p.name||'';
  document.getElementById('prodType').value=p.type||'edp';
  document.getElementById('prodDesc').value=p.desc||'';
  if(p.topNotes!==undefined||p.middleNotes!==undefined||p.baseNotes!==undefined){
    document.getElementById('prodTopNotes').value=p.topNotes||'';
    document.getElementById('prodMiddleNotes').value=p.middleNotes||'';
    document.getElementById('prodBaseNotes').value=p.baseNotes||'';
  } else if(p.notes){
    const legacy=parseLegacyNotes(p.notes);
    document.getElementById('prodTopNotes').value=legacy.top||'';
    document.getElementById('prodMiddleNotes').value=legacy.heart||'';
    document.getElementById('prodBaseNotes').value=legacy.base||'';
  } else {
    document.getElementById('prodTopNotes').value='';
    document.getElementById('prodMiddleNotes').value='';
    document.getElementById('prodBaseNotes').value='';
  }
  document.getElementById('prodBestseller').checked=!!p.bestseller;
  document.getElementById('prodBatch').value=p.batch||'';

  const rowsWrap=document.getElementById('sizePricingRows');
  rowsWrap.innerHTML='';
  const decantSizes=(p.sizes||[]).filter(s=>!s.intact);
  const intactSz=(p.sizes||[]).find(s=>s.intact)||null;
  setIntactForm(intactSz);
  document.getElementById('prodSourceBottleStock').value=p.costSheetBottleStock??p.sourceBottleStock??'';
  document.getElementById('prodSourceBottleStock').readOnly=p.costSheetBottleStock!=null;
  (decantSizes.length?decantSizes:[{ml:'',price:'',stock:''}]).forEach(s=>{
    const r=document.createElement('div');r.className='size-row';
    r.innerHTML=sizeRowHTML({ml:s.ml,price:s.price,sale:(sizePct(s,p)>0?sizeSale(s,p):''),stock:s.stock});
    rowsWrap.appendChild(r);
  });
  updateAllSizePct();

  setCutout(p.cutoutPhoto);
  uploadedPhoto=p.photo||null;
  const preview=document.getElementById('photoPreview');
  if(p.photo){
    preview.src=p.photo;
    document.getElementById('photoZone').style.display='none';
    document.getElementById('photoPreviewWrap').style.display='block';
  } else {
    document.getElementById('photoZone').style.display='flex';
    document.getElementById('photoPreviewWrap').style.display='none';
  }

  const submitBtn=document.getElementById('productSubmitBtn');
  if(submitBtn) submitBtn.textContent='Update Product';
  const cancelBtn=document.getElementById('cancelEditBtn');
  if(cancelBtn) cancelBtn.style.display='inline-block';
  updateProductFormMode(p.name);

  document.getElementById('admin').scrollIntoView({behavior:'smooth'});
}

// Keeps the "Add Product" ↔ "Edit Product" heading, icon, and badge in sync
// with whether editingProductId is currently set.
function updateProductFormMode(productName){
  const title=document.getElementById('addProductPageTitle');
  const sub=document.getElementById('addProductPageSub');
  const badge=document.getElementById('addProductPageBadge');
  const icon=document.getElementById('addProductPageIcon');
  const isEditing = editingProductId!==null && editingProductId!==undefined;
  if(title) title.innerHTML = isEditing ? 'Edit <em>Fragrance</em>' : 'Add New <em>Fragrance</em>';
  if(sub) sub.textContent = isEditing
    ? `Updating "${productName||'this product'}". Changes save when you click Update Product.`
    : 'Fill in the details below to list a new product in the catalogue.';
  if(badge){ badge.style.display = isEditing ? 'inline-flex' : 'none'; badge.textContent='Editing'; badge.classList.toggle('is-edit', isEditing); }
  if(icon) icon.innerHTML = isEditing
    ? '<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>'
    : '<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg>';
}

function cancelEdit(){
  editingProductId=null;
  resetForm();
  showToast('Edit cancelled.');
}

function resetForm(){
  document.getElementById('prodSourceBottleStock').value='';
  document.getElementById('prodSourceBottleStock').readOnly=false;
  setCutout(null);
  pfShowSection('basic');
  ['prodName','prodDesc','prodTopNotes','prodMiddleNotes','prodBaseNotes','prodBatch'].forEach(id=>document.getElementById(id).value='');
  document.getElementById('prodBrand').selectedIndex=0;
  setProdCategories(['Unisex']);
  setProdSeasons([]);
  document.getElementById('prodType').value='edp';
  document.getElementById('prodBestseller').checked=false;
  const rows=document.getElementById('sizePricingRows');
  rows.innerHTML='<div class="size-row">'+sizeRowHTML({})+'</div>';
  setIntactForm(null);
  uploadedPhoto=null;
  document.getElementById('photoZone').style.display='flex';
  document.getElementById('photoPreviewWrap').style.display='none';
  document.getElementById('photoInput').value='';
  editingProductId=null;
  const submitBtn=document.getElementById('productSubmitBtn');
  if(submitBtn) submitBtn.textContent='Add to Collection';
  const cancelBtn=document.getElementById('cancelEditBtn');
  if(cancelBtn) cancelBtn.style.display='none';
  updateProductFormMode();
}

function buildProductCard(p,idx){
  idx=idx||0;
  const sizes=(p.sizes&&p.sizes.length)?p.sizes:[{ml:0,price:0,stock:0}];
  let savedIdx = (selectedSizes[p.id]!==undefined && sizes[selectedSizes[p.id]]) ? selectedSizes[p.id] : 0;
  // If the saved size is out of stock, default to the first size that has stock (if any)
  if(!(Number(sizes[savedIdx].stock)>0)){
    const inStockIdx=sizes.findIndex(s=>Number(s.stock)>0);
    if(inStockIdx>=0) savedIdx=inStockIdx;
  }
  const first=sizes[savedIdx];
  const firstHasStock=Number(first.stock)>0;
  const inStock=sizes.some(size=>Number(size.stock)>0);
  const sizeOptions=sizes.map((s,idx)=>`<option value="${idx}"${idx===savedIdx?' selected':''}${!(Number(s.stock)>0)?' disabled':''}>${s.intact?esc(s.ml)+' ml · Intact':esc(s.ml)+' ml · Decant'}${inStock && !(Number(s.stock)>0)?' · Sold out':''}</option>`).join('');
  const img=p.photo?`<img class="card-img" src="${esc(safeImg(p.photo))}" alt="${esc(p.name||'Fragrance')}" width="300" height="400" loading="lazy" decoding="async"/>`:`<div class="product-img-placeholder">${BOTTLE_SVG}</div>`;
  const tooltipText=(p.name||'Fragrance').replace(/"/g,'&quot;');
  return `<div class="product-card reveal" data-product="${esc(p.id)}" style="transition-delay:${Math.min(idx*70,420)}ms">
      <div class="card-image-wrap" onclick="openModal(${jsIdL(p.id)})">
        ${img}
        ${productImageBadgeHTML(p,first)}
        ${wishHeartHTML(p.id)}
        <div class="card-overlay"><button class="card-overlay-btn" onclick="event.stopPropagation();openModal(${jsIdL(p.id)})">Quick View</button></div>
      </div>
      <div class="card-body">
        <div class="card-brand">${esc(p.brand)||'Others'}</div>
        <div class="card-name" onclick="openModal(${jsIdL(p.id)})">${esc(p.name)||'Untitled Fragrance'}</div>
        <div class="card-type">${esc(TYPE_LABELS[p.type])||esc(p.type)||''}</div>
        <div class="size-select-wrap">
          <select class="size-select" aria-label="Choose size for ${esc(tooltipText)}" name="size" onclick="event.stopPropagation()" onchange="event.stopPropagation();selectCardSizeDropdown(${jsIdL(p.id)},this)">${sizeOptions}</select>
        </div>
        <div class="card-footer">
          <div class="card-price">${priceHTML(first,first.ml||0,p)}</div>
          <button class="add-to-cart" onclick="event.stopPropagation();addFromCard(${jsIdL(p.id)},this)"${firstHasStock?'':' disabled'}>${firstHasStock?'Add to Cart':'Unavailable'}</button>
        </div>
      </div>
    </div>`;
}

function storeProductCard(p,offer=false){
  const size=(p.sizes||[]).find(s=>Number(s.stock)>0)||p.sizes?.[0];
  if(!size) return buildProductCard(p,0);
  const price=sizeSale(size,p), pct=sizePct(size,p), sold=!productInStock(p);
  const badge=sold?'Sold out':pct?pct+'% OFF':'';
  const open='openModal('+jsIdL(p.id)+')';
  return `<article class="product-card edit-card" data-product="${esc(p.id)}">
    <div class="edit-tile"><button class="edit-media" aria-label="View ${esc(p.name)}" onclick="${open}">${p.photo?`<img loading="lazy" src="${esc(safeImg(p.photo))}" alt="${esc(p.name)}"/>`:BOTTLE_SVG}</button>
      ${badge?`<span class="edit-badge ${sold?'sold':offer?'hot':''}">${badge}</span>`:''}${wishHeartHTML(p.id)}</div>
    <div class="edit-info"><div class="edit-brand">${esc(p.brand||'')}</div><button class="card-name" onclick="${open}">${esc(p.name)}</button>
    <div class="edit-meta">${esc(p.type?.toUpperCase()||'Perfume')} · ${sizeLabel(size)}${!size.intact && p.sizes.some(s=>s.intact)?" · Intact available":""} · ${esc(getCats(p).join(' / '))}</div>
    <div class="edit-foot"><strong>${price.toLocaleString()}৳</strong>${price<size.price?`<del>${Number(size.price).toLocaleString()}৳</del>`:''}
    <button class="edit-add" aria-label="Choose a size for ${esc(p.name)}" onclick="${open}">+</button></div></div></article>`;
}


function brandLogo(brand){
  return safeImg(settings.brandLogos?.[brand] || STORE_BRAND_IMAGES[brand] || '');
}
function loadBrandSettings(){
  const select=document.getElementById('brand-select');
  const brands=[...new Set(products.map(p=>p.brand).filter(b=>b&&b!=='Others'))].sort((a,b)=>a.localeCompare(b));
  select.replaceChildren(...brands.map(brand=>new Option(brand,brand)));
  document.getElementById('brand-visible').checked=settings.brandVisible!==false;
  document.getElementById('brand-file').value='';
}
async function saveBrandSettings(button){
  if(!isAdminSession()||button.disabled)return;
  const pick=document.getElementById('brand-select').value;
  const file=document.getElementById('brand-file').files[0];
  const visible=document.getElementById('brand-visible').checked;
  const previous={brandVisible:settings.brandVisible,brandLogos:settings.brandLogos};
  button.disabled=true;
  try{
    if(file && !pick)throw Error('Select a brand first.');
    if(file){
      const image=await readImageSafe(file,{maxDim:240,transparent:true});
      settings.brandLogos={...settings.brandLogos,[pick]:image};
    }
    settings.brandVisible=visible;
    if(!await syncSettingsCloud(true))throw Error('Could not save brand settings. Please retry.');
    renderProducts();document.getElementById('brand-file').value='';showToast('Brand settings saved.');
  }catch(error){
    Object.assign(settings,previous);save('essentra_settings',settings);showToast(error.message,'error');
  }finally{button.disabled=false}
}
function renderProducts(){
  renderHomeCategories();
  renderRecentlyViewed();
  const brands=[...new Set(products.map(p=>p.brand).filter(b=>b&&b!=='Others'))].sort((a,b)=>a.localeCompare(b));
  const brandList=document.getElementById('storeBrandList');
  const brandButtons=brands.map(brand=>
    `<button type="button" value="${esc(brand)}" onclick="browseStore({brand:this.value})"><span aria-hidden="true">${brandLogo(brand)?`<img src="${esc(brandLogo(brand))}" alt="" loading="lazy"/>`:''}</span>${esc(brand)}</button>`
  ).join('');
  const loopBrands=brands.length>=4;
  setHTMLIfChanged(brandList,'<div class="brand-group">'+brandButtons+'</div>'+
    (loopBrands?'<div class="brand-group brand-copy" aria-hidden="true">'+brandButtons.replaceAll('<button ','<button tabindex="-1" ')+'</div>':''));
  brandList.classList.toggle('loop-brands',loopBrands);
  const hideBrands=!brands.length||settings.brandVisible===false;
  document.getElementById('storeBrands').hidden=hideBrands;
  document.querySelectorAll('[data-brand-link]').forEach(link=>link.hidden=hideBrands);
  document.getElementById('brandExpand').hidden=brands.length<4;
  const picks=products.filter(p=>p.bestseller);
  const volumes=products.flatMap(p=>(p.sizes||[]).filter(s=>!s.intact&&Number(s.stock)>0).map(s=>Number(s.ml))).filter(ml=>Number.isFinite(ml)&&ml>0);
  const low=Math.min(...volumes), high=Math.max(...volumes);
  document.getElementById('showcaseDescription').textContent=volumes.length
    ? 'Designer and Arabian fragrances, '+(low===high?low:low+'–'+high)+' ml'
    : 'Designer and Arabian fragrances, by the millilitre.';
  if((cloudOK.products || products.length) && (cloudOK.settings || Array.isArray(settings.bannerPerfumeIds))){
    renderShowcase((settings.bannerPerfumeIds||[]).map(id=>products.find(p=>String(p.id)===String(id))).filter(Boolean));
  }
  const stage=document.getElementById('productGrid');
  setHTMLIfChanged(stage,picks.map(p=>storeProductCard(p)).join(''));
  setHTMLIfChanged(document.getElementById('bestDots'),picks.map((p,i)=>`<button type="button" aria-label="Show ${esc(p.name)}" onclick="moveBestseller(${i}-Number(document.getElementById('productGrid').dataset.active))"></button>`).join(''));
  moveBestseller(0);
  document.getElementById('emptyState').style.display=picks.length?'none':'block';
  const offers=products.filter(p=>productDiscountPct(p)>0);
  setHTMLIfChanged(document.getElementById('offerRail'),offers.map(p=>storeProductCard(p,true)).join(''));
  document.getElementById('offersEmpty').hidden=!!offers.length;
  showArrival();
  document.getElementById('arrivalSection').hidden=!products.length;
  observeReveals();
}

// IndexedDB keeps large product images out of synchronous localStorage.
function cacheCatalogue(fresh){
  if(!window.indexedDB)return;
  let request;
  try{request=indexedDB.open('essentra-public-catalogue',1)}catch{return}
  request.onupgradeneeded=()=>request.result.createObjectStore('catalogue');
  request.onsuccess=()=>{
    const db=request.result;
    const tx=db.transaction('catalogue',fresh?'readwrite':'readonly');
    const store=tx.objectStore('catalogue');
    if(fresh)store.put(fresh,'products');
    else{
      const read=store.get('products');
      read.onsuccess=()=>{
        if(cloudOK.products||!Array.isArray(read.result)||!read.result.length)return;
        products=read.result;
        renderProducts();
        if(document.getElementById('collectionPage').style.display==='block')renderCollection();
      };
    }
    tx.oncomplete=tx.onabort=()=>db.close();
  };
}
function paintFirstBanner(){
  const picks=Array.isArray(settings.bannerPerfumeIds)
    ? settings.bannerPerfumeIds.map(id=>initialBannerProducts.find(p=>String(p.id)===String(id)))
    : initialBannerProducts;
  // A bundled preview must never jump ahead of a selected bottle.
  const missing=picks.indexOf(undefined);
  renderShowcase(missing<0?picks:picks.slice(0,missing));
}
async function openFeaturedPerfume(id){
  if(!products.some(p=>String(p.id)===String(id)))await publicCatalogueReady;
  const p=products.find(p=>String(p.id)===String(id));
  if(p)openModal(p.id);
  else showToast('This fragrance is unavailable. Please try again.','error');
}
function updateRotation(){
  const list=document.getElementById('bannerPerfumeList');
  const ids=list.selection;
  const byId=new Map(products.map(p=>[String(p.id),p]));
  list.querySelectorAll('input').forEach(box=>{
    const index=ids.indexOf(box.value);
    box.checked=index>=0;
    box.parentElement.dataset.position=index>=0?String(index+1):'';
  });
  document.getElementById('rotationCount').textContent='Banner sequence · '+ids.length;
  document.getElementById('rotationList').innerHTML=ids.map((id,i)=>{
    const name=esc(byId.get(id)?.name||'Unavailable perfume');
    return '<div><b>'+(i+1)+'</b><span>'+name+'</span>'+
      '<button aria-label="Move '+name+' earlier" onclick="shiftBottle('+i+',-1)" '+(!i?'disabled':'')+'>←</button>'+
      '<button aria-label="Move '+name+' later" onclick="shiftBottle('+i+',1)" '+(i===ids.length-1?'disabled':'')+'>→</button>'+
      '<button aria-label="Remove '+name+'" onclick="shiftBottle('+i+',0)">×</button></div>';
  }).join('')||'Select a perfume below to start.';
}
function shiftBottle(index,delta){
  const list=document.getElementById('bannerPerfumeList');
  const [id]=list.selection.splice(index,1);
  if(delta)list.selection.splice(index+delta,0,id);
  list.dirty=true;
  updateRotation();
}
function renderBannerPerfumes(refresh=false){
  const list=document.getElementById('bannerPerfumeList');
  if(!refresh||!list.dirty){
    list.selection=[...new Set((settings.bannerPerfumeIds||[]).map(String))];
    list.dirty=false;
  }
  list.onchange=({target})=>{
    list.selection=list.selection.filter(id=>id!==target.value);
    if(target.checked)list.selection.push(target.value);
    list.dirty=true;
    updateRotation();
  };
  list.innerHTML=products.map(p=>{
    const src=safeImg(p.cutoutPhoto)||safeImg(p.photo);
    return '<label><input type="checkbox" value="'+esc(p.id)+'" >'+ (src?'<img src="'+esc(src)+'" alt="" '+(p.cutoutPhoto?'':'onload="this.onload=null;prepareArrivalImage(this,true)"')+'>':BOTTLE_SVG)+'<span>'+esc(p.name)+'<small>'+esc(p.brand)+'</small></span></label>';
  }).join('');
  updateRotation();
}
async function saveBannerPerfumes(button){
  const list=document.getElementById('bannerPerfumeList');
  const rotation=document.getElementById('rotationList');
  list.inert=rotation.inert=true;
  button.disabled=true;
  const old=settings.bannerPerfumeIds;
  try{
    settings.bannerPerfumeIds=list.selection.slice();
    if(!await syncSettingsCloud(true))throw Error();
    list.dirty=false;renderProducts();showToast('Banner perfumes saved.');
  }catch{settings.bannerPerfumeIds=old;save('essentra_settings',settings);showToast('Could not save banner perfumes. Please retry.','error');}
  finally{list.inert=rotation.inert=false;button.disabled=false}
}
function renderShowcase(products){
  const section=document.getElementById('catalog');
  products=products.filter(product=>{
    const source=safeImg(product.cutoutPhoto)||safeImg(product.photo);
    return source && section.failedImages?.get(String(product.id))!==source;
  });
  section.hidden=false;
  section.classList.toggle('no-bottles',products.length===0);
  const slides=document.getElementById('showcaseSlides');
  const sequence=JSON.stringify(products.map(p=>String(p.id)));
  const previousId=slides.sequence===sequence?slides.querySelector('[data-slot="0"]')?.dataset.product:null;
  slides.sequence=sequence;
  const rebuilt=setHTMLIfChanged(slides,products.map(product=>{
    const sizes=(product.sizes||[]).filter(size=>!size.intact);
    const inStock=sizes.filter(size=>Number(size.stock)>0);
    const choices=inStock.length?inStock:sizes;
    const size=choices.reduce((lowest,option)=>!lowest||sizeSale(option,product)<sizeSale(lowest,product)?option:lowest,null);
    const image=safeImg(product.cutoutPhoto)||safeImg(product.photo);
    const prepare=' onload="this.onload=null;prepareArrivalImage(this,true,'+Boolean(product.cutoutPhoto)+')"';
    const price= size ? 'From ৳'+sizeSale(size,product).toLocaleString()+' · '+esc(size.ml)+' ml' : 'View fragrance';
    return `<button type="button" class="showcase-slide" data-product="${esc(product.id)}" onclick="openFeaturedPerfume(${jsIdL(product.id)})">
      <span class="showcase-bottle">${image?`<img alt="" data-src="${esc(image)}" onerror="recoverShowcaseImage(this)" decoding="async"${prepare}>`:BOTTLE_SVG}</span>
      <span class="showcase-caption"><small>${esc(product.brand||'')}</small><strong>${esc(product.name)}</strong><span>${price}</span><span class="showcase-preview">Quick view ↗</span></span>
    </button>`;
  }).join(''));
  const dots=document.getElementById('showcaseDots');
  setHTMLIfChanged(dots,products.map((product,index)=>`<button type="button" aria-label="Show ${esc(product.name)}" onclick="moveShowcaseTo(${index})"></button>`).join(''));
  document.getElementById('showcaseControls').hidden=products.length<2;
  section.dispatchEvent(new Event('rotationchange'));
  if(rebuilt){
    delete slides.dataset.active;
    moveShowcaseTo(Math.max(0,products.findIndex(product=>String(product.id)===previousId)));
  }else moveShowcase(0);
}
function recoverShowcaseImage(img){
  const section=document.getElementById('catalog');
  const id=img.closest('[data-product]').dataset.product;
  const product=products.find(item=>String(item.id)===id);
  const normal=safeImg(product?.photo);
  if(normal && img.getAttribute('src')!==normal && !img.dataset.retried){
    img.dataset.retried='true';
    img.onload=()=>{img.onload=null;prepareArrivalImage(img,true)};
    img.src=normal;
    return;
  }
  (section.failedImages ||= new Map()).set(id,img.dataset.src);
  renderShowcase((settings.bannerPerfumeIds||[]).map(id=>products.find(item=>String(item.id)===String(id))).filter(Boolean));
}
function moveShowcaseTo(index){
  const slides=document.getElementById('showcaseSlides');
  const total=slides.children.length;
  if(!total)return;
  const active=(index%total+total)%total;
  const previous=Number(slides.dataset.active);
  const changed=Number.isFinite(previous) && previous!==active;
  slides.dataset.requested=active;
  const target=slides.children[active].querySelector('img');
  if(changed && target && (!target.hasAttribute('src') || !target.complete)){
    if(!target.hasAttribute('src'))target.src=target.dataset.src;
    target.decode().then(()=>{
      if(target.isConnected && Number(slides.dataset.requested)===active)moveShowcaseTo(active);
    }).catch(()=>{});
    return;
  }
  const animate=changed && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const duration=rotationValue('heroDuration');
  const blur=rotationValue('heroFocus')?rotationValue('heroBlur'):0;
  slides.style.setProperty('--flight-time',duration+'ms');
  slides.dataset.active=active;
  Array.from(slides.children).forEach((slide,i)=>{
    const slot=(i-active+total)%total;
    const wasActive=slide.dataset.slot==='0';
    const picture=slide.querySelector('.showcase-bottle img');
    if(picture && slot<(matchMedia('(max-width: 760px)').matches?2:3) && !picture.hasAttribute('src') && document.getElementById('homePage').style.display!=='none'){
      picture.fetchPriority=slot===0?'high':'low';
      picture.src=picture.dataset.src;
      }
    slide.hidden=false;
    slide.dataset.slot=String(Math.min(slot,3));
    slide.inert=slot!==0;
    slide.setAttribute('aria-hidden',String(slot!==0));
    slide.classList.toggle('neighbor',slot===1);
    slide.classList.toggle('distant',slot===2);
    if(changed)slide.getAnimations().filter(animation=>animation.id==='showcase-exit').forEach(animation=>animation.cancel());
    if(animate && wasActive && slot>1){
      const tail=slot===2;
      slide.animate([
        {transform:'none',opacity:1},
        {offset:.32,transform:'translate3d(-14%,-5%,0) scale(1.02)',opacity:0},
        {offset:.33,transform:'translate3d(190%,35%,0) scale(.34)',opacity:0},
        {transform:tail?'translate3d(141%,20%,0) scale(.44)':'translate3d(220%,38%,0) scale(.32)',opacity:tail?.68:0}
      ],{id:'showcase-exit',duration,easing:'ease-in-out'});
    }
    if(!animate || slot!==0 || !picture)return;
    picture.getAnimations().forEach(animation=>animation.cancel());
    picture.animate([
      {filter:'blur('+blur+'px)',transform:'scale(1)'},
      {offset:.74,filter:'blur('+blur*.14+'px)',transform:'scale(1.035)'},
      {filter:'blur(0px)',transform:'scale(1)'}
    ],{duration,easing:'cubic-bezier(.22,.65,.25,1)'});
    slide.querySelector('.showcase-caption').animate([{opacity:0,translate:'0 5px'},{opacity:1,translate:'0 0'}],{duration});
  });
  Array.from(document.getElementById('showcaseDots').children).forEach((dot,i)=>dot.setAttribute('aria-pressed',String(i===active)));
  const first=slides.children[active].querySelector('img');
  if(first?.hasAttribute('src') && slides.preloadAnchor!==slides.firstElementChild){
    slides.preloadAnchor=slides.firstElementChild;
    const anchor=slides.preloadAnchor;
    const preload=()=>{
      if(slides.firstElementChild!==anchor)return;
      slides.querySelectorAll('img:not([src])').forEach(image=>{
        image.fetchPriority='low';
        image.src=image.dataset.src;
      });
    };
    first.decode().then(preload,()=>{if(first.naturalWidth)preload();});
  }
}
function moveShowcase(step){
  if(step && document.getElementById('homePage').style.display==='none')return;
  const {active,requested}=document.getElementById('showcaseSlides').dataset;
  moveShowcaseTo((Number(step?requested:active)||0)+step);
}


function randomBestsellerStart(cards,bannerId){
  const key='essentra_bestseller_rotation';
  const eligible=cards.map((card,index)=>({id:card.dataset.product,index})).filter(card=>card.id!==bannerId);
  if(!eligible.length)return 0;

  let saved;
  try{saved=JSON.parse(localStorage.getItem(key))}catch{}
  if(!saved){
    try{saved=JSON.parse(sessionStorage.getItem(key))}catch{}
  }
  const used=new Set(Array.isArray(saved?.used)?saved.used:[]);
  const alternatives=eligible.filter(card=>card.id!==saved?.last);
  const pool=alternatives.length?alternatives:eligible;
  let remaining=pool.filter(card=>!used.has(card.id));
  if(!remaining.length){
    used.clear();
    remaining=pool;
  }

  const selected=remaining[Math.floor(Math.random()*remaining.length)];
  used.add(selected.id);
  const next=JSON.stringify({last:selected.id,used:[...used]});
  try{localStorage.setItem(key,next)}catch{}
  try{sessionStorage.setItem(key,next)}catch{}
  return selected.index;
}
function moveBestseller(step){
  const stage=document.getElementById('productGrid'),cards=Array.from(stage.children);
  document.getElementById('bestControls').hidden=cards.length<2;
  if(!cards.length){document.getElementById('legacyCatalog').hidden=false;return}
  const bannerId=document.querySelector('#showcaseSlides [data-slot="0"]')?.dataset.product;
  const current=stage.dataset.active===undefined?randomBestsellerStart(cards,bannerId):Number(stage.dataset.active);
  const active=((current+step)%cards.length+cards.length)%cards.length;
  document.getElementById('legacyCatalog').hidden=false;
  stage.style.setProperty('--best-motion-duration',rotationValue('heroDuration')+'ms');
  stage.dataset.active=active;
  cards.forEach((card,index)=>{
    let offset=(index-active+cards.length)%cards.length;
    if(offset>cards.length/2) offset-=cards.length;
    const distance=Math.abs(offset);
    card.style.setProperty('--slot',offset);
    card.style.setProperty('--card-scale',Math.max(.72,1-distance*.10));
    card.style.setProperty('--card-opacity',Math.max(.62,1-distance*.10));
    card.style.zIndex=String(Math.max(0,5-distance));
    card.hidden=distance>3;
    card.inert=card.hidden;
    let focusButton=card.querySelector('.best-focus');
    if(!focusButton){
      focusButton=document.createElement('button');
      focusButton.type='button';focusButton.className='best-focus';
      focusButton.setAttribute('aria-label','Bring perfume to front');
      focusButton.onclick=e=>{e.stopPropagation();moveBestseller(Array.from(stage.children).indexOf(card)-Number(stage.dataset.active))};
      card.append(focusButton);
    }
    focusButton.hidden=distance===0;
  });
  Array.from(document.getElementById('bestDots').children).forEach((dot,i)=>dot.setAttribute('aria-pressed',String(i===active)));
  document.getElementById('bestPosition').textContent=(active+1)+' / '+cards.length;
}

function installCarouselSwipe(stage,move){
  let start=null;
  stage.addEventListener('touchstart',event=>{
    start=event.touches.length===1?event.touches[0]:null;
  },{passive:true});
  stage.addEventListener('touchcancel',()=>{start=null},{passive:true});
  stage.addEventListener('touchend',event=>{
    if(!start)return;
    const end=event.changedTouches[0];
    const dx=end.clientX-start.clientX,dy=end.clientY-start.clientY;
    start=null;
    if(Math.abs(dx)<=40||Math.abs(dx)<=Math.abs(dy))return;
    if(event.cancelable)event.preventDefault();
    move(dx<0?1:-1);
  },{passive:false});
}

function scrollStoreRail(id,direction){
  const rail=document.getElementById(id);
  rail.scrollBy({left:direction*rail.clientWidth,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
}

function toggleBrandDirectory(){
  const expanded=document.getElementById('storeBrandList').classList.toggle('expanded');
  document.getElementById('storeBrandList').scrollLeft=0;
  const button=document.getElementById('brandExpand');
  button.setAttribute('aria-expanded',String(expanded));
  button.textContent=expanded?'Show fewer brands':'View all brands';
}

function installCarouselRotation(section,stage,advance){
  const modal=document.getElementById('productModal');
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  let visible=false,touching=false,suspended=false,timer=null,period;
  function schedule(reset=false){
    const enabled=visible&&!section.hidden&&stage.children.length>1&&!touching
      &&!suspended&&!document.hidden&&!motion.matches&&!modal.classList.contains('open');
    const interval=rotationValue('heroInterval');
    if(enabled&&timer!==null&&!reset&&period===interval)return;
    clearTimeout(timer);
    timer=null;
    if(!enabled)return;
    period=interval;
    timer=setTimeout(()=>{
      timer=null;
      advance();
      schedule();
    },interval);
  }
  new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;schedule()}).observe(section);
  const updates=new MutationObserver(()=>schedule());
  updates.observe(stage,{childList:true});
  updates.observe(modal,{attributes:true,attributeFilter:['class']});
  section.addEventListener('rotationchange',()=>schedule());
  section.addEventListener('click',()=>schedule(true));
  section.addEventListener('touchstart',()=>{touching=true;schedule()},{passive:true});
  for(const event of ['touchend','touchcancel']){
    section.addEventListener(event,e=>{touching=e.touches.length>0;schedule(true)},{passive:true});
  }
  document.addEventListener('visibilitychange',()=>{touching=false;schedule()});
  motion.addEventListener('change',()=>schedule());
  window.addEventListener('pagehide',()=>{suspended=true;touching=false;schedule()});
  window.addEventListener('pageshow',()=>{suspended=false;schedule()});
}
function installStoreMotion(section,advance){
  let visible=false;
  let frame=0, previous=0;
  function tick(now){
    if(previous) advance(Math.min(now-previous,80));
    previous=now;
    frame=requestAnimationFrame(tick);
  }
  function update(){
    const expanded=section.querySelector('.store-brand-list.expanded');
    const enabled=visible && !document.hidden && !expanded;
    if(enabled && !frame) frame=requestAnimationFrame(tick);
    if(!enabled){ cancelAnimationFrame(frame); frame=0; previous=0; }
  }
  new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;update()}).observe(section);
  document.addEventListener('visibilitychange',update);
  return update;
}

{
  const showcase=document.getElementById('catalog');
  const slides=document.getElementById('showcaseSlides');
  const best=document.getElementById('legacyCatalog');
  const bestStage=document.getElementById('productGrid');
  installCarouselRotation(showcase,slides,()=>moveShowcaseTo((Number(slides.dataset.active)||0)+1));
  installCarouselRotation(best,bestStage,()=>moveBestseller(1));
  installCarouselSwipe(slides,moveShowcase);
  installCarouselSwipe(bestStage,moveBestseller);
  const rail=document.getElementById('storeBrandList');
  const arrival=document.getElementById('arrivalSection');
  let arrivalElapsed=0;
  installStoreMotion(arrival,delta=>{
    arrivalElapsed+=delta;
    if(arrivalElapsed>=1000*(Number(settings.arrivalSeconds)||3)){arrivalElapsed=0;showArrival(1);}
  });
  arrival.addEventListener('click',()=>{arrivalElapsed=0});
  installCarouselSwipe(arrival,direction=>{showArrival(direction);arrivalElapsed=0;});
  let fraction=0;
  const refresh=installStoreMotion(document.getElementById('storeBrands'),delta=>{
    const group=rail.firstElementChild;
    if(!group || !rail.classList.contains('loop-brands')) return;
    const period=group.offsetWidth;
    fraction+=delta*.035;
    const pixels=Math.floor(fraction);
    if(pixels && period){rail.scrollLeft=(rail.scrollLeft-pixels+period)%period;fraction-=pixels;}
  });
  new MutationObserver(refresh).observe(rail,{attributes:true,attributeFilter:['class']});
}

function browseStore({query='',brand='',category=''}={}){
  resetShopFilters();
  selectedBrands=brand?[brand]:[];
  selectedCategories=category?[category]:[];
  shopSearchQuery=query;
  showCollectionPage();
}

// Only touch the DOM when the markup really changed. Sections get re-rendered several times while the page loads;
// rebuilding identical markup made them flash / replay their fade-in animation.
function setHTMLIfChanged(el,html){
  if(!el) return false;
  if(el.__h===html && (el.firstChild || !html)) return false;
  el.innerHTML=html; el.__h=html; return true;
}
// Remove edge-connected studio backgrounds and fit the bottle to its display area.
function arrivalOutline(src){
  function photoKey(src){let h=2166136261;for(let i=0;i<src.length;i++)h=Math.imul(h^src.charCodeAt(i),16777619);return (h>>>0).toString(36)}
  // Paths follow the photographed glass and caps on a 250 × 250 reference grid.
  return {
  "1gizrlf": "M112 94 C99 85 106 69 125 69 C147 69 153 84 143 94 L146 96 146 108 141 110 144 112 Q166 112 169 121 L171 174 Q171 184 155 185 L96 185 Q80 184 80 176 L80 130 Q78 115 100 114 L111 111 110 109 105 107 105 96Z",
  "1will6p": "M99 62 H151 L149 66 V90 L151 92 V94 H181 V181 H69 V95 H100 V92 L101 91 V66Z",
  "ehzgd3": "M84 52 Q84 48 120 48 Q161 47 166 52 V82 L159 84 V86 L166 88 V116 L169 122 168 131 163 133 166 138 164 146 169 153 167 159 163 198 Q162 203 153 203 H96 Q90 202 90 199 L85 160 83 155 85 148 88 145 85 136 88 132 82 129 82 121 85 117 84 89 91 86 91 84 84 83Z",
  "1ql0yng": "M82 54 Q84 51 96 51 H158 Q180 51 162 57 L161 90 159 92 161 96 V198 Q161 204 128 205 Q95 205 92 200 V98 L94 94 92 91 92 62 Q92 58 82 55Z",
  "w2c5xw": "M83 56 Q86 50 98 49 L119 46 141 47 163 50 169 53 Q173 69 167 94 L167 98 Q175 102 171 115 L174 120 172 126 174 132 172 137 174 144 172 150 174 155 172 162 174 170 173 179 175 198 174 203 Q132 206 80 203 L80 195 83 180 80 174 81 165 80 158 82 151 80 144 82 138 80 131 82 125 80 119 82 113 81 106 85 99 86 96 Q81 76 83 56Z",
  "vmxu14": "M68 52 Q69 50 74 50 H180 Q183 50 183 54 L182 110 185 115 186 194 Q185 203 180 204 H71 Q65 204 65 197 L65 118 68 112Z",
  "1j6yzmr": "M99 61 Q105 58 131 60 Q151 60 153 62 L154 65 157 67 157 71 146 88 143 90 144 93 Q159 96 163 102 L160 182 Q159 187 151 187 H101 Q93 187 93 183 L91 104 Q91 98 108 94 L111 90 100 73 102 70 106 69Z",
  "195afui": "M99 63 H151 L149 68 148 92 150 95 H180 L182 97 V183 H67 V96 H100 L102 93 102 68Z"
}[photoKey(src)];
}
function prepareArrivalImage(img,hero=false,transparent=false){
  const cache=prepareArrivalImage.cache ||= new Map();
  const src=img.getAttribute('src');
  const cacheKey=(transparent?'alpha:':hero?'hero:':'')+src;
  if(cache.has(cacheKey)){
    cache.get(cacheKey).then(url=>{if(url && img.getAttribute('src')===src)img.src=url});
    return;
  }
  const w=Math.max(1,Math.round(480*img.naturalWidth/Math.max(img.naturalWidth,img.naturalHeight)));
  const h=Math.max(1,Math.round(480*img.naturalHeight/Math.max(img.naturalWidth,img.naturalHeight)));
  const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext('2d');
  const outline=transparent?null:arrivalOutline(src);
  if(outline){ctx.save();ctx.scale(w/250,h/250);ctx.clip(new Path2D(outline));ctx.drawImage(img,0,0,250,250);ctx.restore();}
  else ctx.drawImage(img,0,0,w,h);
  let pixels;
  try{pixels=ctx.getImageData(0,0,w,h)}catch{return}
  const d=pixels.data, stack=new Int32Array(w*h), seen=new Uint8Array(w*h);
  let count=0;
  function visit(p){
    if(seen[p])return;seen[p]=1;
    const j=p*4,lo=Math.min(d[j],d[j+1],d[j+2]),hi=Math.max(d[j],d[j+1],d[j+2]);
    if(d[j+3]<10 || (lo>(hero?190:220) && hi-lo<(hero?38:24))){d[j+3]=0;stack[count++]=p}
  }
  if(!outline && !transparent){
  for(let x=0;x<w;x++){visit(x);visit((h-1)*w+x)}
  for(let y=0;y<h;y++){visit(y*w);visit(y*w+w-1)}
  while(count){const p=stack[--count],x=p%w;if(x)visit(p-1);if(x<w-1)visit(p+1);if(p>=w)visit(p-w);if(p+w<w*h)visit(p+w)}
  }
  let l=w,r=-1,t=h,b=-1;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){if(d[(y*w+x)*4+3]>30){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y)}}
  if(r<=l||b<=t)return;
  if(transparent && l<=1 && t<=1 && r>=w-2 && b>=h-2)return;
  const cut=document.createElement('canvas');
  if(transparent){
    const sx=img.naturalWidth/w,sy=img.naturalHeight/h;
    const left=Math.floor(l*sx),top=Math.floor(t*sy);
    cut.width=Math.ceil((r+1)*sx)-left;cut.height=Math.ceil((b+1)*sy)-top;
    cut.getContext('2d').drawImage(img,left,top,cut.width,cut.height,0,0,cut.width,cut.height);
  }else{
    ctx.putImageData(pixels,0,0);
    cut.width=r-l+1;cut.height=b-t+1;
    cut.getContext('2d').drawImage(canvas,l,t,cut.width,cut.height,0,0,cut.width,cut.height);
  }
  const ready=new Promise(resolve=>cut.toBlob(blob=>resolve(blob?URL.createObjectURL(blob):null),'image/png'));
  if(cache.size>=24){
    const oldest=cache.keys().next().value;
    cache.get(oldest).then(url=>{if(url)URL.revokeObjectURL(url)});
    cache.delete(oldest);
  }
  cache.set(cacheKey,ready);
  ready.then(url=>{if(url && img.getAttribute('src')===src)img.src=url});
}

function showArrival(step=0){
  const rail=document.getElementById('arrivalRail');
  const items=[...products].sort((a,b)=>Number(b.id)-Number(a.id)).slice(0,8);
  if(!items.length){rail.replaceChildren();return}
  const i=((Number(rail.dataset.slide)||0)+step+items.length)%items.length;
  rail.dataset.slide=i;
  const p=items[i], size=(p.sizes||[]).find(s=>!s.intact && Number(s.stock)>0)||p.sizes?.[0];
  const pick='openModal('+jsIdL(p.id)+')';
  const positions=new Map([...rail.querySelectorAll('.arrival-art')].map(el=>[el.dataset.product,el.getBoundingClientRect()]));
  const art=[-1,0,1].filter(n=>items.length>2 || n===0 || (items.length===2 && n===1)).map(n=>{
    const item=items[(i+n+items.length)%items.length];
    return '<button data-product="'+esc(item.id)+'" class="arrival-art art-'+(n+1)+'" aria-label="'+esc(item.name)+'" onclick="'+(n?'showArrival('+n+')':pick)+'">'+(item.cutoutPhoto||item.photo?'<img loading="lazy" decoding="async" '+('onload="this.onload=null;prepareArrivalImage(this,false,'+Boolean(item.cutoutPhoto)+')"')+' src="'+esc(safeImg(item.cutoutPhoto)||safeImg(item.photo))+'" alt=""/>':BOTTLE_SVG)+'</button>';
  }).join('');
  setHTMLIfChanged(rail,'<div class="arrival-copy"><small>'+esc(p.brand||'Essentra')+'</small><h3>'+esc(p.name)+'</h3><p>'+(size?sizeLabel(size)+' · ৳'+sizeSale(size,p).toLocaleString():'')+'</p><button class="arrival-action" onclick="'+pick+'">Choose your size →</button></div><div class="arrival-display">'+art+'</div>');
  if(step && !matchMedia('(prefers-reduced-motion: reduce)').matches){
    rail.querySelectorAll('.arrival-art').forEach(el=>{
      const before=positions.get(el.dataset.product), after=el.getBoundingClientRect();
      if(before && after.width) el.animate([{transform:'translateX('+(before.x+before.width/2-after.x-after.width/2)+'px) scale('+before.width/after.width+')'},{transform:'none'}],{duration:Number(settings.arrivalTransition)||300,easing:'ease-out'});
      else el.animate([{opacity:0},{opacity:1}],{duration:Number(settings.arrivalTransition)||300});
    });
  }
  document.querySelector('#arrivalSection .rail-nav').hidden=items.length<2;
}

function renderHomeCategories(){
  const wrap=document.getElementById('homeCategoryGrid');
  const tile=(label,img,action,caption)=>`<button class="shop-tile" type="button" aria-label="${esc(label)}" onclick="${action}"><span class="tile-photo"><img src="${esc(safeImg(img))}" alt="" loading="lazy" decoding="async"/></span><span class="tile-caption"><strong>${esc(label)}</strong><small>${esc(caption)}</small></span></button>`;
  const feature=tile('All Perfumes','images/home-category-all.jpg','browseStore()',products.length+' perfumes');
  const categories=[['Men','For Him','home-category-him.jpg'],['Women','For Her','home-category-her.jpg'],['Unisex','Unisex','home-category-unisex.jpg']].map(([category,title,image])=>{
    const count=products.filter(p=>getCats(p).includes(category)).length;
    return tile(title,'images/'+image,"goToCategory('"+category+"')",count+' perfumes');
  }).join('');

  setHTMLIfChanged(wrap,feature+categories);
}

function clean(v,max){ v=String(v==null?'':v).replace(/[<>]/g,'').trim(); return max?v.slice(0,max):v; }
function esc(s){ return String(s==null?'':s).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch])); }
function getTestimonialPool(){
  return reviews.filter(r=>r.status==='approved').sort((a,b)=>(b.ts||0)-(a.ts||0));
}
function renderTestimonials(){
  const track=document.getElementById('rvTrack'); if(!track) return;
  const pool=getTestimonialPool();
  const n=pool.length;
  const avgEl=document.getElementById('rvSummary');
  const nav=document.getElementById('rvNav'), hint=document.getElementById('rvHint');
  if(avgEl){
    if(n){
      const avg=pool.reduce((s,r)=>s+(Math.max(1,Math.min(5,Number(r.rating)||5))),0)/n;
      avgEl.innerHTML=`<b>${avg.toFixed(1)} / 5</b><span class="rv-rating-stars" aria-hidden="true">${'★'.repeat(Math.round(avg))}${'☆'.repeat(5-Math.round(avg))}</span><span>Based on ${n} review${n===1?'':'s'}</span>`;
      avgEl.style.display='';
    } else { avgEl.style.display='none'; }
  }
  if(nav) nav.style.display=n>1?'':'none';
  if(hint) hint.style.display=n>1?'':'none';
  if(!n){
    setHTMLIfChanged(track,`<div class="rv-card rv-card-empty"><div class="rv-quote">“</div><div class="rv-text">No reviews yet. Be the first to share your experience with Essentra.</div><button class="rv-btn rv-btn-dark" style="align-self:flex-start" onclick="openReviewModal()">Write a review</button></div>`);
    return;
  }
  setHTMLIfChanged(track,pool.map(t=>{
    const rt=Math.max(1,Math.min(5,Number(t.rating)||5));
    const stars='★'.repeat(rt)+'<span class="rv-star-off">'+'★'.repeat(5-rt)+'</span>';
    return `<div class="rv-card">
      <div class="rv-quote">“</div>
      <div class="rv-text">${esc(t.text)}</div>
      <div class="rv-stars-row">${stars}</div>
      <div class="rv-name">${esc(t.name)}</div>
    </div>`;
  }).join(''));
  updateReviewNav();
}
function scrollReviews(dir){
  const t=document.getElementById('rvTrack'); if(!t) return;
  const card=t.querySelector('.rv-card');
  const step=card?card.offsetWidth+20:320;
  t.scrollBy({left:dir*step,behavior:'smooth'});
}
function updateReviewNav(){
  const t=document.getElementById('rvTrack'); if(!t) return;
  const p=document.getElementById('rvPrev'), n=document.getElementById('rvNext');
  if(p) p.disabled=t.scrollLeft<=4;
  if(n) n.disabled=t.scrollLeft+t.clientWidth>=t.scrollWidth-4;
}
window.addEventListener('resize',updateReviewNav);

// ── CUSTOMER REVIEWS ────────────────────────────────────────────────────────
let reviewRating=0;
function openReviewModal(){
  const cu=(session && session.type==='customer') ? users.find(u=>u.email===session.email) : null;
  document.getElementById('rv-name').value=cu?(cu.name||''):'';
  document.getElementById('rv-text').value='';
  document.getElementById('rv-error').style.display='none';
  setReviewRating(0);
  document.getElementById('reviewOverlay').classList.add('open');
  document.body.style.overflow='hidden';
}
function closeReviewModal(){
  document.getElementById('reviewOverlay').classList.remove('open');
  document.body.style.overflow='';
}
function setReviewRating(n){
  reviewRating=n;
  document.querySelectorAll('#rv-stars button').forEach((b,i)=>b.classList.toggle('on',i<n));
}
async function submitReview(){
  const err=document.getElementById('rv-error');
  const name=clean(document.getElementById('rv-name').value,40);
  const text=clean(document.getElementById('rv-text').value,400);
  const fail=m=>{ err.textContent=m; err.style.display='block'; };
  if(name.length<2) return fail('Please enter your name.');
  if(!reviewRating) return fail('Please select a star rating.');
  if(text.length<10) return fail('Please write at least 10 characters.');
  if(!sb) return fail('Reviews are unavailable right now. Please try again later.');
  let r;
  try{ const {data,error}=await sb.rpc('submit_review',{p_name:name,p_rating:reviewRating,p_text:text}); if(error) throw error; r=data; }
  catch(e){ return fail('We could not send your review. Please try again.'); }
  if(!r||!r.ok) return fail(r&&r.error==='RATE_LIMITED'?'You have sent several reviews recently. Please try again later.':'Please check your review and try again.');
  closeReviewModal();
  showToast('✓ Thank you! Your review will appear once approved.');
}

// ── REVIEWS (ADMIN) ─────────────────────────────────────────────────────────
let reviewFilter='pending';
function updateReviewBadge(){
  const b=document.getElementById('reviewBadge'); if(!b) return;
  const n=reviews.filter(r=>r.status==='pending').length;
  b.textContent=n||''; b.style.display=n?'':'none';
}
function setReviewFilter(f){ reviewFilter=f; renderReviews(); }
function setReviewStatus(id,status){
  const r=reviews.find(x=>x.id===id); if(!r) return;
  r.status=status; syncReviews(); updateReviewBadge(); renderReviews(); renderTestimonials();
  showToast(status==='approved'?'✓ Review approved — now live on the homepage.':'Review rejected.');
}
function deleteReview(id){
  if(!confirm('Delete this review permanently?')) return;
  reviews=reviews.filter(r=>r.id!==id); syncReviews(); updateReviewBadge(); renderReviews(); renderTestimonials();
  showToast('✓ Review deleted.','success');
}
function renderReviews(){
  const con=document.getElementById('reviewsList'); if(!con) return;
  ['pending','approved','rejected','all'].forEach(f=>{
    const b=document.getElementById('rvf-'+f); if(!b) return;
    const cnt=f==='all'?reviews.length:reviews.filter(r=>r.status===f).length;
    b.textContent=f.charAt(0).toUpperCase()+f.slice(1)+' ('+cnt+')';
    b.classList.toggle('active',reviewFilter===f);
  });
  const list=reviews.filter(r=>reviewFilter==='all'||r.status===reviewFilter);
  if(!list.length){ con.innerHTML='<div style="text-align:center;color:var(--muted);font-size:.84rem;padding:3rem 0">No '+(reviewFilter==='all'?'':esc(reviewFilter)+' ')+'reviews.</div>'; return; }
  con.innerHTML=list.map(r=>{
    const rt=Math.max(1,Math.min(5,Number(r.rating)||5));
    const col=r.status==='approved'?'#8bc98b':r.status==='rejected'?'#dd8a8a':'var(--gold)';
    return `<div class="coupon-row" style="align-items:flex-start">
      <div style="flex:1;min-width:220px">
        <div style="color:var(--gold);letter-spacing:.12em;font-size:.85rem">${'★'.repeat(rt)}${'☆'.repeat(5-rt)} <span style="color:${col};font-size:.62rem;letter-spacing:.12em;text-transform:uppercase;margin-left:.6rem">${esc(r.status)}</span></div>
        <div style="font-size:.88rem;color:var(--cream);margin:.5rem 0;line-height:1.6;white-space:pre-line">${esc(r.text)}</div>
        <div style="font-size:.7rem;color:var(--muted)">${esc(r.name)}${r.email?' · '+esc(r.email):''} · ${esc(r.date||'')}</div>
      </div>
      <div style="display:flex;gap:.5rem;flex-wrap:wrap">
        ${r.status!=='approved'?`<button class="filter-btn" onclick="setReviewStatus('${jsId(r.id)}','approved')">Approve</button>`:''}
        ${r.status!=='rejected'?`<button class="filter-btn" onclick="setReviewStatus('${jsId(r.id)}','rejected')">Reject</button>`:''}
        <button class="filter-btn" onclick="deleteReview('${jsId(r.id)}')">Delete</button>
      </div>
    </div>`;
  }).join('');
}


function goToCategory(cat){
  browseStore({category:cat});
}

function selectCardSizeDropdown(id,selectEl){
  const idx=Number(selectEl.value);
  selectedSizes[id]=idx;
  const p=products.find(pr=>pr.id===id);
  if(!p) return;
  const s=p.sizes[idx];
  const card=selectEl.closest('.product-card');
  updateSizeBadge(card,s,p);
  const priceEl=card?card.querySelector('.card-price'):document.getElementById('price_'+id);
  if(priceEl) priceEl.innerHTML=priceHTML(s,s.ml||0,p);
  const hasStock=Number(s.stock)>0;
  const addBtn=card?card.querySelector('.add-to-cart'):null;
  if(addBtn){
    addBtn.disabled=!hasStock;
    addBtn.textContent=hasStock?'Add to Cart':'Unavailable';
  }
}

// ── COLLECTION PAGE (full catalog: category, price, brand, stock, search, sort) ──
function renderCollection(){
  renderCategoryChecklist();
  renderSeasonChecklist();
  renderBrandChecklist();
  syncShopControls();

  const grid=document.getElementById('collectionGrid');
  const empty=document.getElementById('collectionEmptyState');
  let list=[...products];

  if(collectionStockFilter!=='all') list=list.filter(p=>productInStock(p)===collectionStockFilter);

  if(selectedCategories.length>0) list=list.filter(p=>getCats(p).some(c=>selectedCategories.includes(c)));

  if(selectedSeasons.length>0) list=list.filter(p=>{ const ss=getSeasons(p); return !ss.length || ss.some(s=>selectedSeasons.includes(s)); });

  if(selectedBrands.length>0) list=list.filter(p=>selectedBrands.includes(p.brand));

  list=list.filter(p=>{
    const minPrice=Math.min(...p.sizes.map(s=>s.price));
    return minPrice>=shopPriceMin && minPrice<=shopPriceMax;
  });

  if(shopSearchQuery){
    const q=shopSearchQuery.toLowerCase();
    list=list.filter(p=>matchesFragrance(p,q));
  }

  if(shopSortMode==='price_asc') list.sort((a,b)=>Math.min(...a.sizes.map(s=>s.price))-Math.min(...b.sizes.map(s=>s.price)));
  else if(shopSortMode==='price_desc') list.sort((a,b)=>Math.min(...b.sizes.map(s=>s.price))-Math.min(...a.sizes.map(s=>s.price)));
  else if(shopSortMode==='name_asc') list.sort((a,b)=>a.name.localeCompare(b.name));
  else if(shopSortMode==='latest') list.sort((a,b)=>(Number(b.id)||0)-(Number(a.id)||0));

  const countEl=document.getElementById('shopResultsCount');
  if(countEl) countEl.textContent=`Showing ${list.length} of ${products.length} results`+(shopSearchQuery?' for “'+shopSearchQuery+'”':'');

  if(!list.length){ grid.innerHTML='';empty.style.display='block';return; }
  empty.style.display='none';
  setHTMLIfChanged(grid,list.map((p,idx)=>buildProductCard(p,idx)).join(''));
  list.forEach(p=>{ if(selectedSizes[p.id]===undefined) selectedSizes[p.id]=0; });
  observeReveals();
}

function syncShopControls(){
  const maxEl=document.getElementById('priceMaxInput');
  if(maxEl && document.activeElement!==maxEl){
    maxEl.value=shopPriceMax;
    const label=document.getElementById('priceCurrentLabel');
    if(label) label.textContent='৳'+shopPriceMax.toLocaleString();
  }
  const sortEl=document.getElementById('sortSelect');
  if(sortEl) sortEl.value=shopSortMode;
}

function renderCategoryChecklist(){
  const wrap=document.getElementById('categoryChecklist');
  if(!wrap) return;
  wrap.innerHTML=SHOP_CATEGORIES.map(c=>{
    const checked=selectedCategories.includes(c)?'checked':'';
    const count=products.filter(p=>getCats(p).includes(c)).length;
    return `<label class="sidebar-check"><input type="checkbox" name="category" ${checked} onchange="toggleCategoryFilter('${jsq(c)}',this)"/> ${esc(c)} <span class="scount">(${count})</span></label>`;
  }).join('');
}

function toggleCategoryFilter(cat,cb){
  if(cb.checked){ if(!selectedCategories.includes(cat)) selectedCategories.push(cat); }
  else { selectedCategories=selectedCategories.filter(c=>c!==cat); }
  renderCollection();
}

function renderSeasonChecklist(){
  const wrap=document.getElementById('seasonChecklist');
  if(!wrap) return;
  wrap.innerHTML=SHOP_SEASONS.map(s=>{
    const checked=selectedSeasons.includes(s)?'checked':'';
    return `<label class="sidebar-check"><input type="checkbox" name="season" ${checked} onchange="toggleSeasonFilter('${jsq(s)}',this)"/> ${esc(s)}</label>`;
  }).join('');
}

function toggleSeasonFilter(season,cb){
  if(cb.checked){ if(!selectedSeasons.includes(season)) selectedSeasons.push(season); }
  else { selectedSeasons=selectedSeasons.filter(s=>s!==season); }
  renderCollection();
}

function renderBrandChecklist(){
  const wrap=document.getElementById('brandChecklist');
  const btn=document.getElementById('brandSeeMoreBtn');
  if(!wrap) return;
  const allBrands=getAllBrands();
  const inUse=allBrands.filter(b=>products.some(p=>p.brand===b)||selectedBrands.includes(b));
  const brandsToShow=brandShowAll?allBrands:inUse.concat(allBrands.filter(b=>!inUse.includes(b))).slice(0,Math.max(BRAND_COLLAPSED_COUNT,Math.min(inUse.length,8)));
  wrap.innerHTML=brandsToShow.map(b=>{
    const checked=selectedBrands.includes(b)?'checked':'';
    const count=products.filter(p=>p.brand===b).length;
    return `<label class="sidebar-check"><input type="checkbox" name="brand" ${checked} onchange="toggleBrandFilter('${jsq(b)}',this)"/> ${esc(b)} <span class="scount">${count?'('+count+')':''}</span></label>`;
  }).join('');
  if(btn) btn.innerHTML=`<span class="brand-see-more-icon">${brandShowAll?'−':'+'}</span> ${brandShowAll?'See Less':'See More'}`;
}

function toggleBrandSeeMore(){
  brandShowAll=!brandShowAll;
  renderBrandChecklist();
}

function toggleBrandFilter(brand,cb){
  if(cb.checked){ if(!selectedBrands.includes(brand)) selectedBrands.push(brand); }
  else { selectedBrands=selectedBrands.filter(b=>b!==brand); }
  renderCollection();
}

let priceDebounceTimer=null;
function onPriceSliderInput(val){
  const v=Number(val)||0;
  const label=document.getElementById('priceCurrentLabel');
  if(label) label.textContent='৳'+v.toLocaleString();
  shopPriceMin=0;
  shopPriceMax=v;
  clearTimeout(priceDebounceTimer);
  priceDebounceTimer=setTimeout(renderCollection,120);
}

function applyPriceFilter(){
  shopPriceMin=0;
  shopPriceMax=Number(document.getElementById('priceMaxInput').value)||10000;
  renderCollection();
}

function applySort(){
  shopSortMode=document.getElementById('sortSelect').value;
  renderCollection();
}

function resetShopFilters(){
  collectionStockFilter='all';
  selectedCategories=[];
  selectedSeasons=[];
  selectedBrands=[];
  brandShowAll=false;
  shopPriceMin=0;
  shopPriceMax=10000;
  shopSortMode='default';
  shopSearchQuery='';
}
function clearAllFilters(){
  resetShopFilters();
  renderCollection();
  showToast('✓ Filters cleared.');
}

function renderManageGrid(){
  const grid=document.getElementById('manageGrid');
  const empty=document.getElementById('manageEmpty');
  const countEl=document.getElementById('manageCount');
  const statsEl=document.getElementById('manageStats');
  if(!grid) return;
  if(statsEl){
    if(!products.length){ statsEl.innerHTML=''; }
    else {
      const total=products.length;
      const bestsellers=products.filter(p=>p.bestseller).length;
      const outOfStock=products.filter(p=>!productInStock(p)&&!sourceBottleUnits(p)).length;
      const inStock=total-outOfStock;
      statsEl.innerHTML = `
      <div class="stat-pill"><div class="stat-pill-icon"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8 12 3 3 8v8l9 5 9-5Z"/><path d="M3 8l9 5 9-5"/><path d="M12 13v8"/></svg></div><div><div class="stat-pill-num">${total}</div><div class="stat-pill-label">Total Products</div></div></div>
      <div class="stat-pill accent-in"><div class="stat-pill-icon"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg></div><div><div class="stat-pill-num">${inStock}</div><div class="stat-pill-label">In Stock</div></div></div>
      <div class="stat-pill accent-out"><div class="stat-pill-icon"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="m9.5 9.5 5 5m0-5-5 5"/></svg></div><div><div class="stat-pill-num">${outOfStock}</div><div class="stat-pill-label">Out of Stock</div></div></div>
      <div class="stat-pill"><div class="stat-pill-icon"><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" stroke="none"><path d="M12 2.5 14.9 9l7 .6-5.3 4.6 1.6 6.9-6.2-3.7-6.2 3.7 1.6-6.9L2.1 9.6l7-.6Z"/></svg></div><div><div class="stat-pill-num">${bestsellers}</div><div class="stat-pill-label">Best Sellers</div></div></div>`;
    }
  }
  if(!products.length){ grid.innerHTML='';if(empty)empty.style.display='block';return; }
  if(empty) empty.style.display='none';
  const brandSel=brandSelectFill('pmBrandSelect');
  const shown=brandSel?products.filter(p=>((p.brand||'').trim()||'Others')===brandSel):products;
  if(countEl) countEl.textContent = products.length ? (brandSel?`${shown.length} of ${products.length} products`:`${products.length} product${products.length===1?'':'s'} in catalogue`) : '';
  const grouped=pmGrouped();
  const cb=document.getElementById('pmCollapseBtn'); if(cb) cb.style.display=grouped?'':'none';
  const tg=document.getElementById('pmGroupToggle'); if(tg) tg.querySelectorAll('button').forEach(b=>b.classList.toggle('active',(b.dataset.mode==='brand')===grouped));
  grid.classList.toggle('pm-grid',!grouped);
  grid.classList.toggle('pm-grouped',grouped);
  if(!grouped){ grid.innerHTML=shown.map(pmCardHTML).join(''); return; }
  const byBrand={};
  shown.forEach(p=>{ const b=(p.brand||'').trim()||'Others'; (byBrand[b]=byBrand[b]||[]).push(p); });
  const names=Object.keys(byBrand).sort((a,b)=>a==='Others'?1:b==='Others'?-1:a.localeCompare(b,'en',{sensitivity:'base'}));
  grid.innerHTML=names.map(b=>{
    const list=byBrand[b].slice().sort((x,y)=>String(x.name||'').localeCompare(String(y.name||''),'en',{sensitivity:'base'}));
    const oos=list.filter(p=>!productInStock(p)&&!sourceBottleUnits(p)).length;
    return `<details class="pm-brand-group" open><summary class="pm-brand-head"><span class="pm-brand-badge">${esc(b.charAt(0).toUpperCase())}</span><span class="pm-brand-name">${esc(b)}</span><span class="pm-brand-count">${list.length} perfume${list.length===1?'':'s'}</span>${oos?`<span class="pm-brand-oos">${oos} out of stock</span>`:''}<span class="pm-brand-chev"></span></summary><div class="pm-grid">${list.map(pmCardHTML).join('')}</div></details>`;
  }).join('');
}
const pmReorder={};
function pmGrouped(){ try{ return localStorage.getItem('essentra_pm_group')==='brand'; }catch(e){ return false; } }
function brandSelectFill(id,catalogue=products){
  const sel=document.getElementById(id); if(!sel) return '';
  const cur=sel.value, cnt={};
  catalogue.forEach(p=>{ const b=(p.brand||'').trim()||'Others'; cnt[b]=(cnt[b]||0)+1; });
  const names=Object.keys(cnt).sort((a,b)=>a==='Others'?1:b==='Others'?-1:a.localeCompare(b,'en',{sensitivity:'base'}));
  sel.innerHTML='<option value="">All brands</option>'+names.map(b=>`<option value="${esc(b)}">${esc(b)} (${cnt[b]})</option>`).join('');
  sel.value=names.includes(cur)?cur:'';
  return sel.value;
}
function pmToggleAll(){
  const ds=[...document.querySelectorAll('#manageGrid details.pm-brand-group')]; if(!ds.length) return;
  const open=ds.some(d=>d.open); ds.forEach(d=>d.open=!open);
  const b=document.getElementById('pmCollapseBtn'); if(b) b.textContent=open?'Expand all':'Collapse all';
}
function setPmGroup(mode){ try{ localStorage.setItem('essentra_pm_group',mode==='brand'?'brand':'flat'); }catch(e){} renderManageGrid(); }
function pmToggleReorder(id){ pmReorder[id]=!pmReorder[id]; renderManageGrid(); }
function pmMoveSize(id,i,dir){
  const p=products.find(x=>x.id===id); if(!p||!p.sizes) return;
  const j=i+dir; if(j<0||j>=p.sizes.length) return;
  const t=p.sizes[i]; p.sizes[i]=p.sizes[j]; p.sizes[j]=t;
  syncProducts(); renderProducts(); renderCollection(); renderManageGrid();
}
function pmSortSizes(id){
  const p=products.find(x=>x.id===id); if(!p||!p.sizes) return;
  p.sizes=p.sizes.map((s,i)=>({s,i})).sort((a,b)=>((a.s.intact?1:0)-(b.s.intact?1:0))||((parseFloat(a.s.ml)||0)-(parseFloat(b.s.ml)||0))||(a.i-b.i)).map(x=>x.s);
  syncProducts(); renderProducts(); renderCollection(); renderManageGrid();
  showToast('✓ Sizes sorted by ML.','success');
}
function pmCardHTML(p){
    const sizes=(p.sizes&&p.sizes.length)?p.sizes:[];
    const reorder=!!pmReorder[p.id];
    const inStock=productInStock(p)||sourceBottleUnits(p)>0;
    const statusBadge = !inStock
      ? '<span class="badge badge-out">Out of Stock</span>'
      : '<span class="badge badge-in">In Stock</span>';
    return `
    <div class="pm-card" data-pid="${jsId(p.id)}">
      <div class="pm-card-img">
        ${p.photo?`<img alt="" src="${esc(safeImg(p.photo))}"/>`:'<div class="pm-card-img-placeholder"><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.4"/><path d="m21 16-5-5-4 4-3-3-5 5"/></svg></div>'}
        <div class="pm-card-badge">${statusBadge}</div>
      </div>
      <div class="pm-card-body">
        <div class="pm-card-brand">${esc(p.brand)||'Others'}${p.bestseller?' <span class="badge badge-star" style="padding:.15rem .45rem">★ Best Seller</span>':''}${productDiscountPct(p)>0?` <span class="badge badge-in" style="padding:.15rem .45rem">${productDiscountPct(p)}% OFF</span>`:''}</div>
        <div class="pm-card-name">${esc(p.name)||'Untitled'}</div>
        <div class="pm-sizes">${sizes.map((s,i)=>{
          const st=Number(s.stock)||0;
          const level=st<=0?'empty':st<=5?'low':'ready';
          const mv=reorder?`<span class="pm-chip-mv"><button type="button" aria-label="Move left" ${i===0?'disabled':''} onclick="pmMoveSize(${jsIdL(p.id)},${i},-1)">‹</button><button type="button" aria-label="Move right" ${i===sizes.length-1?'disabled':''} onclick="pmMoveSize(${jsIdL(p.id)},${i},1)">›</button></span>`:'';
          return `<span class="pm-size-chip">${sizeLabel(s)} · ৳${esc(s.price)} · <span class="stock-count ${level}">${st} in stock</span>${mv}</span>`;
        }).join('')}</div>${reorder?`<div class="pm-reorder-bar"><button type="button" class="pm-mini" onclick="pmSortSizes(${jsIdL(p.id)})">Sort by ML</button><button type="button" class="pm-mini" onclick="pmToggleReorder(${jsIdL(p.id)})">Done</button></div>`:''}
        <div class="pm-card-actions">
          <button class="pm-btn" onclick="editProduct(${jsIdL(p.id)})"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>Edit</button>
          <button class="pm-btn" onclick="pmToggleReorder(${jsIdL(p.id)})" title="Reorder sizes"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 4v16M7 4 3.5 7.5M7 4l3.5 3.5M17 20V4M17 20l-3.5-3.5M17 20l3.5-3.5"/></svg>Sizes</button>
          <button class="pm-btn danger" onclick="deleteProduct(${jsIdL(p.id)})"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>Delete</button>
        </div>
      </div>
    </div>`;
}

function clearAllProducts(){
  if(!confirm('This will permanently remove ALL products from the catalogue. Continue?')) return;
  products=[];
  syncProducts();
  cart=[]; saveCart(); renderCart();
  renderProducts(); renderCollection(); renderManageGrid(); renderInventory();
  showToast('✓ All products cleared. Catalogue is fresh.','success');
}

function deleteProduct(id){
  const prod=products.find(p=>p.id===id);
  if(!confirm('Remove '+(prod?'“'+prod.name+'”':'this product')+'?')) return;
  products=products.filter(p=>p.id!==id); syncProducts();
  // also drop it from the current cart so checkout can't hit a ghost item
  if(cart.some(i=>i.id===id)){ cart=cart.filter(i=>i.id!==id); saveCart(); renderCart(); }
  renderProducts(); renderCollection(); renderManageGrid(); renderInventory();
  showToast('✓ '+(prod?'“'+prod.name+'”':'Product')+' removed.','success');
}

// ── MODAL ────────────────────────────────────────────────────────────────────
// ── RECENTLY VIEWED ("Decants You Looked At") — separate history per account ──
// Customer → saved inside their own user record  (Supabase table: users → data.recentViewed)
// Admin    → saved inside the admin record       (Supabase table: admin_creds → data.recentViewed)
// Guest    → this browser only (never uploaded)  (localStorage: essentra_recent_guest)
function getRecentOwner(){
  if(session && session.type==='admin') return {kind:'admin', obj:adminCreds};
  if(session && session.type==='customer'){
    const u=users.find(x=>x.email===session.email);
    if(u) return {kind:'customer', obj:u};
  }
  return {kind:'guest', obj:null};
}
function getRecentIds(){
  const o=getRecentOwner();
  if(o.kind==='guest'){ const r=load(RECENT_KEY_GUEST); return Array.isArray(r)?r:[]; }
  return Array.isArray(o.obj.recentViewed)?o.obj.recentViewed:[];
}
function setRecentIds(ids){
  const o=getRecentOwner();
  if(o.kind==='guest'){ save(RECENT_KEY_GUEST,ids); return; }
  o.obj.recentViewed=ids;
  if(o.kind==='admin') syncAdminCredsCloud(); else syncUsersCloud();
}
function recordRecentlyViewed(id){
  const ids=getRecentIds().filter(x=>x!==id); ids.unshift(id);
  setRecentIds(ids.slice(0,RECENT_MAX));
  renderRecentlyViewed();
}
function clearRecentlyViewed(){ setRecentIds([]); renderRecentlyViewed(); }
function renderRecentlyViewed(){
  const sec=document.getElementById('recentSection'), grid=document.getElementById('recentGrid');
  if(!sec||!grid) return;
  const list=getRecentIds().map(id=>products.find(p=>p.id===id)).filter(Boolean);
  if(!list.length){ sec.style.display='none'; grid.innerHTML=''; return; }
  sec.style.display='';
  setHTMLIfChanged(grid,list.map((p,idx)=>{
    const sizes=(p.sizes||[]).slice().sort((a,b)=>sizeSale(a,p)-sizeSale(b,p));
    const cheapest=sizes.find(size=>Number(size.stock)>0)||sizes[0]||{price:0};
    const img=p.photo?`<img class="card-img" src="${esc(safeImg(p.photo))}" alt="${esc(p.name||'Fragrance')}" width="300" height="400" loading="lazy" decoding="async"/>`:`<div class="product-img-placeholder">${BOTTLE_SVG}</div>`;
    return `<div class="product-card reveal" style="transition-delay:${Math.min(idx*70,420)}ms">
      <div class="card-image-wrap" onclick="openModal(${jsIdL(p.id)})">${img}${productImageBadgeHTML(p,cheapest)}</div>
      <div class="card-body">
        <div class="card-brand">${esc(p.brand)||'Others'}</div>
        <div class="card-name" onclick="openModal(${jsIdL(p.id)})">${esc(p.name)||'Untitled Fragrance'}</div>
        <div class="card-footer"><div class="card-price">From ${priceHTML(cheapest,0,p)}</div></div>
      </div>
    </div>`;
  }).join(''));
  observeReveals(grid);
}
function positionProductPreview(){
  const overlay=document.getElementById('productModal');
  if(!overlay.classList.contains('open'))return;
  const bottom=document.getElementById('siteHeader').getBoundingClientRect().bottom;
  overlay.style.setProperty('--preview-top',innerWidth>760?Math.max(0,bottom)+'px':'0px');
}
window.addEventListener('resize',positionProductPreview);
document.getElementById('siteHeader').addEventListener('click',e=>{
  if(e.target.closest('a,button') && document.getElementById('productModal').classList.contains('open')) closeModal();
},true);
document.getElementById('siteHeader').addEventListener('submit',()=>{
  if(document.getElementById('productModal').classList.contains('open')) closeModal();
},true);
function renderModalLogo(brand){
  const logo=document.getElementById('modalBrandLogo');
  const src=brandLogo(brand);
  const link=document.getElementById('modalBrandLink');
  link.value=brand;
  link.setAttribute('aria-label','Shop all '+brand+' perfumes');
  link.hidden=!brand;
  logo.hidden=!src;
  link.querySelector('span').textContent=brand;
  logo.onerror=()=>{logo.hidden=true};
  if(src)logo.setAttribute('src',src);
  else logo.removeAttribute('src');
}
function openModal(id){
  const p=products.find(pr=>pr.id===id); if(!p) return;
  recordRecentlyViewed(id);
  currentModalProduct=p; currentModalSizeIdx=0;
  document.getElementById('modalQty').value=1;
  document.getElementById('previewTrail').textContent=' / '+[getCats(p)[0],p.name].filter(Boolean).join(' / ');
  document.getElementById('modalBrand').textContent=p.brand;
  document.getElementById('modalName').textContent=p.name;
  renderModalLogo(p.brand);
  const _d=document.getElementById('modalDesc'); _d.textContent=p.desc||''; document.getElementById('modalDescWrap').style.display=p.desc?'':'none';

  // Badges row: SKU, stock status, category, fragrance type
  const totalStock=(p.sizes||[]).reduce((s,sz)=>s+(Number(sz.stock)||0),0);
  const inStock=totalStock>0;
  const sku='F-'+String(p.id).padStart(4,'0');
  let badgesHTML=`<span class="modal-badge modal-badge-stock${inStock?'':' oos'}"><i></i>${inStock?'In Stock':'Out of Stock'}</span>`;
  getCats(p).forEach(c=>{ badgesHTML+=`<span class="modal-badge modal-badge-tag">${esc(c)}</span>`; });
  if(p.type) badgesHTML+=`<span class="modal-badge modal-badge-tag">${esc(TYPE_LABELS[p.type])||esc(p.type)}</span>`;
  badgesHTML+=`<span class="modal-badge modal-badge-sku">${esc(sku)}</span>`;
  if(p.batch) badgesHTML+=`<span class="modal-badge modal-badge-tag">Batch: ${esc(String(p.batch))}</span>`;
  document.getElementById('modalBadges').innerHTML=badgesHTML;

  // Notes: Top / Heart / Base rendered as centered text within individual tier cards
  const notesGridEl=document.getElementById('modalNotesGrid');
  let notesMap={top:p.topNotes||'',heart:p.middleNotes||'',base:p.baseNotes||''};
  if(!notesMap.top&&!notesMap.heart&&!notesMap.base&&p.notes){
    notesMap=parseLegacyNotes(p.notes);
  }
  const noteCols=[['top','Top'],['heart','Heart'],['base','Base']].filter(([k])=>notesMap[k]);
  const chips=t=>String(t).split(/[,;·\n]+/).map(x=>x.trim()).filter(Boolean).map(x=>`<span class="qv-chip">${esc(x)}</span>`).join('');
  if(noteCols.length){
    notesGridEl.innerHTML=noteCols.map(([k,label])=>`<div class="qv-note"><div class="qv-note-label">${esc(label)}</div><div class="qv-note-chips">${chips(notesMap[k])}</div></div>`).join('');
    notesGridEl.hidden=false;
  } else if(p.notes){
    notesGridEl.innerHTML=`<div class="qv-note"><div class="qv-note-label">Notes</div><div class="qv-note-chips">${chips(p.notes)}</div></div>`;
    notesGridEl.hidden=false;
  } else {
    notesGridEl.innerHTML='';
    notesGridEl.hidden=true;
  }
  document.getElementById('modalNotesWrap').style.display=notesGridEl.hidden?'none':'';
  const imgEl=document.getElementById('modalImg');
  imgEl.innerHTML=(p.photo?`<img src="${esc(safeImg(p.photo))}" alt=""/>`:`<div class="modal-img-ph">${BOTTLE_SVG}</div>`)+productImageBadgeHTML(p,null)+wishHeartHTML(p.id);
  imgEl.classList.toggle('has-photo',!!p.photo);
  currentModalSizeIdx = p.sizes.findIndex(s=>Number(s.stock)>0);
  if(currentModalSizeIdx<0) currentModalSizeIdx=0;
  modalAtomizerOn=false;
  document.getElementById('modalSizes').innerHTML=p.sizes.map((s,i)=>{
    const oos=!(Number(s.stock)>0);
    return `<button type="button" aria-pressed="${i===currentModalSizeIdx}" class="modal-size-chip${i===currentModalSizeIdx?' selected':''}${oos?' modal-size-chip-oos':''}" ${oos?'disabled':''} onclick="selModalSize(${i},this)"><span aria-hidden="true" class="sample-stage"><span class="sample-vial" style="--glass-height:${Math.min(69,21+Math.sqrt(Number(s.ml)||1)*7)}px"><i class="sample-cap"></i><i class="sample-glass"><i class="sample-liquid"></i></i><i class="sample-stream"></i></span></span><span class="msc-ml">${esc(s.ml)} ml</span>${s.intact?'<span class="msc-sealed">Intact</span>':''}<span class="msc-price">${oos?'Sold out':'৳'+(sizeSale(s,p)).toLocaleString()}</span>${Number(s.ml)>0?'<small>≈৳'+Math.round(sizeSale(s,p)/s.ml)+'/ml</small>':''}</button>`;
  }).join('');
  renderModalAtomizer();
  updateModalPrice();
  document.getElementById('productModal').classList.add('open');
  positionProductPreview();
  document.body.style.overflow='hidden';
  resetScrollIn(document.getElementById('productModal'));
  requestAnimationFrame(()=>resetScrollIn(document.getElementById('productModal')));
  setTimeout(()=>resetScrollIn(document.getElementById('productModal')),60);
}
function selModalSize(idx,btn){
  currentModalSizeIdx=idx;
  document.getElementById('modalQty').value=1;
  document.querySelectorAll('.modal-size-chip').forEach(c=>{c.classList.toggle('selected',c===btn);c.setAttribute('aria-pressed',String(c===btn))});
  modalAtomizerOn=false;          // atomizer is per-size and always opt-in
  renderModalAtomizer(); updateModalPrice();
}
function renderModalAtomizer(){
  const wrap=document.getElementById('modalAtomizerWrap'), box=document.getElementById('modalAtomizer');
  if(!wrap||!box) return;
  const s=currentModalProduct && currentModalProduct.sizes ? currentModalProduct.sizes[currentModalSizeIdx] : null;
  const a=s&&!s.intact?getAtomizerForMl(s.ml):null;
  if(!a){ wrap.style.display='none'; box.innerHTML=''; modalAtomizerOn=false; return; }
  wrap.style.display='';
  box.innerHTML=`<button type="button" class="atz-card${modalAtomizerOn?' on':''}" aria-pressed="${modalAtomizerOn?'true':'false'}" onclick="toggleModalAtomizer()">
    <span class="atz-img">${a.photo?`<img alt="" src="${esc(a.photo)}"/>`:ATOMIZER_SVG}</span>
    <span class="atz-info"><span class="atz-title">${esc(a.ml)}ml Premium Atomizer</span><span class="atz-note">Optional extra · discounts don't apply</span></span>
    <span class="atz-price">+৳${Math.round(Number(a.price)||0).toLocaleString()}</span>
    <span class="atz-check" aria-hidden="true">${modalAtomizerOn?'✓':'+'}</span>
  </button>`;
}
function toggleModalAtomizer(){ modalAtomizerOn=!modalAtomizerOn; renderModalAtomizer(); updateModalPrice(); }
function updateSizeBadge(container,s,p){
  const badge=container?.querySelector('.disc-badge');
  if(!badge)return;
  const label=productImageBadge(s,p);
  badge.classList.toggle('sold-out-badge',label==='Sold out');
  badge.hidden=!label;
  badge.textContent=label;
}
function deliveryPreview(spend,merch,expanded){
  const threshold=Math.max(0,Number(settings.freeabove)||0);
  const tiers=offerTiers();
  const milestones=tiers.map(({min,pct,cap})=>({min,value:merch,label:pct+'% off perfumes',detail:'Perfume subtotal from '+csMoney(min)+(cap?' · Up to '+csMoney(cap):'')}));
  if(threshold)milestones.push({min:threshold,value:spend,label:'Free delivery',detail:'From '+csMoney(threshold)+' after discounts'});
  milestones.sort((a,b)=>a.min-b.min);
  const unlocked=milestones.filter(m=>m.value>=m.min).length;
  const summary=threshold?'Free delivery from '+csMoney(threshold)+' · See offers':tiers.length?'Delivery & offers':'Delivery & fees';
  const row=(label,detail,amount,reached=false)=>`<div class="delivery-row${reached?' reached':''}"><span>${label}<small>${detail}</small></span><b>${amount}</b></div>`;
  const progress=milestones.map(m=>`<span class="${m.value>=m.min?'reached':''}"><i style="--fill:${Math.max(0,Math.min(100,100*m.value/m.min))}%"></i>${csMoney(m.min)}</span>`).join('');
  const offers=milestones.map(m=>row(m.label,m.detail,m.value>=m.min?'✓ Unlocked':csMoney(m.min-m.value)+' to go',m.value>=m.min)).join('');
  return `<details class="delivery-offers" ${expanded?'open':''}><summary>${summary}</summary>
    ${tiers.length?'<p>Based on your bag plus this selection. The best eligible offer applies. Extra atomizers don’t earn a discount.</p>':''}
    ${milestones.length?`<div class="milestone-head"><strong>Offers</strong><span>${unlocked} of ${milestones.length} unlocked</span></div>
    <div class="milestone-track" aria-hidden="true">${progress}</div>${offers}`:''}
    ${row('Inside Dhaka','Delivery fee',csMoney(calcDelivery(spend,'inside')))}
    ${row('Outside Dhaka','Delivery fee',csMoney(calcDelivery(spend,'outside')))}</details>`;
}
function updateModalPrice(){
  const s=currentModalProduct.sizes[currentModalSizeIdx];
  document.getElementById('modalSelectedSize').textContent=s.ml+' ml'+(s.intact?' · Intact':'');
  document.getElementById('sprayEstimate').textContent=s.intact?'':Math.round(Number(s.ml)*15)+'+ sprays';
  updateSizeBadge(document.getElementById('modalImg'),s,currentModalProduct);
  const atz=modalAtomizerOn?getAtomizerForMl(s.ml):null;
  document.getElementById('modalPrice').innerHTML = atz
    ? `৳${(sizeSale(s,currentModalProduct)+Math.round(Number(atz.price)||0)).toLocaleString()} <span style="font-size:.68rem;font-weight:500;color:var(--muted)">with atomizer</span>`
    : priceHTML(s,0,currentModalProduct);
  const addBtn=document.querySelector('.modal-add');
  const hasStock=Number(s.stock)>0;
  document.getElementById('modalBuy').disabled=!hasStock;
  document.getElementById('modalAvailability').textContent='Availability: '+(hasStock?'In stock':'Out of stock');
  const offer=document.getElementById('purchaseOffers');
  const unit=sizeSale(s,currentModalProduct)/Number(s.ml);
  const quantity=hasStock?(Number(document.getElementById('modalQty').value)||1):0;
  const merch=cartMerchSubtotal()+sizeSale(s,currentModalProduct)*quantity;
  const subtotal=cart.reduce((sum,item)=>sum+item.qty*item.price,0)+(sizeSale(s,currentModalProduct)+Number(atz?.price||0))*quantity;
  const spend=subtotal-getTierDiscount(merch).amount;
  const related=products.filter(p=>p.id!==currentModalProduct.id && getCats(p).some(c=>getCats(currentModalProduct).includes(c))&&p.sizes.some(x=>x.stock>0)).slice(0,3);


  const baseline=currentModalProduct.sizes.filter(x=>!x.intact&&Number(x.ml)>0).sort((a,b)=>Number(a.ml)-Number(b.ml))[0];
  const saving=baseline?Math.round(100*(1-unit/(sizeSale(baseline,currentModalProduct)/Number(baseline.ml)))):0;
  const expanded=offer.querySelector('.delivery-offers')?.open??true;
  offer.innerHTML=deliveryPreview(spend,merch,expanded)+
    (hasStock?'<div class="size-value"><small>◇ &nbsp; Size value</small>'+esc(s.ml)+' ml = ৳'+Math.round(unit)+'/ml'+(saving>0?', saves '+saving+'% vs '+esc(baseline.ml)+' ml':'')+'</div>':'')+
    '<div class="offer-actions"><button onclick="sharePreview()">↗ Share</button></div>'+
    (related.length?'<h3>Pairs well with</h3>'+related.map(p=>'<div class="pair-row"><img alt="" src="'+esc(safeImg(p.photo))+'"><label>'+esc(p.name)+'<select aria-label="Size for '+esc(p.name)+'">'+p.sizes.map((x,i)=>x.stock>0?'<option value="'+i+'">'+esc(x.ml)+' ml · ৳'+sizeSale(x,p)+'</option>':'').join('')+'</select></label><button onclick="addFromPair('+jsIdL(p.id)+',this)">Add</button></div>').join(''):'');

  if(addBtn){
    addBtn.disabled=!hasStock;
    addBtn.textContent=hasStock?'Add to Cart':'Out of Stock';
    addBtn.style.opacity=hasStock?'':'.4';
    addBtn.style.cursor=hasStock?'':'not-allowed';
  }
}
function closeModal(){ document.getElementById('productModal').classList.remove('open');document.body.style.overflow=''; resetScrollIn(document.getElementById('productModal')); }
async function sharePreview(){
  const p=currentModalProduct,url=new URL('/collection',location.origin);url.searchParams.set('perfume',p.id);
  try{if(navigator.share)await navigator.share({title:p.name,url:url.href});else{await navigator.clipboard.writeText(url.href);showToast('Product link copied.')}}catch(e){if(e.name!=='AbortError')showToast('Could not share this link.')}
}
const sharedPerfumeId=new URLSearchParams(location.search).get('perfume');
if(sharedPerfumeId){
  document.addEventListener('DOMContentLoaded',()=>openFeaturedPerfume(sharedPerfumeId),{once:true});
}
function addFromPair(id,button){
  const product=products.find(p=>p.id===id);
  if(product)addToCart(product,product.sizes[Number(button.parentElement.querySelector('select').value)]);
  updateModalPrice();
}
function stepModalQty(delta){
  const size=currentModalProduct.sizes[currentModalSizeIdx];
  const quantity=document.getElementById('modalQty');
  quantity.value=Math.max(1,Math.min(Number(size.stock)||1,Number(quantity.value)+delta));
  updateModalPrice();
}
function addModalToCart(buyNow=false){
  const s=currentModalProduct.sizes[currentModalSizeIdx];
  if(!s || !(Number(s.stock)>0)){ showToast('This size is out of stock.'); return; }
  if(addToCart(currentModalProduct,s,modalAtomizerOn?getAtomizerForMl(s.ml):null,Number(document.getElementById('modalQty').value)||1)){
    closeModal();
    if(buyNow){openCheckout();return}
  }
}

// ── CART ─────────────────────────────────────────────────────────────────────
function addFromCard(id,button){
  const p=products.find(pr=>pr.id===id); if(!p) return;
  const picker=button?.closest('.product-card')?.querySelector('.size-select');
  const idx=picker?Number(picker.value):(selectedSizes[id]||0);
  const size=p.sizes[idx];
  if(!size || !(Number(size.stock)>0)){ showToast('This size is out of stock.'); return; }
  addToCart(p,size);
}
function addToCart(product,size,atomizer,quantity=1){
  const key=`${product.id}_${size.ml}`;
  const avail=Number(size.stock)||0;
  const ex=cart.find(i=>i.key===key);
  if(ex){
    if(ex.qty+quantity>avail){ showToast('No more stock available for this size.'); return; }
    ex.qty+=quantity;
  } else {
    if(avail<quantity){ showToast('This size is out of stock.'); return; }
    cart.push({key,id:product.id,name:product.name,brand:product.brand,ml:size.ml,price:sizeSale(size,product),photo:product.photo||null,qty:quantity,intact:!!size.intact});
  }
  if(atomizer) addAtomizerLine(product,size,atomizer,quantity);
  saveCart(); renderCart();
  showToast(`✓ ${product.name} (${size.ml}ml) added${atomizer?' with premium atomizer':''}.`);
  return true;
}
// Atomizer is its own cart line (full price, no discount) linked to the perfume line by key
function addAtomizerLine(product,size,a,quantity=1){
  const key=`${product.id}_${size.ml}_atz`;
  const ex=cart.find(i=>i.key===key);
  if(ex){ ex.qty+=quantity; return; }
  cart.push({key,id:product.id,atomizer:true,atomizerId:a.id,name:`Premium Atomizer — ${product.name}`,brand:'Extra',ml:a.ml,price:Math.round(Number(a.price)||0),photo:a.photo||null,qty:quantity});
}
function updateQty(key,delta){
  const item=cart.find(i=>i.key===key);
  if(!item) return;
  if(delta>0 && !item.atomizer){
    const prod=products.find(pr=>pr.id===item.id);
    const size=prod && prod.sizes ? prod.sizes.find(s=>String(s.ml)===String(item.ml)) : null;
    const avail=size?(Number(size.stock)||0):Infinity;
    if(item.qty+delta>avail){ showToast('No more stock available for this size.'); return; }
  }
  item.qty+=delta;
  if(item.qty<=0) cart=cart.filter(i=>i.key!==key && i.key!==key+'_atz');
  saveCart(); renderCart();
}
function removeFromCart(key){ cart=cart.filter(i=>i.key!==key && i.key!==key+'_atz');saveCart();renderCart();showToast('Item removed from cart.','info'); }

function renderCart(){
  refreshAtomizerLines(); refreshCartPrices();
  const subtotal=cart.reduce((s,i)=>s+i.price*i.qty,0);
  const tier=getTierDiscount(cartMerchSubtotal());
  const savings=document.getElementById('cartSavings');
  savings.style.display=tier.amount?'flex':'none';
  savings.firstElementChild.textContent='Fragrance savings ('+tier.pct+'%)';
  savings.lastElementChild.textContent='−'+csMoney(tier.amount);
  const delivery=cart.length?calcDelivery(subtotal-tier.amount,'inside'):0;
  const total=subtotal-tier.amount+(cart.length?delivery:0);
  const count=cart.reduce((n,i)=>n+(Number(i.qty)||0),0);
  const cartCountEl=document.getElementById('cartCount');
  if(cartCountEl.textContent!==String(count)){
    cartCountEl.textContent=count;
    cartCountEl.classList.remove('badge-bump');
    void cartCountEl.offsetWidth;
    cartCountEl.classList.add('badge-bump');
  }
  document.getElementById('cartSubtotal').textContent=`৳ ${subtotal.toLocaleString()}`;
  const fa=Number(settings.freeabove)||0;
  if(cart.length && fa>0 && subtotal-tier.amount>=fa){
    document.getElementById('deliveryAmt').textContent='FREE';
    document.getElementById('deliveryLabel').textContent='Delivery';
  } else if(cart.length){
    document.getElementById('deliveryAmt').textContent=`from ৳ ${delivery}`;
    document.getElementById('deliveryLabel').textContent='Delivery';
  } else {
    document.getElementById('deliveryAmt').textContent='৳ —';
  }
  document.getElementById('cartTotal').textContent=`৳ ${total.toLocaleString()}`;
  document.getElementById('bagOffers').innerHTML=cart.length?shoppingOffers(subtotal,cartMerchSubtotal()):'';
  document.getElementById('bagRelated').innerHTML=cart.length?bagRecommendations():'';
  if(document.getElementById('checkoutOverlay').classList.contains('open'))renderCheckoutSummary();
  const el=document.getElementById('cartItems');
  if(!cart.length){ el.innerHTML='<div class="cart-empty">Your cart is empty.<br/>Explore our collection.</div>';return; }
  el.innerHTML=cart.map(i=>`
    <div class="cart-item">
      <div class="cart-item-img">${itemImgTag(i,'🧴')}</div>
      <div class="cart-item-info">
        <div class="cart-item-name">${esc(i.name)}</div>
        <div class="cart-item-size">${esc(i.brand)} · ${esc(i.ml)}ml${i.atomizer?'':i.intact?' · Intact':' · Decant'}</div>
        <div class="cart-item-price">৳ ${(i.price*i.qty).toLocaleString()}</div>
        <div class="cart-item-qty">
          <button class="qty-btn" onclick="updateQty('${jsId(i.key)}',-1)">−</button>
          <span class="qty-val">${esc(i.qty)}</span>
          <button class="qty-btn" onclick="updateQty('${jsId(i.key)}',1)">+</button>
        </div>
      </div>
      <button class="cart-item-remove" onclick="removeFromCart('${jsId(i.key)}')">Remove</button>
    </div>`).join('');
}
function shoppingOffers(subtotal,merch){
  const offer=getTierDiscount(merch);
  const free=Number(settings.freeabove)||0;
  const goals=[
    ...(free>0?[{text:'Free delivery',remaining:Math.max(0,free-(subtotal-offer.amount)), target:free}]:[]),
    ...offerTiers().map(t=>({text:t.pct+'% off perfumes'+(t.cap?' · Up to '+csMoney(t.cap):''),remaining:Math.max(0,t.min-merch),target:t.min}))
  ];
  if(!goals.length)return '';
  const unlocked=goals.filter(g=>!g.remaining).length;
  const progress=100*goals.reduce((sum,g)=>sum+1-g.remaining/g.target,0)/goals.length;
  return `<section class="bag-offers"><header><strong>Offers</strong><span>${unlocked} of ${goals.length} unlocked</span></header>
    <progress max="100" value="${progress}" aria-label="Offer progress"></progress>
    ${goals.map(g=>`<div><span>${g.text} <small>from ${csMoney(g.target)}</small></span><span>${g.remaining?csMoney(g.remaining)+' to go':'✓ Unlocked'}</span></div>`).join('')}
    </section>`;
}
function bagRecommendations(){
  const perfume=cart.find(i=>!i.atomizer);
  if(!perfume)return '';
  const candidates=products.filter(p=>!p.hidden&&!cart.some(i=>i.id===p.id)&&p.sizes?.some(s=>Number(s.stock)>0&&!s.intact));
  candidates.sort((a,b)=>Number(b.brand===perfume.brand)-Number(a.brand===perfume.brand));
  const related=candidates.slice(0,2);
  if(!related.length)return '';
  return `<section class="bag-related"><h3>Discover more fragrances</h3>${related.map(p=>`
    <div class="bag-recommendation">
      <div class="bag-recommendation-image">${itemImgTag(p,'')}</div>
      <div class="bag-recommendation-details"><strong>${esc(p.name)}</strong><small>${esc(p.brand)}</small>
        <select aria-label="Size for ${esc(p.name)}">${p.sizes.map((s,i)=>Number(s.stock)>0&&!s.intact?`<option value="${i}">${esc(s.ml)} ml · ${csMoney(sizeSale(s,p))}</option>`:'').join('')}</select></div>
      <button type="button" data-product="${esc(p.id)}" onclick="addBagRecommendation(this)">Add</button>
    </div>`).join('')}</section>`;
}
function addBagRecommendation(button){
  const product=products.find(p=>String(p.id)===button.dataset.product);
  const size=product?.sizes[Number(button.parentElement.querySelector('select').value)];
  if(size)addToCart(product,size);
}
function toggleCart(){ document.getElementById('cartSidebar').classList.toggle('open'); }

// ── CHECKOUT ─────────────────────────────────────────────────────────────────
async function openCheckout(){
  if(!cart.length){ showToast('Your cart is empty.'); return; }
  let member=null;
  try{ member=await getMembershipCustomer(); }catch(e){ console.error('Membership check failed',e); }
  if(!member){ openMembershipGate(); return; }
  session={type:'customer',email:member.profile.email,name:member.profile.full_name,authUserId:member.profile.id}; saveSession();
  const cartSidebar=document.getElementById('cartSidebar'); if(cartSidebar.classList.contains('open')) cartSidebar.classList.remove('open');
  updateDeliveryZoneLabels();
  coInitLocation();
  document.getElementById('checkoutMain').style.display='';
  document.getElementById('orderSuccess').style.display='none';
  renderCheckoutSummary();
  updatePaymentInstructions();
  if(session && session.type==='customer'){
    const user=users.find(u=>u.email===session.email);
    if(user){
      if(!document.getElementById('co-name').value) document.getElementById('co-name').value=user.name||'';
      if(!document.getElementById('co-phone').value) document.getElementById('co-phone').value=user.phone||'';
      if(!document.getElementById('co-email').value) document.getElementById('co-email').value=user.email||'';
    }
  }
  document.getElementById('checkoutOverlay').classList.add('open');
  document.getElementById('checkoutOverlay').scrollTop=0;
  document.body.style.overflow='hidden';
}
function closeCheckout(){
  document.getElementById('checkoutOverlay').classList.remove('open');
  document.body.style.overflow='';
}

function offerConfig(){
  const config=settings.orderOffers||{};
  const tiers=Array.isArray(config.tiers)?config.tiers:[1,2].map(i=>({
    min:config['min'+i],pct:config['pct'+i],cap:config.cap??0
  })).filter(validOffer);
  return {enabled:config.enabled===true,tiers};
}
function validOffer({min,pct,cap}){
  return [min,pct,cap].every(Number.isInteger)&&min>=1&&min<=9999999&&pct>=1&&pct<=99&&cap>=0&&cap<=9999999;
}
function offerTiers(){
  const config=offerConfig();
  return config.enabled?config.tiers.filter(validOffer).sort((a,b)=>a.min-b.min):[];
}
function getTierDiscount(merch){
  const eligible=offerTiers().filter(t=>merch>=t.min).map(t=>({
    ...t,amount:Math.min(Math.round(merch*t.pct/100),t.cap||Infinity)
  }));
  eligible.sort((a,b)=>b.amount-a.amount||b.pct-a.pct||b.min-a.min);
  return eligible[0]||{pct:0,min:0,amount:0};
}
function addOrderOffer(tier={}){
  const row=document.createElement('fieldset');
  row.className='offer-tier';
  row.innerHTML=`<label>Minimum perfume subtotal (৳)<input class="form-input" type="number" min="1" max="9999999" required name="min"></label>
    <label>Discount (%)<input class="form-input" type="number" min="1" max="99" required name="pct"></label>
    <label>Discount up to (৳)<input class="form-input" type="number" min="0" max="9999999" required name="cap"><small>0 for no limit</small></label>
    <button type="button" class="report-print" onclick="this.closest('fieldset').remove()">Remove</button>`;
  for(const input of row.querySelectorAll('input'))input.value=tier[input.name]??(input.name==='cap'?0:'');
  document.getElementById('offerRows').append(row);
}
function loadOrderOffers(){
  const form=document.getElementById('orderOffersForm');
  const config=offerConfig();
  form.elements.enabled.checked=config.enabled;
  document.getElementById('offerRows').replaceChildren();
  config.tiers.forEach(addOrderOffer);
  document.getElementById('offerStatus').textContent='';
  document.getElementById('offerShipping').textContent=Number(settings.freeabove)>0?
    'Free delivery starts at '+csMoney(settings.freeabove)+' after discounts.':'Free delivery is off.';
}
async function saveOrderOffers(event){
  event.preventDefault();
  if(!isAdminSession())return;
  const form=event.currentTarget, status=document.getElementById('offerStatus');
  const tiers=[...form.querySelectorAll('.offer-tier')].map(row=>Object.fromEntries(
    [...row.querySelectorAll('input')].map(input=>[input.name,input.valueAsNumber])
  ));
  if(!tiers.every(validOffer)||new Set(tiers.map(t=>t.min)).size!==tiers.length){
    status.textContent='Use a different minimum subtotal for each offer and enter valid amounts.';
    return;
  }
  const next={enabled:form.elements.enabled.checked&&tiers.length>0,tiers};
  const button=form.querySelector('button[type=submit]');
  if(button.disabled)return;
  button.disabled=true;
  status.textContent='Saving…';
  try{
    await cloudReady;
    if(!cloudOK.settings||!isAdminSession())throw Error();
    const {error}=await sb.rpc('set_order_offers',{offers:next});
    if(error)throw error;
    settings.orderOffers=next;
    form.elements.enabled.checked=next.enabled;
    save('essentra_settings',settings);
    renderCart();
    status.textContent=next.enabled?'Offers saved and active.':'Offers saved and turned off.';
  }catch{status.textContent='Could not save offers. Please try again.'}
  finally{button.disabled=false}
}
function couponUsedCount(code){ return orders.filter(o=>o.coupon&&o.coupon.code===code).length; }
function couponExhausted(c){ const lim=Number(c.limit)||0; return lim>0 && couponUsedCount(c.code)>=lim; }
// returns error string, or '' if the coupon can be used right now
function couponError(c,subtotal){
  if(!c||!c.active||couponExhausted(c)) return 'Invalid or inactive coupon code.';
  if(c.min && subtotal<c.min) return `This coupon requires a minimum order of ৳${c.min.toLocaleString()}.`;
  if(c.newOnly){
    if(!(session && session.type==='customer')) return 'Please sign in with a new account to use this coupon.';
    const email=session.email;
    if(orders.some(o=>o.customerEmail===email)) return 'This coupon is only for your first order after creating an account.';
  }
  return '';
}
function ensureWelcomeCoupon(){
  if(settings.welcomeSeeded || coupons.some(c=>c.code==='WELCOME10')) return;
  settings.welcomeSeeded=true;
  coupons.unshift({code:'WELCOME10',type:'percent',value:10,min:0,limit:0,newOnly:true,active:true,created:new Date().toLocaleString('en-BD',{dateStyle:'medium',timeStyle:'short'})});
  syncCouponsCloud(); syncSettingsCloud();
}
function calcCouponDiscount(coupon,subtotal){
  if(!coupon) return 0;
  if(coupon.forMerch!==undefined){            // customer checkout: the SERVER already worked the amount out for this basket
    if(coupon.forMerch!==subtotal) scheduleCouponRecheck();
    return Math.min(Number(coupon.discount)||0,subtotal);
  }
  if(coupon.min && subtotal<coupon.min) return 0;
  let d = coupon.type==='percent' ? Math.round(subtotal*coupon.value/100) : coupon.value;
  const cap=Number(coupon.upto)||0; // admin-only max discount (৳); 0 = no cap
  if(cap>0) d=Math.min(d,cap);
  return Math.min(d,subtotal);
}
// Re-ask the server when the basket changes after a coupon was applied (the coupon table is never sent to the browser).
let __couponRecheckTimer=null;
function scheduleCouponRecheck(){ clearTimeout(__couponRecheckTimer); __couponRecheckTimer=setTimeout(recheckCoupon,120); }
async function recheckCoupon(){
  if(!appliedCoupon || appliedCoupon.forMerch===undefined || !sb) return !!appliedCoupon;
  const merch=cartMerchSubtotal();
  try{
    const {data,error}=await sb.rpc('preview_coupon',{p_code:appliedCoupon.code,p_subtotal:merch});
    if(error||!data||!data.ok) throw new Error((data&&data.error)||'x');
    if(getTierDiscount(merch,Number(data.discount)||0).amount)throw Error('A better automatic discount is available and has replaced the coupon.');
    appliedCoupon={code:data.code,discount:Number(data.discount)||0,forMerch:merch};
  }catch(e){
    const msg=String((e&&e.message)||''); removeCoupon();
    showToast(msg&&msg!=='x'?msg:'That coupon no longer applies to this basket.','error'); return false;
  }
  renderCheckoutSummary(); return true;
}

async function applyCouponCode(){
  const code=document.getElementById('co-couponCode').value.trim().toUpperCase();
  const errEl=document.getElementById('couponErrorMsg');
  errEl.style.display='none';
  if(appliedCoupon){ errEl.textContent='Only one coupon can be used at a time. Remove the current coupon first.'; errEl.style.display='block'; return; }
  if(!code){ errEl.textContent='Please enter a coupon code.'; errEl.style.display='block'; return; }
  if(!sb){ errEl.textContent='Coupons are unavailable right now. Please try again later.'; errEl.style.display='block'; return; }
  const subtotal=cartMerchSubtotal();   // atomizer is excluded from coupons
  let r;
  try{ const {data,error}=await sb.rpc('preview_coupon',{p_code:code,p_subtotal:subtotal}); if(error) throw error; r=data; }
  catch(e){ r={ok:false,error:'We could not check that coupon. Please try again.'}; }
  if(!r||!r.ok){ errEl.textContent=(r&&r.error)||'Invalid or inactive coupon code.'; errEl.style.display='block'; return; }
  if(getTierDiscount(subtotal,Number(r.discount)||0).amount){
    errEl.textContent='Your automatic discount saves more than this coupon.';
    errEl.style.display='block'; return;
  }
  appliedCoupon={code:r.code,discount:Number(r.discount)||0,forMerch:subtotal};
  document.getElementById('couponApplyRow').style.display='none';
  const msgEl=document.getElementById('couponAppliedMsg');
  msgEl.innerHTML=`<span>✓ Coupon "${esc(r.code)}" applied</span> <button type="button" class="link-btn" onclick="removeCoupon()">Remove</button>`;
  msgEl.style.display='flex';
  renderCheckoutSummary();
}

function removeCoupon(){
  appliedCoupon=null;
  document.getElementById('co-couponCode').value='';
  document.getElementById('couponApplyRow').style.display='';
  document.getElementById('couponAppliedMsg').style.display='none';
  document.getElementById('couponErrorMsg').style.display='none';
  renderCheckoutSummary();
}

function applyPointsRedemption(){
  const errEl=document.getElementById('pointsErrorMsg');
  errEl.style.display='none';
  const currentUser=(session && session.type==='customer') ? users.find(u=>u.email===session.email) : null;
  if(!currentUser){ errEl.textContent='Please sign in to redeem Essentra Points.'; errEl.style.display='block'; return; }
  const amt=Math.floor(Number(document.getElementById('co-pointsAmt').value));
  if(!amt || amt<=0){ errEl.textContent='Please enter a valid number of points.'; errEl.style.display='block'; return; }
  const available=currentUser.points||0;
  if(amt>available){ errEl.textContent=`You only have ${available.toLocaleString()} points available.`; errEl.style.display='block'; return; }
  const subtotal=cartMerchSubtotal();   // atomizer can't be paid with points either
  const couponDiscount=Math.max(calcCouponDiscount(appliedCoupon,subtotal),getTierDiscount(subtotal).amount);
  const pointsValue=Number(settings.pointsValue)||1;
  const maxRedeemable=Math.floor(Math.max(subtotal-couponDiscount,0)/pointsValue);
  if(amt>maxRedeemable){ errEl.textContent=`You can redeem at most ${maxRedeemable.toLocaleString()} points on this order.`; errEl.style.display='block'; return; }
  appliedPoints=amt;
  document.getElementById('pointsApplyRow').style.display='none';
  const msgEl=document.getElementById('pointsAppliedMsg');
  msgEl.innerHTML=`<span>✓ ${amt.toLocaleString()} points applied (-৳${(amt*pointsValue).toLocaleString()})</span> <button type="button" class="link-btn" onclick="removePointsRedemption()">Remove</button>`;
  msgEl.style.display='flex';
  renderCheckoutSummary();
}

function removePointsRedemption(){
  appliedPoints=0;
  document.getElementById('co-pointsAmt').value='';
  document.getElementById('pointsApplyRow').style.display='';
  document.getElementById('pointsAppliedMsg').style.display='none';
  document.getElementById('pointsErrorMsg').style.display='none';
  renderCheckoutSummary();
}

function renderCheckoutSummary(){
  const subtotal=cart.reduce((s,i)=>s+i.price*i.qty,0);
  const merch=cartMerchSubtotal();      // discounts only ever apply to perfumes, never atomizers
  const tierD=getTierDiscount(merch);
  const discount=tierD.amount;
  const zoneEl=document.getElementById('co-zone');
  const zone=zoneEl?zoneEl.value:'inside';
  const zoneChosen=zone==='inside'||zone==='outside';
  const delivery=zoneChosen?calcDelivery(subtotal-discount,zone):0;
  const total=subtotal-discount+delivery;
  const fa=Number(settings.freeabove)||0;
  document.getElementById('co-subtotal').textContent=`৳ ${subtotal.toLocaleString()}`;
  const tierLine=document.getElementById('co-tierLine');
  if(tierLine){
    if(tierD.amount>0){
      tierLine.style.display='';
      document.getElementById('co-tierLabel').textContent=`Fragrance savings (${tierD.pct}%)`;
      document.getElementById('co-tierAmt').textContent=`-৳ ${tierD.amount.toLocaleString()}`;
    } else tierLine.style.display='none';
  }
  document.getElementById('co-delivery').textContent=!zoneChosen?'Select zone to calculate':(fa>0&&(subtotal-discount)>=fa?'FREE':`৳ ${delivery}`);
  document.getElementById('co-deliveryLabel').textContent='Delivery';
  document.getElementById('co-total').textContent=`৳ ${total.toLocaleString()}`;
  document.getElementById('checkoutHeadlineTotal').textContent=csMoney(total);
  document.getElementById('checkoutOffers').innerHTML=shoppingOffers(subtotal,merch);
  document.getElementById('checkoutRelated').innerHTML=bagRecommendations();
  const place=document.querySelector('.place-order-btn');
  if(!place.disabled) place.textContent='Place order · '+csMoney(total);
  document.getElementById('checkoutItems').innerHTML=cart.map(i=>`
    <div class="co2-item">
      <div class="co2-item-img">${itemImgTag(i,'🧴')}</div>
      <div class="co2-item-info">
        <div class="co2-item-name">${esc(i.name)}</div>
        <div class="co2-item-meta">${esc(i.brand)} · ${esc(i.ml)}ml${i.atomizer?'':i.intact?' · Intact':' · Decant'} · ৳${i.price.toLocaleString()} each</div>
      </div>
      <div class="co2-qty">
        <button type="button" class="co2-qty-btn" aria-label="Decrease quantity" onclick="coUpdateQty('${jsId(i.key)}',-1)">−</button>
        <span class="co2-qty-val">${esc(i.qty)}</span>
        <button type="button" class="co2-qty-btn" aria-label="Increase quantity" onclick="coUpdateQty('${jsId(i.key)}',1)">+</button>
      </div>
      <div class="co2-item-sub">৳ ${(i.price*i.qty).toLocaleString()}</div>
      <button type="button" class="co2-item-x" aria-label="Remove item" onclick="coRemove('${jsId(i.key)}')">✕</button>
    </div>`).join('');
}

function selectPayment(method,label){
  selectedPayment=method;
  document.querySelectorAll('.payment-method').forEach(m=>m.classList.remove('selected'));
  label.classList.add('selected');
  updatePaymentInstructions();
}

function updatePaymentInstructions(){
  const inst=document.getElementById('pmInstructions');
  const title=document.getElementById('pmInstTitle');
  const body=document.getElementById('pmInstBody');
  const trxField=document.getElementById('trxField');
  const numMap={bkash:settings.bkash,nagad:settings.nagad,rocket:settings.rocket};
  if(selectedPayment==='cod'){
    title.textContent='Cash on Delivery';
    body.textContent=`Pay when you receive your order. Our team will call you to confirm your delivery. Contact: ${settings.phone||'[Set phone in Settings]'}`;
    trxField.style.display='none';
  } else {
    const num=numMap[selectedPayment]||'[Set number in Admin → Settings]';
    const names={bkash:'bKash',nagad:'Nagad',rocket:'Rocket'};
    title.textContent=`How to pay via ${names[selectedPayment]}`;
    body.innerHTML=`1. Open your ${esc(names[selectedPayment])} app<br>2. Send Money / Pay to: <strong style="color:var(--champagne)">${esc(num)}</strong><br>3. Send the exact order total<br>4. Copy the Transaction ID (TrxID) and paste it below.`;
    trxField.style.display='block';
  }
}

let __placing=false;
async function placeOrder(){
  if(__placing) return;
  const btn=document.querySelector('.place-order-btn');
  __placing=true;
  if(btn){ btn.disabled=true; btn.dataset.label=btn.textContent; btn.textContent='Placing order…'; }
  try{ await _placeOrderImpl(); }
  catch(e){ console.error('Place order failed',e); showToast('We could not place your order. Please check your connection and try again.','error'); }
  finally{ __placing=false; if(btn){ btn.disabled=false; btn.textContent=btn.dataset.label||'Place Order'; } }
}
async function _placeOrderImpl(){
  let membership;
  try{ membership=await getMembershipCustomer(); }catch(e){ membership=null; }
  if(!membership){ closeCheckout(); openMembershipGate(); showToast('Please sign in before placing an order.','error'); return; }
  if(!cart.length){ showToast('Your cart is empty.','error'); return; }
  const name=clean(document.getElementById('co-name').value,60);
  const phone=clean(document.getElementById('co-phone').value,20);
  const address=clean(document.getElementById('co-address').value,250);
  if(!name||!phone||!address){ showToast('Please fill in name, phone & address.','error'); return; }
  const _city=document.getElementById('co-city').value, _zone=document.getElementById('co-zoneSel').value, areaChoice=document.getElementById('co-area').value;
  const _area=areaChoice==='Other / enter area'?clean(document.getElementById('co-custom-area').value,60):areaChoice;
  if(areaChoice==='Other / enter area'&&!_area){showToast('Please enter your area, village or ward.','error');return;}
  if(!_city||!_zone){ showToast('Please select your city and zone.','error'); return; }
  if(selectedPayment!=='cod'){
    const trx=document.getElementById('co-trxid').value.trim();
    if(!trx){ showToast('Please enter the Transaction ID.','error'); return; }
  }
  // Atomizer extras follow the admin's live list: if one was removed or re-priced, tell the customer first
  const _atzChanged=refreshAtomizerLines(), _priceChanged=refreshCartPrices();
  if(_atzChanged||_priceChanged){ renderCart(); renderCheckoutSummary(); showToast('A price or availability changed — please review your order.','error'); return; }
  // Re-check live stock: a product may have sold out / been removed while it sat in the cart
  for(const item of cart){
    if(item.atomizer) continue;
    const prod=products.find(pr=>pr.id===item.id);
    const size=prod && prod.sizes ? prod.sizes.find(x=>String(x.ml)===String(item.ml)) : null;
    const avail=size?(Number(size.stock)||0):0;
    if(!prod||!size||avail<item.qty){
      if(!prod||!size||avail<=0) cart=cart.filter(c=>c.key!==item.key); else item.qty=avail;
      saveCart(); renderCart(); renderCheckoutSummary();
      showToast('“'+item.name+' ('+item.ml+'ml)” is no longer available in that quantity — cart updated.','error');
      if(!cart.length) closeCheckout();
      return;
    }
  }
  const subtotal=cart.reduce((s,i)=>s+i.price*i.qty,0);
  const merch=cartMerchSubtotal();      // atomizer lines are excluded from coupon / points maths
  const tierInfo=getTierDiscount(merch);
  const couponDiscount=tierInfo.amount;
  const zoneEl=document.getElementById('co-zone');
  const deliveryZone=zoneEl?zoneEl.value:'inside';
  const deliveryZoneLabel=[_area,_zone,_city].filter(Boolean).join(', ');
  const delivery=calcDelivery(subtotal-couponDiscount,deliveryZone);
  const total=subtotal-couponDiscount+delivery;
  const nowStamp=new Date().toLocaleString('en-BD',{dateStyle:'medium',timeStyle:'short'});
  const orderId='ESS-'+Date.now();

  const orderCustomerEmail=session?.email;
  const order={
    id:orderId,
    date:nowStamp,
    ts:Date.now(),
    customer:{name,phone,email:clean(document.getElementById('co-email').value,80),address,district:deliveryZoneLabel,city:_city,zone:_zone,area:_area,note:clean(document.getElementById('co-note').value,300)},
    deliveryZone,
    customerEmail: orderCustomerEmail,
    items:JSON.parse(JSON.stringify(cart)).map(i=>Object.assign(i,{photo:null})),   // photos are not sent: the server prices and describes every line itself
    payment:{method:selectedPayment,trxid:selectedPayment!=='cod'?clean(document.getElementById('co-trxid').value,60):'COD'},
    coupon: null,
    tierDiscount: tierInfo.amount>0 ? {pct:tierInfo.pct,min:tierInfo.min,discount:tierInfo.amount} : null,
    pointsRedeemed:0, pointsEarned:0,
    subtotal,delivery,total,status:'pending',
    paid:0,due:total,
    history:[{stage:'pending',title:'Pending',note:'Order placed and awaiting confirmation.',date:nowStamp}],
  };
  // The database RPC is the authority for every customer order. It verifies
  // auth.uid(), the customer profile and stock/prices before writing anything.
  // Never fall back to localStorage here: a guest must not be able to create an order.
  const {data:storedOrder,error:orderError}=await sb.rpc('place_customer_order',{p_order:order});
  if(orderError || !storedOrder || storedOrder.error || !storedOrder.id){
    console.error('Secure order placement failed',orderError||storedOrder);
    const code=storedOrder&&storedOrder.error;
    if(code==='PRICE_CHANGED'||code==='OUT_OF_STOCK'){          // someone changed a price/stock meanwhile: reload and let the customer review
      await loadCloudData(); renderCart(); renderCheckoutSummary();
      showToast((storedOrder&&storedOrder.message)||'A price or availability changed — please review your order.','error');
      return;
    }
        showToast((storedOrder&&storedOrder.message)||'We could not place your order. Please try again.','error');
    return;
  }
  if(storedOrder && storedOrder.id) Object.assign(order,storedOrder);
  notifyInvoice(order.id);
  await refreshOwnUser();
  orders.unshift(order); save('essentra_orders',orders);
  // Reduce stock for the specific size (ml) of each ordered item; auto-flips to Out of Stock at 0
  cart.forEach(item=>{
    if(item.atomizer) return;
    const prod=products.find(pr=>pr.id===item.id);
    const size=prod && prod.sizes ? prod.sizes.find(s=>String(s.ml)===String(item.ml)) : null;
    if(size){ size.stock=Math.max((Number(size.stock)||0)-item.qty,0); }
  });
  // Stock is already decremented transactionally by place_customer_order().
  renderProducts(); renderCollection(); renderManageGrid(); renderInventory();
  cart=[]; saveCart(); renderCart(); updateOrderBadge();
  appliedCoupon=null;
  appliedPoints=0;
  document.getElementById('checkoutMain').style.display='none';
  document.getElementById('orderSuccess').style.display='flex';
  document.getElementById('checkoutOverlay').scrollTop=0;
  document.getElementById('successOrderId').textContent='Order ID: '+order.id;
  window.__lastOrderId=order.id;
  document.getElementById('successMsg').textContent=
    (selectedPayment==='cod'
      ? `Thank you, ${name}! We will call ${phone} to confirm your delivery soon.`
      : `Thank you, ${name}! Your payment is being verified. We'll confirm via ${phone} within 24 hours.`);
  document.getElementById('successAcctLink').style.display=(session && session.type==='customer')?'block':'none';
}

// ── ORDERS (ADMIN) ────────────────────────────────────────────────────────────
const ORDER_STAGES=['pending','paymentPaid','confirmed','billing','shipped','delivered','finished'];
const ORDER_STAGE_LABELS={pending:'Pending',paymentPaid:'Payment Paid',confirmed:'Confirmed',billing:'Billing',shipped:'Shipped',delivered:'Delivered',finished:'Finished',cancelled:'Cancelled'};

function _num(v){ v=Number(v); return isFinite(v)?v:0; }
// Persist only a pending order ID and timestamp. The server validates ownership,
// calculates recipients and deduplicates each message independently.
const sendingInvoices = new Set();
function resumeInvoiceMail(id){
  try {
    const key='essentra_invoice_pending_'+id;
    const started=Number(localStorage.getItem(key));
    if(started && Date.now()-started < 86400000) notifyInvoice(id,0,started);
    else if(started) localStorage.removeItem(key);
  }catch{}
}
async function notifyInvoice(id,attempt=0,started=Date.now()){
  if(sendingInvoices.has(id) || session?.type!=='customer') return;
  sendingInvoices.add(id);
  const key='essentra_invoice_pending_'+id;
  try{localStorage.setItem(key,String(started));}catch{}
  try{
    const {data,error}=await sb.functions.invoke('send-order-confirmation',{body:{orderId:id}});
    if(!error && data?.ok){
      try{localStorage.removeItem(key);}catch{}
      return;
    }
  }catch{}finally{sendingInvoices.delete(id);}
  const delay=[2500,12000,45000][attempt];
  if(delay) setTimeout(()=>notifyInvoice(id,attempt+1,started),delay);
}

async function openInvoice(id){
  let invoiceMarkup;
  try{ ({invoiceMarkup}=await import('/invoice.js?v=bag1')); }
  catch{ showToast('Could not load the invoice. Please try again.','error');return; }
  const order=orders.find(o=>o.id===id);
  const admin=isAdminSession();
  const own=session?.type==='customer' && session.email && normEmail(session.email)===normEmail(order?.customerEmail);
  if(!order || (!admin && !own)) return;
  if(document.getElementById('invoicePreview')) return;
  ensureOrderShape(order);
  const dialog=document.createElement('dialog');
  dialog.id='invoicePreview';
  dialog.setAttribute('aria-label','Order invoice');
  const data={...order,items:order.items.map(item=>({...item,photo:itemPhoto(item)}))};
  dialog.innerHTML=`<div class="invoice-bar">
      ${data.customer.note?'<label><input type="checkbox" checked name="includeCustomer"> Customer note</label>':''}
      ${admin?'<label><input type="checkbox" name="includeDispatch"> Order note</label>':''}
      <button type="button" class="invoice-print"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M6 9V3h12v6M6 17H3V9h18v8h-3M6 14h12v7H6zM16 11.5h2"/></svg>Print / Save PDF</button>
      <button type="button" class="invoice-close" aria-label="Close invoice">×</button>
    </div>
    ${admin?'<textarea maxlength="400" hidden rows="2" placeholder="Add a note for this printout only" aria-label="Order note for this printout"></textarea>':''}
    ${invoiceMarkup(data,{phone:settings.phone,address:settings.address})}`;
  document.body.append(dialog);
  const get=selector=>dialog.querySelector(selector);
  const printButton=get('.invoice-print');
  const note=get('textarea');
  const customerNote=get('.invoice-customer-note');
  const orderNote=get('.invoice-dispatch-note');
  get('[name="includeCustomer"]')?.addEventListener('change',e=>customerNote.hidden=!e.target.checked);
  get('[name="includeDispatch"]')?.addEventListener('change',e=>{
    note.hidden=!e.target.checked;
    orderNote.hidden=note.hidden||!note.value.trim();
    if(!note.hidden) note.focus();
  });
  note?.addEventListener('input',()=>{
    orderNote.querySelector('span').textContent=note.value;
    orderNote.hidden=note.hidden||!note.value.trim();
  });
  get('.invoice-close').onclick=()=>dialog.close();
  dialog.onclick=e=>{
    if(e.target!==dialog) return;
    const rect=dialog.getBoundingClientRect();
    if(e.clientX<rect.left || e.clientX>rect.right || e.clientY<rect.top || e.clientY>rect.bottom) dialog.close();
  };
  for(const img of dialog.querySelectorAll('.invoice-lines img')){
    img.addEventListener('error',()=>img.remove(),{once:true});
  }
  // Print a normal-flow copy. Fixed overlay containers clip long invoices.
  const cleanup=()=>document.getElementById('invoicePrint')?.remove();
  const prepare=()=>{
    cleanup();
    if(!dialog.open) return;
    const copy=get('.invoice-paper').cloneNode(true);
    copy.id='invoicePrint';
    document.body.append(copy);
  };
  window.addEventListener('beforeprint',prepare);
  window.addEventListener('afterprint',cleanup);
  dialog.addEventListener('close',()=>{
    window.removeEventListener('beforeprint',prepare);
    window.removeEventListener('afterprint',cleanup);
    cleanup();
    dialog.remove();
  },{once:true});
  printButton.onclick=async ()=>{
    printButton.disabled=true;
    try{
      const assets=[document.fonts.ready,...Array.from(dialog.querySelectorAll('img'),img=>img.decode())];
      await Promise.race([Promise.allSettled(assets),new Promise(resolve=>setTimeout(resolve,3500))]);
      if(dialog.open){prepare();window.print();}
    }finally{printButton.disabled=false;}
  };
  dialog.showModal();
}
function ensureOrderShape(o){
  // Money / count fields are always real numbers before they reach a template (stops a tampered string from being rendered as HTML).
  ['subtotal','delivery','total','paid','due','pointsRedeemed','pointsEarned'].forEach(function(k){ if(o[k]!==undefined && typeof o[k]!=='number') o[k]=_num(o[k]); });
  if(o.tierDiscount&&typeof o.tierDiscount==='object'){ ['discount','pct','min'].forEach(function(k){ if(o.tierDiscount[k]!==undefined) o.tierDiscount[k]=_num(o.tierDiscount[k]); }); }
  if(o.coupon&&typeof o.coupon==='object'&&o.coupon.discount!==undefined) o.coupon.discount=_num(o.coupon.discount);
  if(Array.isArray(o.items)) o.items.forEach(function(i){ if(i){ if(i.price!==undefined) i.price=_num(i.price); if(i.qty!==undefined) i.qty=_num(i.qty); } });
  if(!o.history) o.history=[{stage:'pending',title:'Pending',note:'Order placed and awaiting confirmation.',date:o.date}];
  if(!o.ts) o.ts=reportTimestamp(o);
  if(o.paid===undefined){ o.paid=0; o.due=o.total; }
  if(o.deliveryPaid===undefined) o.deliveryPaid=false;
  if(o.pointsRedeemed===undefined) o.pointsRedeemed=0;
  if(o.pointsEarned===undefined) o.pointsEarned=0;
}

function reportTimestamp(o){
  const ts=Number(o.ts);
  if(Number.isFinite(ts)&&ts>0)return ts<1e11?ts*1000:ts;
  const id=String(o.id||'').match(/(?:^|[^0-9])(\d{13})(?:[^0-9]|$)/);
  if(id)return Number(id[1]);
  const time=Date.parse(o.created_at||o.createdAt||o.date);
  return Number.isFinite(time)?time:0;
}
const reportDayFormat=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Dhaka',year:'numeric',month:'2-digit',day:'2-digit'});
function dhakaDay(time){
  return reportDayFormat.format(time);
}
function reportPeriod(kind){
  const panel=document.getElementById('tab-'+kind), controls=panel.querySelector('.report-controls');
  const mode=controls.querySelector('button[aria-pressed=true]').value;
  const date=controls.querySelector('input');
  if(!date.value) date.value=dhakaDay(Date.now());
  date.disabled=mode==='all';
  const start=new Date(date.value+'T00:00:00Z'), end=new Date(start);
  if(mode==='weekly'){start.setUTCDate(start.getUTCDate()-(start.getUTCDay()+1)%7);end.setTime(+start);end.setUTCDate(end.getUTCDate()+6)}
  if(mode==='monthly'){start.setUTCDate(1);end.setUTCMonth(end.getUTCMonth()+1,0)}
  const key=d=>d.toISOString().slice(0,10);
  const format=d=>d.toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
  const range=mode==='all'?'All dates':+start===+end?format(start):format(start)+' – '+format(end);
  const first=key(start),last=key(end);
  const rows=orders.map(o=>({o,ts:reportTimestamp(o)})).filter(({ts})=>{
    if(mode==='all')return true;
    const day=ts?dhakaDay(ts):'';
    return day>=first&&day<=last;
  }).sort((a,b)=>b.ts-a.ts).map(r=>r.o);
  panel.querySelector('.report-period').textContent=range;
  return {rows,mode,panel};
}
function changeReportPeriod(button,kind){
  button.parentElement.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
  if(kind==='orders')renderOrders();else renderCustomers();
}
function orderReportDate(o){
  const ts=reportTimestamp(o);return ts?new Date(ts).toLocaleString('en-GB',{timeZone:'Asia/Dhaka',day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}):'Date unavailable';
}
function orderSummaryHTML(o){
  const [first,...more]=o.items||[];
  const count=(o.items||[]).reduce((total,item)=>total+Number(item.qty||0),0);
  return `<div class="ledger-row history-summary" data-stage="${esc(o.status)}">
    <div><strong>${esc(o.id)}</strong><small>${esc(orderReportDate(o))}</small></div>
    <div><strong>${esc(o.customer.name)}</strong><small>${esc(o.customer.phone||'')}</small></div>
    <div class="history-preview">${first?orderLineImg(first):''}<div><strong>${first?esc(first.name):'No items'}</strong><small>${count} units${more.length?' · '+more.length+' more lines':''}</small></div></div>
    <div class="history-state"><div><b>${esc(ORDER_STAGE_LABELS[o.status]||o.status)}</b><strong>${csMoney(o.total)}</strong></div><svg aria-hidden="true" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="m4 6 4 4 4-4"/></svg></div>
  </div>`;
}

function deliveryAddress(customer){
  const {address,area,zone,city,district}=customer;
  const locality=city?[area,zone,city]:[district];
  return [...new Set([address,...locality].map(s=>String(s||'').trim()).filter(Boolean))].join(', ');
}
async function copyDeliveryAddress(button){
  if(!isAdminSession())return;
  const order=orders.find(o=>String(o.id)===button.closest('[data-order]')?.dataset.order);
  if(!order)return;
  const customer=order.customer;
  const value=button.dataset.copy==='contact'?[customer.name,customer.phone].filter(Boolean).join('\n'):deliveryAddress(customer);
  try{
    await navigator.clipboard.writeText(value);
    showToast(button.dataset.copy==='contact'?'Recipient copied.':'Delivery address copied.');
  }catch{
    const field=button.closest('.delivery-copy').querySelector('textarea');
    field.hidden=false;
    field.value=value;
    field.focus();
    field.select();
  }
}
function renderOrders(){
  const con=document.getElementById('ordersContainer');
  const empty=document.getElementById('ordersEmpty');
  if(!isAdminSession()){con.replaceChildren();return}
  const {rows:periodOrders,panel}=reportPeriod('orders');
  periodOrders.forEach(ensureOrderShape);
  const query=document.getElementById('ledgerQuery').value.trim().toLowerCase();
  const found=periodOrders.filter(o=>!query||[o.id,o.customer.name,o.customer.phone,...(o.items||[]).map(i=>i.name)].some(v=>String(v??'').toLowerCase().includes(query)));
  const stages=document.getElementById('ledgerStages');
  const active=stages.dataset.stage||'all';
  const rows=active==='all'?found:found.filter(o=>o.status===active);
  stages.innerHTML=['all',...ORDER_STAGES,'cancelled'].map(stage=>{
    const count=stage==='all'?found.length:found.filter(o=>o.status===stage).length;
    return '<button value="'+stage+'" aria-pressed="'+(stage===active)+'">'+(stage==='all'?'All':esc(ORDER_STAGE_LABELS[stage]||'Cancelled'))+' <b>'+count+'</b></button>';
  }).join('');
  stages.onclick=e=>{
    const button=e.target.closest('button');
    if(button){stages.dataset.stage=button.value;renderOrders();stages.querySelector('[aria-pressed=true]').focus()}
  };
  panel.querySelector('.report-count').textContent=rows.length+(rows.length===1?' order':' orders')+' · Order value '+csMoney(rows.reduce((sum,o)=>sum+Number(o.total||0),0));
  if(!rows.length){con.replaceChildren();empty.textContent=periodOrders.length?'No matching orders.':'No orders in this period.';empty.style.display='block';return}
  empty.style.display='none';
  const expanded=new Set(Array.from(con.querySelectorAll('.order-ledger[open]'),row=>row.dataset.order));
  con.innerHTML='<div class="ledger-head"><span>Order</span><span>Customer</span><span>Products</span><span>Status / Total</span></div>'+[...rows].sort((a,b)=>reportTimestamp(b)-reportTimestamp(a)).map(o=>{
    const currentStage=ORDER_STAGES.indexOf(o.status);
    const stepperHTML=o.status==='cancelled'
      ? `<div class="order-cancelled-banner">✕ Order Cancelled${o.cancelReason?': '+esc(o.cancelReason):''}</div>`
      : `<div class="order-stepper">${ORDER_STAGES.map((stage,index)=>{
          const done=index<currentStage || (index===currentStage && stage==='finished');
          const current=index===currentStage&&!done;
          return `<div class="order-step ${done?'done':current?'current':''}" role="button" tabindex="0"${current?' aria-current="step"':''}
              onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();this.click()}"
              onclick="advanceStage(this.closest('[data-order]').dataset.order,'${stage}')" title="Mark as ${esc(ORDER_STAGE_LABELS[stage])}">
            <div class="order-step-line"></div>
            <div class="order-step-dot" aria-hidden="true">${done?'✓':index+1}</div>
            <div class="order-step-label">${esc(ORDER_STAGE_LABELS[stage])}</div>
          </div>`;
        }).join('')}</div>`;
    return `
    <details class="order-ledger" data-order="${esc(o.id)}"${expanded.has(String(o.id))?' open':''}><summary>${orderSummaryHTML(o)}</summary><div class="order-card" id="ocard_${jsId(o.id)}">
      <div class="order-card-header">
        <div>
          <div class="order-id-label">${jsId(o.id)} · ${esc(o.date)}</div>
          <div class="order-customer" style="margin-top:.3rem">${esc(o.customer.name)} · ${esc(o.customer.phone)}</div>
          <div class="order-meta" style="margin-top:.25rem">${esc(deliveryAddress(o.customer))}</div>
          <div class="delivery-copy">
            <button class="invoice-open" type="button" data-copy="address" onclick="copyDeliveryAddress(this)">Copy delivery address</button>
            <button class="invoice-open" type="button" data-copy="contact" onclick="copyDeliveryAddress(this)">Copy recipient</button>
            <textarea hidden readonly aria-label="Delivery details to copy"></textarea>
          </div>
          ${o.customer.note?`<div class="order-meta" style="margin-top:.2rem">Note: ${esc(o.customer.note)}</div>`:''}
        </div>
        <button class="invoice-open" type="button" onclick="openInvoice(this.closest('[data-order]').dataset.order)">View invoice</button>
      </div>

      <div class="order-content-grid"><section class="order-items-panel"><h3>Products</h3><div class="order-products-list">
        ${o.items.map(i=>`<div class="order-product-line">${orderLineImg(i)}<div class="order-product-name">${esc(i.name)}<small>${esc(i.ml)}ml × ${esc(i.qty)}</small></div><div class="order-product-total">৳${(i.price*i.qty).toLocaleString()}</div></div>`).join('')}
      </div>

      </section><section class="order-finance-panel"><h3>Payment summary</h3><div class="order-summary-box">
        <div class="os-label">Payment Method</div><div class="os-val">${esc(o.payment.method.toUpperCase())}${o.payment.trxid&&o.payment.trxid!=='COD'?' · '+esc(o.payment.trxid):''}</div>
        <div class="os-label">Subtotal</div><div class="os-val">৳${o.subtotal.toLocaleString()}</div>
        ${o.tierDiscount?`<div class="os-label">Fragrance savings (${esc(o.tierDiscount.pct)}%)</div><div class="os-val">-৳${o.tierDiscount.discount.toLocaleString()}</div>`:''}
        ${o.coupon?`<div class="os-label">Coupon (${jsId(o.coupon.code)})</div><div class="os-val">-৳${o.coupon.discount.toLocaleString()}</div>`:''}
        ${o.pointsRedeemed?`<div class="os-label">Points Redeemed</div><div class="os-val">-৳${o.pointsRedeemed.toLocaleString()}</div>`:''}
        <div class="os-label">Delivery</div><div class="os-val">৳${o.delivery.toLocaleString()}</div>
        <div class="os-total os-label">Total</div><div class="os-total os-val">৳${o.total.toLocaleString()}</div>
        <div class="os-label">Paid</div><div class="os-val">৳${o.paid.toLocaleString()}</div>
        <div class="os-label">Due</div><div class="os-val" style="${o.due>0?'color:#784d18':''}">৳${o.due.toLocaleString()}</div>
        ${o.pointsEarned?`<div class="os-label">Points Earned</div><div class="os-val">+${o.pointsEarned.toLocaleString()}</div>`:''}
      </div>

      <div class="order-payment-row">
        <span style="font-size:.66rem;letter-spacing:.1em;text-transform:uppercase;color:var(--gold)">Delivery Charge (৳${o.delivery.toLocaleString()}):</span>
        ${o.deliveryPaid
          ? `<span class="order-status" style="border-color:rgba(139,199,139,.4);color:#8bc78b">✓ Paid</span> <button class="status-btn" onclick="setDeliveryPaid('${jsId(o.id)}',false)">Undo</button>`
          : `<button class="status-btn" style="border-color:rgba(201,168,130,.35);color:var(--champagne)" onclick="setDeliveryPaid('${jsId(o.id)}',true)">Mark Delivery Charge Paid</button>`}
      </div>

      </section></div>
      <section class="history-progress"><h3>Order status</h3>${stepperHTML}</section>

      <div class="order-footer-actions">
        ${(o.status==='delivered'||o.status==='finished')?'':`<button class="status-btn" style="border-color:rgba(201,112,112,.3);color:#943e35" onclick="cancelOrder('${jsId(o.id)}')">Cancel Order</button>`}
        <button class="status-btn" style="border-color:rgba(180,80,80,.3);color:#943e35" onclick="deleteOrder('${jsId(o.id)}')">Delete</button>
      </div>
    </div></details>`;
  }).join('');
}

// Upserts a history entry for a given stage (updates date/note if the stage already has one)
function upsertHistory(o,stage,title,note){
  const date=new Date().toLocaleString('en-BD',{dateStyle:'medium',timeStyle:'short'});
  const existing=o.history.find(h=>h.stage===stage);
  if(existing){ existing.title=title; existing.note=note; existing.date=date; }
  else o.history.push({stage,title,note,date});
}

function setDeliveryPaid(id,val){
  const o=orders.find(x=>x.id===id); if(!o) return;
  ensureOrderShape(o);
  val=!!val;
  if(val===o.deliveryPaid) return;
  if(val){
    o.paid=Math.min((o.paid||0)+(o.delivery||0), o.total);
  } else {
    o.paid=Math.max((o.paid||0)-(o.delivery||0), 0);
  }
  o.due=Math.max(o.total-o.paid,0);
  o.deliveryPaid=val;
  syncOrders();

  // Auto-advance to "Confirmed" as soon as the delivery charge is marked paid
  // (skips the manual click on the stepper), but only if the order hasn't
  // already moved past that stage.
  const curIdx=ORDER_STAGES.indexOf(o.status);
  const confirmIdx=ORDER_STAGES.indexOf('confirmed');
  if(val && curIdx>-1 && curIdx<confirmIdx){
    advanceStage(id,'confirmed');
    return; // advanceStage() already saves/renders/toasts
  }

  renderOrders(); renderDashboard();
  if(session && session.type==='customer') renderMyOrders();
  showToast(val?`Delivery charge for ${id} marked as paid.`:`Delivery charge for ${id} marked as unpaid.`);
}
function advanceStage(id,stage){
  const o=orders.find(x=>x.id===id); if(!o) return;
  ensureOrderShape(o);
  if(o.status==='finished'){ showToast('This order is finished — its status can no longer be changed.'); return; }
  if(o.status==='delivered' && stage!=='finished'){ showToast('This order has already been delivered and cannot be moved back to an earlier status.'); return; }
  if(stage==='confirmed' && !o.deliveryPaid){ showToast('Please mark the delivery charge as paid before confirming this order.'); return; }
  let note='';
  if(stage==='paymentPaid'){
    if(o.payment.method==='cod'){
      note=`Cash on Delivery — to be collected on delivery.`;
    } else {
      const payer=prompt('Payer mobile number:', o.customer.phone||'')||'';
      note=`Payer Info: ${payer||'N/A'}, Gateway Status: 0000`;
      o.paid=o.total; o.due=0;
    }
  } else if(stage==='billing'){
    o.invoiceNo ||= 'INV-'+o.id;
    note=o.invoiceNo;
  } else if(stage==='shipped'){
    const dname=prompt('Deliveryman name:', o.deliverymanName||'')||'';
    const dphone=prompt('Deliveryman phone:', o.deliverymanPhone||'')||'';
    o.deliverymanName=dname; o.deliverymanPhone=dphone;
    note=`Dear Customer, your order has been shipped and will arrive soon.${dname?' Deliveryman: '+dname+(dphone?' ('+dphone+')':''):''}`;
  } else if(stage==='delivered'){
    note='done';
    if(o.payment.method==='cod'){ o.paid=o.total; o.due=0; }
  } else if(stage==='finished'){
    note='Order completed.';
  } else if(stage==='confirmed'){
    note='Order confirmed by the store.';
  } else if(stage==='pending'){
    note='Order placed and awaiting confirmation.';
  }
  o.status=stage;
  upsertHistory(o,stage,ORDER_STAGE_LABELS[stage],note);
  syncOrders();
  renderOrders(); updateOrderBadge();
  if(session && session.type==='customer') renderMyOrders();
  showToast(`Order ${id} marked as ${ORDER_STAGE_LABELS[stage]}.`);
}
function cancelOrder(id){
  const o=orders.find(x=>x.id===id); if(!o) return;
  ensureOrderShape(o);
  if(o.status==='delivered'||o.status==='finished'){ showToast('This order has already been delivered and can no longer be cancelled.'); return; }
  const reason=prompt('Please enter a reason for cancelling this order:', o.cancelReason||'');
  if(reason===null) return;
  if(!reason.trim()){ showToast('Cancellation reason is required.'); return; }
  o.status='cancelled'; o.cancelReason=reason.trim();
  upsertHistory(o,'cancelled','Cancelled',reason.trim());
  syncOrders();
  renderOrders(); updateOrderBadge(); showToast(`Order ${id} cancelled.`);
}

function deleteOrder(id){
  if(!confirm('Delete this order?')) return;
  orders=orders.filter(o=>o.id!==id); syncOrders();
  renderOrders(); updateOrderBadge();
  try{ renderDashboard(); }catch(e){}
  showToast('✓ Order deleted.','success');
}
function updateOrderBadge(){
  const pending=orders.filter(o=>o.status==='pending').length;
  const b=document.getElementById('orderBadge');
  b.textContent=pending||''; b.style.display=pending?'':'none';
}

// ── COUPONS (ADMIN) ───────────────────────────────────────────────────────────
function saveCoupons(){ syncCouponsCloud(); }

function addCoupon(){
  const code=document.getElementById('cpn-code').value.trim().toUpperCase();
  const type=document.getElementById('cpn-type').value;
  const value=Number(document.getElementById('cpn-value').value);
  const min=Number(document.getElementById('cpn-min').value)||0;
  const limit=Math.max(Math.floor(Number(document.getElementById('cpn-limit').value)||0),0);
  const upto=Math.max(Number(document.getElementById('cpn-upto').value)||0,0);
  const newOnly=document.getElementById('cpn-newonly').value==='1';
  if(!code){ showToast('Please enter a coupon code.'); return; }
  if(!value || value<=0){ showToast('Please enter a valid discount value.'); return; }
  if(coupons.some(c=>c.code===code)){ showToast('A coupon with this code already exists.'); return; }
  coupons.unshift({code,type,value,min,limit,upto,newOnly,active:true,created:new Date().toLocaleString('en-BD',{dateStyle:'medium',timeStyle:'short'})});
  saveCoupons();
  document.getElementById('cpn-code').value='';
  document.getElementById('cpn-value').value='';
  document.getElementById('cpn-min').value='';
  document.getElementById('cpn-limit').value='';
  document.getElementById('cpn-upto').value='';
  document.getElementById('cpn-newonly').value='0';
  renderCoupons();
  showToast(`✓ Coupon "${code}" created.`);
}

function toggleCouponActive(code){
  const c=coupons.find(x=>x.code===code); if(!c) return;
  c.active=!c.active; saveCoupons(); renderCoupons();
  showToast('Coupon "'+code+'" '+(c.active?'activated.':'paused.'),'info');
}

function deleteCoupon(code){
  if(!confirm(`Delete coupon "${code}"?`)) return;
  coupons=coupons.filter(c=>c.code!==code); saveCoupons(); renderCoupons();
  showToast('✓ Coupon "'+code+'" deleted.','success');
}

function renderCoupons(){
  const con=document.getElementById('couponsListContainer');
  const empty=document.getElementById('couponsEmpty');
  if(!con) return;
  if(!coupons.length){ con.innerHTML=''; empty.style.display='block'; return; }
  empty.style.display='none';
  con.innerHTML=coupons.map(c=>{ const ex=couponExhausted(c), used=couponUsedCount(c.code), lim=Number(c.limit)||0; return `
    <div class="coupon-row${c.active&&!ex?'':' coupon-inactive'}">
      <div>
        <div class="coupon-code-tag">${jsId(c.code)}</div>
        <div class="coupon-details">${c.type==='percent'?esc(c.value)+'% off':'৳'+c.value.toLocaleString()+' off'}${c.min?' · Min order ৳'+c.min.toLocaleString():''}${c.upto?' · Up to ৳'+Number(c.upto).toLocaleString():''}${c.newOnly?' · New customers only':''}${lim?' · Used '+Math.min(used,lim)+'/'+esc(lim):' · Used '+esc(used)}${ex?' · Limit reached':''} · ${c.active?'Active':'Disabled'}</div>
      </div>
      <div style="display:flex;gap:.5rem">
        <button class="status-btn" onclick="toggleCouponActive('${jsId(c.code)}')">${c.active?'Disable':'Enable'}</button>
        <button class="status-btn" style="border-color:rgba(180,80,80,.3);color:#943e35" onclick="deleteCoupon('${jsId(c.code)}')">Delete</button>
      </div>
    </div>`;}).join('');
}

// ── SETTINGS ─────────────────────────────────────────────────────────────────
async function loadSecurityLog(){
  const box=document.getElementById('securityLogBox'); if(!box) return;
  if(!sb || !isAdminSession()){ box.textContent='Sign in as admin to view the security log.'; return; }
  box.textContent='Loading…';
  try{
    const {data,error}=await sb.from('security_events').select('id,at,kind,ip,detail').order('at',{ascending:false}).limit(60);
    if(error) throw error;
    if(!data.length){ box.textContent='No suspicious activity recorded yet.'; return; }
    box.innerHTML='<div style="overflow-x:auto"><table style="width:100%;font-size:.72rem;border-collapse:collapse"><thead><tr style="text-align:left;color:var(--muted)"><th style="padding:.3rem .5rem">When</th><th style="padding:.3rem .5rem">Event</th><th style="padding:.3rem .5rem">IP</th><th style="padding:.3rem .5rem">Detail</th></tr></thead><tbody>'
      +data.map(r=>'<tr style="border-top:1px solid var(--border,#2a2630)"><td style="padding:.3rem .5rem;white-space:nowrap">'+esc(new Date(r.at).toLocaleString())+'</td><td style="padding:.3rem .5rem">'+esc(r.kind)+'</td><td style="padding:.3rem .5rem">'+esc(r.ip||'')+'</td><td style="padding:.3rem .5rem;word-break:break-all">'+esc(JSON.stringify(r.detail||{}).slice(0,160))+'</td></tr>').join('')
      +'</tbody></table></div>';
  }catch(e){ box.textContent='Could not load the security log (has 01_security_lockdown.sql been run?).'; }
}
function populateRotationSettings(){
  for(const key of Object.keys(rotationDefaults)){
    const input=document.getElementById(key);
    if(input.type==='checkbox')input.checked=rotationValue(key);
    else input.value=rotationValue(key);
  }
}
async function saveRotationSettings(button,reset=false){
  if(!isAdminSession())return;
  const group=button.closest('fieldset'),inputs=[...group.querySelectorAll('input')];
  if(!reset && !inputs.every(input=>input.reportValidity()))return;
  const values=Object.fromEntries(inputs.map(input=>[input.id,reset?rotationDefaults[input.id]:
    input.type==='checkbox'?input.checked:Number(input.value)]));
  const before=Object.fromEntries(inputs.map(input=>[input.id,settings[input.id]]));
  group.disabled=true;
  Object.assign(settings,values);
  try{
    if(sb?!await syncSettingsCloud(true):!save('essentra_settings',settings))throw Error();
    showToast('Rotation settings saved.');
  }catch{
    Object.assign(settings,before);save('essentra_settings',settings);
    showToast('Could not save rotation settings. Please retry.','error');
  }finally{
    group.disabled=false;
    for(const input of inputs){
      if(input.type==='checkbox')input.checked=rotationValue(input.id);
      else input.value=rotationValue(input.id);
    }
    document.getElementById(group.dataset.section).dispatchEvent(new Event('rotationchange'));
  }
}
async function saveArrivalSpeed(button){
  if(!isAdminSession()||button.disabled)return;
  const interval=document.getElementById('arrival-interval'), transition=document.getElementById('arrival-transition');
  if(!interval.reportValidity()||!transition.reportValidity())return;
  const old=[settings.arrivalSeconds,settings.arrivalTransition];
  button.disabled=true;
  try{
    settings.arrivalSeconds=Number(interval.value);
    settings.arrivalTransition=Number(transition.value);
    if(!await syncSettingsCloud(true))throw Error();
    showToast('Slider speed saved.');
  }catch{
    [settings.arrivalSeconds,settings.arrivalTransition]=old;
    save('essentra_settings',settings);
    showToast('Could not save slider speed. Please retry.','error');
  }finally{button.disabled=false}
}
function loadSettings(){
  populateRotationSettings();
  document.getElementById("arrival-interval").value=settings.arrivalSeconds||3;
  document.getElementById("arrival-transition").value=settings.arrivalTransition||300;


  document.getElementById('set-sitename').value=settings.siteName||'';
  document.getElementById('set-footerwordmark').value=settings.footerWordmark||'';
  document.getElementById('set-email').value=settings.email||'';
  document.getElementById('set-address').value=settings.address||'';
  document.getElementById('set-facebook').value=settings.facebook||'';
  document.getElementById('set-whatsapp').value=settings.whatsapp||'';
  document.getElementById('set-instagram').value=settings.instagram||'';
  document.getElementById('set-bkash').value=settings.bkash||'';
  document.getElementById('set-nagad').value=settings.nagad||'';
  document.getElementById('set-rocket').value=settings.rocket||'';
  document.getElementById('set-phone').value=settings.phone||'';
  document.getElementById('set-deliveryInside').value=settings.deliveryInside!==undefined?settings.deliveryInside:80;
  document.getElementById('set-deliveryOutside').value=settings.deliveryOutside!==undefined?settings.deliveryOutside:140;
  document.getElementById('set-freeabove').value=settings.freeabove||0;
  renderPromoItemsEditor();
  document.getElementById('set-pointsminspend').value=settings.pointsMinSpend!==undefined?settings.pointsMinSpend:500;
  document.getElementById('set-pointsperamount').value=settings.pointsPerAmount!==undefined?settings.pointsPerAmount:100;
  document.getElementById('set-pointsvalue').value=settings.pointsValue!==undefined?settings.pointsValue:1;
  document.getElementById('set-adminname').value=adminCreds.name||'Administrator';
  document.getElementById('set-adminuser').value=adminCreds.email||'';
  const avPrev=document.getElementById('adminAvatarPreview');
  if(avPrev){ if(adminCreds.avatar){ avPrev.src=adminCreds.avatar; avPrev.style.display='block'; } else { avPrev.style.display='none'; } }
}

function handleAdminAvatar(e){
  const file=e.target.files[0]; if(!file) return;
  readImageSafe(file,{maxBytes:2*1024*1024,maxDim:400}).then(function(data){
    adminCreds.avatar=data;
    saveAdminCreds();
    const avPrev=document.getElementById('adminAvatarPreview');
    if(avPrev){ avPrev.src=adminCreds.avatar; avPrev.style.display='block'; }
    renderAdminProfileCard();
    showToast('✓ Profile photo updated.');
  }).catch(function(err){ showToast(err.message||'Could not read that image.','error'); e.target.value=''; });
}
function renderAdminProfileCard(){
  const nameEl=document.getElementById('admin-name-view');
  if(nameEl) nameEl.textContent=adminCreds.name||'Administrator';
  const emailEl=document.getElementById('admin-email-view');
  if(emailEl) emailEl.textContent=adminCreds.email||session?.email||'';
  const avEl=document.getElementById('admin-avatar-view');
  if(avEl){
    if(adminCreds.avatar){ avEl.innerHTML=`<img alt="" src="${esc(safeImg(adminCreds.avatar))}"/>`; }
    else { avEl.innerHTML=(adminCreds.name||'A').charAt(0).toUpperCase(); }
  }
}
// ── TABS ─────────────────────────────────────────────────────────────────────
function goToAddProduct(btn){
  // Navigating to "Add Product" from the nav (not via the Edit button) should always start with a clean, empty form
  resetForm();
  switchTab('addProduct',btn);
}
function switchTab(id,btn){
  // Leaving the Add Product tab while an edit was loaded but never saved should
  // silently discard that edit so the form is clean next time it's opened.
  if(id!=='addProduct' && typeof editingProductId!=='undefined' && editingProductId!==null){
    resetForm();
  }
  document.querySelectorAll('#admin .tab-btn.active').forEach(button=>{
    button.classList.remove('active');
    button.removeAttribute('aria-current');
  });
  document.querySelectorAll('.tab-content').forEach(t=>t.classList.remove('active'));
  // Always resolve the button by its data-tab so programmatic calls (e.g. from
  // editProduct/submitProduct) highlight the correct tab instead of whatever
  // button happened to be passed in (or the first button in the DOM).
  const targetBtn = document.querySelector('.tab-btn[data-tab="'+id+'"]') || btn;
  if(targetBtn){
    targetBtn.classList.add('active');
    targetBtn.setAttribute('aria-current','page');
    const section=targetBtn.closest('.admin-nav-section');
    document.getElementById('adminLocationGroup').textContent=section?.querySelector('.nav-group')?.textContent||'Essentra';
    const title=targetBtn.cloneNode(true);
    title.querySelectorAll('span').forEach(badge=>badge.remove());
    document.getElementById('adminLocationPage').textContent=title.textContent.trim();
  }
  const content = document.getElementById('tab-'+id);
  if(content) content.classList.add('active');
  if(id==='sliderSpeed'){populateRotationSettings();document.getElementById('arrival-interval').value=settings.arrivalSeconds||3;document.getElementById('arrival-transition').value=settings.arrivalTransition||300;}
  if(id==='shopByBrand')loadBrandSettings();
  if(id==='bannerPerfumes')renderBannerPerfumes();

  if(id==='dashboard') renderDashboard();
  if(id==='customers') renderCustomers();
  if(id==='manageProducts') renderManageGrid();
  if(id==='inventory') renderInventory();
  if(id==='orders') renderOrders();
  if(id==='orderOffers')loadOrderOffers();
  if(id==='coupons') renderCoupons();
  if(id==='reviews') renderReviews();
  if(id==='atomizers') renderAtomizerAdmin();
  if(id==='costSheet') renderCostSheet();
  if(id==='sellSheet') renderSellSheet();
  if(id==='sellDetails') renderSellDetails();
  if(id==='costReport') renderCostReport();
  if(id==='investmentOverview')renderInvestmentReports();
  (document.scrollingElement||document.documentElement).scrollTo({top:0,left:0,behavior:'instant'});
}

// ── ADMIN DASHBOARD ────────────────────────────────────────────────────────────
const DASH_ICONS = {
  income:'<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M20 8V5H5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h16V8H5a1.5 1.5 0 0 1 0-3"/><path d="M21 12h-5a2 2 0 0 0 0 4h5"/></svg>',
  customers:'<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.2"/><path d="M2.5 20c0-3.6 3-5.8 6.5-5.8s6.5 2.2 6.5 5.8"/><circle cx="17.5" cy="8.5" r="2.6"/><path d="M16 14.4c2.7.3 5 2.3 5 5.6"/></svg>',
  orders:'<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h9l3 3v15H6z"/><path d="M9 9h6M9 13h6M9 17h4"/></svg>',
  products:'<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8 12 3 3 8v8l9 5 9-5Z"/><path d="M3 8l9 5 9-5"/><path d="M12 13v8"/></svg>',
};

function trendBadge(pct){
  if(pct===null) return `<span class="dash-trend dash-trend-flat" title="No activity in the previous month">New</span>`;
  const up = pct>=0;
  const arrow = up ? '↑' : '↓';
  const cls = pct===0?'dash-trend-flat':(up?'dash-trend-up':'dash-trend-down');
  return `<span class="dash-trend ${cls}" title="Compared with the previous month">${arrow} ${Math.abs(pct).toFixed(1)}%</span>`;
}
function pctChange(cur,prev){
  if(!prev) return cur>0 ? null : 0;
  return ((cur-prev)/prev)*100;
}
function monthKey(value){
  const timestamp=new Date(value).getTime();
  return Number.isFinite(timestamp)?dhakaDay(timestamp).slice(0,7):'';
}

function selectDashMonth(key){
  const returnFocus=document.getElementById('dashBarChart').contains(document.activeElement);
  window.__dashMonth=key;
  window.__incomeMonth=key;
  window.__incomeMonthDays=null;
  renderDashboard();
  if(returnFocus) document.querySelector('.dash-month[aria-pressed=true]')?.focus({preventScroll:true});
}
function editMonthlyTarget(){
  const current = monthlyTarget || '';
  const input = prompt('Set your monthly revenue target (৳):', current);
  if(input===null) return;
  const num = Math.round(parseFloat(String(input).replace(/[^\d.]/g,'')));
  if(!num || isNaN(num) || num<=0){ alert('Please enter a valid amount greater than 0.'); return; }
  monthlyTarget = num;
  settings.monthlyTarget=monthlyTarget; syncSettingsCloud();
  renderDashboard();
}
function resetMonthlyTarget(){
  monthlyTarget = null;
  save('essentra_monthly_target', null);
  settings.monthlyTarget=null; syncSettingsCloud();
  renderDashboard();
}
function drawIncome(selected){
  const periods=document.querySelector('.income-period');
  const month=window.__incomeMonth;
  const monthSelected=/^\d{4}-\d{2}$/.test(month||'');
  if(selected && monthSelected)window.__incomeMonthDays=Number(selected.value);
  const period=monthSelected?window.__incomeMonthDays:
    Number(selected?.value||periods.querySelector('[aria-pressed=true]')?.value||14);
  for(const button of periods.children){
    button.setAttribute('aria-pressed',String(Number(button.value)===period));
  }
  const today=dhakaDay(Date.now());
  const [year,monthNumber]=monthSelected?month.split('-').map(Number):[];
  const monthEnd=monthSelected?new Date(Date.UTC(year,monthNumber,0)).getUTCDate():null;
  const endDay=period && month===today.slice(0,7)?Number(today.slice(-2)):monthEnd;
  const days=monthSelected?Math.min(period||endDay,endDay):period;
  const lastDate=monthSelected?month+'-'+String(endDay).padStart(2,'0'):today;
  const end=Date.parse(lastDate+'T00:00:00Z');
  const formatMonth=new Intl.DateTimeFormat('en-GB',{month:'long',year:'numeric',timeZone:'UTC'});
  const range=monthSelected?formatMonth.format(end)+(period?' · Last '+days+' days':''):'Last '+days+' days';
  document.getElementById('salesRevenuePeriod').textContent=range;
  const series=new Map(Array.from({length:days},(_,i)=>[
    new Date(end-(days-i-1)*86400000).toISOString().slice(0,10),[0,0]
  ]));
  for(const order of orders){
    const time=reportTimestamp(order);
    const totals=time&&series.get(dhakaDay(time));
    if(totals)totals[0]+=Number(order.paid)||0;
  }
  for(const sale of offlineSales){
    const totals=series.get(sale.sold_on);
    if(totals)totals[1]+=Number(sale.amount)||0;
  }
  const values=[...series.values()];
  const maxDay=Math.max(0,...values.map(([online,manual])=>online+manual));
  if(!maxDay && values.every(pair=>pair.every(value=>value===0))){
    document.getElementById('dashAreaChart').innerHTML='<div class="income-empty">No revenue recorded in this period</div>';
    return;
  }
  const step=10**Math.floor(Math.log10(Math.max(1,maxDay/4)));
  const peak=4*step*Math.max(1,Math.ceil(maxDay/(4*step)));
  const totals=values.reduce(([online,manual],v)=>[online+v[0],manual+v[1]],[0,0]);
  const dates=[...series.keys()];
  const format=new Intl.DateTimeFormat('en-GB',{month:'short',day:'numeric',timeZone:'UTC'});
  const dayLabel=index=>format.format(new Date(dates[index]+'T00:00:00Z'));
  const ticks=Array.from({length:5},(_,i)=>'<span>'+csMoney(peak*(4-i)/4)+'</span>').join('');
  const datesAxis=dates.map((_,i)=>'<span>'+dayLabel(i)+'</span>').join('');
  const points=values.map(([online,manual],i)=>{
    const tip=dayLabel(i)+' · Online '+csMoney(online)+' · Manual '+csMoney(manual);
    return `<button type="button" aria-label="${esc(tip)}" data-tip="${esc(tip)}" onclick="this.focus({preventScroll:true})">
      <span style="height:${100*(online+manual)/peak}%;--split:${100*online/(online+manual||1)}%"></span>
    </button>`;
  }).join('');
  document.getElementById('dashAreaChart').innerHTML=`
    <div class="income-summary">
      <strong>${csMoney(totals[0]+totals[1])}</strong>
      <div class="revenue-key"><span>Online <b>${csMoney(totals[0])}</b></span><span>Manual <b>${csMoney(totals[1])}</b></span></div>
    </div>
    <div class="income-plot" data-days="${days}"${monthSelected?' data-month="true"':''} style="--days:${days}">
      <div class="income-scale" aria-hidden="true">${ticks}</div>
      <div class="income-graph">
        ${points}
        <output class="income-tip"></output>
      </div>
      <div class="income-dates" aria-hidden="true">${datesAxis}</div>
    </div>`;
  const graph=document.querySelector('#dashAreaChart .income-graph');
  const tip=graph.querySelector('output');
  function showDay(event){
    if(event.target.dataset.tip)tip.textContent=event.target.dataset.tip;
  }
  graph.addEventListener('click',showDay);
  graph.addEventListener('pointerleave',()=>{
    tip.textContent=graph.querySelector('button:focus')?.dataset.tip||'';
  });
  graph.addEventListener('focusin',showDay);
  graph.addEventListener('pointerover',showDay);
}

function pickActivity(manual){
  const salesButton=document.querySelector('[data-activity="manual"]');
  const ordersButton=document.querySelector('[data-activity="orders"]');
  salesButton.setAttribute('aria-pressed',String(manual));
  ordersButton.setAttribute('aria-pressed',String(!manual));
  document.getElementById('dashManualSales').hidden=!manual;
  document.getElementById('dashRecentOrders').hidden=manual;
  const link=document.getElementById('activityLink');
  link.dataset.tab=manual?'sellDetails':'orders';
  link.textContent=manual?'Sell details →':'All orders →';
}

function renderDashboard(){
  orders.forEach(ensureOrderShape);
  const today=dhakaDay(Date.now());
  const curMonthKey=today.slice(0,7);
  const [year,month]=curMonthKey.split('-').map(Number);
  const prevMonthDate=new Date(Date.UTC(year,month-2,1));
  const prevMonthKey = monthKey(prevMonthDate);

  let curMonthRevenue=0, manualMonth=0, prevMonthRevenue=0, curMonthOrders=0;
  orders.forEach(o=>{
    const d = new Date(reportTimestamp(o)||NaN);
    const k = monthKey(d);
    if(k===curMonthKey){ curMonthRevenue+=(Number(o.paid)||0); curMonthOrders++; }
    else if(k===prevMonthKey){ prevMonthRevenue+=(Number(o.paid)||0); }
  });
  const curMonthCustomers=users.filter(user=>user.createdAt&&monthKey(user.createdAt)===curMonthKey).length;
  for(const sale of offlineSales){
    const month=String(sale.sold_on||'').slice(0,7);
    if(month===curMonthKey){manualMonth+=Number(sale.amount)||0;curMonthRevenue+=Number(sale.amount)||0;}
    if(month===prevMonthKey)prevMonthRevenue+=Number(sale.amount);
  }
  const totalIncome = orders.reduce((s,o)=>s+(Number(o.paid)||0),0)+offlineSales.reduce((sum,s)=>sum+(Number(s.amount)||0),0);

  const available=products.filter(p=>productInStock(p)||sourceBottleUnits(p)>0).length;
  const stats=[
    {key:'customers',tab:'customers',label:'Customers',value:users.length,detail:curMonthCustomers+' new this month'},
    {key:'orders',tab:'orders',label:'Orders',value:orders.length,detail:curMonthOrders+' this month'},
    {key:'products',tab:'manageProducts',label:'Products',value:products.length,detail:available+' in stock'}
  ];
  document.getElementById('dashStatsGrid').innerHTML=`
    ${stats.map(s=>`<button type="button" class="metric metric-${s.key}" onclick="switchTab('${s.tab}')">
      <span class="metric-name"><span class="metric-icon" aria-hidden="true">${DASH_ICONS[s.key]}</span>${s.label}</span>
      <strong>${s.value.toLocaleString()}</strong>
      <small>${s.detail}</small>
    </button>`).join('')}
    <div class="metric metric-income">
      <span class="metric-name"><span class="metric-icon" aria-hidden="true">${DASH_ICONS.income}</span>Total revenue</span>
      <strong>${csMoney(totalIncome)}</strong>
      <small>All time</small>
    </div>`;

  // ── Monthly Sales bar chart (last 12 months) — click a month to view its data
  const bar=document.getElementById('dashBarChart');
  let revenueTrend='';
  if(bar){
    const months=[];
    for(let i=11;i>=0;i--){
      const d=new Date(Date.UTC(year,month-1-i,1));
      months.push({key:monthKey(d), date:d, label:d.toLocaleString('en-US',{month:'short',timeZone:'UTC'}), revenue:0, orders:0, items:0, customers:0});
    }
    orders.forEach(o=>{
      const d=new Date(reportTimestamp(o)||NaN);
      const m=months.find(m=>m.key===monthKey(d));
      if(m){ m.revenue += (Number(o.paid)||0); m.orders++; m.items += (o.items||[]).reduce((s,i)=>i.atomizer?s:s+(Number(i.qty)||1),0); }
    });
    users.forEach(u=>{
      if(!u.createdAt) return;
      const m=months.find(m=>m.key===monthKey(new Date(u.createdAt)));
      if(m) m.customers++;
    });
    for(const m of months)m.onlineRevenue=m.revenue;
    for(const sale of offlineSales){
      const m=months.find(m=>m.key===String(sale.sold_on||'').slice(0,7));
      if(m)m.revenue+=Number(sale.amount);
    }
    const recentMonths=months.slice(-6);
    const trendMax=Math.max(1,...recentMonths.map(m=>m.revenue));
    const plotHeight=44;
    const points=recentMonths.map(m=>Math.round(plotHeight*(1-Math.max(0,m.revenue)/trendMax)));
    revenueTrend=`<div class="revenue-trend" role="group" aria-label="Revenue trend for the last six months">
      <div class="revenue-trend-plot">
        ${recentMonths.map((m,i)=>{
          const description=m.date.toLocaleString('en-GB',{month:'long',year:'numeric',timeZone:'UTC'})+' · '+csMoney(m.revenue);
          return `<div class="revenue-trend-month${m.key===curMonthKey?' is-current':''}" style="--point-y:${points[i]}px" tabindex="0" aria-label="${esc(description)}">
            ${i<points.length-1?`<i class="revenue-trend-line" aria-hidden="true" style="--next-y:${points[i+1]}px"></i>`:''}
            <i class="revenue-trend-dot" aria-hidden="true"></i>
            <small aria-hidden="true">${esc(m.label)}</small><span aria-hidden="true" class="revenue-trend-tip">${esc(csMoney(m.revenue))}</span>
          </div>`;
        }).join('')}
      </div>
    </div>`;
    if(!months.some(m=>m.key===window.__dashMonth)) window.__dashMonth=curMonthKey;
    const selKey=window.__dashMonth;
    const selIdx=months.findIndex(m=>m.key===selKey);
    const sel=months[selIdx], prev=months[selIdx-1];
    const max=Math.max(...months.map(m=>m.revenue), 1);
    const bars=months.map(m=>{
      const h = Math.max(4,(m.revenue/max)*150);
      const isSel = m.key===selKey;
      const manualRevenue=m.revenue-m.onlineRevenue;
      const onlineShare=m.revenue>0?Math.max(0,Math.min(100,m.onlineRevenue/m.revenue*100)):0;
      const text=m.date.toLocaleString('en-GB',{month:'long',year:'numeric',timeZone:'UTC'})+' · '+csMoney(m.revenue)+' · Online '+csMoney(m.onlineRevenue)+' · Manual '+csMoney(manualRevenue);
      return `<button type="button" class="dash-month" style="--bar-height:${h}px;--online-share:${onlineShare}%" data-has-revenue="${m.revenue>0}" aria-pressed="${isSel}" onclick="selectDashMonth('${jsId(m.key)}')" title="${esc(text)}" aria-label="${esc(text)}"><span class="dash-month-bar"></span><span>${esc(m.label)}</span></button>`;
    }).join('');
    const stat=(label,val,tr)=>`<div class="dash-month-stat">
        <small>${esc(label)}</small>
        <strong>${val}</strong>
        ${tr===undefined?'':trendBadge(tr)}
      </div>`;
    const aov=sel.orders?Math.round(sel.onlineRevenue/sel.orders):0;
    bar.innerHTML = `<div class="dash-month-chart">${bars}</div>
      <div class="dash-month-summary">
        <div class="dash-month-summary-head">
          <strong>${sel.date.toLocaleString('en-GB',{month:'long',year:'numeric',timeZone:'UTC'})}${sel.key===curMonthKey?' · This month':''}</strong>
          ${sel.key!==curMonthKey?'<button type="button" onclick="selectDashMonth(\''+esc(curMonthKey)+'\')" style="background:none;border:1px solid rgba(201,168,130,.28);color:var(--gold);font-size:.6rem;letter-spacing:.1em;text-transform:uppercase;padding:.3rem .7rem;border-radius:999px;cursor:pointer;font-family:inherit">Back to current</button>':''}
        </div>
        <div class="dash-month-stats">
          ${stat('Revenue','৳'+sel.revenue.toLocaleString(),prev?pctChange(sel.revenue,prev.revenue):undefined)}
          ${stat('Orders',sel.orders.toLocaleString(),prev?pctChange(sel.orders,prev.orders):undefined)}
          ${stat('Items Sold',sel.items.toLocaleString())}
          ${stat('New Customers',sel.customers.toLocaleString(),prev?pctChange(sel.customers,prev.customers):undefined)}
          ${stat('Avg. Order','৳'+aov.toLocaleString())}
        </div>
      </div>`;
  }

  const target=Number(monthlyTarget)>0 ? Number(monthlyTarget) : 0;
  window.__currentMonthlyTarget=target;
  const progress=target ? curMonthRevenue/target*100 : 0;
  const monthName=new Date(Date.UTC(year,month-1,1)).toLocaleString('en-GB',{month:'long',year:'numeric',timeZone:'UTC'});
  document.querySelector('.dash-target-action').textContent=target?'Edit target':'Set target';
  document.getElementById('dashTargetGauge').innerHTML=`
    <div class="month-revenue-lead"><div class="month-total"><strong>${csMoney(curMonthRevenue)}</strong><span>${monthName}</span></div>${revenueTrend}</div>
    ${target?`<div class="target-track">
      <div><span>Target · ${csMoney(target)}</span><b>${progress.toLocaleString("en-GB",{maximumFractionDigits:1})}%</b></div>
      <progress max="100" value="${Math.min(progress,100)}" aria-label="Monthly revenue target"></progress>
      <div><span>${curMonthRevenue>=target?'Target reached':csMoney(target-curMonthRevenue)+' to go'}</span>
      <button type="button" onclick="resetMonthlyTarget()">Remove target</button></div>
    </div>`:`<div class="month-split">
      <div>Online <strong>${csMoney(curMonthRevenue-manualMonth)}</strong></div>
      <div>Manual <strong>${csMoney(manualMonth)}</strong></div>
    </div>`}
    <div class="last-revenue"><span>Last month</span><b>${csMoney(prevMonthRevenue)}</b></div>`;
  drawIncome();

  // Online orders and manual sales each have a segment in the activity ring.
  const donut=document.getElementById('dashDonutChart');
  if(donut){
    const channels=[
      {label:'Online orders',count:orders.length,color:'#0d5548'},
      {label:'Manual sales',count:offlineSales.length,color:'#b58b49'}
    ];
    const total=channels.reduce((sum,channel)=>sum+channel.count,0);
    if(!total){
      donut.innerHTML='<div class="no-orders"><strong>0</strong>Transactions</div>';
    }else{
      const circumference=2*Math.PI*54;
      let offset=0;
      const segments=channels.filter(channel=>channel.count>0).map(channel=>{
        const length=circumference*channel.count/total;
        const segment=`<circle cx="70" cy="70" r="54" fill="none" stroke="${channel.color}" stroke-width="20"
          stroke-dasharray="${length} ${circumference}" stroke-dashoffset="${-offset}"
          tabindex="0" role="button" aria-label="${channel.label}: ${channel.count}"
          data-count="${channel.count}" data-channel="${channel.label}"/>`;
        offset+=length;
        return segment;
      }).join('');
      donut.innerHTML=`<div class="dash-order-ring channel-ring">
        <svg width="140" height="140" viewBox="0 0 140 140" aria-label="Orders and sales">${segments}</svg>
        <div class="channel-readout" aria-live="polite"><strong>${total.toLocaleString()}</strong><small>Transactions</small></div>
      </div>`;
      const ring=donut.querySelector('.channel-ring');
      const count=ring.querySelector('strong'),label=ring.querySelector('small');
      function show(segment){
        count.textContent=(segment?Number(segment.dataset.count):total).toLocaleString();
        label.textContent=segment?.dataset.channel||'Transactions';
      }
      for(const segment of ring.querySelectorAll('[data-channel]')){
        segment.onpointerenter=segment.onfocus=segment.onclick=()=>show(segment);
        segment.onblur=()=>show(null);
        segment.onkeydown=event=>{
          if(event.key==='Enter'||event.key===' '){event.preventDefault();show(segment);}
          if(event.key==='Escape')segment.blur();
        };
      }
      ring.onpointerleave=event=>{
        if(event.pointerType==='mouse')show(ring.contains(document.activeElement)?document.activeElement:null);
      };
    }
  }

  const manualRows=[...offlineSales].sort((a,b)=>String(b.sold_on).localeCompare(String(a.sold_on))).slice(0,6);
  const activity=document.getElementById('dashManualSales');
  activity.innerHTML=manualRows.map(s=>{
    const purchase=findSalePurchase(s.purchase_id);
    const size=s.decant_ml?(s.units||1)+' × '+s.decant_ml+' ml':purchase&&csIsPartial(purchase)?'Partial bottle':'Full bottle';
    const batch=s.batch_label||purchase?.batchYear;
    const date=new Date(s.sold_on+'T00:00:00Z');
    const label=Number.isFinite(date.getTime())?date.toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}):'';
    return `<div class="sale-line">
      <div><strong>${esc(s.name||'Manual sale')}</strong><small>${esc(label)}${batch?' · Batch '+esc(csBatchYear(batch)||batch):''}</small></div>
      <span>${esc(size)}</span><b>${csMoney(s.amount)}</b>
    </div>`;
  }).join('')||'<p class="admin-empty-state">No manual sales yet.</p>';
  if(salesReadError)activity.insertAdjacentHTML('afterbegin','<p>Manual sales could not be refreshed.</p>');
  pickActivity(!activity.hidden);

  // ── Recent orders / customers lists
  const recOrders=document.getElementById('dashRecentOrders');
  if(recOrders){
    if(!orders.length) recOrders.innerHTML='<div class="admin-empty-state" style="border:none;padding:2.5rem 1rem">No orders yet.</div>';
    else recOrders.innerHTML = [...orders].sort((a,b)=>reportTimestamp(b)-reportTimestamp(a)).slice(0,6).map(o=>`
      <div class="dash-list-row">
        <div>
          <div style="font-size:.8rem;color:var(--cream)">${esc(o.customer.name)}</div>
          <div style="font-size:.66rem;color:var(--muted);margin-top:.15rem">${jsId(o.id)} · ${esc(o.date)}</div>
        </div>
        <div class="dash-order-amount"><strong>${csMoney(o.total)}</strong><span class="order-status status-${esc(o.status)}">${esc(ORDER_STAGE_LABELS[o.status])||esc(o.status)}</span></div>
      </div>`).join('');
  }
  const recCust=document.getElementById('dashRecentCustomers');
  if(recCust){
    const recent=[...users].sort((a,b)=>(b.createdAt||'').localeCompare(a.createdAt||'')).slice(0,6);
    if(!recent.length) recCust.innerHTML='<div class="admin-empty-state" style="border:none;padding:2.5rem 1rem">No customers yet.</div>';
    else recCust.innerHTML = recent.map(u=>`
      <div class="dash-list-row">
        <div style="display:flex;align-items:center;gap:.7rem">
          ${u.avatar?`<img alt="" src="${esc(safeImg(u.avatar))}" style="width:34px;height:34px;border-radius:50%;object-fit:cover"/>`:`<div style="width:34px;height:34px;border-radius:50%;background:var(--dark2);display:flex;align-items:center;justify-content:center;color:var(--gold);font-family:'Cormorant Garant',serif;font-size:.9rem;flex-shrink:0">${esc((u.name||'?')[0].toUpperCase())}</div>`}
          <div>
            <div style="font-size:.8rem;color:var(--cream)">${esc(u.name)}</div>
            <div style="font-size:.66rem;color:var(--muted);margin-top:.1rem">${esc(u.email)}${u.phone?' · '+esc(u.phone):''}</div>
          </div>
        </div>
      </div>`).join('');
  }
}

// ── ADMIN CUSTOMERS ────────────────────────────────────────────────────────────
function renderCustomers(){
  const grid=document.getElementById('customersGrid'),empty=document.getElementById('customersEmpty');
  if(!grid)return;
  if(!isAdminSession()){grid.replaceChildren();return}
  const {rows,mode,panel}=reportPeriod('customers');
  const counts=new Map();
  rows.forEach(o=>{const key=normEmail(o.customerEmail||o.customer?.email||'');counts.set(key,(counts.get(key)||0)+1)});
  const selected=users.filter(u=>mode==='all'||counts.has(normEmail(u.email))).sort((a,b)=>String(a.name||a.email).localeCompare(String(b.name||b.email)));
  panel.querySelector('.report-count').textContent=selected.length+' registered customers';
  empty.style.display=selected.length?'none':'block';
  empty.textContent=mode==='all'?'No registered customers.':'No registered customers placed orders in this period.';
  grid.innerHTML=selected.map(u=>'<div class="customer-ledger"><div><strong>'+esc(u.name||u.email)+'</strong><small>'+esc(u.email)+'</small></div><div>'+esc(u.phone||'—')+'</div><div><strong>'+(counts.get(normEmail(u.email))||0)+' orders</strong></div><div class="ledger-actions"><button onclick="openCustomerDetail(\''+jsq(u.email)+'\')">Details</button><button onclick="removeCustomer(\''+jsq(u.email)+'\')">Remove</button></div></div>').join('');
}
function removeCustomer(email){
  const u=users.find(x=>x.email===email); if(!u) return;
  if(!confirm(`Remove ${u.name || u.email} from your customer list? Their past orders will be kept for your records, but they will no longer be able to log in with this account.`)) return;
  users=users.filter(x=>x.email!==email);
  saveUsers();
  if(session && session.type==='customer' && session.email===email){ session=null; saveSession(); }
  renderCustomers(); renderDashboard();
  showToast('✓ Customer removed.');
}

function openCustomerDetail(email){
  const u=users.find(x=>x.email===email); if(!u) return;
  document.getElementById('cdName').textContent=u.name||'—';
  document.getElementById('cdUsername').textContent=u.username?'@'+u.username:'';
  document.getElementById('cdEmail').textContent=u.email+(u.phone?' · '+u.phone:'');
  document.getElementById('cdAvatarWrap').innerHTML = u.avatar
    ? `<img alt="" class="cust-detail-avatar" src="${esc(safeImg(u.avatar))}"/>`
    : `<div class="cust-detail-avatar-fallback">${esc((u.name||'?')[0].toUpperCase())}</div>`;

  const mine=orders.filter(o=>o.customerEmail===u.email);
  mine.forEach(ensureOrderShape);
  const joined = u.createdAt ? new Date(u.createdAt).toLocaleDateString('en-US',{day:'numeric',month:'short',year:'numeric'}) : '—';

  document.getElementById('cdStats').innerHTML=`
    <div class="cust-stat"><div class="cust-stat-val">${joined}</div><div class="cust-stat-label">Customer Since</div></div>
    <div class="cust-stat"><div class="cust-stat-val">${mine.length}</div><div class="cust-stat-label">Order${mine.length===1?'':'s'}</div></div>
    <div class="cust-stat"><div class="cust-stat-val">${(u.points||0).toLocaleString()}</div><div class="cust-stat-label">Points</div></div>
    <div class="cust-stat"><div class="cust-stat-val">${(u.wishlist||[]).length}</div><div class="cust-stat-label">Wish List</div></div>
  `;

  const addrSection=document.getElementById('cdAddressSection');
  const defAddr = (u.addresses||[]).find(a=>a.isDefault) || (u.addresses||[])[0];
  if(defAddr){
    addrSection.style.display='block';
    document.getElementById('cdAddress').innerHTML = `<strong style="color:var(--cream)">${esc(defAddr.name)||esc(u.name)}</strong><br>${esc(defAddr.address)}${defAddr.city?', '+esc(defAddr.city):''}${defAddr.phone?'<br>Mobile: '+esc(defAddr.phone):''}`;
  } else {
    addrSection.style.display='none';
  }

  const ordersEl=document.getElementById('cdOrders');
  if(!mine.length){
    ordersEl.innerHTML='<div class="cust-empty-note">No orders placed yet.</div>';
  } else {
    ordersEl.innerHTML = mine.map(o=>{
      const itemsHTML = o.items.map(i=>`
        <div class="cust-order-item-row">
          <div class="cust-order-item-img">${itemImgTag(i,'🧴')}</div>
          <div class="cust-order-item-info">
            <div class="cust-order-item-name">${esc(i.name)}</div>
            <div class="cust-order-item-meta">${i.brand?esc(i.brand)+' · ':''}${esc(i.ml)}ml × ${esc(i.qty)}</div>
          </div>
          <div class="cust-order-item-price">৳${(i.price*i.qty).toLocaleString()}</div>
        </div>`).join('');
      return `<div class="cust-order-row">
        <div class="cust-order-row-top">
          <div style="font-size:.8rem;color:var(--cream)">${jsId(o.id)} · ${esc(o.date)}</div>
          <div style="display:flex;align-items:center;gap:.7rem">
            <span class="order-status status-${esc(o.status)}" style="font-size:.6rem">${esc(ORDER_STAGE_LABELS[o.status])||esc(o.status)}</span>
            <span style="font-size:.8rem;color:var(--champagne)">৳${o.total.toLocaleString()}</span>
          </div>
        </div>
        <div class="cust-order-items">${itemsHTML}</div>
      </div>`;
    }).join('');
  }

  const wishEl=document.getElementById('cdWishlist');
  const wishIds=u.wishlist||[];
  if(!wishIds.length){
    wishEl.innerHTML='<div class="cust-empty-note">Wish list is empty.</div>';
  } else {
    wishEl.innerHTML = wishIds.map(pid=>{
      const p=products.find(x=>x.id===pid);
      if(!p) return '';
      return `<div class="cust-wish-item" onclick="closeCustomerDetail();openModal(${jsIdL(p.id)})">
        <div class="cust-wish-item-img">${p.photo?`<img alt="" src="${esc(safeImg(p.photo))}"/>`:'🧴'}</div>
        <div class="cust-wish-item-name">${esc(p.name)}</div>
      </div>`;
    }).join('');
  }

  document.getElementById('customerDetailModal').classList.add('open');
}
function closeCustomerDetail(){
  document.getElementById('customerDetailModal').classList.remove('open');
}

// ── ADMIN INVENTORY ────────────────────────────────────────────────────────────
let invFilter='all';
let invExpanded={};
function setInvFilter(f,btn){
  invFilter=f;
  document.querySelectorAll('#inventoryFilterChips .inv2-chip').forEach(c=>c.classList.remove('active'));
  if(btn) btn.classList.add('active');
  renderInventory();
}
function toggleInvRow(id){
  invExpanded[id]=!invExpanded[id];
  renderInventory();
}
function renderInventory(){
  const grid=document.getElementById('inventoryGrid');
  const empty=document.getElementById('inventoryEmpty');
  const countEl=document.getElementById('inventoryCount');
  const statsEl=document.getElementById('inventoryStats');
  if(!grid) return;
  const stockByProduct=new Map(products.map(p=>[
    p.id,(p.sizes||[]).map((size,index)=>({size,index})).filter(({size})=>Number(size.stock)>0)
  ]));
  const available=products.filter(p=>stockByProduct.get(p.id).length>0||sourceBottleUnits(p)>0);

  if(statsEl){
    if(!available.length){ statsEl.innerHTML=''; }
    else {
      let totalUnits=0, lowCount=0, okCount=0;
      available.forEach(p=>{
        stockByProduct.get(p.id).forEach(({size})=>{
          const stock=Number(size.stock);
          totalUnits+=stock;
          if(stock<=5)lowCount++;
          else okCount++;
        });
      });
      statsEl.innerHTML = `
      <div class="inv2-stat">
        <div class="inv2-stat-top"><div class="inv2-stat-icon"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7h18M5 7v12a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V7M9 11h6"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></div><div class="inv2-stat-trend">${available.length} SKUs</div></div>
        <div class="inv2-stat-num">${totalUnits}</div>
        <div class="inv2-stat-label">Total Units</div>
      </div>
      <div class="inv2-stat tone-good">
        <div class="inv2-stat-top"><div class="inv2-stat-icon"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg></div></div>
        <div class="inv2-stat-num">${okCount}</div>
        <div class="inv2-stat-label">Healthy Sizes</div>
      </div>
      <div class="inv2-stat tone-warn">
        <div class="inv2-stat-top"><div class="inv2-stat-icon"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 9v4"/><path d="M10.3 3.9 1.8 18a1.6 1.6 0 0 0 1.4 2.4h17.6a1.6 1.6 0 0 0 1.4-2.4L13.7 3.9a1.6 1.6 0 0 0-2.8 0Z"/><path d="M12 16h.01"/></svg></div></div>
        <div class="inv2-stat-num">${lowCount}</div>
        <div class="inv2-stat-label">Low Stock Sizes</div>
      </div>`;
    }
  }

  const invBrand=brandSelectFill('invBrandSelect',available);
  const q=(document.getElementById('invSearchInput')?.value||'').trim().toLowerCase();
  const sortMode=document.getElementById('invSortSelect')?.value||'name';

  let list=available.filter(p=>{
    if(invBrand && ((p.brand||'').trim()||'Others')!==invBrand) return false;
    if(q && !((p.name||'').toLowerCase().includes(q) || (p.brand||'').toLowerCase().includes(q))) return false;
    if(invFilter==='low'){
      const bottles=sourceBottleUnits(p);
      return (bottles>0&&bottles<=5)||stockByProduct.get(p.id).some(({size})=>Number(size.stock)<=5);
    }
    return true;
  });

  list=list.slice().sort((a,b)=>{
    if(sortMode==='name') return (a.name||'').localeCompare(b.name||'');
    if(sortMode==='stockAsc') return productTotalStock(a)-productTotalStock(b);
    if(sortMode==='stockDesc') return productTotalStock(b)-productTotalStock(a);
    return 0;
  });

  if(countEl) countEl.textContent = `Showing ${list.length} of ${available.length} product${available.length===1?'':'s'}`;

  if(!list.length){ grid.innerHTML=''; if(empty){empty.style.display='block'; empty.querySelector('div:last-child').textContent=available.length?'No in-stock products match your search or filter.':'No perfumes currently in stock.';} return; }
  if(empty) empty.style.display='none';

  grid.innerHTML = list.map(p=>{
    const sizes=stockByProduct.get(p.id);
    const total=sizes.reduce((sum,{size})=>sum+Number(size.stock),0);
    const bottles=sourceBottleUnits(p);
    const status=(bottles>0&&bottles<=5)||sizes.some(({size})=>Number(size.stock)<=5)?'low':'ok';
    const statusColor=status==='low'?'#b47a28':'#4b8267';
    const statusLabel=status==='low'?'Low Stock':'In Stock';
    const gaugePct = Math.max(4, Math.min(100, Math.round((total/(sizes.length*30||30))*100)));
    const isOpen = !!invExpanded[p.id];
    return `
    <div class="inv2-row${isOpen?' expanded':''}">
      <div class="inv2-row-head" onclick="toggleInvRow(${jsIdL(p.id)})">
        ${p.photo?`<img alt="" src="${esc(safeImg(p.photo))}" class="inv2-thumb"/>`:'<div class="inv2-thumb-placeholder"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.4"/><path d="m21 16-5-5-4 4-3-3-5 5"/></svg></div>'}
        <div class="inv2-row-id">
          <div class="inv2-row-name">${esc(p.name)||'Untitled'}</div>
          <div class="inv2-row-meta"><span>${esc(p.brand)||'Others'}</span><span class="dot"></span><span>${sizes.length} size${sizes.length===1?'':'s'}</span>${bottles?'<span class="dot"></span><span>'+bottles+' source bottle'+(bottles===1?'':'s')+'</span>':''}</div>
        </div>
        <div class="inv2-row-gauge">
          <div class="inv2-gauge-track"><div class="inv2-gauge-fill" style="width:${gaugePct}%;background:${statusColor}"></div></div>
        </div>
        <div class="inv2-status-chip ${status}">${statusLabel}</div>
        <div class="inv2-row-total">${total}<span>units total</span></div>
        <svg class="inv2-chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>
      </div>
      <div class="inv2-row-body">
        <div class="inv2-sizes-grid">
          ${sizes.map(({size:s,index})=>{
            const st=Number(s.stock)||0;
            const sColor=st<=5?'var(--warning-ink)':'var(--positive-ink)';
            const sLabel=st<=5?'Low Stock':'In Stock';
            const barPct = Math.max(4, Math.min(100, Math.round((st/30)*100)));
            return `
            <div class="inv2-size-card">
              <div class="inv2-size-top">
                <span class="inv2-size-ml">${sizeLabel(s)}</span>
                <span style="font-size:.65rem;color:var(--muted)">৳${esc(s.price)}</span>
              </div>
              <div class="inv-stock-input">
                <input type="number" name="size-stock" aria-label="Stock quantity" min="0" step="1" value="${st}" onclick="event.stopPropagation()" onchange="updateSizeStock(${jsIdL(p.id)},${index},this.value)"/>
                <span style="font-size:.63rem;color:var(--muted);white-space:nowrap">units</span>
              </div>
              <div class="stock-bar-track"><div class="stock-bar-fill" style="width:${barPct}%;background:${sColor}"></div></div>
              <div style="font-size:.6rem;color:${sColor};text-transform:uppercase;letter-spacing:.08em">${sLabel}</div>
            </div>`;
          }).join('')}
        </div>
      </div>
    </div>`;
  }).join('');
}
async function updateSizeStock(productId,sizeIdx,newVal){
  const p=products.find(pr=>pr.id===productId); if(!p||!p.sizes||!p.sizes[sizeIdx]) return;
  p.sizes[sizeIdx].stock=Math.max(parseInt(newVal)||0,0);
  const saved=syncProducts();
  renderProducts(); renderCollection(); renderManageGrid(); renderInventory();
  if(await saved)showToast('✓ Stock updated.');
}

// close overlays on bg click
/* the product window closes only with its ✕ button (or Esc) — a stray click outside must not throw away the customer's choices */

// ── UNIFIED AUTH (ADMIN + CUSTOMER) ────────────────────────────────────────────
function saveUsers(){ syncUsersCloud(); }
function saveSession(){ save('essentra_session',(session&&session.type==='admin')?null:session); }
function saveAdminCreds(){ syncAdminCredsCloud(); }

function normEmail(e){ return (e||'').trim().toLowerCase(); }
// Canonical Bangladesh mobile format used by both the browser and the database: 8801XXXXXXXXX.
// The database function is authoritative; this only gives the visitor immediate feedback.
function normalizeBangladeshPhone(value){
  let digits=String(value||'').replace(/\D/g,'');
  if(digits.startsWith('01')) digits='88'+digits;
  else if(digits.startsWith('1')) digits='880'+digits;
  else if(digits.startsWith('8801')) { /* already canonical */ }
  else return '';
  return /^8801[3-9]\d{8}$/.test(digits)?digits:'';
}

const PW_EYE_ON='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z"/><circle cx="12" cy="12" r="3"/></svg>';
const PW_EYE_OFF='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.94 10.94 0 0 1 12 19c-7 0-11-7-11-7a20.6 20.6 0 0 1 5.06-5.94M9.9 4.24A10.94 10.94 0 0 1 12 4c7 0 11 7 11 7a20.6 20.6 0 0 1-3.22 4.4M14.12 14.12a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';
function pwToggle(btn,id){
  var inp=document.getElementById(id);
  if(!inp)return;
  var visible = btn.getAttribute('data-visible')==='1';
  if(visible){
    inp.type='password';
    btn.setAttribute('data-visible','0');
    btn.innerHTML=PW_EYE_ON;
  } else {
    inp.type='text';
    btn.setAttribute('data-visible','1');
    btn.innerHTML=PW_EYE_OFF;
  }
}
function pwResetAll(){
  document.querySelectorAll('.pw-toggle').forEach(function(btn){
    var wrap=btn.closest('.pw-wrap');
    var inp=wrap?wrap.querySelector('input'):null;
    if(inp) inp.type='password';
    btn.setAttribute('data-visible','0');
    btn.innerHTML=PW_EYE_ON;
  });
}
let __loginFails=0, __loginLockUntil=0;
function maskId(v){ v=String(v||''); const at=v.indexOf('@'); return v.slice(0,2)+'***'+(at>0?v.slice(at):''); }
async function finishAdminLogin(){
  const r=await sb.auth.getSession(); const u=r&&r.data&&r.data.session&&r.data.session.user;
  adminVerified=true; adminCreds.email=(u&&u.email)||'';
  session={type:'admin',name:adminCreds.name||'Administrator',authUserId:u&&u.id};
  saveSession(); switchCart(false);
  const err=document.getElementById('loginError'); if(err) err.style.display='none';
  updateNavAccountUI(); renderRecentlyViewed(); closeAuthOverlay();
  await loadCloudData();                     // now that the server knows it's the admin, load the private tables
  hideAllMainPages();
  document.getElementById('admin').style.display='block';
  switchTab('dashboard'); renderAdminProfileCard();
  document.getElementById('admin').scrollIntoView({behavior:'smooth'});
  showToast(`✓ Welcome back, ${adminCreds.name||'Admin'}.`);
}
async function doLogin(){
  const idVal=document.getElementById('login-email').value.trim();
  const pass=document.getElementById('login-password').value;
  const err=document.getElementById('loginError');
  if(!idVal || !pass){ err.textContent='Please enter your email or username and password.'; err.style.display='block'; return; }
  if(Date.now()<__loginLockUntil){ err.textContent='Too many attempts. Please wait '+Math.ceil((__loginLockUntil-Date.now())/1000)+' seconds and try again.'; err.style.display='block'; return; }
  if(!sb){ err.textContent='Secure sign-in is not available right now. Please try again later.'; err.style.display='block'; return; }
  setAuthButtonLoading('loginSubmitBtn',true,'Signing in…'); err.style.display='none';
  try{
    let authError=null;
    if(idVal.includes('@')){ const {error}=await sb.auth.signInWithPassword({email:normEmail(idVal),password:pass}); authError=error; }
    else { const {data,error}=await sb.functions.invoke('login-customer',{body:{identifier:idVal,password:pass}}); if(error) throw error; if(data&&data.session){ const {error:setError}=await sb.auth.setSession(data.session); authError=setError; } else authError=new Error((data&&data.error)||'Incorrect email/username or password.'); }
    if(authError) throw authError;
    // Is this the store owner? The SERVER answers (admin_users table) — never a password compared in the browser.
    let isAdm=false; try{ const r=await sb.rpc('is_admin'); isAdm=!!(r&&r.data===true); }catch(e){}
    if(isAdm){ __loginFails=0; secLog('admin_login_ok',{}); await finishAdminLogin(); return; }
    // Safety net: never open an account whose email has not been verified.
    const {data:{session:_cs}}=await sb.auth.getSession();
    if(_cs&&_cs.user&&!_cs.user.email_confirmed_at){ await sb.auth.signOut(); throw new Error('EMAIL_NOT_VERIFIED'); }
    __loginFails=0;
    await completeCustomerAuthentication();
    await loadCloudData();                     // pull this customer's own orders / profile
    document.getElementById('login-email').value=''; document.getElementById('login-password').value=''; showToast('✓ Welcome back.');
  }catch(e){
    console.error('Customer login failed',e);
    const m=String((e&&e.message)||'');
    if(e&&(e.code==='email_not_confirmed'||/email not confirmed/i.test(m)||m==='EMAIL_NOT_VERIFIED')){
      showVerifyPanel(idVal,{email:idVal.includes('@')?normEmail(idVal):'',notice:'Your email is not verified yet. Please click the link we emailed you, or request a new one below.'});
      return;
    }
    __loginFails++; secLog('login_failed',{id:maskId(idVal),n:__loginFails});
    if(__loginFails>=5) __loginLockUntil=Date.now()+Math.min(300000,30000*Math.pow(2,__loginFails-5));   // gentle client-side back-off; the server throttles too
    err.textContent='Incorrect email/username or password.'; err.style.display='block';
  }
  finally{ setAuthButtonLoading('loginSubmitBtn',false); }
}

async function doRegister(){
  const name=clean(document.getElementById('reg-name').value,60);
  let username=clean(document.getElementById('reg-username').value,30).replace(/[^\w.\-]+/g,'_');
  const email=normEmail(document.getElementById('reg-email').value);
  const phone=clean(document.getElementById('reg-phone').value,20);
  const pass=document.getElementById('reg-password').value;
  const confirm=document.getElementById('reg-confirm').value;
  const err=document.getElementById('registerError');

  if(!name||!username||!email||!phone||!pass||!confirm){ err.textContent='Please complete all required fields.'; err.style.display='block'; return; }
  if(!/^[^\s@'"<>`\\]+@[^\s@'"<>`\\]+\.[^\s@'"<>`\\]+$/.test(email)){ err.textContent='Please enter a valid email address.'; err.style.display='block'; return; }
  const normalizedPhone=normalizeBangladeshPhone(phone);
  if(!normalizedPhone){ err.textContent='Please enter a valid Bangladesh phone number.'; err.style.display='block'; return; }
  { const pe=pwPolicyError(pass); if(pe){ err.textContent=pe; err.style.display='block'; return; } }
  if(pass!==confirm){ err.textContent='Passwords do not match.'; err.style.display='block'; return; }
  const termsBox=document.getElementById('reg-terms');
  if(!termsBox||!termsBox.checked){ err.textContent='Please agree to the Terms & Conditions to create your account.'; err.style.display='block'; const tw=document.getElementById('regTermsWrap'); if(tw) tw.classList.add('auth-terms-err'); return; }
  if(!sb){ err.textContent='Secure customer registration is not configured yet. Please complete the Supabase migration.'; err.style.display='block'; return; }
  setAuthButtonLoading('registerSubmitBtn',true,'Creating account…'); err.style.display='none';
  try{
    const {data,error}=await sb.functions.invoke('register-customer',{body:{fullName:name,username,email,phone:normalizedPhone,password:pass}});
    if(error) throw error; if(data&&data.error){ const x=new Error(data.error); throw x; }
    // The account stays locked until the emailed link is opened, so there is no automatic sign-in here.
    ['reg-name','reg-username','reg-email','reg-phone','reg-password','reg-confirm'].forEach(id=>document.getElementById(id).value='');
    termsBox.checked=false;
    const sent=!(data&&data.emailSent===false);
    showVerifyPanel(email,{email,emailSent:sent,notice:sent?'':'We could not send the email just now. Please tap “Resend Verification Email”.',noticeType:'error'});
    showToast(sent?'✓ Account created — please check your email to verify it.':'Account created — please resend the verification email.');
  }catch(e){
    console.error('Customer registration failed',e); const msg=String(e.message||'');
    if(msg==='EMAIL_NOT_VERIFIED'){ showVerifyPanel(email,{email,notice:'This email is already registered but not verified yet. Use the button below to get a fresh link.'}); return; }
    err.textContent=msg==='EMAIL_EXISTS'?'This email is already registered. Please sign in to your existing account.':msg==='PHONE_EXISTS'?'This phone number is already registered. Please use another number or sign in to your existing account.':msg==='EMAIL_AND_PHONE_EXISTS'?'An account with this email and phone number already exists. Please sign in.':msg==='USERNAME_EXISTS'?'That username is already taken.':'We could not create your account. Please check your details and try again.'; err.style.display='block';
  }finally{ setAuthButtonLoading('registerSubmitBtn',false); }
}

// Wipes everything a previous customer could still see: tracking windows, order detail, order list, footer email.
function clearAccountTraces(){
  try{ closeTrackOverlay(); resetTrackingUI(); }catch(e){}
  try{ syncFooterEmail(true); [150,700,1500].forEach(function(t){ setTimeout(function(){ if(!session) syncFooterEmail(true); },t); }); }catch(e){}
  ['odTracker','odProductsBody','odSummary','odAddress','odTimeline','myOrdersContainer','odCancelBtnWrap'].forEach(function(id){ var e=document.getElementById(id); if(e) e.innerHTML=''; });
  try{ __odCurrent=null; }catch(e){}
  ['dashboard','profile','password','orders','orderDetail','track','addresses','points','wishlist'].forEach(function(n){
    var el=document.getElementById('acctView_'+n); if(el) el.style.display=(n==='dashboard')?'block':'none';
  });
}
function doLogout(){
  if(sb) sb.auth.signOut().catch(e=>console.warn('Supabase sign-out failed',e));
  session=null; adminVerified=false; saveSession(); purgePrivateData(); switchCart(false);
  clearAccountTraces();
  updateNavAccountUI();
  renderRecentlyViewed();
  if(typeof updateWishlistBadge==='function') updateWishlistBadge();
  if(typeof switchTab==='function') switchTab('dashboard');
  hideAllMainPages();
  showHomePage();
  scrollToTop();
  showToast('You have been logged out.');
}

function handleAccountClick(){
  if(!session){ showAuthPage(); return; }
  if(session.type==='admin' && isAdminSession()){
    hideAllMainPages();
    document.getElementById('admin').style.display='block';
    switchTab('dashboard');
    renderAdminProfileCard();
    document.getElementById('admin').scrollIntoView({behavior:'smooth'});
  } else {
    showAccountPage();
  }
}

let __footerEmailTouched=false;
function syncFooterEmail(force){
  const el=document.getElementById('footerEmail'); if(!el) return;
  const want=(session&&session.type==='customer'&&session.email)?session.email:'';
  if(force){ __footerEmailTouched=false; el.value=want; return; }
  if(!__footerEmailTouched) el.value=want;
}
function updateNavAccountUI(){
  try{ syncFooterEmail(false); }catch(e){}
  const btn=document.getElementById('navAccountBtn');
  if(!btn) return;
  if(!session) btn.title='Login';
  else if(session.type==='admin') btn.title='Admin Panel';
  else btn.title=session.name.split(' ')[0];
}

function getCurrentUser(){
  if(!session || session.type!=='customer') return null;
  const u=users.find(u=>u.email===session.email);
  if(u) return u;
  // The profile row has not loaded (slow network / just verified): use a temporary in-memory profile so the account buttons never go dead.
  // It is deliberately NOT added to `users`, so it can never overwrite the real row (points, addresses) on the server.
  if(!window.__userStub || window.__userStub.email!==session.email) window.__userStub={email:session.email,name:session.name||'',phone:session.phone||'',addresses:[],wishlist:[],points:0,pointsHistory:[]};
  return window.__userStub;
}

function renderAccountPage(){
  if(!session || session.type!=='customer'){ showAuthPage(); return; }
  const user=getCurrentUser();
  if(!user.addresses) user.addresses=[];
  if(!user.wishlist) user.wishlist=[];
  if(user.points===undefined) user.points=0;
  if(!user.pointsHistory) user.pointsHistory=[];
  document.getElementById('acct-name').textContent=user?user.name:session.name;
  document.getElementById('acct-email').textContent=session.email;
  const avEl=document.getElementById('acct-avatar-view');
  avEl.innerHTML=user&&user.avatar?`<img alt="" src="${esc(safeImg(user.avatar))}"/>`:(user&&user.name?user.name.charAt(0).toUpperCase():'—');
  document.getElementById('acctDashOrderCount').textContent=orders.filter(o=>o.customerEmail===session.email).length;
  document.getElementById('acctDashAddrCount').textContent=user.addresses.length;
  document.getElementById('acctDashWishCount').textContent=user.wishlist.length;
  const heroT=document.getElementById('acctHeroTitle');
  if(heroT) heroT.textContent='My account';
  const rec=document.getElementById('acctRecentOrders');
  if(rec){
    const mine=orders.filter(o=>o.customerEmail===session.email).slice(0,4);
    rec.innerHTML=mine.length?mine.map(o=>`
      <div class="dash-list-row" style="cursor:pointer" onclick="viewOrderDetail('${jsId(o.id)}')">
        <div>
          <div style="font-size:.84rem;color:var(--cream);font-weight:600">${esc(o.id)}</div>
          <div style="font-size:.7rem;color:var(--muted);margin-top:.15rem">${esc(o.date||'')} · ৳${Number(o.total||0).toLocaleString()}</div>
        </div>
        <span class="order-status status-${esc(o.status)}" style="font-size:.6rem">${esc(ORDER_STAGE_LABELS[o.status])||esc(o.status)}</span>
      </div>`).join(''):'<div class="admin-empty-state" style="border:none;padding:2.2rem 1rem;background:transparent">You haven\'t placed any orders yet.</div>';
  }
  showAcctSection('dashboard');
}

function showAcctSection(name){
  { const cur=document.getElementById('acctView_track'); if(name!=='track' && cur && cur.style.display==='block'){ const i=document.getElementById('trkAcctInput'); if(i) i.value=''; const r=document.getElementById('trkAcctResult'); if(r) r.innerHTML=''; } }   // leaving Track Order: forget the search
  ['dashboard','profile','password','orders','orderDetail','track','addresses','points','wishlist'].forEach(s=>{
    const el=document.getElementById('acctView_'+s);
    if(el) el.style.display = (s===name) ? 'block' : 'none';
  });
  const navKey=(name==='orderDetail')?'orders':name;
  document.querySelectorAll('#acctNav .acct-nav-btn').forEach(b=>b.classList.toggle('active',b.dataset.acct===navKey));
  if(name==='profile') populateProfileForm();
  if(name==='orders') renderMyOrders();
  if(name==='track') renderTrackSection();
  if(name==='orders'||name==='track'||name==='orderDetail') refreshMyOrders();
  if(name==='addresses') renderAddresses();
  if(name==='points') renderPointsPage();
  if(name==='wishlist') renderWishlist();
  if(name==='password'){
    ['pw-current','pw-new','pw-confirm'].forEach(id=>{const el=document.getElementById(id); if(el) el.value='';});
    document.getElementById('passwordError').style.display='none';
    pwResetAll();
  }
  window.scrollTo({top:0,behavior:'smooth'});
}

// ── EDIT PROFILE ─────────────────────────────────────────────────────────────
function populateProfileForm(){
  const user=getCurrentUser(); if(!user) return;
  document.getElementById('prof-name').value=user.name||'';
  document.getElementById('prof-username').value=user.username||'';
  document.getElementById('prof-email').value=user.email||'';
  document.getElementById('prof-phone').value=user.phone||'';
  document.getElementById('profileAvatarCircle').innerHTML=user.avatar?`<img alt="" src="${esc(safeImg(user.avatar))}"/>`:(user.name?esc(user.name.charAt(0).toUpperCase()):'—')+'<div class="avatar-upload-edit">Change</div>';
  document.getElementById('profileError').style.display='none';
}
function handleAvatarUpload(e){
  const file=e.target.files&&e.target.files[0];
  if(!file) return;
  readImageSafe(file,{maxBytes:2*1024*1024,maxDim:400}).then(function(data){
    const user=getCurrentUser(); if(!user) return;
    user.avatar=data;
    saveUsers();
    document.getElementById('profileAvatarCircle').innerHTML=`<img alt="" src="${esc(safeImg(user.avatar))}"/><div class="avatar-upload-edit">Change</div>`;
    document.getElementById('acct-avatar-view').innerHTML=`<img alt="" src="${esc(safeImg(user.avatar))}"/>`;
    showToast('✓ Profile photo updated.');
  }).catch(function(err){ showToast(err.message||'Could not read that image.'); e.target.value=''; });
}
function removeAvatar(){
  const user=getCurrentUser(); if(!user) return;
  user.avatar=null; saveUsers();
  document.getElementById('profileAvatarCircle').innerHTML=(user.name?esc(user.name.charAt(0).toUpperCase()):'—')+'<div class="avatar-upload-edit">Change</div>';
  document.getElementById('acct-avatar-view').innerHTML=user.name?user.name.charAt(0).toUpperCase():'—';
  showToast('Profile photo removed.');
}
function saveProfile(){
  const user=getCurrentUser(); if(!user) return;
  const err=document.getElementById('profileError');
  const name=clean(document.getElementById('prof-name').value,60);
  const username=clean(document.getElementById('prof-username').value,30).replace(/[^\w.\-]+/g,'_');
  const phone=clean(document.getElementById('prof-phone').value,20);
  if(!name){ err.textContent='Please enter your full name.'; err.style.display='block'; return; }
  if(!username){ err.textContent='Please choose a username.'; err.style.display='block'; return; }
  const clash=users.find(u=>u.username && u.username.toLowerCase()===username.toLowerCase() && u.email!==user.email);
  if(clash){ err.textContent='That username is already taken.'; err.style.display='block'; return; }
  err.style.display='none';
  user.name=name; user.username=username; user.phone=phone;
  saveUsers();
  if(session){ session.name=name; saveSession(); }
  updateNavAccountUI();
  renderAccountPage();
  showAcctSection('dashboard');
  showToast('✓ Profile updated.');
}

// ── CHANGE PASSWORD ──────────────────────────────────────────────────────────
async function changePassword(){
  const err=document.getElementById('passwordError');
  const current=document.getElementById('pw-current').value;
  const next=document.getElementById('pw-new').value;
  const confirm=document.getElementById('pw-confirm').value;
  const fail=m=>{ err.textContent=m; err.style.display='block'; };
  if(!sb || !session || session.type!=='customer') return fail('Please sign in again.');
  if(!current) return fail('Please enter your current password.');
  { const pe=pwPolicyError(next); if(pe) return fail(pe); }
  if(next===current) return fail('Your new password must be different from the current one.');
  if(next!==confirm) return fail('New passwords do not match.');
  err.style.display='none';
  try{
    const {error:e1}=await sb.auth.signInWithPassword({email:normEmail(session.email),password:current});   // re-check the current password
    if(e1) return fail('Current password is incorrect.');
    const {error:e2}=await sb.auth.updateUser({password:next});
    if(e2) return fail('We could not update your password. Please try a stronger one.');
  }catch(e){ return fail('We could not update your password. Please try again.'); }
  ['pw-current','pw-new','pw-confirm'].forEach(id=>document.getElementById(id).value='');
  showAcctSection('dashboard');
  showToast('✓ Password updated.');
}

// ── ADDRESSES ─────────────────────────────────────────────────────────────────
function renderAddresses(){
  const user=getCurrentUser(); if(!user) return;
  if(!user.addresses) user.addresses=[];
  const con=document.getElementById('addrListContainer');
  const empty=document.getElementById('addrEmpty');
  closeAddressForm();
  if(!user.addresses.length){ con.innerHTML=''; empty.style.display='block'; return; }
  empty.style.display='none';
  con.innerHTML=user.addresses.map((a,idx)=>`
    <div class="addr-card${a.isDefault?' is-default':''} reveal" style="transition-delay:${Math.min(idx*70,350)}ms">
      <div class="addr-top-row">
        <span class="addr-label-tag">${esc(a.label)||'Address'}</span>
        ${a.isDefault?'<span class="addr-default-badge">Default</span>':''}
      </div>
      <div class="addr-name-line">${esc(a.name)||''} ${a.phone?'· '+esc(a.phone):''}</div>
      <div class="addr-detail-line">${esc(a.address)||''}${a.city?', '+esc(a.city):''}</div>
      <div class="addr-card-actions">
        ${!a.isDefault?`<button class="status-btn" onclick="setDefaultAddress('${jsId(a.id)}')">Set Default</button>`:''}
        <button class="status-btn" onclick="openAddressForm('${jsId(a.id)}')">Edit</button>
        <button class="status-btn" style="border-color:rgba(201,112,112,.3);color:#943e35" onclick="deleteAddress('${jsId(a.id)}')">Delete</button>
      </div>
    </div>`).join('');
  observeReveals();
}
function openAddressForm(id){
  const user=getCurrentUser(); if(!user) return;
  document.getElementById('addrFormWrap').style.display='block';
  document.getElementById('addressError').style.display='none';
  const addr = id ? user.addresses.find(a=>a.id===id) : null;
  document.getElementById('addr-edit-id').value=addr?addr.id:'';
  document.getElementById('addr-label').value=addr?addr.label:'';
  document.getElementById('addr-name').value=addr?addr.name:(user.name||'');
  document.getElementById('addr-phone').value=addr?addr.phone:(user.phone||'');
  document.getElementById('addr-address').value=addr?addr.address:'';
  document.getElementById('addr-city').value=addr?addr.city:'';
  document.getElementById('addr-default').checked=addr?!!addr.isDefault:(user.addresses.length===0);
  document.getElementById('addrFormWrap').scrollIntoView({behavior:'smooth',block:'center'});
}
function closeAddressForm(){
  const el=document.getElementById('addrFormWrap');
  if(el) el.style.display='none';
}
function saveAddress(){
  const user=getCurrentUser(); if(!user) return;
  const err=document.getElementById('addressError');
  const label=clean(document.getElementById('addr-label').value,30)||'Address';
  const name=clean(document.getElementById('addr-name').value,60);
  const phone=clean(document.getElementById('addr-phone').value,20);
  const address=clean(document.getElementById('addr-address').value,200);
  const city=clean(document.getElementById('addr-city').value,60);
  const isDefault=document.getElementById('addr-default').checked;
  const editId=document.getElementById('addr-edit-id').value;
  if(!name||!phone||!address){ err.textContent='Please fill in name, phone, and address.'; err.style.display='block'; return; }
  err.style.display='none';
  if(!user.addresses) user.addresses=[];
  if(isDefault) user.addresses.forEach(a=>a.isDefault=false);
  if(editId){
    const a=user.addresses.find(x=>x.id===editId);
    if(a){ Object.assign(a,{label,name,phone,address,city,isDefault}); }
  } else {
    user.addresses.push({id:'addr_'+Date.now(),label,name,phone,address,city,isDefault:isDefault||user.addresses.length===0});
  }
  saveUsers();
  renderAddresses();
  showToast('✓ Address saved.');
}
function setDefaultAddress(id){
  const user=getCurrentUser(); if(!user) return;
  user.addresses.forEach(a=>a.isDefault=(a.id===id));
  saveUsers(); renderAddresses(); showToast('✓ Default address updated.');
}
function deleteAddress(id){
  const user=getCurrentUser(); if(!user) return;
  if(!confirm('Delete this address?')) return;
  user.addresses=user.addresses.filter(a=>a.id!==id);
  if(user.addresses.length && !user.addresses.some(a=>a.isDefault)) user.addresses[0].isDefault=true;
  saveUsers(); renderAddresses(); showToast('Address deleted.');
}

// ── WISHLIST ──────────────────────────────────────────────────────────────────
function wishHeartHTML(productId){
  const active=isWishlisted(productId);
  return `<button type="button" class="wish-heart-btn${active?' active':''}" aria-label="Save to wish list" aria-pressed="${active}" title="${active?'Remove from wish list':'Add to wish list'}" onclick="event.stopPropagation();toggleWishlist(${jsIdL(productId)})">
    <svg viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78Z"/></svg>
  </button>`;
}
function isWishlisted(productId){
  const user=getCurrentUser();
  return !!(user && user.wishlist && user.wishlist.includes(productId));
}
function toggleWishlist(productId){
  const user=getCurrentUser();
  if(!user){ showToast('Please sign in to save items to your wish list.'); showAuthPage(); return; }
  if(!user.wishlist) user.wishlist=[];
  const i=user.wishlist.indexOf(productId);
  if(i>-1){ user.wishlist.splice(i,1); showToast('Removed from wish list.'); }
  else { user.wishlist.push(productId); showToast('✓ Added to wish list.'); }
  saveUsers();
  updateWishlistBadge();
  renderProducts(); renderCollection();
  if(currentModalProduct && currentModalProduct.id===productId){
    const btn=document.querySelector('#modalImg .wish-heart-btn');
    if(btn) btn.outerHTML=wishHeartHTML(productId);
  }
  const wlView=document.getElementById('acctView_wishlist');
  if(wlView && wlView.style.display!=='none') renderWishlist();
}
function renderPointsPage(){
  const user=getCurrentUser(); if(!user) return;
  if(user.points===undefined) user.points=0;
  if(!user.pointsHistory) user.pointsHistory=[];
  document.getElementById('pointsBalanceDisplay').textContent=(user.points||0).toLocaleString()+' PTS';
  document.getElementById('pointsBalanceValue').textContent=(user.points||0).toLocaleString();
  const con=document.getElementById('pointsHistoryContainer');
  const empty=document.getElementById('pointsHistoryEmpty');
  const history=user.pointsHistory.slice().reverse();
  if(!history.length){ con.innerHTML=''; empty.style.display='block'; return; }
  empty.style.display='none';
  con.innerHTML=history.map(h=>`
    <div class="points-history-row">
      <div>
        <div class="points-history-title">${esc(h.title)}</div>
        <div class="points-history-date">${esc(h.date)}</div>
      </div>
      <div class="points-history-amt ${h.amount>=0?'earn':'redeem'}">${h.amount>=0?'+':''}${h.amount.toLocaleString()} PTS</div>
    </div>`).join('');
}
function renderWishlist(){
  const user=getCurrentUser();
  const grid=document.getElementById('wishlistGrid');
  const empty=document.getElementById('wishlistEmpty');
  const ids=(user&&user.wishlist)?user.wishlist:[];
  const list=products.filter(p=>ids.includes(p.id));
  if(!list.length){ grid.innerHTML=''; empty.style.display='block'; return; }
  empty.style.display='none';
  grid.innerHTML=list.map((p,idx)=>buildProductCard(p,idx)).join('');
  observeReveals();
}
function updateWishlistBadge(){
  const user=getCurrentUser();
  const count=(user&&user.wishlist)?user.wishlist.length:0;
  const el=document.getElementById('wishlistCount');
  if(el) el.textContent=count;
}
function handleWishlistNavClick(){
  if(!session || session.type!=='customer'){ showToast('Please sign in to view your wish list.'); showAuthPage(); return; }
  showAccountPage();
  showAcctSection('wishlist');
}

const CHECK_ICON='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="m8.5 12.5 2.5 2.5 5-5"/></svg>';

function renderMyOrders(){
  const con=document.getElementById('myOrdersContainer');
  const empty=document.getElementById('myOrdersEmpty');
  const mine=orders.filter(o=>o.customerEmail && o.customerEmail===session.email);
  mine.forEach(ensureOrderShape);
  if(!mine.length){ con.innerHTML=''; empty.style.display='block'; return; }
  empty.style.display='none';
  con.innerHTML=mine.map((o,idx)=>{
    const first=(o.items&&o.items[0])||{};
    const extraCount=o.items.length-1;
    return `
    <div class="myorder-card reveal" style="transition-delay:${Math.min(idx*70,350)}ms">
      <div class="myorder-card-top">
        <div>
          <div class="myorder-id">Order# ${esc(o.id.replace('ESS-',''))}</div>
          <div class="myorder-date">Date Added: ${esc(o.date)}</div>
        </div>
        <span class="order-status myorder-status-pill status-${esc(o.status)}">${o.status==='finished'?CHECK_ICON:''}${esc(ORDER_STAGE_LABELS[o.status])||esc(o.status)}</span>
      </div>
      ${buildMiniProgress(o)}
      <div class="myorder-products">
        <div class="myorder-product-row">
          <div class="myorder-product-img">${itemImgTag(first,'🧴')}</div>
          <div class="myorder-product-name">${esc(first.name)}${extraCount>0?`<br><span style="color:var(--muted);font-size:.72rem">+${extraCount} Item(s)</span>`:`<br><span style="color:var(--muted);font-size:.72rem">${esc(first.brand)} · ${esc(first.ml)}ml${first.qty>1?' × '+esc(first.qty):''}</span>`}</div>
          <div class="myorder-product-price">৳${o.total.toLocaleString()}</div>
          <button class="invoice-open" type="button" data-id="${esc(o.id)}" onclick="openInvoice(this.dataset.id)">Invoice</button>
          <button class="myorder-view-btn" onclick="viewOrderDetail('${jsId(o.id)}')">View</button>
          <button class="myorder-view-btn myorder-track-btn" onclick="trackFromCard('${jsId(o.id)}')">Track</button>
        </div>
      </div>
    </div>`;}).join('');
  observeReveals();
}

let __odCurrent='';
function fillOrderDetail(o){
  ensureOrderShape(o);
  __odCurrent=o.id;
  const trk=document.getElementById('odTracker'); if(trk) trk.innerHTML=`<div class="trk-card">${buildTrackerHTML(o,{compact:true})}</div>`;
  document.getElementById('odIdHeading').textContent='#'+o.id.replace('ESS-','');
  const pill=document.getElementById('odStatusPill');
  pill.className='order-status status-'+o.status;
  pill.textContent=ORDER_STAGE_LABELS[o.status]||o.status;

  document.getElementById('odAddress').innerHTML=`
    <strong>${esc(o.customer.name)}</strong><br>
    ${esc(o.customer.address)}${o.customer.district?', '+esc(o.customer.district):''}<br>
    Bangladesh
    <div class="muted-line">Mobile: ${esc(o.customer.phone)}</div>`;

  document.getElementById('odSummary').innerHTML=`
    <div class="order-summary-row"><span>Sub-Total</span><span>৳${o.subtotal.toLocaleString()}</span></div>
    <div class="order-summary-row"><span>Home Delivery</span><span>৳${o.delivery.toLocaleString()}</span></div>
    ${o.tierDiscount?`<div class="order-summary-row"><span>Fragrance savings (${esc(o.tierDiscount.pct)}%)</span><span>-৳${o.tierDiscount.discount.toLocaleString()}</span></div>`:''}
    ${o.coupon?`<div class="order-summary-row"><span>Coupon (${jsId(o.coupon.code)})</span><span>-৳${o.coupon.discount.toLocaleString()}</span></div>`:''}
    ${o.pointsRedeemed?`<div class="order-summary-row"><span>Essentra Points Redeemed</span><span>-৳${o.pointsRedeemed.toLocaleString()}</span></div>`:''}
    <div class="order-summary-row grand"><span>Total</span><span>৳${o.total.toLocaleString()}</span></div>
    <div class="order-summary-row paid"><span>Paid</span><span>৳${o.paid.toLocaleString()}</span></div>
    <div class="order-summary-row due"><span>Due</span><span>৳${o.due.toLocaleString()}</span></div>
    ${o.pointsEarned?`<div class="order-summary-row"><span>Points Earned</span><span>+${o.pointsEarned.toLocaleString()} PTS</span></div>`:''}`;

  document.getElementById('odProductsBody').innerHTML=o.items.map(i=>`
    <tr>
      <td><div class="order-detail-prod-cell"><div class="myorder-product-img">${itemImgTag(i,'🧴')}</div><span>${esc(i.name)}</span></div></td>
      <td>${esc(i.qty)}</td>
      <td>৳${(i.price*i.qty).toLocaleString()}</td>
    </tr>`).join('');

  let cancelBtnWrap=document.getElementById('odCancelBtnWrap');
  if(!cancelBtnWrap){
    cancelBtnWrap=document.createElement('div');
    cancelBtnWrap.id='odCancelBtnWrap';
    cancelBtnWrap.style.marginTop='1.6rem';
    document.querySelector('#acctView_orderDetail .order-detail-card').appendChild(cancelBtnWrap);
  }
  cancelBtnWrap.innerHTML = o.status==='pending'
    ? `<button class="status-btn" style="border-color:rgba(201,112,112,.3);color:#943e35" onclick="customerCancelOrder('${jsId(o.id)}')">Cancel Order</button>`
    : '';

  const stageEntries=o.history.filter(h=>h.stage!=='cancelled').slice().reverse();
  const cancelledEntry=o.history.find(h=>h.stage==='cancelled');
  const allEntries=cancelledEntry?[cancelledEntry,...stageEntries]:stageEntries;
  document.getElementById('odTimeline').innerHTML=allEntries.map(h=>`
    <div class="timeline-item${h.stage==='cancelled'?' is-cancelled':''}">
      <div class="timeline-title">${esc(h.title)}</div>
      ${h.note?`<div class="timeline-note">${esc(h.note)}</div>`:''}
      <div class="timeline-date">${esc(h.date)}</div>
    </div>`).join('');

}
function viewOrderDetail(id){
  const o=orders.find(x=>x.id===id); if(!o) return;
  fillOrderDetail(o);
  showAcctSection('orderDetail');
}

async function customerCancelOrder(id){
  const o=orders.find(x=>x.id===id);
  if(!o || o.status!=='pending') return;
  const reason=prompt('Please enter a reason for cancelling this order:','');
  if(reason===null) return;
  if(!reason.trim()){ showToast('Please provide a cancellation reason.'); return; }
  try{
    const {data,error}=await sb.rpc('cancel_my_order',{p_order_id:id,p_reason:reason.trim()});
    if(error||!data||!data.ok) throw new Error('x');
    Object.assign(o,data.order);
  }catch(e){ showToast('We could not cancel this order — it may already be confirmed. Please contact us.','error'); return; }
  save('essentra_orders',orders);
  showAcctSection('orders');
  showToast(`Order ${id} has been cancelled.`);
}

// ── ORDER TRACKING (customer) ────────────────────────────────────────────────
const TRACK_INFO={
  pending:'We have received your order and will confirm it shortly.',
  paymentPaid:'Your payment has been received. Thank you!',
  confirmed:'Your order is confirmed and is being prepared.',
  billing:'Your invoice has been generated and your order is being packed.',
  shipped:'Your order is on its way to you.',
  delivered:'Your order has been delivered.',
  finished:'Order completed. Thank you for shopping with us!'
};
const TRACK_PAY_NAMES={cod:'Cash on Delivery',bkash:'bKash',nagad:'Nagad',rocket:'Rocket'};
function trkEsc(s){ return String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function trkShortId(id){ return String(id||'').replace(/^ESS-/i,''); }
function trkNormId(v){ v=String(v||'').trim().replace(/\s+/g,''); if(!v) return ''; return /^ess-/i.test(v)?'ESS-'+v.slice(4):'ESS-'+v; }
function trkPhoneKey(v){ return String(v||'').replace(/\D/g,'').slice(-10); }
function trkNote(h){
  if(!h) return '';
  const n=String(h.note||'').trim();
  if(!n || /^done$/i.test(n)) return TRACK_INFO[h.stage]||'';
  if(h.stage==='paymentPaid' && /^Payer Info/i.test(n)) return TRACK_INFO.paymentPaid;
  return n;
}
function buildMiniProgress(o){
  if(o.status==='cancelled') return '<div class="trk-mini trk-mini-cancel">✕ This order was cancelled</div>';
  let idx=ORDER_STAGES.indexOf(o.status); if(idx<0) idx=0;
  const pct=Math.round(((idx+1)/ORDER_STAGES.length)*100);
  return `<div class="trk-mini"><div class="trk-mini-bar"><span style="width:${pct}%"></span></div><div class="trk-mini-txt"><strong>${trkEsc(ORDER_STAGE_LABELS[o.status]||o.status)}</strong><span>${idx+1} of ${ORDER_STAGES.length}</span></div></div>`;
}
function buildTrackerHTML(o,opts){
  opts=opts||{};
  ensureOrderShape(o);
  const cancelled=o.status==='cancelled';
  let idx=ORDER_STAGES.indexOf(o.status); if(idx<0) idx=0;
  const hist=Array.isArray(o.history)?o.history.filter(Boolean):[];
  const byStage={}; hist.forEach(h=>{ if(h.stage) byStage[h.stage]=h; });
  const steps=ORDER_STAGES.map((s,i)=>{
    let st='';
    if(cancelled) st=byStage[s]?'done':'';
    else if(i<idx || (s==='finished' && i===idx)) st='done';
    else if(i===idx) st='current';
    const h=byStage[s];
    return `<li class="trk-step ${st}"${st==='current'?' aria-current="step"':''}><span class="trk-dot" aria-hidden="true">${st==='done'?'✓':i+1}</span><div class="trk-stext"><div class="trk-sl">${esc(ORDER_STAGE_LABELS[s])}</div><div class="trk-sd">${(st&&h&&h.date)?trkEsc(h.date):''}</div></div></li>`;
  }).join('');

  let now='';
  if(cancelled){
    now=`<div class="trk-cancel"><b>Order cancelled</b>${o.cancelReason?`<div>Reason: ${trkEsc(o.cancelReason)}</div>`:''}</div>`;
  } else {
    const cur=byStage[o.status];
    let extra='';
    if(o.status==='shipped' && (o.deliverymanName||o.deliverymanPhone)){
      extra+=`<div class="trk-ride"><span>🚚 Deliveryman: <b>${trkEsc(o.deliverymanName||'Our rider')}</b></span>${o.deliverymanPhone?`<a class="trk-call" href="tel:${trkEsc(String(o.deliverymanPhone).replace(/[^\d+]/g,''))}">Call ${trkEsc(o.deliverymanPhone)}</a>`:''}</div>`;
    }
    if(o.invoiceNo && idx>=ORDER_STAGES.indexOf('billing')) extra+=`<div class="trk-ride"><span>🧾 Invoice: <b>${trkEsc(o.invoiceNo)}</b></span></div>`;
    now=`<div class="trk-now"><div class="trk-now-title">${trkEsc(ORDER_STAGE_LABELS[o.status]||o.status)}</div><div class="trk-now-text">${trkEsc(trkNote(cur)||TRACK_INFO[o.status]||'')}</div>${extra}</div>`;
  }

  const items=(o.items||[]).map(i=>`<li><span class="trk-it" style="display:flex;align-items:center;gap:.65rem;min-width:0">${itemThumb(i)}<span>${trkEsc(i.name)}${i.ml?` <em>${trkEsc(i.ml)}ml</em>`:''}</span></span><b>× ${Number(i.qty)||1}</b></li>`).join('');
  const total=Number(o.total)||0, paid=Number(o.paid)||0, due=Math.max(0,Number(o.due)||0);
  const pmKey=o.payment&&o.payment.method?String(o.payment.method).toLowerCase():'';
  const payLine=`${trkEsc(TRACK_PAY_NAMES[pmKey]||pmKey.toUpperCase()||'Payment')} · Total ৳${total.toLocaleString()} · ${due>0?`<b>Due ৳${due.toLocaleString()}</b>`:`<b class="trk-paid">Paid ৳${paid.toLocaleString()}</b>`}`;
  const updates=hist.slice().reverse().map(h=>{
    const n=trkNote(h);
    return `<li><div class="trk-u-t">${trkEsc(h.title||ORDER_STAGE_LABELS[h.stage]||h.stage)}</div>${n?`<div class="trk-u-n">${trkEsc(n)}</div>`:''}<div class="trk-u-d">${trkEsc(h.date||'')}</div></li>`;
  }).join('');
  const last=hist.length?hist[hist.length-1]:null;
  const nItems=(o.items||[]).reduce((n,i)=>n+(Number(i.qty)||1),0);
  return `<div class="trk-in">
    ${opts.compact?'':`<div class="trk-head">
      <div><div class="trk-id">Order #${trkEsc(trkShortId(o.id))}</div><div class="trk-sub">Placed ${trkEsc(o.date||'')} · ${nItems} item${nItems===1?'':'s'}</div></div>
      <span class="order-status status-${trkEsc(o.status)}">${trkEsc(ORDER_STAGE_LABELS[o.status]||o.status)}</span>
    </div>`}
    ${now}
    <ol class="trk-steps${cancelled?' trk-steps-x':''}">${steps}</ol>
    ${opts.compact?'':`<div class="trk-cols${opts.noUpdates?' trk-cols-1':''}">
      <div><div class="trk-h">Items</div><ul class="trk-items">${items}</ul><div class="trk-pay">${payLine}</div></div>
      ${opts.noUpdates?'':`<div><div class="trk-h">All updates</div><ul class="trk-updates">${updates||'<li><div class="trk-u-n">No updates yet.</div></li>'}</ul></div>`}
    </div>`}
    ${last&&last.date?`<div class="trk-foot">Last updated: ${trkEsc(last.date)}</div>`:''}
  </div>`;
}

function myOrdersList(){
  if(!session || session.type!=='customer') return [];
  const m=orders.filter(o=>o.customerEmail && o.customerEmail===session.email);
  m.forEach(ensureOrderShape);
  return m.slice().sort((a,b)=>(b.ts||0)-(a.ts||0));
}
function renderTrackSection(){
  const box=document.getElementById('trkAcctResult'); if(!box) return;
  const input=document.getElementById('trkAcctInput');
  const q=String(input?input.value:'').trim().toLowerCase().replace(/^ess-/,'');
  const mine=myOrdersList();
  if(!mine.length){
    box.innerHTML='<div class="trk-empty">You haven\'t placed any orders yet. <a href="/collection" onclick="showCollectionPage();return false;" style="color:var(--gold)">Start shopping →</a></div>';
    return;
  }
  let list;
  if(q){
    list=mine.filter(o=>trkShortId(o.id).toLowerCase().includes(q));
    if(!list.length){ box.innerHTML=`<div class="trk-empty">None of your orders match “${trkEsc(q)}”.</div>`; return; }
  } else {
    // nothing asked for yet -> a clean form (no earlier order is shown)
    box.innerHTML='<div class="trk-empty">Enter an Order ID above and press <strong>Track</strong> to see where your order is.</div>'; return;
  }
  box.innerHTML=list.map(o=>`<div class="trk-card">${buildTrackerHTML(o)}<div class="trk-actions"><button type="button" class="status-btn" onclick="viewOrderDetail('${jsId(o.id)}')">Full order details</button></div></div>`).join('')
    +(!q&&mine.length>list.length?`<div class="trk-more">Showing ${list.length>1?'your active orders':'your latest order'}. Search an Order ID above for any other order, or <a href="#" onclick="showAcctSection('orders');return false;">view all orders</a>.</div>`:'');
}
function trackFromCard(id){
  showAcctSection('track');
  const input=document.getElementById('trkAcctInput'); if(input) input.value=trkShortId(id);
  renderTrackSection();
}
function trackJustPlaced(){
  const id=window.__lastOrderId||'';
  closeCheckout();
  if(session && session.type==='customer'){
    showAccountPage(); showAcctSection('track');
    const input=document.getElementById('trkAcctInput'); if(input){ input.value=trkShortId(id); renderTrackSection(); }
  } else openTrackOverlay(id);
}

// ── public "Track Order" window (Order ID + phone) ───────────────────────────
let __trkTimer=null, __trkLast='';
function openTrackOverlay(prefillId){
  const ov=document.getElementById('trackOverlay'); if(!ov) return;
  if(prefillId) document.getElementById('trkOrderId').value=trkShortId(prefillId);
  try{ const u=getCurrentUser&&getCurrentUser(); const ph=document.getElementById('trkPhone'); if(u&&u.phone&&ph&&!ph.value) ph.value=u.phone; }catch(e){}
  document.getElementById('trkMsg').textContent='';
  ov.classList.add('open');
  if(document.getElementById('trkOrderId').value && (document.getElementById('trkPhone').value || myOrdersList().length)) trackOrderLookup();
}
// Wipe the tracking inputs and results so a previous order (and its details) is never shown to the next person/visit.
function resetTrackingUI(){
  stopTrkWatch();
  ['trkOrderId','trkPhone','trkAcctInput'].forEach(id=>{ const e=document.getElementById(id); if(e) e.value=''; });
  const m=document.getElementById('trkMsg'); if(m) m.textContent='';
  ['trkResult','trkAcctResult'].forEach(id=>{ const e=document.getElementById(id); if(e) e.innerHTML=''; });
}
function closeTrackOverlay(){
  const ov=document.getElementById('trackOverlay'); if(ov) ov.classList.remove('open');
  resetTrackingUI();
}
function stopTrkWatch(){ if(__trkTimer){ clearInterval(__trkTimer); __trkTimer=null; } __trkLast=''; }
function startTrkWatch(){
  if(__trkTimer) return;
  __trkTimer=setInterval(async()=>{
    const ov=document.getElementById('trackOverlay');
    if(document.hidden || !ov || !ov.classList.contains('open')) return;
    if(session && session.type==='customer') await refreshMyOrders(true);
    trackOrderLookup(true);
  },30000);
}
async function trkFetch(id,phoneKey){
  if(sb){
    try{
      const {data,error}=await sb.rpc('track_order',{p_order_id:id,p_phone:phoneKey});
      if(!error && data){ if(data.rateLimited) return {order:null,rateLimited:true}; return data.found?{order:data.order}:{order:null}; }
    }catch(e){}
  }
  // tracking function not installed (or offline): use the orders this browser already has
  const o=orders.find(x=>x.id===id && trkPhoneKey(x.customer&&x.customer.phone)===phoneKey);
  return {order:o||null};
}
async function trackOrderLookup(silent){
  const msg=document.getElementById('trkMsg'), res=document.getElementById('trkResult'), btn=document.getElementById('trkGo');
  const id=trkNormId(document.getElementById('trkOrderId').value);
  const pk=trkPhoneKey(document.getElementById('trkPhone').value);
  const own=(session&&session.type==='customer')?orders.find(o=>o.id===id && o.customerEmail && o.customerEmail===session.email):null;
  if(!id){ msg.textContent='Please enter your Order ID.'; return; }
  if(!own && pk.length<10){ msg.textContent='Please enter the phone number you used for this order.'; return; }
  if(!silent){ btn.disabled=true; btn.textContent='Checking…'; msg.textContent=''; }
  let r; try{ r=own?{order:own}:await trkFetch(id,pk); }catch(e){ r={order:null}; }
  if(!silent){ btn.disabled=false; btn.textContent='Track Order'; }
  if(!r.order){
    if(!silent){ msg.textContent=r.rateLimited?'Too many attempts. Please wait a few minutes and try again.':'We could not find an order with those details. Please check the Order ID and phone number.'; res.innerHTML=''; stopTrkWatch(); }
    return;
  }
  msg.textContent='';
  const o=r.order; ensureOrderShape(o);
  const key=o.id+':'+o.status;
  if(silent && __trkLast && __trkLast.split(':')[0]===o.id && __trkLast!==key) showToast(`Your order is now ${ORDER_STAGE_LABELS[o.status]||o.status}.`);
  __trkLast=key;
  res.innerHTML=`<div class="trk-card">${buildTrackerHTML(o)}</div>`;
  startTrkWatch();
}

// ── live refresh: admin changes reach the customer without reloading ─────────
let __ordSyncBusy=false;
function trkViewVisible(){
  return ['acctView_orders','acctView_track','acctView_orderDetail'].some(id=>{ const e=document.getElementById(id); return e && e.style.display==='block'; });
}
function rerenderTrackingViews(){
  const vis=id=>{ const e=document.getElementById(id); return !!e && e.style.display==='block'; };
  try{
    if(vis('acctView_orders')) renderMyOrders();
    if(vis('acctView_track')) renderTrackSection();
    if(vis('acctView_orderDetail') && __odCurrent){ const o=orders.find(x=>x.id===__odCurrent); if(o) fillOrderDetail(o); }
  }catch(e){ console.warn('tracking re-render failed',e); }
}
async function refreshMyOrders(silent){
  if(__ordSyncBusy || !sb || !session || session.type!=='customer') return;
  __ordSyncBusy=true;
  try{
    const ids=myOrdersList().map(o=>o.id);
    let rows=null;
    if(ids.length){
      const r2=await sb.from('orders').select('id,data').in('id',ids);       // the store's live copy (has admin updates)
      if(!r2.error && r2.data && r2.data.length) rows=r2.data;
    }
    if(!rows){
      const r1=await sb.from('customer_orders').select('id,data');          // customer's own copy (kept in sync by tracking SQL)
      if(!r1.error && r1.data && r1.data.length) rows=r1.data;
    }
    if(!rows) return;
    let changed=false;
    rows.forEach(r=>{
      const d=r.data; if(!d||!d.id) return;
      const i=orders.findIndex(o=>o.id===d.id);
      if(i===-1){ if(d.customerEmail===session.email){ orders.push(d); changed=true; } return; }
      const old=orders[i];
      if(JSON.stringify(old)===JSON.stringify(d)) return;
      if(old.status!==d.status && !silent){ try{ showToast(`Order #${trkShortId(d.id)} is now ${ORDER_STAGE_LABELS[d.status]||d.status}.`); }catch(e){} }
      orders[i]=d; changed=true;
      if(typeof cloudSnap!=='undefined' && cloudSnap && cloudSnap.orders) cloudSnap.orders[String(d.id)]=JSON.stringify(d);
    });
    if(changed){ save('essentra_orders',orders); rerenderTrackingViews(); }
  }catch(e){ console.warn('order refresh failed',e); }
  finally{ __ordSyncBusy=false; }
}
setInterval(()=>{ if(!document.hidden && session && session.type==='customer' && trkViewVisible()) refreshMyOrders(); },30000);
document.addEventListener('visibilitychange',()=>{ if(!document.hidden && session && session.type==='customer' && trkViewVisible()) refreshMyOrders(); });

// Admin username/password now managed via Settings tab
function saveSettings(){
  const newName = document.getElementById('set-adminname') ? document.getElementById('set-adminname').value.trim() : '';
  const newPass = document.getElementById('set-newpass') ? document.getElementById('set-newpass').value : '';
  if(newName){ adminCreds.name=newName.slice(0,60); if(session && session.type==='admin'){ session.name=adminCreds.name; } }
  let pwBlocked=false;
  if(newPass){
    const curEl=document.getElementById('set-currentpass'); const curPass=curEl?curEl.value:'';
    const pe=pwPolicyError(newPass);
    if(pe){ pwBlocked=true; showToast(pe,'error'); }
    else if(!curPass){ pwBlocked=true; showToast('Enter your current password to change it.','error'); }
    else if(sb && isAdminSession()){
      (async function(){
        try{
          // Re-verify the CURRENT password so a stolen/left-open session cannot silently take over the admin account.
          const {error:e1}=await sb.auth.signInWithPassword({email:adminCreds.email,password:curPass});
          if(e1){ secLog('admin_pw_change_denied',{}); showToast('Current password is incorrect.','error'); return; }
          const r=await sb.auth.updateUser({password:newPass});
          if(r&&r.error) showToast('Could not change the password: '+r.error.message,'error');
          else { secLog('admin_pw_changed',{}); showToast('✓ Admin password changed.'); ['set-newpass','set-currentpass'].forEach(function(id){ var f=document.getElementById(id); if(f) f.value=''; }); }
        }catch(e){ showToast('Could not change the password. Please try again.','error'); }
      })();
    }
  }
  renderAdminProfileCard();
  if(newName) showToast('✓ Admin profile updated.');
  settings={
    ...settings,
    siteName:document.getElementById('set-sitename').value.trim()||'Essentra',
    footerWordmark:document.getElementById('set-footerwordmark').value.trim(),
    email:document.getElementById('set-email').value.trim(),
    address:document.getElementById('set-address').value.trim(),
    facebook:document.getElementById('set-facebook').value.trim(),
    whatsapp:document.getElementById('set-whatsapp').value.trim(),
    instagram:document.getElementById('set-instagram').value.trim(),
    bkash:document.getElementById('set-bkash').value.trim(),
    nagad:document.getElementById('set-nagad').value.trim(),
    rocket:document.getElementById('set-rocket').value.trim(),
    phone:document.getElementById('set-phone').value.trim(),
    deliveryInside:Number(document.getElementById('set-deliveryInside').value)||80,
    deliveryOutside:Number(document.getElementById('set-deliveryOutside').value)||140,
    freeabove:Number(document.getElementById('set-freeabove').value)||0,
    promoItems:[...document.querySelectorAll('#promoItemsList input')].map(i=>i.value.trim()).filter(Boolean),
    promoInterval:clampPromoInterval(document.getElementById('set-promoInterval')?document.getElementById('set-promoInterval').value:2.5),
    pointsMinSpend:Number(document.getElementById('set-pointsminspend').value)||0,
    pointsPerAmount:Number(document.getElementById('set-pointsperamount').value)||100,
    pointsValue:Number(document.getElementById('set-pointsvalue').value)||1,
  };
  syncSettingsCloud();
  renderCart(); updateContactInfo(); applyBranding(); renderProducts(); renderCollection(); updatePointsRuleBox(); updatePromoBanner(); updateDeliveryZoneLabels(); if(!pwBlocked && !newPass) showToast('✓ Settings saved.');
}

// Update contact info & social links from settings (all set by the site owner in Admin → Settings)
// Bangladesh-friendly tel: link (01XXXXXXXXX / 8801XXXXXXXXX / +8801…); '' when it does not look like a phone number
function telHref(v){
  let d=String(v||'').replace(/[^\d+]/g,''); if(!d) return '';
  if(d.charAt(0)!=='+'){ if(/^8801\d{9}$/.test(d)) d='+'+d; else if(/^01\d{9}$/.test(d)) d='+88'+d; }
  return /^\+?\d{6,15}$/.test(d)?('tel:'+d):'';
}
function mailHref(v){
  v=String(v||'').trim();
  return /^[^\s@<>"'`,;]+@[^\s@<>"'`,;]+\.[^\s@<>"'`,;]+$/.test(v)?('mailto:'+v):'';
}
function updateContactInfo(){
  const setLine=(id,val,href)=>{
    const el=document.getElementById(id); if(!el) return;
    const isFooter=id.startsWith('footer-'), shown=!!val, admin=(typeof isAdminSession==='function'&&isAdminSession());
    el.textContent='';
    if(shown && href){
      const a=document.createElement('a'); a.href=href; a.textContent=val;
      a.style.cssText='color:inherit;text-decoration:none';       // looks the same, just tappable
      a.addEventListener('mouseenter',()=>{ a.style.textDecoration='underline'; });
      a.addEventListener('mouseleave',()=>{ a.style.textDecoration='none'; });
      el.appendChild(a);
    } else if(shown){ el.textContent=val; }
    else if(admin && !isFooter){ el.textContent='Set in Admin → Settings'; }   // only the owner ever sees the hint
    const box=el.parentElement; if(!box) return;
    if(isFooter) box.style.display=shown?'':'none';
    else if(box.parentElement && box.parentElement.classList.contains('contact-grid')) box.style.display=(shown||admin)?'':'none';
  };
  setLine('contact-phone',settings.phone,telHref(settings.phone));
  setLine('footer-phone',settings.phone,telHref(settings.phone));
  setLine('footer-email',settings.email,mailHref(settings.email));
  setLine('contact-email',settings.email,mailHref(settings.email));
  setLine('footer-address',settings.address,'');
  setLine('contact-address',settings.address,'');
  // nothing configured yet (and not the admin)? show a friendly line instead of an empty card
  (function(){
    const grid=document.querySelector('#contactOverlay .contact-grid'); if(!grid) return;
    const any=[...grid.children].some(c=>c.style.display!=='none');
    let note=document.getElementById('contactEmptyNote');
    if(!any){
      if(!note){ note=document.createElement('p'); note.id='contactEmptyNote'; note.style.cssText='color:#555;font-size:.95rem;margin:0;line-height:1.6'; note.textContent='Contact details will be available soon. Please reach us through our social pages.'; grid.parentNode.appendChild(note); }
      grid.style.display='none';
    } else { if(note) note.remove(); grid.style.display='grid'; }
  })();
  wireSocial('footerIG', settings.instagram, 'Instagram link not set yet. Add it in Admin → Settings.');
  wireSocial('footerFB', settings.facebook, 'Facebook link not set yet. Add it in Admin → Settings.');
  wireSocial('footerWA', settings.whatsapp ? ('https://wa.me/'+settings.whatsapp.replace(/[^0-9]/g,'')) : '', 'WhatsApp number not set yet. Add it in Admin → Settings.');
}
function wireSocial(id,url,msg){
  const el=document.getElementById(id);
  if(!el) return;
  url=safeUrl(url);                      // only http(s) links — a 'javascript:' value saved in settings can never run
  if(url){
    el.href=url; el.target='_blank'; el.rel='noopener noreferrer';
    el.onclick=null;
  } else {
    el.href=location.origin+'/'; el.removeAttribute('target');
    el.onclick=function(e){ e.preventDefault(); showToast(msg); };
  }
}
function updatePointsRuleBox(){
  const box=document.getElementById('pointsRuleBox');
  if(!box) return;
  const minSpend=Number(settings.pointsMinSpend)||0;
  const perAmount=Number(settings.pointsPerAmount)||100;
  const val=Number(settings.pointsValue)||1;
  box.textContent=`Earn 1 point for every ৳${perAmount.toLocaleString()} spent on orders above ৳${minSpend.toLocaleString()}. 1 point = ৳${val.toLocaleString()} — redeem your points as a discount at checkout.`;
}
function clampPromoInterval(v){
  const n=parseFloat(v);
  if(!isFinite(n)) return PROMO_INTERVAL/1000;
  return Math.min(60,Math.max(1,n));
}
function getPromoIntervalMs(){
  return Math.round(clampPromoInterval(settings && settings.promoInterval!=null ? settings.promoInterval : PROMO_INTERVAL/1000)*1000);
}
function setPromoIntervalPreset(sec){
  const inp=document.getElementById('set-promoInterval'); if(inp) inp.value=sec;
}
let __promoTimer=null;
function getPromoItems(){
  let items=Array.isArray(settings.promoItems)?settings.promoItems.map(s=>String(s).trim()).filter(Boolean):[];
  if(!items.length && settings.promoText && String(settings.promoText).trim()) items=[String(settings.promoText).trim()];
  if(!items.length){ items=['100% authentic fragrances · Cash on delivery nationwide']; }
  return items;
}
function promoItemEl(txt){
  const s=document.createElement('span'); s.className='promo-marquee-item'; s.innerHTML=PROMO_ICON;
  const t=document.createElement('span'); t.className='promo-discount-text'; t.textContent=txt; s.appendChild(t); return s;
}
function updatePromoBanner(){
  const bar=document.getElementById('promoBar'); if(!bar) return;
  if(__promoTimer){ clearInterval(__promoTimer); __promoTimer=null; }
  bar.innerHTML=''; bar.classList.add('promo-static');
  const items=getPromoItems().filter(item=>!/(?:WELCOME10|coupon code|essentra points)/i.test(item));
  if(!items.length)items.push('Discover your signature scent');
  const el=promoItemEl(items[0]); bar.appendChild(el);
  if(items.length>1){
    let idx=0; const txt=el.querySelector('.promo-discount-text');
    __promoTimer=setInterval(()=>{
      el.classList.add('promo-out');
      setTimeout(()=>{ idx=(idx+1)%items.length; txt.textContent=items[idx]; el.classList.remove('promo-out'); },300);
    },getPromoIntervalMs());
  }
}
function addPromoRow(val){
  const list=document.getElementById('promoItemsList'); if(!list) return;
  const row=document.createElement('div'); row.className='size-row';
  const inp=document.createElement('input'); inp.className='form-input'; inp.placeholder='Banner text'; inp.maxLength=120; inp.value=val||'';
  const btn=document.createElement('button'); btn.type='button'; btn.className='remove-size-btn'; btn.title='Remove';
  btn.innerHTML='<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>';
  btn.onclick=()=>row.remove();
  row.appendChild(inp); row.appendChild(btn); list.appendChild(row);
  if(!val) inp.focus();
}
function renderPromoItemsEditor(){
  const list=document.getElementById('promoItemsList'); if(!list) return;
  const ivl=document.getElementById('set-promoInterval'); if(ivl) ivl.value=getPromoIntervalMs()/1000;
  list.innerHTML='';
  let items=Array.isArray(settings.promoItems)?settings.promoItems:[];
  if(!items.length && settings.promoText) items=[settings.promoText];
  items.forEach(t=>addPromoRow(t));
}
// ── ADMIN: PREMIUM ATOMIZERS ─────────────────────────────────────────────────
let atomizerDraft=[];
function renderAtomizerAdmin(){
  atomizerDraft=getAtomizers().map(a=>({id:a.id,ml:a.ml,price:a.price,photo:a.photo||null,active:a.active!==false}));
  drawAtomizerRows();
}
function drawAtomizerRows(){
  const el=document.getElementById('atomizerRows'); if(!el) return;
  if(!atomizerDraft.length){ el.innerHTML='<div class="cust-empty-note">No atomizers yet. Click “Add Atomizer” to create one.</div>'; return; }
  el.innerHTML=atomizerDraft.map((a,i)=>`
    <div class="atz-admin-row">
      <div class="atz-admin-photo">
        <div class="atz-admin-thumb">${a.photo?`<img alt="" src="${esc(a.photo)}"/>`:'<span>No photo</span>'}</div>
        <label class="atz-upload-btn">${a.photo?'Change':'Upload'} photo<input type="file" accept="image/*" hidden onchange="handleAtomizerPhoto(${i},this)"/></label>
        ${a.photo?`<button type="button" class="link-btn" onclick="removeAtomizerPhoto(${i})">Remove photo</button>`:''}
      </div>
      <div class="atz-admin-fields">
        <div class="atz-admin-grid">
          <div class="form-group"><label class="form-label" for="atz-ml-${i}">Size (ml)</label><input autocomplete="off" name="atz-ml-${i}" class="form-input" id="atz-ml-${i}" type="number" min="1" step="1" placeholder="e.g. 5" value="${esc(a.ml)}" oninput="atomizerDraft[${i}].ml=this.value"/></div>
          <div class="form-group"><label class="form-label" for="atz-price-${i}">Price (৳)</label><input autocomplete="off" name="atz-price-${i}" class="form-input" id="atz-price-${i}" type="number" min="0" step="1" placeholder="e.g. 350" value="${esc(a.price)}" oninput="atomizerDraft[${i}].price=this.value"/></div>
        </div>
        <label class="atz-active"><input type="checkbox" name="atz-active-${i}" ${a.active?'checked':''} onchange="atomizerDraft[${i}].active=this.checked"/> Show on store</label>
      </div>
      <button type="button" class="remove-size-btn" title="Remove atomizer" aria-label="Remove atomizer" onclick="removeAtomizerRow(${i})"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg></button>
    </div>`).join('');
}
function addAtomizerRow(){
  atomizerDraft.push({id:'atz_'+Date.now().toString(36)+Math.random().toString(36).slice(2,6),ml:'',price:'',photo:null,active:true});
  drawAtomizerRows();
}
function removeAtomizerRow(i){ atomizerDraft.splice(i,1); drawAtomizerRows(); }
function removeAtomizerPhoto(i){ if(atomizerDraft[i]){ atomizerDraft[i].photo=null; drawAtomizerRows(); } }
function handleAtomizerPhoto(i,input){
  const f=input.files&&input.files[0]; if(!f||!atomizerDraft[i]) return;
  readImageSafe(f,{maxBytes:3*1024*1024,maxDim:500}).then(function(data){
    if(atomizerDraft[i]){ atomizerDraft[i].photo=data; drawAtomizerRows(); }
  }).catch(function(err){ showToast(err.message||'Could not read that image.','error'); input.value=''; });
}
function saveAtomizers(){
  const seen=new Set(); const out=[];
  for(let i=0;i<atomizerDraft.length;i++){
    const a=atomizerDraft[i];
    const ml=parseInt(a.ml,10); const price=Number(a.price);
    if(!(ml>0) || a.price==='' || a.price===null || isNaN(price) || price<0){ showToast(`Atomizer ${i+1}: enter a valid size (ml) and price.`,'error'); return; }
    if(seen.has(ml)){ showToast(`You added the ${ml}ml atomizer twice — only one per size is allowed.`,'error'); return; }
    seen.add(ml);
    out.push({id:a.id,ml,price:Math.round(price),photo:a.photo||null,active:a.active!==false});
  }
  settings={...settings,atomizers:out};
  syncSettingsCloud();
  renderCart();
  if(currentModalProduct && document.getElementById('productModal').classList.contains('open')){ renderModalAtomizer(); updateModalPrice(); }
  renderAtomizerAdmin();
  showToast('✓ Atomizers saved.');
}
function applyBranding(){

  const name = settings.siteName || 'Essentra';
  document.querySelectorAll('.dynamicSiteName').forEach(el=>el.textContent=name);
  if(window.EssentraMeta) window.EssentraMeta.refresh(); else document.getElementById('pageTitle').textContent = name + ' — Premium Fragrances';
  const fc = document.getElementById('footerCopy');
  if(fc) fc.textContent = '© ' + new Date().getFullYear() + ' ' + name;
  const fw = document.getElementById('footerSiteName');
  if(fw){
    const fwt = (typeof settings.footerWordmark==='string') ? settings.footerWordmark.trim() : name;
    fw.textContent = fwt;
    const wrap = fw.closest('.ft-wordmark-wrap'); if(wrap) wrap.style.display = fwt ? '' : 'none';
    if(fwt) fitFooterWordmark();
  }
}
updateContactInfo();
applyBranding();
updatePointsRuleBox();
updatePromoBanner();
updateDeliveryZoneLabels();

let __nlBusy=false;
async function joinNewsletter(){
  const el=document.getElementById('footerEmail');
  const email=el.value.trim().toLowerCase();
  if(email.length>254 || !/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']{2,}$/.test(email)){ showToast('Please enter a valid email address.','error'); return; }
  if(__nlBusy) return; __nlBusy=true;
  try{
    if(!sb) throw new Error('offline');
    const {data,error}=await sb.rpc('subscribe_newsletter',{p_email:email});
    if(error) throw error;
    if(data && data.ok===false){ showToast(data.error==='RATE_LIMITED'?'Too many attempts. Please try again in a while.':'Please enter a valid email address.','error'); return; }
    el.value=''; __footerEmailTouched=false;
    showToast(`✓ Thanks for joining the ${settings.siteName||'Essentra'} Club!`);
  }catch(e){ showToast('Could not subscribe right now. Please try again in a moment.','error'); }
  finally{ __nlBusy=false; }
}

// Back to top button + nav scroll-spy
let __btnTick=0;
window.addEventListener('scroll', function(){
  if(__btnTick) return;
  __btnTick=requestAnimationFrame(function(){
    __btnTick=0;
    const btn=document.getElementById('backToTopBtn');
    if(btn){
      if(window.scrollY>400) btn.classList.add('show'); else btn.classList.remove('show');
    }
  });
},{passive:true});
function scrollToTop(){ (document.scrollingElement||document.documentElement).scrollTo({top:0,left:0,behavior:'smooth'}); }

/* ══════════════════════════════════════════════════════════════════════
   MODERN UI ENHANCEMENT LAYER — JS
   ══════════════════════════════════════════════════════════════════════ */

// ── Scroll progress bar + nav shrink (extends existing scroll behaviour) ──
let __progTick=0;
window.addEventListener('scroll', function(){
  if(__progTick) return;
  __progTick=requestAnimationFrame(function(){
    __progTick=0;
    const doc=document.documentElement;
    const max=(doc.scrollHeight-doc.clientHeight)||1;
    const pct=Math.min(100,(window.scrollY/max)*100);
    const sp=document.getElementById('scrollProgress');
    if(sp) sp.style.width=pct+'%';
    const navEl=document.querySelector('nav');
    if(navEl){ if(window.scrollY>40) navEl.classList.add('nav-scrolled'); else navEl.classList.remove('nav-scrolled'); }
  });
},{passive:true});

// ── Cursor glow (desktop/hover-capable only) ──
if(window.matchMedia && window.matchMedia('(hover:hover) and (pointer:fine)').matches){
  const glow=document.getElementById('cursorGlow');
  if(glow){
    let gx=0,gy=0,cx=0,cy=0,frame=0;
    window.addEventListener('mousemove', function(e){
      gx=e.clientX; gy=e.clientY;
      glow.classList.add('active');
      if(!frame)frame=requestAnimationFrame(raf);
    },{passive:true});
    function raf(){
      frame=0;
      if(Math.abs(gx-cx)>0.1 || Math.abs(gy-cy)>0.1){
        cx += (gx-cx)*0.12; cy += (gy-cy)*0.12;
        glow.style.transform='translate('+cx+'px,'+cy+'px) translate(-50%,-50%)';
        frame=requestAnimationFrame(raf);
      }
    }
  }
}

// ── Ripple effect on interactive buttons ──
document.addEventListener('click', function(e){
  const sel='.btn-primary,.btn-ghost,.nav-cta,.checkout-btn,.place-order-btn,.modal-add,.submit-product-btn,.sidebar-clear-all-btn,.footer-join-btn,.card-overlay-btn,.filter-btn';
  const btn=e.target.closest(sel);
  if(!btn) return;
  const rect=btn.getBoundingClientRect();
  const size=Math.max(rect.width,rect.height);
  const span=document.createElement('span');
  span.className='ripple-el';
  span.style.width=span.style.height=size+'px';
  span.style.left=(e.clientX-rect.left-size/2)+'px';
  span.style.top=(e.clientY-rect.top-size/2)+'px';
  btn.appendChild(span);
  setTimeout(()=>span.remove(),650);
});

// ── Count-up animation for stat numbers (e.g. "100%", "50+") ──
(function(){
  const nums=document.querySelectorAll('.stat-num');
  if(!nums.length || !('IntersectionObserver' in window)) return;
  const io=new IntersectionObserver(function(entries){
    entries.forEach(function(entry){
      if(!entry.isIntersecting) return;
      io.unobserve(entry.target);
      const el=entry.target;
      const raw=el.textContent.trim();
      const match=raw.match(/^(\d+)(.*)$/);
      if(!match) return;
      const target=parseInt(match[1],10);
      const suffix=match[2]||'';
      let cur=0; const dur=1100; const start=performance.now();
      function step(now){
        const p=Math.min(1,(now-start)/dur);
        const eased=1-Math.pow(1-p,3);
        cur=Math.round(target*eased);
        el.textContent=cur+suffix;
        if(p<1) requestAnimationFrame(step); else el.textContent=target+suffix;
      }
      requestAnimationFrame(step);
    });
  },{threshold:0.4});
  nums.forEach(function(el){ io.observe(el); });
})();


// ── FOOTER ───────────────────────────────────────────────────────────────────
function footerAccount(section){
  if(!session || session.type!=='customer'){ handleAccountClick(); return; }
  showAccountPage();
  if(typeof showAcctSection==='function') showAcctSection(section);
}
function fitFooterWordmark(){
  const box=document.getElementById('ftWordmark'); if(!box) return;
  const span=box.firstElementChild; if(!span) return;
  const avail=box.clientWidth; if(!avail) return;
  box.style.fontSize='100px';
  const w=span.getBoundingClientRect().width; if(!w) return;
  box.style.fontSize=Math.max(10,Math.floor(100*avail/w*0.995))+'px';
}
(function(){
  const box=document.getElementById('ftWordmark'); if(!box) return;
  window.addEventListener('resize',fitFooterWordmark);
  window.addEventListener('load',fitFooterWordmark);
  if(document.fonts&&document.fonts.ready) document.fonts.ready.then(fitFooterWordmark);
  new MutationObserver(fitFooterWordmark).observe(box,{childList:true,subtree:true,characterData:true});
  fitFooterWordmark();
})();


/* ══════════════ MOBILE UI (menu + filter sheet) ══════════════ */
function toggleMobileMenu(force){
  const d=document.getElementById('mmDrawer'), b=document.getElementById('mmBackdrop'), btn=document.getElementById('navBurger');
  if(!d) return;
  const open=(typeof force==='boolean')?force:!d.classList.contains('open');
  d.classList.toggle('open',open); b.classList.toggle('open',open);
  d.setAttribute('aria-hidden',String(!open)); if(btn){ btn.classList.toggle('open',open); btn.setAttribute('aria-expanded',String(open)); }
  document.body.classList.toggle('no-scroll',open);
}
function toggleShopFilters(force){
  const s=document.getElementById('shopSidebar'), b=document.getElementById('sfBackdrop');
  if(!s) return;
  const open=(typeof force==='boolean')?force:!s.classList.contains('open');
  s.classList.toggle('open',open); b.classList.toggle('open',open);
  document.body.classList.toggle('no-scroll',open);
}
document.addEventListener('keydown',function(e){ if(e.key==='Escape'){ toggleMobileMenu(false); toggleShopFilters(false); } });
window.addEventListener('resize',function(){ if(window.innerWidth>900){ toggleMobileMenu(false); toggleShopFilters(false); } });

// ── MOBILE APP-STYLE NAV (admin + customer account) ──────────────────────────
(function(){
  const CFG=[
    {key:'admin',root:'admin',title:'Admin Menu',attr:'tab',btns:'#admin .admin-sidebar .tab-btn',groups:'#admin .admin-sidebar .nav-group',
      bar:[['dashboard','Overview'],['orders','Orders'],['addProduct','Add',1],['manageProducts','Products']],
      moreIcon:true,badge:'orderBadge'},
    {key:'acct',root:'accountPage',title:'My Account',attr:'acct',btns:'#acctNav .acct-nav-btn',groups:'#acctNav .nav-group',
      bar:[['dashboard','Home'],['orders','Orders'],['wishlist','Wishlist']],moreIcon:true}
  ];
  const MORE='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="5" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="19" cy="12" r="1.4" fill="currentColor"/></svg>';
  const OUT='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/></svg>';
  const inst=[];
  function label(b){return (b.textContent||'').replace(/\s+/g,' ').trim().replace(/\d+$/,'').trim();}
  function svgOf(b){const s=b.querySelector('svg');return s?s.outerHTML.replace(/ width="\d+"/,'').replace(/ height="\d+"/,''):'';}
  function build(c){
    const origs=[...document.querySelectorAll(c.btns)]; if(!origs.length) return;
    const keyOf=b=>b.dataset[c.attr];
    const bar=document.createElement('div'); bar.setAttribute('role','navigation'); bar.className='mobnav'; bar.dataset.for=c.key; bar.setAttribute('aria-label',c.title);
    const items={};
    c.bar.forEach(([k,short,cta])=>{
      const o=origs.find(b=>keyOf(b)===k); if(!o) return;
      const btn=document.createElement('button'); btn.type='button'; btn.className='mobnav-btn'+(cta?' cta':''); btn.dataset.k=k; btn.setAttribute('aria-label',label(o));
      btn.innerHTML=svgOf(o)+'<span class="l">'+esc(short)+'</span>'+(k==='orders'&&c.badge?'<i class="mobnav-badge"></i>':'');
      btn.onclick=()=>{closeSheet();if(short==='Home'){restartHome();return}o.click();};
      bar.appendChild(btn); items[k]=btn;
    });
    const more=document.createElement('button'); more.type='button'; more.className='mobnav-btn'; more.dataset.k='__more'; more.setAttribute('aria-label','More');
    more.innerHTML=MORE+'<span class="l">More</span>'; more.onclick=()=>openSheet(c.key);
    bar.appendChild(more);
    const bd=document.createElement('div'); bd.className='mobsheet-bd'; bd.dataset.for=c.key; bd.onclick=closeSheet;
    const sh=document.createElement('div'); sh.className='mobsheet'; sh.dataset.for=c.key; sh.setAttribute('role','dialog'); sh.setAttribute('aria-label',c.title);
    sh.innerHTML='<div class="mobsheet-grab"></div><div class="mobsheet-head"><div class="mobsheet-title">'+esc(c.title)+'</div><button type="button" class="mobsheet-x" aria-label="Close">&times;</button></div><div class="mobsheet-body"></div>';
    sh.querySelector('.mobsheet-x').onclick=closeSheet;
    const body=sh.querySelector('.mobsheet-body'); const sItems={};
    const nodes=[...document.querySelectorAll(c.groups+','+c.btns)].sort((a,b)=>a.compareDocumentPosition(b)&2?1:-1);
    let grid=null;
    nodes.forEach(n=>{
      if(n.classList.contains('nav-group')){
        const g=document.createElement('div'); g.className='mobsheet-group'; g.textContent=n.textContent.trim(); body.appendChild(g);
        grid=document.createElement('div'); grid.className='mobsheet-grid'; body.appendChild(grid);
      }else{
        if(!grid){grid=document.createElement('div');grid.className='mobsheet-grid';body.appendChild(grid);}
        const it=document.createElement('button'); it.type='button'; it.className='mobsheet-item'; it.dataset.k=keyOf(n);
        it.innerHTML=svgOf(n)+'<span>'+label(n)+'</span>'+(keyOf(n)==='orders'&&c.badge?'<i class="mobnav-badge"></i>':'');
        it.onclick=()=>{closeSheet();n.click();};
        grid.appendChild(it); sItems[keyOf(n)]=it;
      }
    });
    const g=document.createElement('div'); g.className='mobsheet-group'; g.textContent='Session'; body.appendChild(g);
    const lg=document.createElement('div'); lg.className='mobsheet-grid'; body.appendChild(lg);
    const lo=document.createElement('button'); lo.type='button'; lo.className='mobsheet-item danger'; lo.innerHTML=OUT+'<span>Log out</span>';
    lo.onclick=()=>{closeSheet();if(typeof doLogout==='function')doLogout();}; lg.appendChild(lo);
    document.body.append(bar,bd,sh);
    const o={c,origs,bar,bd,sh,items,sItems,more,keyOf};
    inst.push(o);
    function sync(){
      const act=origs.find(b=>b.classList.contains('active')); const k=act?keyOf(act):null;
      Object.entries(items).forEach(([kk,el])=>el.classList.toggle('active',kk===k));
      more.classList.toggle('active',!!k&&!items[k]);
      Object.entries(sItems).forEach(([kk,el])=>el.classList.toggle('active',kk===k));
      if(c.badge){
        const b=document.getElementById(c.badge); const t=b?b.textContent.trim():''; const show=!!t&&b.style.display!=='none';
        document.querySelectorAll('[data-for="'+c.key+'"] .mobnav-badge').forEach(x=>{x.textContent=t;x.style.display=show?'flex':'none';});
      }
    }
    o.sync=sync; sync();
    const mo=new MutationObserver(sync);
    origs.forEach(b=>mo.observe(b,{attributes:true,attributeFilter:['class']}));
    if(c.badge){const b=document.getElementById(c.badge); if(b) mo.observe(b,{attributes:true,childList:true,characterData:true,subtree:true});}
  }
  function openSheet(key){document.body.classList.add('mobsheet-open','no-scroll');inst.forEach(i=>i.sh.style.visibility=i.c.key===key?'visible':'hidden');document.body.dataset.sheet=key;
    inst.forEach(i=>{i.bd.style.display=i.c.key===key?'block':'none';});}
  function closeSheet(){document.body.classList.remove('mobsheet-open','no-scroll');}
  function visible(id){const el=document.getElementById(id);return !!el&&el.style.display!=='none'&&getComputedStyle(el).display!=='none';}
  function refresh(){
    let on=false;
    inst.forEach(i=>{const v=visible(i.c.root); i.bar.style.display=v&&innerWidth<=900?'flex':'none'; if(v&&innerWidth<=900) on=true; i.sync();});
    document.body.classList.toggle('mobnav-on',on);
    if(!on||innerWidth>900) closeSheet();
  }
  function init(){
    CFG.forEach(build);
    const mo=new MutationObserver(refresh);
    CFG.forEach(c=>{const el=document.getElementById(c.root); if(el) mo.observe(el,{attributes:true,attributeFilter:['style']});});
    addEventListener('resize',refresh); addEventListener('orientationchange',refresh);
    document.addEventListener('keydown',e=>{if(e.key==='Escape')closeSheet();});
    refresh();
  }
  init();
})();


/* -- SCROLL RESET FOR EVERY OVERLAY / MODAL / DRAWER --
   Opening any popup always starts at its top (the scrolling element differs by screen size:
   overlay, .modal, .modal-body or .modal-scroll), so a previous scroll position never carries over. */
function resetScrollIn(root){
  if(!root) return;
  try{
    root.scrollTop=0;
    root.querySelectorAll('*').forEach(function(el){
      if(el.scrollTop>0) el.scrollTop=0;
    });
  }catch(e){}
}
(function(){
  var SEL='.modal-overlay,.cart-sidebar,.search-overlay,.contact-overlay,.auth-overlay,.mm-drawer,.sf-sheet,.shop-sidebar,[id$="Overlay"],[id$="Modal"]';
  function opened(el){
    return el.classList.contains('open')||el.classList.contains('show')||el.classList.contains('active')||(el.style.display&&el.style.display!=='none');
  }
  var mo=new MutationObserver(function(list){
    list.forEach(function(m){
      var el=m.target;
      if(!el||el.nodeType!==1||!el.matches||!el.matches(SEL)) return;
      if(m.attributeName==='class'){
        var was=(m.oldValue||'').split(/\s+/);
        var now=el.className.split(/\s+/);
        var gained=['open','show','active'].some(function(c){return now.indexOf(c)>-1&&was.indexOf(c)<0;});
        if(gained) { resetScrollIn(el); requestAnimationFrame(function(){resetScrollIn(el);}); }
      }else if(m.attributeName==='style'){
        var old=m.oldValue||'';
        if(/display\s*:\s*none/.test(old)&&el.style.display&&el.style.display!=='none'){ resetScrollIn(el); requestAnimationFrame(function(){resetScrollIn(el);}); }
      }
    });
  });
  function start(){ mo.observe(document.body,{subtree:true,attributes:true,attributeFilter:['class','style'],attributeOldValue:true}); }
  if(document.body) start(); else document.addEventListener('DOMContentLoaded',start);
})();

// ── Landing from the verification email: /?verify_email=TOKEN ──
(function(){
  let token=''; try{ token=new URLSearchParams(location.search).get('verify_email')||''; }catch(e){}
  if(!/^[a-f0-9]{64}$/.test(token)) return;
  try{ const u=new URL(location.href); u.searchParams.delete('verify_email'); history.replaceState(history.state,'',u.pathname+u.search+u.hash); }catch(e){}
  setTimeout(function(){ handleEmailVerificationLink(token); },700);
})();

// The browser may auto-fill the newsletter box with a saved email shortly after load; keep it in step with the login state instead.
(function(){
  function boot(){ var el=document.getElementById('footerEmail'); if(!el) return;
    el.addEventListener('input',function(e){ if(e.isTrusted!==false && document.activeElement===el) __footerEmailTouched=true; });
    window.addEventListener('pageshow',function(){ if(!session) syncFooterEmail(true); else syncFooterEmail(false); });
    [150,700,1500].forEach(function(t){ setTimeout(function(){ if(document.activeElement!==el) syncFooterEmail(false); },t); });
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',boot); else boot();
})();

// live "% OFF" label in the product form
(function(){
  function boot(){ var box=document.getElementById('sizePricingRows'); if(!box) return;
    if(!box.querySelector('input')) box.innerHTML='<div class="size-row">'+sizeRowHTML({})+'</div>';
    box.addEventListener('input',function(e){ var r=e.target.closest&&e.target.closest('.size-row'); if(r) updateSizePctRow(r); }); }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',boot); else boot();
})();


// ── COST SHEET (admin-only: what each perfume cost to buy + delivery) ──────────
function csMoney(n){ return '৳'+(Math.round((Number(n)||0)*100)/100).toLocaleString(); }
function csCalcTotal(){
  const g=id=>parseFloat(document.getElementById(id).value)||0;
  const t=g('cs-price')+g('cs-delivery');
  document.getElementById('cs-total').value=t?(Math.round(t*100)/100):'';
}
function csFillList(){
  const select=document.getElementById('cs-name'); if(!select) return;
  const selected=select.value;
  const entry=costSheet.find(e=>e.id===costEditId);
  const options=(products||[])
    .map(p=>`<option value="product:${esc(p.id)}">${esc(csProductLabel(p))}</option>`);
  if(entry&&!csProductFor(entry)) options.unshift(`<option value="legacy">${esc(entry.name)} (saved entry)</option>`);
  setHTMLIfChanged(select,'<option value="" disabled selected>Select a perfume</option>'+options.join(''));
  select.value=selected;
  if(select.selectedIndex<0) select.value='';
}
function csKindChange(){
  const partial=document.getElementById('cs-kind').value==='partial';
  document.getElementById('cs-fullml-wrap').style.display=partial?'':'none';
  document.getElementById('cs-stock-bottle-wrap').style.display=partial?'':'none';
  const tracksBottle=!partial||document.getElementById('cs-stock-bottle').checked;
  document.getElementById('cs-count-wrap').style.display=tracksBottle?'':'none';
  document.getElementById('cs-ml-label').textContent=partial?'ML bought':'Bottle ML';
}
function csPrice(e){ return Math.round(((Number(e.total)||0)-(Number(e.delivery)||0))*100)/100; }   // old multi-qty entries: price = total - delivery
function csProductLabel(p){ return ((p.brand&&p.brand!=='Others'?p.brand+' ':'')+(p.name||'')).trim(); }
function csProductFor(e){
  if(e.pid!=null) return (products||[]).find(p=>String(p.id)===String(e.pid));
  const name=String(e.name||'').trim().toLowerCase();
  return (products||[]).find(p=>csProductLabel(p).toLowerCase()===name)||(products||[]).find(p=>String(p.name||'').trim().toLowerCase()===name);
}
function csBatchYear(batch){
  const match=String(batch??'').match(/(?:^|\D)((?:19|20)\d{2})(?!\d)/);
  return match ? match[1] : '';
}
function csIsPartial(e){ return e.kind==='partial'||e.kind==='decant'; }
function csLabel(e){
  const label=e.pack==='tester'?'Tester':'Full Presentation';
  const count=Number(e.bottleCount)||1;
  if(csIsPartial(e))return label+(e.stockBottle?' · Partial bottle':' · Partial')+
    (e.stockBottle&&count>1?' · '+count+' bottles':'');
  return label+(count>1?' · '+count+' bottles':'');
}
function csSize(e){ return e.ml?(csIsPartial(e)?' · '+e.ml+'ml'+(e.fullMl?' of '+e.fullMl+'ml':''):' · '+e.ml+'ml'):''; }
function csClearForm(){
  costEditId=null;
  document.getElementById('cs-status').value='auto';
  document.getElementById('cs-count').value='1';
  document.getElementById('cs-stock-bottle').checked=false;
  ['cs-name','cs-ml','cs-fullml','cs-price','cs-delivery','cs-total','cs-note','cs-batch'].forEach(id=>{ const e=document.getElementById(id); if(e) e.value=''; });
  csFillList();
  document.getElementById('cs-kind').value='full'; document.getElementById('cs-pack').value='presentation'; csKindChange();
  document.getElementById('cs-date').value=dhakaDay(Date.now());
  document.getElementById('cs-save-btn').textContent='Add Entry';
  document.getElementById('cs-cancel-btn').style.display='none';
}
let costSheetSaving=false;
async function refreshPurchaseInventory(ids){
  const affected=[...new Set(ids.filter(id=>id!=null).map(String))];
  if(!affected.length)return;
  const fresh=await sb.from('store_catalogue').select('id,data').in('id',affected);
  if(fresh.error){showToast('Saved. Reload to refresh inventory.','error');return}
  const byId=new Map(fresh.data.map(row=>[String(row.id),row.data]));
  products=products.map(product=>byId.get(String(product.id))||product);
  for(const [id,product] of byId)cloudSnap.products[id]=JSON.stringify(product);
  cacheCatalogue(products);
  renderProducts();renderCollection();renderManageGrid();renderInventory();
}
async function persistCostSheet(next,affected){
  if(costSheetSaving)return false;
  costSheetSaving=true;
  const previous=costSheet;
  const button=document.getElementById('cs-save-btn');
  if(button)button.disabled=true;
  try{
    await tableWrites.get('products');
    costSheet=next;
    if(!await syncSettingsCloud())throw Error('Could not save the Cost Sheet.');
    save('essentra_costsheet',costSheet);
  }catch(error){
    costSheet=previous;
    showToast(error.message,'error');
    return false;
  }finally{
    if(button)button.disabled=false;
    costSheetSaving=false;
  }
  try{await Promise.all([refreshPurchaseInventory(affected),loadPurchaseBottleBalances()])}
  catch{showToast('Saved. Reload to refresh inventory.','error')}
  return true;
}
async function csSave(){
  if(!isAdminSession()||costSheetSaving)return;
  const selected=document.getElementById('cs-name').value;
  const i=costSheet.findIndex(x=>x.id===costEditId);
  const previous=costSheet[i];
  const product=(products||[]).find(p=>'product:'+p.id===selected);
  const legacy=selected==='legacy'&&previous&&!csProductFor(previous);
  if(!product&&!legacy){ showToast('Select a perfume from Manage Products.','error'); return; }
  const name=product?csProductLabel(product):previous.name;
  const price=parseFloat(document.getElementById('cs-price').value);
  const delivery=parseFloat(document.getElementById('cs-delivery').value)||0;
  if(isNaN(price)||price<0||delivery<0){ showToast('Enter a valid price and delivery charge.','error'); return; }
  if(document.getElementById('cs-kind').value==='partial'){
    const fm=parseFloat(document.getElementById('cs-fullml').value), bm=parseFloat(document.getElementById('cs-ml').value);
    if(!(fm>0)||!(bm>0)){ showToast('Partial: enter the full bottle ML and the ML you bought.','error'); return; }
    if(bm>fm){ showToast('ML bought cannot be more than the full bottle ML.','error'); return; }
  }
  if(costSheetCloudBad){ showToast('Cloud copy could not be loaded. Reload and try again.','error'); return; }
  const pid=product?product.id:previous.pid??null;
  const batch=document.getElementById('cs-batch').value.trim();
  if(batch&&!/^(?:19|20)\d{2}$/.test(batch)){showToast('Enter a four-digit batch year.','error');return}
  const partial=document.getElementById('cs-kind').value==='partial';
  const tracksBottle=!partial||document.getElementById('cs-stock-bottle').checked;
  const count=document.getElementById('cs-count');
  if(tracksBottle&&(!count.value||!count.reportValidity())){showToast('Enter the number of bottles bought.','error');return}
  const e={
    id:costEditId||crypto.randomUUID(),
    name:name.slice(0,120),
    ml:document.getElementById('cs-ml').value.trim().slice(0,20),
    kind:partial?'partial':'full',
    bottleCount:tracksBottle?Number(count.value):0,
    stockBottle:partial&&tracksBottle,
    pack:document.getElementById('cs-pack').value==='tester'?'tester':'presentation',
    fullMl:document.getElementById('cs-kind').value==='partial'?document.getElementById('cs-fullml').value.trim().slice(0,20):'',
    price, delivery,
    pid,
    batchYear:batch||(!previous?csBatchYear(product?.batch):''),
    stockStatus:document.getElementById('cs-status').value,
    total:Math.round((price+delivery)*100)/100,
    note:document.getElementById('cs-note').value.trim().slice(0,200),
    date:document.getElementById('cs-date').value||dhakaDay(Date.now())
  };
  const next=costSheet.slice();
  if(i>=0)next[i]=e;else next.unshift(e);
  if(!await persistCostSheet(next,[previous?.pid,pid]))return;
  csClearForm();renderCostSheet();
  showToast(i>=0?'✓ Entry updated.':'✓ Entry added.','success');
}
function csEdit(id){
  const e=costSheet.find(x=>x.id===id); if(!e) return;
  document.getElementById('cs-batch').value=csBatchYear(e.batchYear);
  document.getElementById('cs-status').value=e.stockStatus==='sold'?'sold':'auto';
  document.getElementById('cs-count').value=e.bottleCount||1;
  document.getElementById('cs-stock-bottle').checked=e.stockBottle===true;
  costEditId=id;
  const product=csProductFor(e);
  csFillList();
  document.getElementById('cs-name').value=product?'product:'+product.id:'legacy';
  document.getElementById('cs-ml').value=e.ml||''; document.getElementById('cs-kind').value=csIsPartial(e)?'partial':'full'; document.getElementById('cs-fullml').value=e.fullMl||''; document.getElementById('cs-pack').value=e.pack==='tester'?'tester':'presentation'; csKindChange();
  document.getElementById('cs-price').value=csPrice(e);
  document.getElementById('cs-delivery').value=e.delivery||'';
  document.getElementById('cs-note').value=e.note||'';
  document.getElementById('cs-date').value=e.date||'';
  csCalcTotal();
  document.getElementById('cs-save-btn').textContent='Update Entry';
  document.getElementById('cs-cancel-btn').style.display='inline-block';
  document.getElementById('cs-name').scrollIntoView({behavior:'smooth',block:'center'});
}
async function csDelete(id){
  if(!isAdminSession()||costSheetSaving)return;
  const e=costSheet.find(x=>x.id===id); if(!e) return;
  if(!confirm('Delete the cost entry for “'+e.name+'”?')) return;
  if(!await persistCostSheet(costSheet.filter(x=>x.id!==id),[e.pid]))return;
  if(costEditId===id) csClearForm();
  renderCostSheet();
}
function renderCostSheet(){
  const box=document.getElementById('cs-rows'); if(!box) return;
  if(!isAdminSession()){ box.innerHTML=''; return; }
  csFillList();
  if(!document.getElementById('cs-date').value) document.getElementById('cs-date').value=dhakaDay(Date.now());
  const q=(document.getElementById('cs-search').value||'').trim().toLowerCase();
  const list=costSheet.filter(e=>!q||(e.name+' '+(e.note||'')+' '+csLabel(e)).toLowerCase().includes(q));
  const sum=k=>list.reduce((a,e)=>a+(k==='price'?csPrice(e):(Number(e[k])||0)),0);
  document.getElementById('cs-stats').innerHTML=
    `<div class="stat-pill"><div><div class="stat-pill-num">${csMoney(sum('price'))}</div><div class="stat-pill-label">Perfume Price</div></div></div>`+
    `<div class="stat-pill"><div><div class="stat-pill-num">${csMoney(sum('delivery'))}</div><div class="stat-pill-label">Delivery</div></div></div>`+
    `<div class="stat-pill"><div><div class="stat-pill-num">${csMoney(sum('total'))}</div><div class="stat-pill-label">Total Cost</div></div></div>`;
  if(!list.length){ box.innerHTML=`<div class="cs-empty">${costSheet.length?'No matching entries.':'No entries yet.'}</div>`; return; }
  box.innerHTML=`<div class="cs-table-wrap"><table class="cs-table"><thead><tr><th>Perfume</th><th>Price</th><th>Delivery</th><th>Total</th><th>Date</th><th></th></tr></thead><tbody>`+
    list.map(e=>`<tr><td><div class="cs-name">${esc(e.name)}<span class="cs-ml">${esc(csLabel(e))}${esc(csSize(e))}</span></div>${e.note?`<div class="cs-note">${esc(e.note)}</div>`:''}</td><td data-label="Price">${csMoney(csPrice(e))}</td><td data-label="Delivery">${csMoney(e.delivery)}</td><td class="cs-total" data-label="Total">${csMoney(e.total)}</td><td data-label="Purchase date">${esc(e.date||'')}</td><td class="cs-act"><button type="button" class="pm-mini" onclick="csEdit('${jsId(e.id)}')">Edit</button><button type="button" class="pm-mini danger" onclick="csDelete('${jsId(e.id)}')">Delete</button></td></tr>`).join('')+
    `</tbody></table></div>`;
}

// ── COST DETAILS PAGE (plain white page for screenshots; no print button) ──────
let purchaseBottleBalances=null;

async function loadPurchaseBottleBalances(){
  try{
    const {data,error}=await sb.rpc('cost_sheet_bottle_balances');
    if(error)throw error;
    if(isAdminSession())purchaseBottleBalances=new Map(data.map(row=>[String(row.purchase_id),Number(row.remaining)]));
  }catch(error){
    console.warn('Could not refresh purchase bottle balances',error);
  }
}

function tracksPurchaseBottle(entry){
  return !csIsPartial(entry)||entry.stockBottle===true;
}
function remainingPurchaseBottles(entry){
  if(!tracksPurchaseBottle(entry)||entry.stockStatus==='sold')return 0;
  const id=String(entry.id);
  if(purchaseBottleBalances?.has(id))return purchaseBottleBalances.get(id);
  const sold=offlineSales.filter(sale=>!sale.decant_ml&&String(sale.purchase_id)===id).length;
  return Math.max(0,(Number(entry.bottleCount)||1)-sold);
}

async function loadOfflineSales(){
  const balances=loadPurchaseBottleBalances();
  const version=saleRevision;
  const rows=[];
  try{
    for(let offset=0;;offset+=500){
      const result=await sb.from('offline_sales').select('id,sold_on,name,amount,product_id,decant_ml,units,historical_bottle_id,batch_label,brand_snapshot,purchase_id')
        .order('sold_on',{ascending:false}).order('id').range(offset,offset+499);
      if(result.error)throw result.error;
      rows.push(...result.data);
      if(result.data.length<500)break;
    }
    if(isAdminSession()&&version===saleRevision){offlineSales=rows;salesReadError=false}
  }catch{
    salesReadError=true;
    if(isAdminSession() && version===saleRevision)showToast('Outside sales could not be refreshed. Revenue may be incomplete.','error');
  }finally{await balances;}
}
function renderSellSheet(){
  if(!isAdminSession())return;
  const fields=document.getElementById('offlineSaleForm').elements;
  if(!fields.sold.value)fields.sold.value=dhakaDay(Date.now());
  const full=fields.kind.value==='bottle';
  const decant=fields.kind.value==='decant';
  const choices=decant?products.filter(p=>p.sizes?.some(s=>!s.intact&&Number(s.stock)>0)):full?products.filter(p=>offlineBottleStock(p).count>0):products;
  const selected=choices.find(p=>String(p.id)===fields.perfume.value);
  const options=choices.map(p=>`<option value="${esc(p.id)}">${esc(csProductLabel(p))}</option>`);
  setHTMLIfChanged(fields.perfume,'<option value="" disabled selected>Select a perfume</option>'+options.join(''));
  fields.perfume.value=selected?String(selected.id):'';
  const sizes=(selected?.sizes||[]).filter(s=>!s.intact&&Number(s.stock)>0);
  const previousSize=fields.ml.value;
  const samePerfume=fields.ml.dataset.perfume===String(selected?.id??'');
  setHTMLIfChanged(fields.ml,sizes.map(s=>'<option value="'+esc(s.ml)+'">'+esc(s.ml)+' ml · '+esc(s.stock)+' available</option>').join('')+
    '<option value="custom">Custom ml</option>');
  if(samePerfume&&Array.from(fields.ml.options).some(option=>option.value===previousSize)){
    fields.ml.value=previousSize;
  }else{
    fields.ml.selectedIndex=0;
    fields.stockSourceMl.value='';
  }
  fields.ml.dataset.perfume=String(selected?.id??'');
  for(const [field,shown] of [[fields.ml,decant],[fields.units,decant]]){
    field.parentElement.hidden=!shown;
    field.disabled=!shown;
    field.required=shown;
  }
  const selectedId=String(selected?.id??'');
  const entries=selectedId?costSheet.filter(entry=>String(csProductFor(entry)?.id)===selectedId):[];
  const eligible=entry=>entry.stockStatus!=='sold'&&
    (tracksPurchaseBottle(entry)?remainingPurchaseBottles(entry)>0:!full)&&
    (!full||String(entry.pid)===selectedId);
  const available=entries.filter(eligible);
  const requiresPurchase=full&&selected?.costSheetBottleStock>0;
  const purchaseId=fields.purchase.value;
  fields.purchase.required=requiresPurchase;
  const placeholder=requiresPurchase?'<option value="" disabled>Select a bottle purchase</option>':'<option value="">No linked purchase</option>';
  setHTMLIfChanged(fields.purchase,placeholder+entries.map(entry=>{
    const batch=entry.batchYear?'Batch '+entry.batchYear:'';
    const detail=entry.stockStatus==='sold'?'Sold':tracksPurchaseBottle(entry)?remainingPurchaseBottles(entry)+' left':'Partial purchase';
    const reason=full&&!tracksPurchaseBottle(entry)&&entry.stockStatus!=='sold'?'Not tracked as a bottle':(!eligible(entry)&&entry.stockStatus!=='sold'&&remainingPurchaseBottles(entry)>0?'Not linked to stock':'');
    const volume=entry.ml?entry.ml+' ml':'';
    return '<option value="'+esc(entry.id)+'"'+(eligible(entry)?'':' disabled')+'>'+esc([batch,csMoney(entry.total),volume,detail,reason,entry.date].filter(Boolean).join(' · '))+'</option>';
  }).join(''));
  fields.purchase.value=available.some(entry=>String(entry.id)===purchaseId)?purchaseId:
    requiresPurchase&&available.length===1?String(available[0].id):'';
  const purchaseHint=document.getElementById('salePurchaseHint');
  if(purchaseHint)purchaseHint.textContent=!selected?'':available.length?'Select the purchase and batch for this sale.':
    entries.length?'No matching purchase is available for this sale type. Review its stock status in Cost Sheet.':
    'No purchase for this perfume in Cost Sheet.';
  const editPurchase=document.getElementById('salePurchaseEdit');
  const untracked=entries.filter(entry=>entry.stockStatus!=='sold'&&!tracksPurchaseBottle(entry));
  editPurchase.hidden=!(full&&!available.length&&untracked.length===1);
  editPurchase.dataset.purchase=editPurchase.hidden?'':String(untracked[0].id);
  if(!editPurchase.hidden)purchaseHint.textContent='This partial purchase is not tracked as a bottle. Edit the purchase to track it if the bottle is in stock.';
  if(fields.batch.dataset.product!==selectedId){
    fields.batch.dataset.product=selectedId;
    fields.batch.value=String(selected?.batch||'');
  }
  applySalePurchase(fields.purchase.form);
  document.getElementById('saleEntries').innerHTML='<div class="cr-head"><strong>Outside sales · '+csMoney(offlineSales.reduce((sum,r)=>sum+Number(r.amount),0))+'</strong></div>'+offlineSales.map(s=>`<div class="cr-row"><span class="cr-info">${esc(s.name)} · ${esc(s.sold_on)} · ${csMoney(s.amount)}</span><button class="status-btn" onclick="changeSale('${s.id}',false)">Edit</button><button class="status-btn" onclick="changeSale('${s.id}',true)">Delete</button></div>`).join('');
  const hint=document.getElementById('saleStockHint');
  hint.hidden=(!full)||!selected;
  if(!hint.hidden){
      const stock=offlineBottleStock(selected);
      if(stock.kind==='sealed')hint.textContent='One sealed bottle will be deducted. '+(stock.count-1)+' sealed bottles will remain.';
      else if(stock.count>1)hint.textContent='One source bottle will be deducted. '+(stock.count-1)+' source bottles will remain and decant stock stays available.';
      else hint.textContent='This is the last source bottle. Selling it also closes the remaining decant stock.';
  }
  updateCustomDecant(fields.ml.form);
}
function decantStockUnits(ml,units,sourceMl){
  const ratio=ml*units/sourceMl;
  return Math.ceil(ratio-Math.abs(ratio)*Number.EPSILON*4);
}
function updateCustomDecant(form){
  const fields=form.elements;
  const decant=fields.kind.value==='decant';
  const custom=decant&&fields.ml.value==='custom';
  for(const [field,show] of [[fields.historicalMl,custom],[fields.stockSourceMl,custom]]){
    field.parentElement.hidden=!show;
    field.disabled=!show;
    field.required=show;
  }
  if(!custom){
    if(decant)document.getElementById('saleStockHint').hidden=true;
    return;
  }
  const ml=Number(fields.historicalMl.value),units=Number(fields.units.value);
  const perfume=products.find(p=>String(p.id)===fields.perfume.value);
  const options=(perfume?.sizes||[]).filter(s=>!s.intact&&Number(s.ml)>0&&Number(s.ml)<=1000&&Number(s.stock)>0);
  const previous=fields.stockSourceMl.value;
  const enough=s=>ml>0&&Number.isInteger(units)&&units>0&&decantStockUnits(ml,units,Number(s.ml))<=Number(s.stock);
  setHTMLIfChanged(fields.stockSourceMl,'<option value="" disabled selected>Select stock size</option>'+
    options.map(s=>'<option value="'+esc(s.ml)+'" '+(enough(s)?'':'disabled')+'>'+esc(s.ml)+' ml · '+esc(s.stock)+' available</option>').join(''));
  fields.stockSourceMl.value=options.some(s=>String(s.ml)===previous&&enough(s))?previous:'';
  const sourceMl=Number(fields.stockSourceMl.value);
  const hint=document.getElementById('saleStockHint');
  hint.hidden=false;
  hint.textContent=sourceMl
    ? 'Stock deduction: '+decantStockUnits(ml,units,sourceMl)+' × '+sourceMl+' ml. Any leftover liquid is not added back to stock.'
    : 'Enter the custom size and quantity, then choose the stock size to deduct.';
}
function findSalePurchase(id){
  return id==null||id===''?undefined:costSheet.find(entry=>String(entry.id)===String(id));
}
function applySalePurchase(form){
  const {purchase,batch}=form.elements;
  const entry=findSalePurchase(purchase.value);
  const year=csBatchYear(entry?.batchYear);
  const perfume=form.elements.perfume.selectedOptions[0];
  document.getElementById('salePerfumeSummary').textContent=perfume?.value?perfume.textContent:'';
  document.getElementById('salePurchaseSummary').textContent=entry?purchase.selectedOptions[0]?.textContent||'':'';
  batch.closest('label').hidden=Boolean(year);
  batch.disabled=Boolean(year);
  return year;
}
function saleReportPhotos(photos){
  const sources=[...new Set(photos.filter(Boolean).map(safeImg).filter(Boolean))];
  if(!sources.length)return '<div class="cr-img"><span class="cr-noimg"></span></div>';
  return sources.map(src=>'<div class="cr-img"><img loading="lazy" src="'+esc(src)+'" alt=""></div>').join('');
}
function saleBatchBadge(label){
  const batch=String(label??'').trim();
  const year=csBatchYear(batch);
  const title=year?'Batch '+year:batch?'Batch '+batch:'Batch not recorded';
  return '<span class="sell-batch'+(batch?'':' sell-batch-missing')+'"'+
    (year&&batch!==year?' title="'+esc(batch)+'"':'')+'>'+esc(title)+'</span>';
}
function renderSellDetails(){
  if(!isAdminSession())return;
  const rows=offlineSales.map(s=>{
    const product=csProductFor({pid:s.product_id??s.historical_bottle_id,name:s.name});
    const brand=s.brand_snapshot||product?.brand||'';
    const name=brand&&s.name.toLowerCase().startsWith(brand.toLowerCase()+' ')?s.name.slice(brand.length+1):s.name;
    const purchase=findSalePurchase(s.purchase_id);
    const size=s.decant_ml?s.units+' × '+s.decant_ml+' ml':purchase&&csIsPartial(purchase)?'Partial bottle':'Full bottle';
    const batch=s.batch_label||purchase?.batchYear;
    return {photos:[product?.photo],lines:[{name,batch}],brand,date:s.sold_on,amount:Number(s.amount),source:'Outside · '+size};
  });
  for(const order of orders){
    if(order.status==='cancelled')continue;
    const ts=reportTimestamp(order);
    const items=order.items||[];
    const perfumes=items.filter(item=>!item.atomizer);
    const lines=items.filter(item=>item.name).map(item=>({
      name:item.name,batch:item.batchYear||item.batch,skipBatch:item.atomizer
    }));
    rows.push({
      photos:items.map(item=>item.photo||(!item.atomizer&&csProductFor({pid:item.id,name:item.name})?.photo)),
      lines:lines.length?lines:[{name:String(order.id),skipBatch:true}],
      brand:[...new Set(perfumes.map(item=>item.brand||csProductFor({pid:item.id,name:item.name})?.brand).filter(Boolean))].join(', '),
      date:ts?dhakaDay(ts):'',amount:Number(order.total)||0,received:Number(order.paid)||0,source:'Website · '+order.id+(Number(order.total)>Number(order.paid||0)?' · Due '+csMoney(Number(order.total)-Number(order.paid||0)):'')
    });
  }
  rows.sort((a,b)=>b.date.localeCompare(a.date));
  const received=csMoney(rows.reduce((sum,row)=>sum+(row.received??row.amount),0));
  const sales=csMoney(rows.reduce((sum,row)=>sum+row.amount,0));
  document.getElementById('sellPaper').innerHTML='<div class="cr-head"><div class="cr-brand">'+esc(settings.siteName||'Essentra')+'</div><div class="cr-title">Perfume Sell Details</div></div>'+
    (salesReadError?'<p>Outside sales could not be refreshed.</p>':'')+
    (rows.map(r=>'<div class="cr-row">'+saleReportPhotos(r.photos)+'<div class="cr-info">'+r.lines.map(line=>'<div class="cr-name sell-item-name"><span>'+esc(line.name)+'</span>'+(line.skipBatch?'':saleBatchBadge(line.batch))+'</div>').join('')+(r.brand?'<div class="cr-sub">'+esc(r.brand)+'</div>':'')+'<div class="cr-sub">'+esc(r.date)+'</div><div class="cr-sub">'+esc(r.source)+'</div></div><b>'+csMoney(r.amount)+'</b></div>').join('')||'<p>No sales recorded yet.</p>')+
    '<div class="cr-sum">'+(received===sales?'':'<div><span>Total received</span><b>'+received+'</b></div>')+
    '<div class="cr-tot"><span>Total sales</span><b>'+sales+'</b></div></div>';
}
async function recordOfflineSale(event){
  event.preventDefault();
  const form=event.currentTarget,fields=form.elements,button=form.querySelector('button[type=submit]');
  if(!isAdminSession()||button.disabled||!form.reportValidity())return;
  const full=fields.kind.value==='bottle',product=products.find(p=>String(p.id)===fields.perfume.value);
  if(!product){showToast('Select a perfume from the catalogue.','error');return}
  const custom=!full&&fields.ml.value==='custom';
  if(full&&!offlineBottleStock(product).count){
    showToast('No full bottle remains in stock.','error');
    return;
  }
  const row={
    sold_on:fields.sold.value, name:csProductLabel(product), amount:Number(fields.amount.value),
    historical_bottle_id:null,
    product_id:String(product.id),
    decant_ml:full?null:Number(custom?fields.historicalMl.value:fields.ml.value),
    units:full?1:Number(fields.units.value),
    batch_label:applySalePurchase(form)||fields.batch.value.trim()||null,
    brand_snapshot:product.brand||null,
    purchase_id:fields.purchase.value||null
  };
  if(custom){
    const source=product.sizes?.find(size=>!size.intact&&String(size.ml)===fields.stockSourceMl.value);
    const deduction=source?decantStockUnits(row.decant_ml,row.units,Number(source.ml)):Infinity;
    if(!(deduction>0&&deduction<=Number(source?.stock)&&deduction<=100000)){
      showToast('Choose a stock size with enough units for this custom decant.','error');
      return;
    }
    row.stock_source_ml=Number(source.ml);
  }
  if(full&&!row.purchase_id&&product.costSheetBottleStock==null){
    const used=new Set(offlineSales.filter(sale=>!sale.decant_ml).map(sale=>sale.purchase_id));
    const batch=csBatchYear(row.batch_label);
    const matches=costSheet.filter(entry=>String(csProductFor(entry)?.id)===String(product.id)
      && entry.stockStatus!=='sold' && !used.has(String(entry.id)) && (!batch||csBatchYear(entry.batchYear)===batch));
    if(matches.length===1)row.purchase_id=String(matches[0].id);
  }
  if(full&&!confirm('Record the sale of '+row.name+'? '+document.getElementById('saleStockHint').textContent))return;
  button.disabled=true;
  try{
    const fingerprint=JSON.stringify(row);
    if(form.saleAttempt?.fingerprint!==fingerprint)form.saleAttempt={fingerprint,id:crypto.randomUUID()};
    await offlineSalesReady;
    await tableWrites.get('products');
    const {data,error}=await sb.from('offline_sales').upsert({...row,id:form.saleAttempt.id},{onConflict:'id',ignoreDuplicates:true}).select().maybeSingle();
    if(error)throw error;
    const receiptId=form.saleAttempt.id;
    // Read back after the stock trigger assigns the purchase entry and its batch.
    const receipt=await sb.from('offline_sales').select('*').eq('id',receiptId).maybeSingle();
    const saved=receipt.data||data||{...row,id:receiptId};
    saleRevision++;
    offlineSales=[saved,...offlineSales.filter(s=>s.id!==receiptId)];
    form.reset();delete form.saleAttempt;
    await loadPurchaseBottleBalances();
    renderSellSheet();renderSellDetails();renderDashboard();
    const stockProductId=row.product_id||(row.purchase_id&&!row.decant_ml?row.historical_bottle_id:null);
    if(stockProductId){
      const fresh=await sb.from('store_catalogue').select('data').eq('id',stockProductId).single();
      if(fresh.error){showToast('Sale saved. Stock refresh failed.','error');return}
      products=products.map(p=>String(p.id)===stockProductId?fresh.data.data:p);
      cloudSnap.products[stockProductId]=JSON.stringify(fresh.data.data);
      renderInventory();renderProducts();renderCollection();renderManageGrid();
    }
    renderSellSheet();
    showToast('Sale recorded.');
  }catch(error){showToast(error.message||'Could not confirm the sale. Retry the same entry.','error')}
  finally{button.disabled=false}
}
async function changeSale(id,remove){
  const row=offlineSales.find(s=>s.id===id);
  if(!row||!isAdminSession())return;
  let changes={};
  if(remove){
    if(!confirm('Delete this receipt and subtract it from revenue? Stock stays as recorded. Use Inventory for returned items.'))return;
  }else{
    const amount=prompt('Amount received (৳)',row.amount);
    if(amount===null)return;
    const date=prompt('Sale date (YYYY-MM-DD)',row.sold_on);
    if(date===null)return;
    if(!(Number(amount)>0)||!/^\d{4}-\d{2}-\d{2}$/.test(date)){showToast('Enter a valid date and amount.','error');return}
    const batch=prompt('Batch at time of sale (optional)',row.batch_label||'');
    if(batch===null)return;
    if(batch.trim().length>60){showToast('Batch must be 60 characters or shorter.','error');return}
    changes={sold_on:date,amount:Number(amount),batch_label:batch.trim()||null};
  }
  const table=sb.from('offline_sales');
  const {error}=await (remove?table.delete():table.update(changes)).eq('id',id).select('id').single();
  if(error){showToast(error.message,'error');return}
  saleRevision++;
  offlineSales=remove?offlineSales.filter(s=>s.id!==id):offlineSales.map(s=>s.id===id?{...s,...changes}:s);
  renderSellSheet();renderSellDetails();renderDashboard();showToast(remove?'Sale deleted.':'Sale updated.');
}
function renderCostReport(){
  const box=document.getElementById('cr-paper'); if(!box) return;
  if(!isAdminSession()){ box.innerHTML=''; return; }
  const list=costSheet.slice().sort((a,b)=>String(a.name||'').localeCompare(String(b.name||''),'en',{sensitivity:'base'}));
  const sum=f=>list.reduce((a,e)=>a+f(e),0);
  if(!list.length){ box.innerHTML='<div class="cr-empty">No cost entries yet. Add them in Cost Sheet.</div>'; return; }
  box.innerHTML=`<div class="cr-head"><div class="cr-brand">${esc(settings.siteName||'Essentra')}</div><div class="cr-title">Perfume Cost Details</div></div>`+
    list.map(e=>{
      const p=csProductFor(e);
      const img=p&&p.photo?`<img alt="" src="${esc(safeImg(p.photo))}"/>`:'<span class="cr-noimg"></span>';
      const brand=p&&p.brand&&p.brand!=='Others'?p.brand:'';
      const nm=brand&&String(e.name).toLowerCase().indexOf(brand.toLowerCase())===0?String(e.name).slice(brand.length).trim():e.name;
      const year=csBatchYear(e.batchYear);
      const seller=String(e.note??'').trim().replace(/^bought\s+from\b\s*:?\s*/i,'');
      return `<div class="cr-row"><div class="cr-img">${img}</div><div class="cr-info"><div class="cr-name">${esc(nm||e.name)}${year?` (${year})`:''}</div>${brand?`<div class="cr-sub">${esc(brand)}</div>`:''}<div class="cr-sub">${esc(csLabel(e))}${esc(csSize(e))}</div>${seller?`<div class="cr-sub">Bought from ${esc(seller)}</div>`:''}</div><div class="cr-nums"><div><span>Price</span><b>${csMoney(csPrice(e))}</b></div><div><span>Delivery</span><b>${csMoney(e.delivery)}</b></div><div class="cr-tot"><span>Total</span><b>${csMoney(e.total)}</b></div></div></div>`;
    }).join('')+
    `<div class="cr-sum"><div><span>Perfume Price</span><b>${csMoney(sum(csPrice))}</b></div><div><span>Delivery</span><b>${csMoney(sum(e=>Number(e.delivery)||0))}</b></div><div class="cr-tot"><span>Total Cost</span><b>${csMoney(sum(e=>Number(e.total)||0))}</b></div></div>`;
}

function renderInvestmentReports(){
  if(!isAdminSession())return;
  const purchases=costSheet.slice().sort((a,b)=>String(b.date||'').localeCompare(String(a.date||'')));
  const fullSales=offlineSales.filter(sale=>!sale.decant_ml);
  const soldEntries=new Set(fullSales.filter(sale=>sale.purchase_id).map(sale=>String(sale.purchase_id)));
  const soldProducts=new Set(fullSales.map(sale=>csProductFor({
    pid:sale.product_id??sale.historical_bottle_id,name:sale.name
  })).filter(Boolean).map(product=>String(product.id)));
  const entries=purchases.map(entry=>({
    entry,product:csProductFor(entry),batch:csBatchYear(entry.batchYear),
    remaining:remainingPurchaseBottles(entry)
  }));
  const unavailable=new Set(products.filter(product=>!productInStock(product)
    && (soldProducts.has(String(product.id))||product.costSheetBottleStock===0)).map(product=>String(product.id)));
  const active=entries.filter(({entry,product,remaining})=>{
    if(entry.stockStatus==='sold')return false;
    if(tracksPurchaseBottle(entry))return remaining>0;
    return !soldEntries.has(String(entry.id))&&(!product||!unavailable.has(String(product.id)));
  });
  const represented=new Set(active.filter(row=>row.product).map(row=>String(row.product.id)));
  const otherPerfumes=products.filter(product=>!represented.has(String(product.id))&&!unavailable.has(String(product.id)));
  const currentCost=({entry,remaining})=>{
    const amount=Number(entry.total)||0;
    return tracksPurchaseBottle(entry)?amount*remaining/(Number(entry.bottleCount)||1):amount;
  };
  const totalCost=entries.reduce((sum,{entry})=>sum+(Number(entry.total)||0),0);
  const remainingInvestment=active.reduce((sum,row)=>sum+currentCost(row),0);
  const totalSales=offlineSales.reduce((sum,sale)=>sum+(Number(sale.amount)||0),0)
    +orders.filter(order=>order.status!=='cancelled').reduce((sum,order)=>sum+(Number(order.total)||0),0);
  const stats=items=>'<div class="investment-stats">'+items.map(([label,value])=>
    '<div><small>'+label+'</small><strong>'+csMoney(value)+'</strong></div>').join('')+'</div>';
  const row=(product,name,batch,details,amount)=>
    '<div class="cr-row">'+saleReportPhotos([product?.photo])+'<div class="cr-info"><div class="cr-name">'+esc(name)+
    (batch?' ('+esc(batch)+')':'')+'</div>'+
    details.filter(Boolean).map(detail=>'<div class="cr-sub">'+esc(detail)+'</div>').join('')+
    '</div><b>'+amount+'</b></div>';
  const purchaseRows=active.map(item=>{
    const {entry,product,batch,remaining}=item;
    const status=tracksPurchaseBottle(entry)?remaining+' in stock':'Partial purchase';
    return row(product,entry.name,batch,[entry.date,status],csMoney(currentCost(item)));
  });
  const catalogueRows=otherPerfumes.map(product=>row(product,csProductLabel(product),csBatchYear(product.batch),
    [productInStock(product)?'In stock':'No units recorded','No remaining purchase cost recorded'],'—'));
  const list=purchaseRows.concat(catalogueRows).join('')||'<p>No remaining perfumes to show.</p>';
  document.getElementById('investmentOverviewPaper').innerHTML=stats([
    ['Total spent',totalCost],['Total sales',totalSales],['Current investment',remainingInvestment]
  ])+(salesReadError?'<p>Outside sales could not be refreshed.</p>':'')+list;
}

// Capture the order before the storefront router normalises the URL.
const trackingOrderFromLink = new URLSearchParams(location.search).get('track');
if (/^ESS-\d{10,16}$/.test(trackingOrderFromLink || '')) {
  window.addEventListener('load', () => {
    openTrackOverlay(trackingOrderFromLink);
  }, {once:true});
}
