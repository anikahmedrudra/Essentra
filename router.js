/* ─────────────────────────────────────────────────────────────────────────────
   Essentra — navigation history (Back / Forward support)
   The store is a single page that swaps "pages" with show/hide. Without history
   entries the browser Back button had nowhere to go inside the site and simply
   left it. This file gives every page, account section, admin tab and overlay
   (product popup, cart, checkout, login, search…) its own history entry:

     /   /collection   /scent-finder   /policy/<name>
     /account/<section>   /account/order/<id>   /admin/<tab>

   These are real paths (history.pushState), not "#/…" hashes. The server must
   serve index.html for them — see netlify.toml / vercel.json / _redirects /
   .htaccess. Old "#/collection" links are converted automatically.

   Nothing here needs editing. It loads after script.js and wraps its functions.
   ───────────────────────────────────────────────────────────────────────────── */
(function(){
  'use strict';
  if(!window.history || !history.pushState) return;
  try{ history.scrollRestoration='manual'; }catch(e){}

  var $=function(id){ return document.getElementById(id); };
  var R={ layer:null, silent:0, cur:'/home', tick:false };

  /* real-path URLs (falls back to #/hash only when opened from file://) */
  var HASHMODE=!/^https?:$/.test(location.protocol);
  function urlOf(route){ if(HASHMODE) return '#'+route; return route==='/home'?'/':route; }
  function routeFromLocation(){
    var h=String(location.hash||'');
    if(h.indexOf('#/')===0) return h.slice(1);                  // legacy  /#/collection  links
    if(HASHMODE) return '/home';
    var p=location.pathname.replace(/\/index\.html$/,'').replace(/\/+$/,'');
    return p||'/home';
  }

  var ACCT_SECTIONS=['dashboard','profile','password','orders','track','addresses','wishlist'];
  var POLICIES=['privacy','terms','return','shipping'];

  /* ── helpers ── */
  function isAdmin(){ try{ return (typeof isAdminSession==='function') ? isAdminSession() : false; }catch(e){ return false; } }
  function isCustomer(){ try{ return !!(session && session.type==='customer'); }catch(e){ return false; } }
  function visible(id){ var el=$(id); return !!el && el.style.display!=='none' && getComputedStyle(el).display!=='none'; }
  function markTick(){ R.tick=true; setTimeout(function(){ R.tick=false; },0); }
  function setState(st,url){
    try{ if(url===undefined) history.replaceState(st,''); else history.replaceState(st,'',url); }catch(e){}
  }

  /* ── page routes ── */
  function push(route){ if(cancelScrollRestore)cancelScrollRestore(); push0(route); meta(R.cur); }
  function push0(route){
    if(R.silent){ R.cur=route; return; }
    if(R.layer){
      var wasSame=(route===R.cur);
      R.layer=null;
      if(wasSame){ scheduleLayerPop(); return; }       // overlay entry just needs to disappear
      setState({r:route,canGoBack:true},urlOf(route)); R.cur=route; markTick(); return;   // overlay entry becomes the new page
    }
    if(route===R.cur) return;
    if(R.tick){ setState({r:route,canGoBack:history.state?.canGoBack},urlOf(route)); R.cur=route; return; }  // several calls in one click → final one wins
    setState(Object.assign({},history.state||{r:R.cur},{y:window.scrollY||0}));   // remember where we were
    try{ history.pushState({r:route,canGoBack:true},'',urlOf(route)); }catch(e){ return; }
    R.cur=route; markTick();
  }
  function scheduleLayerPop(){
    setTimeout(function(){
      if(!R.layer && history.state && history.state.o){ try{ history.back(); }catch(e){} }
    },0);
  }

  /* ── overlay layers (popup, cart, checkout…) detected by their "open" class ── */
  var LAYERS={
    product :{is:function(){ return has('productModal','open'); },        close:function(){ call('closeModal'); }},
    cart    :{is:function(){ return has('cartSidebar','open'); },         close:function(){ if(has('cartSidebar','open')) call('toggleCart'); }},
    checkout:{is:function(){ return has('checkoutOverlay','open'); },     close:function(){ call('closeCheckout'); }},
    auth    :{is:function(){ return has('authOverlay','open'); },         close:function(){ call('closeAuthOverlay'); }},
    search  :{is:function(){ return has('searchOverlay','open'); },       close:function(){ call('closeSearchOverlay'); }},
    contact :{is:function(){ return has('contactOverlay','open'); },      close:function(){ call('closeContactOverlay'); }},
    track   :{is:function(){ return has('trackOverlay','open'); },        close:function(){ call('closeTrackOverlay'); }},
    menu    :{is:function(){ return has('mmDrawer','open'); },            close:function(){ call('toggleMobileMenu',false); }},
    filters :{is:function(){ return has('shopSidebar','open'); },         close:function(){ call('toggleShopFilters',false); }},
    review  :{is:function(){ return has('reviewOverlay','open'); },       close:function(){ call('closeReviewModal'); }},
    customer:{is:function(){ return has('customerDetailModal','open'); }, close:function(){ call('closeCustomerDetail'); }},
    popup   :{is:function(){ return !!document.querySelector('.ep-overlay.ep-open'); },
              close:function(){ var b=document.querySelector('.ep-overlay.ep-open .ep-close'); if(b) b.click(); }},
    sheet   :{is:function(){ return document.body.classList.contains('mobsheet-open'); },
              close:function(){ document.body.classList.remove('mobsheet-open','no-scroll'); }}
  };
  var known={};
  function has(id,cls){ var el=$(id); return !!el && el.classList.contains(cls); }
  function call(name,arg){ try{ if(typeof window[name]==='function') window[name](arg); }catch(e){ console.warn('router close failed',name,e); } }

  function openLayer(name){
    if(R.silent){ R.layer=name; return; }
    var st={r:R.cur,o:name,y:window.scrollY||0,canGoBack:history.state?.canGoBack};
    if(R.layer){ setState(st); }                      // switching overlay → reuse the entry
    else{ try{ history.pushState(st,''); }catch(e){} }
    R.layer=name;
  }
  function closeLayer(name){
    if(R.silent){ if(R.layer===name) R.layer=null; return; }
    if(R.layer!==name) return;
    // wait one tick: if another overlay / page opens right away the entry is reused instead
    setTimeout(function(){
      if(R.layer===name && !LAYERS[name].is()){
        R.layer=null;
        if(history.state && history.state.o){ try{ history.back(); }catch(e){} }
      }
    },0);
  }
  function checkLayers(){
    Object.keys(LAYERS).forEach(function(n){
      var now=!!LAYERS[n].is();
      if(now===!!known[n]) return;
      known[n]=now;
      if(now) openLayer(n); else closeLayer(n);
    });
  }
  function closeAllLayers(){
    Object.keys(LAYERS).forEach(function(n){ if(LAYERS[n].is()){ try{ LAYERS[n].close(); }catch(e){} } });
    document.body.style.overflow='';
    Object.keys(LAYERS).forEach(function(n){ known[n]=false; });
    R.layer=null;
  }

  /* ── applying a route (used by Back / Forward / refresh) ── */
  function parse(route){
    var parts=String(route||'').replace(/^#/,'').split('/').filter(Boolean).map(function(p){ try{ return decodeURIComponent(p); }catch(e){ return p; } });
    return parts;
  }
  function normalise(route){
    var p=parse(route), head=p[0]||'home';
    if(head==='collection') return '/collection';
    if(head==='scent-finder') return '/scent-finder';
    if(head==='policy') return '/policy/'+(POLICIES.indexOf(p[1])>-1?p[1]:'privacy');
    if(head==='account'){
      if(!isCustomer()) return '/home';
      if(p[1]==='order' && p[2]){
        var o=(typeof orders!=='undefined')?orders.find(function(x){ return x.id===p[2] && x.customerEmail===session.email; }):null;
        return o?'/account/order/'+encodeURIComponent(p[2]):'/account/orders';
      }
      return '/account/'+(ACCT_SECTIONS.indexOf(p[1])>-1?p[1]:'dashboard');
    }
    if(head==='admin'){
      if(!isAdmin()) return '/home';
      var tab=p[1]||'dashboard';
      if(tab==='points'||tab==='coupons')tab='orderOffers';
      if(tab==='recentCollection')tab='inventory';
      return '/admin/'+(document.getElementById('tab-'+tab)?tab:'dashboard');
    }
    if(head==='404') return '/404';
    if(HOME_ALIASES.indexOf(head)>-1) return '/home';
    return '/404';                                   // anything else is a page that does not exist
  }
  var HOME_ALIASES=['home','index.html','track-order','product','products','shop','cart','checkout','login','register','signup','wishlist','search','contact','about','reviews'];
  /* ── per-page <title>, description, canonical and robots ── */
  var META={
    '/home':{t:'Premium Fragrances',d:'premium authentic fragrances and attars in Bangladesh. Shop men\'s, women\'s and unisex perfumes, find your signature scent and enjoy fast delivery with cash on delivery.'},
    '/collection':{t:'Collection',d:'Browse the full collection of authentic perfumes and decants in Bangladesh — men\'s, women\'s and unisex fragrances by the ml.'},
    '/scent-finder':{t:'Find Your Scent',d:'Answer a few quick questions and find the perfume that suits your style, season, occasion and budget.'},
    '/policy/privacy':{t:'Privacy Policy',d:'How we collect, use and protect your personal information when you shop with us.'},
    '/policy/terms':{t:'Terms & Conditions',d:'The terms and conditions that apply when you order fragrances from our store.'},
    '/policy/return':{t:'Return & Refund Policy',d:'Our return and refund policy for fragrance orders, including how to request a return.'},
    '/policy/shipping':{t:'Shipping Policy',d:'Delivery areas, charges and estimated delivery times for orders across Bangladesh.'}
  };
  function setMeta(sel,attr,val){ var el=document.querySelector(sel); if(el) el.setAttribute(attr,val); }
  function meta(route){
    try{
      route=route||R.cur||'/home';
      var name=(typeof settings!=='undefined' && settings && settings.siteName)||'Essentra';
      var m=META[route], priv=/^\/(account|admin|404)/.test(route), title;
      if(route==='/404') title='Page not found — '+name;
      else if(priv) title=(route.indexOf('/admin')===0?'Admin':'My Account')+' — '+name;
      else if(route==='/home') title=name+' — Premium Fragrances';
      else title=(m?m.t:name)+' — '+name;
      document.title=title;
      var tEl=$('pageTitle'); if(tEl) tEl.textContent=title;
      var desc=m?(route==='/home'?name+' — '+m.d:m.d+' — '+name+'.'):'';
      if(desc) setMeta('meta[name="description"]','content',desc);
      setMeta('meta[property="og:title"]','content',title);
      var url=location.origin+(route==='/home'?'/':route);
      if(!priv){ setMeta('link[rel="canonical"]','href',url); setMeta('meta[property="og:url"]','content',url); }
      var rb=document.querySelector('meta[name="robots"]');
      if(priv){ if(!rb){ rb=document.createElement('meta'); rb.name='robots'; document.head.appendChild(rb); } rb.content='noindex,nofollow'; }
      else if(rb){ rb.parentNode.removeChild(rb); }
    }catch(e){}
  }
  window.EssentraMeta={ set:meta, refresh:function(){ meta(R.cur); } };
  function show(route){
    var p=parse(route), head=p[0];
    R.silent++;
    try{
      if(head==='collection'){ showCollectionPage(); }
      else if(head==='scent-finder'){ showScentFinderPage(); setActiveNavLink('navLinkScent'); }
      else if(head==='policy'){ showPolicyPage(p[1]); }
      else if(head==='account'){
        showAccountPage();
        if(p[1]==='order') viewOrderDetail(p[2]); else showAcctSection(p[1]);
      }
      else if(head==='admin'){
        hideAllMainPages();
        $('admin').style.display='block';
        switchTab(p[1]);
        if(typeof renderAdminProfileCard==='function') renderAdminProfileCard();
      }
      else if(head==='404'){ showNotFoundPage(); }
      else{ showHomePage(); }
    }finally{ R.silent--; }
    meta(route);
  }
  var cancelScrollRestore=null;
  function restoreScroll(y){
    if(cancelScrollRestore)cancelScrollRestore();
    y=Math.max(0,Number(y)||0);
    var events=['wheel','touchstart','keydown','pointerdown','pagehide'];
    var observer=new ResizeObserver(go);
    function cancel(){
      observer.disconnect();
      events.forEach(function(event){window.removeEventListener(event,cancel)});
      cancelScrollRestore=null;
    }
    function go(){
      if(cancelScrollRestore!==cancel)return;
      window.scrollTo({top:y,left:0,behavior:'instant'});
      if(Math.abs(window.scrollY-y)<=2)cancel();
    }
    cancelScrollRestore=cancel;
    events.forEach(function(event){window.addEventListener(event,cancel,{passive:true})});
    observer.observe(document.body);
    go();
  }
  function applyEntry(st){
    var wanted=(st&&st.r)?st.r:routeFromLocation();
    var route=normalise(wanted);
    var changed=(route!==R.cur);
    var hadOverlay=Object.keys(LAYERS).some(function(n){ return LAYERS[n].is(); });
    R.silent++;
    try{ closeAllLayers(); }finally{ R.silent--; }
    if(changed){
      show(route);
      R.cur=route;
      restoreScroll(st&&st.y);
    }
    // keep the entry honest (strip stale overlay marker / fix redirected route)
    if((st&&st.o) || route!==wanted){ setState({r:route,y:st?.y,canGoBack:st?.canGoBack},urlOf(route)); }
    return hadOverlay;
  }

  window.addEventListener('popstate',function(e){ applyEntry(e.state); });

  /* ── wrap the page-switching functions so every visit is recorded ── */
  function wrap(name,routeFn,guard){
    var orig=window[name]; if(typeof orig!=='function') return;
    window[name]=function(){
      var out=orig.apply(this,arguments);
      try{
        if(!guard || guard.apply(this,arguments)){
          var r=routeFn.apply(this,arguments);
          if(r) push(r);
        }
      }catch(e){ console.warn('router',name,e); }
      return out;
    };
  }
  var lastOrderId=null;
  wrap('showHomePage',        function(){ return '/home'; });
  wrap('showCollectionPage',  function(){ return '/collection'; });
  wrap('showScentFinderPage', function(){ return '/scent-finder'; });
  wrap('showPolicyPage',      function(which){ return '/policy/'+(POLICIES.indexOf(which)>-1?which:'privacy'); });
  (function(){                                     // remember which order is open BEFORE its section is shown
    var orig=window.viewOrderDetail; if(typeof orig!=='function') return;
    window.viewOrderDetail=function(id){ lastOrderId=id; return orig.apply(this,arguments); };
  })();
  wrap('showAcctSection',     function(name){
    if(name==='orderDetail') return lastOrderId?'/account/order/'+encodeURIComponent(lastOrderId):'/account/orders';
    return '/account/'+name;
  }, function(){ return visible('accountPage') && isCustomer(); });
  wrap('switchTab',           function(id){ return '/admin/'+id; }, function(){ return visible('admin') && isAdmin(); });

  /* ── overlays: watch their "open" classes ── */
  var watch=['productModal','cartSidebar','checkoutOverlay','authOverlay','searchOverlay','contactOverlay','mmDrawer','shopSidebar','reviewOverlay','customerDetailModal'];
  var mo=new MutationObserver(checkLayers);
  watch.forEach(function(id){ var el=$(id); if(el) mo.observe(el,{attributes:true,attributeFilter:['class']}); });
  mo.observe(document.body,{attributes:true,attributeFilter:['class']});
  window.__essentraWatch=function(el){ if(el) mo.observe(el,{attributes:true,attributeFilter:['class']}); };   // used by popups.js

  /* ── remember scroll position of the current entry (so Back lands where you were) ── */
  var scrollT=null;
  window.addEventListener('scroll',function(){
    clearTimeout(scrollT);
    scrollT=setTimeout(function(){
      if(R.silent) return;
      var st=history.state||{r:R.cur};
      if(Math.abs((st.y||0)-window.scrollY)<4) return;
      setState(Object.assign({},st,{y:window.scrollY||0}));
    },180);
  },{passive:true});

  /* ── first load: honour the URL (refresh / shared link / bookmark) ── */
  function boot(){
    var wanted=routeFromLocation();
    var route=normalise(wanted);
    var h=String(location.hash||'');
    var anchor=(h && h.indexOf('#/')!==0)?h:'';           // e.g. /#about, /#contact, /#reviews
    if(route==='/home' && /^\/?admin(\/|$)/.test(String(wanted||'').replace(/^#/,''))) window.__pendingAdminRoute=String(wanted).replace(/^#/,'');   // admin is confirmed by the server a moment later (see cloudInit)
    if(route!=='/home'){ show(route); }
    var _y=(history.state&&history.state.y)||0;
    if(_y>0) setTimeout(function(){ restoreScroll(_y); },0);
    R.cur=route;
    var url=(window.__pendingAdminRoute || (HASHMODE && !h))?location.href:(urlOf(route)+(route==='/home'?anchor:''));
    setState({r:route,y:_y,canGoBack:history.state?.canGoBack},url);
    meta(route);
    if(anchor && route==='/home' && !_y){
      var t=document.getElementById(anchor.slice(1));
      if(t){ setTimeout(function(){ t.scrollIntoView({behavior:'smooth',block:'start'}); },400); }
    }
  }
  boot();

  /* save the exact position when the tab is refreshed / closed / hidden */
  function saveY(){ if(R.silent) return; var st=history.state||{r:R.cur}; setState(Object.assign({},st,{y:window.scrollY||0})); }
  window.addEventListener('pagehide',saveY);
  document.addEventListener('visibilitychange',function(){ if(document.visibilityState==='hidden') saveY(); });

  /* ctrl/cmd/shift/middle-click on our links: let the browser open a new tab */
  document.addEventListener('click',function(e){
    if(e.defaultPrevented) return;
    if(!(e.ctrlKey||e.metaKey||e.shiftKey||e.button===1)) return;
    var a=e.target&&e.target.closest?e.target.closest('a[href]'):null;
    if(a && a.getAttribute('onclick') && /^\//.test(a.getAttribute('href'))) e.stopPropagation();
  },true);

  /* public helper */
  function goBack(){
    if(history.state?.o || history.state?.canGoBack){
      history.back();
      return;
    }
    var parts=parse(R.cur);
    var target='/home';
    if(parts[0]==='admin' && parts[1]!=='dashboard') target='/admin/dashboard';
    if(parts[0]==='account' && parts[1]!=='dashboard') target=parts[1]==='order'?'/account/orders':'/account/dashboard';
    if(target!==R.cur) window.EssentraRouter.restore(target);
    window.scrollTo({top:0,left:0,behavior:'instant'});
  }
  window.EssentraRouter={ back:goBack, go:function(route){ R.silent=0; show(normalise(route)); push(normalise(route)); },
    /* re-open a page after the server confirmed who is signed in, and put its address back in the URL bar */
    restore:function(route){ R.silent=0; var n=normalise(route); show(n); R.cur=n; setState({r:n,y:0,canGoBack:history.state?.canGoBack},urlOf(n)); } };

  /* A reload on /admin/... : the server confirms the admin a moment later — then open the page they asked for. */
  try{ if(window.__pendingAdminRoute && typeof cloudReady!=='undefined'){ cloudReady.then(function(){ var pr=window.__pendingAdminRoute; window.__pendingAdminRoute=''; if(pr && isAdmin()) window.EssentraRouter.restore(pr.charAt(0)==='/'?pr:'/'+pr); }); } }catch(e){}
})();
