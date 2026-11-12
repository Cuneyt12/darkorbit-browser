'use strict';

// Secili dil varsa sayfa baglaminda isaretle ve User.Parameters.language'i guncelle.
// NOT: flashembed fonksiyonu BURADA SARILMAZ. Sayfa flashembed.getVersion() gibi
// ozellikleri kullaniyor; sarmalama Flash istemcisinin baslamasini engelliyordu
// ("Uncaught TypeError: flashembed.getVersion is not a function").
// Istemciye giden "lang" flashvar'i zaten sunucu yaniti yeniden yazilarak (CDP)
// degistiriliyor; burada sadece yedek katman var.
(function () {
  let code = '';
  try {
    const args = process.argv || [];
    for (let i = 0; i < args.length; i++) {
      if (typeof args[i] === 'string' && args[i].indexOf('--astra-lang=') === 0) {
        code = args[i].slice('--astra-lang='.length);
        break;
      }
    }
  } catch (e) { /* ignore */ }
  if (!code) return;

  const hook = '(function(){' +
    'var LANG=' + JSON.stringify(code) + ';' +
    'try{window.__ASTRA_LANG=LANG;}catch(e){}' +
    'var tries=0;' +
    'var t=setInterval(function(){' +
      'try{' +
        'if(window.User&&window.User.Parameters){' +
          'window.User.Parameters.language=LANG;' +
          'clearInterval(t);' +
        '}' +
      '}catch(e){}' +
      'if(++tries>600)clearInterval(t);' +
    '},100);' +
  '})();';

  try {
    require('electron').webFrame.executeJavaScript(hook);
  } catch (e) { /* ignore */ }
})();

// ---- Ic baglantilari ayni pencerede ac ----
// DarkOrbit backpage'i bazi butonlarda yeni pencere istiyor:
//   window.open(url, '_blank')        -> orn. shop item, profil arama, payment linki
//   <a target="_blank">               -> orn. baslik cubugundaki /p/... butonu
//   <form target="_blank"> submit     -> orn. captcha dogrulama formu (auction)
// Bunlar sayfanin parcasi; yeni pencere acmak yerine ayni pencerede gezinilir.
// Kural:
//   - ayni origin ya da *.darkorbit.com  + boyut verilmemis + isim bos/_blank
//        -> AYNI pencere (window.open cagiran koda window'u geri dondurur)
//   - window.open'a width/height verilmisse (paymentglobal, popMap, popup())
//        -> yeni pencere (DarkOrbit bunlari popup olarak tasarlamis)
//   - harici alan adi (instagram, discord, odeme saglayici, forum...)
//        -> yeni pencere
// Kapatmak icin: %APPDATA%\Astra Browser\settings.json -> {"sameWindowLinks": false}
(function () {
  let mode = '';
  try {
    const args = process.argv || [];
    for (let i = 0; i < args.length; i++) {
      if (args[i] === '--astra-same-window=1') { mode = 'game'; break; }
      if (args[i] === '--astra-same-window=all') { mode = 'all'; break; }
    }
  } catch (e) { /* ignore */ }
  // Sadece test icin: oyun disi sayfalarda da kurali uygula.
  if (process.env.ASTRA_SAME_WINDOW_ALL === '1') mode = 'all';
  if (!mode) return;

  const hook = '(function(){' +
    'var MODE=' + JSON.stringify(mode) + ';' +
    // Oyun sayfasi degilse (harici site, odeme saglayici...) davranis aynen kalir.
    'if(MODE!=="all"&&!/(^|\\.)darkorbit\\.com$/i.test(location.hostname))return;' +
    'var origOpen=window.open;' +
    'if(!origOpen||origOpen.__astraSameWindow)return;' +
    'function isInternal(u){' +
      'try{' +
        'var url=new URL(String(u),location.href);' +
        'if(!/^https?:$/i.test(url.protocol))return false;' +
        'if(url.origin===location.origin)return true;' +
        'return /(^|\\.)darkorbit\\.com$/i.test(url.hostname);' +
      '}catch(e){return false;}' +
    '}' +
    'function hasSize(f){return /(^|[,\\s])(width|height)\\s*=/i.test(String(f||""));}' +
    'function isPopupTarget(t){' +
      't=String(t||"").toLowerCase();' +
      'return !!t&&t!=="_self"&&t!=="_top"&&t!=="_parent";' +
    '}' +
    'function log(s){try{console.log("[astra] "+s);}catch(e){}}' +
    // 1) window.open(url) / window.open(url,'_blank') / window.open(url,'_self')
    // Not: Electron window.open(url,'_self') icin bile yeni pencere aciyor
    // (dogrulandi: name=_self ile new-window geliyor). Bu yuzden _self/_top/_parent
    // da burada ayni pencereye cevrilir.
    'var patched=function(url,name,features){' +
      'var nm=String(name||"").toLowerCase();' +
      'var sameName=(nm===""||nm==="_blank"||nm==="_new");' +
      'var selfName=(nm==="_self"||nm==="_top"||nm==="_parent");' +
      'if(url&&isInternal(url)&&(selfName||(sameName&&!hasSize(features)))){' +
        'log("same-window: "+url+(selfName?" (target "+nm+")":""));' +
        'try{window.location.assign(String(url));}catch(e){}' +
        'return window;' +
      '}' +
      'return origOpen.apply(window,arguments);' +
    '};' +
    'patched.__astraSameWindow=true;' +
    'window.open=patched;' +
    // 2) <a target="_blank"> (target property, <base target> dahil)
    'document.addEventListener("click",function(ev){' +
      'try{' +
        // Kullanici acikca yeni pencerede istiyorsa (orta tik / Ctrl+tik) dokunma.
        'if(ev.button!==0||ev.ctrlKey||ev.metaKey||ev.shiftKey||ev.altKey)return;' +
        'var el=ev.target;' +
        'while(el&&el!==document&&!(el.tagName==="A"||el.tagName==="AREA"))el=el.parentNode;' +
        'if(!el||el===document)return;' +
        'if(!isPopupTarget(el.target))return;' +
        'if(!el.href||!isInternal(el.href))return;' +
        'el.target="_self";' +
        'log("same-window link: "+el.href);' +
      '}catch(e){}' +
    '},true);' +
    // 3) <form target="_blank"> submit (POST govdesi korunur, sadece hedef degisir)
    'document.addEventListener("submit",function(ev){' +
      'try{' +
        'var f=ev.target;' +
        'if(!f||String(f.tagName).toUpperCase()!=="FORM")return;' +
        'if(!isPopupTarget(f.target))return;' +
        'if(!isInternal(f.getAttribute("action")||location.href))return;' +
        'f.target="_self";' +
        'log("same-window form: "+(f.getAttribute("action")||location.href));' +
      '}catch(e){}' +
    '},true);' +
    // 4) jQuery .submit() / native form.submit(): submit olayi tetiklenmez
    'try{' +
      'var origSubmit=HTMLFormElement.prototype.submit;' +
      'HTMLFormElement.prototype.submit=function(){' +
        'try{' +
          'if(isPopupTarget(this.target)&&isInternal(this.getAttribute("action")||location.href)){' +
            'this.target="_self";' +
            'log("same-window form.submit: "+(this.getAttribute("action")||location.href));' +
          '}' +
        '}catch(e){}' +
        'return origSubmit.apply(this,arguments);' +
      '};' +
    '}catch(e){}' +
  '})();';

  try {
    require('electron').webFrame.executeJavaScript(hook);
  } catch (e) { /* ignore */ }
})();

// Tarayici pencerelerinde ustte yukleme cubugu.
// - Navigasyon basladigi anda (main surecten gelen 'start' ile) gorunur.
// - Yuzde, yukleme ilerledikce kademeli olarak dolar (yaklasik/oransal).
// - Sayfa tamamlaninca %100'e ulasip kaybolur.

const { ipcRenderer } = require('electron');

(function () {
  const ID = '__astra_loadbar';
  const SID = '__astra_loadbar_style';

  let wrap = null;
  let inner = null;
  let trickle = null;
  let width = 0;
  let active = false;

  function ensureStyle() {
    if (document.getElementById(SID)) return;
    const style = document.createElement('style');
    style.id = SID;
    style.textContent =
      '#' + ID + '{position:fixed;top:0;left:0;width:100%;height:3px;' +
      'z-index:2147483647;pointer-events:none;background:rgba(46,125,50,0.12);' +
      'transition:opacity .35s ease;opacity:1;}' +
      '#' + ID + '>div{height:100%;width:0;' +
      'background:linear-gradient(90deg,#2e7d32,#7ECE3B);' +
      'box-shadow:0 0 6px rgba(126,206,59,.9);}';
    (document.head || document.documentElement).appendChild(style);
  }

  function ensureBar() {
    if (wrap && document.documentElement && document.documentElement.contains(wrap)) return;
    const root = document.documentElement;
    if (!root) return;
    ensureStyle();
    wrap = document.createElement('div');
    wrap.id = ID;
    inner = document.createElement('div');
    wrap.appendChild(inner);
    root.appendChild(wrap);
    if (inner) inner.style.width = width + '%';
  }

  function report() {
    // Gorev cubugu gostergesi icin main'e bildir (0..0.99 aktif, <0 temizle)
    let v = -1;
    if (active) v = Math.min(width / 100, 0.99);
    try { ipcRenderer.send('astra:bar-progress', v); } catch (e) { /* ignore */ }
  }

  function setWidth(p, animate) {
    width = p;
    ensureBar();
    if (inner) {
      inner.style.transition = animate ? 'width .25s ease-out' : 'none';
      inner.style.width = p + '%';
    }
    report();
  }

  function start() {
    if (active) return;
    active = true;
    ensureBar();
    setWidth(8, true);
    setTimeout(() => { if (active && width < 16) setWidth(16, true); }, 180);
    if (trickle) clearInterval(trickle);
    trickle = setInterval(() => {
      if (!active) return;
      const step = Math.max(0.25, (90 - width) * 0.06);
      setWidth(Math.min(90, width + step), true);
    }, 300);
  }

  function finish() {
    if (trickle) { clearInterval(trickle); trickle = null; }
    if (!active) { report(); return; }
    active = false;
    setWidth(100, true);
    const w = wrap;
    wrap = null;
    inner = null;
    setTimeout(() => {
      if (w) w.style.opacity = '0';
      setTimeout(() => { if (w && w.parentNode) w.parentNode.removeChild(w); }, 350);
    }, 220);
  }

  ipcRenderer.on('astra:bar', (e, action) => {
    if (action === 'start') start();
    else if (action === 'done') finish();
  });

  // Yeni dokuman basinda goster (main 'start' gonderemese bile)
  start();
  document.addEventListener('DOMContentLoaded', start);
  window.addEventListener('load', finish);
  setTimeout(finish, 20000);
})();

// Quantcast CMP (cerez izni) popup'ini otomatik kabul et.
// (.qc-cmp2-summary-buttons icindeki birincil/"Consent" butonuna tiklar)
// ONEMLI: her gorunuste kabul eder (tek seferle sinirli DEGIL).
(function () {
  function acceptQuantcast() {
    try {
      const buttons = document.querySelectorAll('.qc-cmp2-summary-buttons button');
      if (!buttons || !buttons.length) return false;
      let target = null;
      for (let i = 0; i < buttons.length; i++) {
        const mode = (buttons[i].getAttribute('mode') || '').toLowerCase();
        if (mode === 'primary') { target = buttons[i]; break; }
      }
      if (!target) target = buttons[buttons.length - 1]; // son buton genelde "Consent"
      if (target) { target.click(); return true; }
    } catch (e) { /* ignore */ }
    return false;
  }

  const MAX_ACCEPTS = 2;
  let accepts = 0;
  let lastClick = 0;
  let timer = null;
  function stop() { if (timer) { clearInterval(timer); timer = null; } }
  function tick() {
    if (accepts >= MAX_ACCEPTS) { stop(); return; }
    if (Date.now() - lastClick < 1500) return; // spam engelle
    if (acceptQuantcast()) {
      lastClick = Date.now();
      accepts++;
      if (accepts >= MAX_ACCEPTS) stop();
    }
  }

  // En fazla 2 kez kabul et, sonra dur.
  tick();
  document.addEventListener('DOMContentLoaded', tick);
  timer = setInterval(tick, 1000);
})();

