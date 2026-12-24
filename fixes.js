/* Essentra — stability layer: scroll lock, Escape-to-close, bfcache & preloader safety */
(function(){
  'use strict';
  var OPEN = '#contactOverlay.open,#authOverlay.open,#membershipOverlay.open,#reviewOverlay.open,#productModal.open,'+
             '#checkoutOverlay.open,#customerDetailModal.open,#cartSidebar.open,.search-overlay.open,.ep-open';
  var raf = 0;

  /* One source of truth for page scroll: locked only while something is open. */
  function reconcile(){
    raf = 0;
    var locked = !!document.querySelector(OPEN) || document.body.classList.contains('no-scroll');
    var want = locked ? 'hidden' : '';
    if(document.body.style.overflow !== want) document.body.style.overflow = want;
  }
  function schedule(){ if(!raf) raf = requestAnimationFrame(reconcile); }

  function init(){
    new MutationObserver(function(m){
      for(var i=0;i<m.length;i++){
        var t = m[i].target;
        if(t === document.body || (t.matches && (t.matches('.modal-overlay,.search-overlay,.cart-sidebar,.checkout-overlay,[class*="overlay"],[class*="modal"],[id$="Overlay"],[id$="Modal"]')))){ schedule(); return; }
      }
    }).observe(document.body,{attributes:true,subtree:true,attributeFilter:['class','style']});
    schedule();
  }
  if(document.body) init(); else document.addEventListener('DOMContentLoaded',init);

  /* Escape closes the topmost open layer, one per key press. */
  var stack = [
    ['.ep-open',            function(){ var b=document.querySelector('.ep-close'); if(b) b.click(); }],
    ['#productModal.open',  function(){ closeModal(); }],
    ['#reviewOverlay.open', function(){ closeReviewModal(); }],
    ['#customerDetailModal.open', function(){ closeCustomerDetail(); }],
    ['#authOverlay.open',   function(){ closeAuthOverlay(); }],
    ['#membershipOverlay.open', function(){ closeMembershipGate(); }],
    ['#checkoutOverlay.open', function(){ closeCheckout(); }],
    ['#contactOverlay.open',function(){ closeContactOverlay(); }],
    ['#trackOverlay.open',  function(){ closeTrackOverlay(); }],
    ['.search-overlay.open',function(){ closeSearchOverlay(); }],
    ['#cartSidebar.open',   function(){ document.getElementById('cartSidebar').classList.remove('open'); }]
  ];
  document.addEventListener('keydown',function(e){
    if(e.key!=='Escape') return;
    for(var i=0;i<stack.length;i++){
      if(document.querySelector(stack[i][0])){ try{ stack[i][1](); }catch(err){ console.warn(err); } schedule(); return; }
    }
  });

  /* Back/forward cache or tab restore must never leave the page frozen. */
  window.addEventListener('pageshow',schedule);
  document.addEventListener('visibilitychange',function(){ if(!document.hidden) schedule(); });
})();

/* Storefront bottom bar: actions, badges, active state */
(function(){
  'use strict';
  function $(id){ return document.getElementById(id); }
  function init(){
    var bar=$('storeNav'); if(!bar) return;
    var act={
      home:function(){ restartHome(); },
      shop:function(){ showCollectionPage(); },
      wish:function(){ handleWishlistNavClick(); },
      bag:function(){ toggleCart(); },
      acct:function(){ handleAccountClick(); }
    };
    bar.addEventListener('click',function(e){
      var b=e.target.closest('.sn-btn'); if(!b) return;
      try{ act[b.dataset.k](); }catch(err){ console.warn(err); }
      setTimeout(sync,80);
    });
    function shown(id){ var el=$(id); return !!el && el.style.display!=='none' && getComputedStyle(el).display!=='none'; }
    function sync(){
      var k=shown('collectionPage')?'shop':shown('accountPage')?'acct':shown('homePage')?'home':'';
      [].forEach.call(bar.querySelectorAll('.sn-btn'),function(b){ b.classList.toggle('on',b.dataset.k===k); });
      var c=$('cartCount'), w=$('wishlistCount'), sb=$('snBag'), sw=$('snWish');
      if(c&&sb) sb.textContent=c.textContent||'0';
      if(w&&sw){ var n=parseInt(w.textContent,10)||0; sw.textContent=n; sw.classList.toggle('zero-hide',!n); }
    }
    var mo=new MutationObserver(sync);
    ['homePage','collectionPage','accountPage'].forEach(function(id){ var el=$(id); if(el) mo.observe(el,{attributes:true,attributeFilter:['style']}); });
    ['cartCount','wishlistCount'].forEach(function(id){ var el=$(id); if(el) mo.observe(el,{childList:true,characterData:true,subtree:true}); });
    window.addEventListener('resize',sync);
    // bar stays hidden at the very top; slides in after a small scroll
    var shownNow=false, tick=0;
    function vis(){
      tick=0;
      var y=window.pageYOffset||document.documentElement.scrollTop||0;
      var want=shownNow ? y>20 : y>90;   // gap between the two limits stops flicker near the top / on iOS bounce
      document.body.classList.toggle("mobile-scrolled",want);
      if(want!==shownNow){ shownNow=want; bar.classList.toggle('sn-show',want); }
    }
    window.addEventListener('scroll',function(){ if(!tick) tick=requestAnimationFrame(vis); },{passive:true});
    vis();
    sync();
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',init); else init();
})();
