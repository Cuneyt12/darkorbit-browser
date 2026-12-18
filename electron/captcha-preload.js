// Captcha penceresinde cerez izni (CMP) katmanlarini otomatik kabul eder.
// Bu preload, nodeIntegrationInSubFrames ile HER karede (ana sayfa + iframe'ler)
// calisir; boylece gec yuklenen, shadow DOM veya iframe icindeki onay butonlari
// da bulunup tiklanir. hCaptcha iframe'lerine dokunmaz.
(function () {
  var ipc = null;
  try { ipc = require('electron').ipcRenderer; } catch (e) { ipc = null; }

  function frameHost() {
    try { return String(location.hostname || '').toLowerCase(); } catch (e) { return ''; }
  }
  function frameUrl() {
    try { return String(location.href || ''); } catch (e) { return ''; }
  }
  function isCaptchaFrame() {
    var h = frameHost();
    var p = '';
    try { p = String(location.pathname || '').toLowerCase(); } catch (e) {}
    if (/hcaptcha\.com|recaptcha|google\.com\/recaptcha/.test(h)) return true;
    if (/hcaptcha|recaptcha/.test(p)) return true;
    return false;
  }
  function isCmpFrame() {
    var h = frameHost();
    var p = '';
    try { p = String(location.pathname || '').toLowerCase(); } catch (e) {}
    return /consent|privacy|cmp|cookie|onetrust|didomi|quantcast|usercentrics|sourcepoint|trustarc|truste|cookiebot|fundingchoices|sp-message|sp_message/.test(h + p);
  }

  var KNOWN_SELECTORS = [
    '.qc-cmp2-summary-buttons button[mode="primary"]',
    'button.qc-cmp2-button[mode="primary"]',
    '.qc-cmp2-summary-buttons button:last-child',
    '#onetrust-accept-btn-handler',
    '.onetrust-accept-btn-handler',
    '#accept-recommended-btn-handler',
    '#truste-consent-button',
    '.truste-consent-button',
    '#didomi-notice-agree-button',
    '.didomi-components-button--positive',
    '#accept-btn',
    '#cmpbntyestxt',
    '#CybotCookiebotDialogBodyLevelButtonLevelOptinAllowAll',
    '#CybotCookiebotDialogBodyButtonAccept',
    '.cky-btn-accept',
    '.cmplz-btn.cmplz-accept',
    '.fc-button.fc-cta-consent',
    '.fc-primary-button',
    'button[data-testid="uc-accept-all-button"]',
    '[data-testid="uc-accept-all-button"]',
    'button[title="Accept All"]',
    'button[title="Accept all"]',
    'button[aria-label="Accept All"]',
    'button[aria-label="Accept all"]',
    '.sp_choice_type_11',
    '#sp_message_iframe_ button[title*="Accept"]'
  ];

  var ACCEPT_RE = /(accept|agree|allow|consent|kabul|onay|zustimm|akzeptier|einverstanden|erlaub|aceptar|acepto|accepter|accetta|accetto|akceptuj|zgadzam|priimti|sutinku|aceitar|concordo|acord|toestaan|akkoord|begrepen|acceptera|godkänn|tillåt|hyväksy|salli|принять|соглас|прийняти|погодж|允许|同意|接受|同意する|동의|허용|قبول|موافق)/i;
  var NEGATIVE_RE = /(manage|settings|preferences|customi[sz]e|options|details|reject|decline|refuse|dismiss|learn more|more info|necessary only|essential only|only necessary|only essential|ayarlar|tercihler|reddet|sadece gerekli|ablehnen|nur notwendige|rechazar|solo necesarias|refuser|rifiuta|odrzuć|tylko niezbędne|apenas necessários)/i;
  var ALL_RE = /(all|tum|tüm|alle|tout|todos|tudo|wszystko|viss|全部|すべて|전체|hepsi)/i;
  var COOKIE_CONTEXT_RE = /(cookie|consent|privacy|gdpr|cmp|çerez|cerez|gizlilik|datenschutz|privacidad|confidentialité|privacidade|riservatezza|cookiebot|onetrust|quantcast|didomi|usercentrics|sourcepoint|trustarc|truste)/i;

  function parentAcrossShadow(n) {
    if (!n) return null;
    if (n.parentElement) return n.parentElement;
    try {
      var r = n.getRootNode && n.getRootNode();
      if (r && r.host) return r.host;
    } catch (e) {}
    return null;
  }

  function idClass(n) {
    var s = '';
    try {
      s = String(n.id || '') + ' ';
      if (typeof n.className === 'string') s += n.className;
      else if (n.getAttribute) s += String(n.getAttribute('class') || '');
    } catch (e) {}
    return s.toLowerCase();
  }

  function isVisible(el) {
    try {
      if (!el || !el.getBoundingClientRect) return false;
      var r = el.getBoundingClientRect();
      if (!(r.width > 2 && r.height > 2)) return false;
      var vw = window.innerWidth || 10000, vh = window.innerHeight || 10000;
      if (r.bottom <= 0 || r.right <= 0 || r.top >= vh || r.left >= vw) return false;
      var n = el;
      for (var i = 0; n && n.nodeType === 1 && i < 40; i++, n = parentAcrossShadow(n)) {
        var s;
        try { s = getComputedStyle(n); } catch (e) { break; }
        if (s.display === 'none' || s.visibility === 'hidden' || s.visibility === 'collapse') return false;
        if (parseFloat(s.opacity || '1') === 0) return false;
      }
      return true;
    } catch (e) { return false; }
  }

  function inCaptcha(el) {
    var n = el;
    for (var i = 0; n && n.nodeType === 1 && i < 20; i++, n = parentAcrossShadow(n)) {
      var ic = idClass(n);
      if (ic.indexOf('hcaptcha') >= 0 || ic.indexOf('h-captcha') >= 0 ||
          ic.indexOf('bgcdw_captcha') >= 0 || ic.indexOf('recaptcha') >= 0) return true;
    }
    return false;
  }

  function inOverlayContext(el) {
    var n = el;
    for (var i = 0; n && n.nodeType === 1 && i < 15; i++, n = parentAcrossShadow(n)) {
      var ic = idClass(n);
      if (COOKIE_CONTEXT_RE.test(ic)) return true;
      var s;
      try { s = getComputedStyle(n); } catch (e) { continue; }
      if ((s.position === 'fixed' || s.position === 'sticky') && (parseInt(s.zIndex || '0', 10) || 0) >= 10) return true;
      if (n.getAttribute && (n.getAttribute('role') === 'dialog' || n.getAttribute('aria-modal') === 'true')) return true;
    }
    var p = el;
    for (var j = 0; p && p.nodeType === 1 && j < 8; j++, p = parentAcrossShadow(p)) {
      var txt = '';
      try { txt = String(p.innerText || '').slice(0, 800); } catch (e) {}
      if (COOKIE_CONTEXT_RE.test(txt)) return true;
    }
    return false;
  }

  function elementText(el) {
    try {
      var t = String(el.innerText || el.value || el.getAttribute('aria-label') || el.getAttribute('title') || '');
      return t.replace(/\s+/g, ' ').trim();
    } catch (e) { return ''; }
  }

  function collectRoots() {
    var roots = [];
    function walk(root, depth) {
      if (!root || depth > 8) return;
      roots.push(root);
      var all;
      try { all = root.querySelectorAll('*'); } catch (e) { return; }
      for (var i = 0; i < all.length; i++) {
        var el = all[i];
        try { if (el.shadowRoot) walk(el.shadowRoot, depth + 1); } catch (e) {}
      }
    }
    try { walk(document, 0); } catch (e) {}
    return roots;
  }

  function findConsentButton() {
    var roots = collectRoots();
    var best = null, bestScore = -1, bestText = '', bestSel = '';
    var seen = [];
    var frameCmp = isCmpFrame();

    function consider(el, bonus, sel) {
      if (!el || inCaptcha(el)) return;
      if (seen.indexOf(el) >= 0) return;
      seen.push(el);
      if (!isVisible(el)) return;
      var t = elementText(el);
      if (t.length > 90) return;
      if (NEGATIVE_RE.test(t)) return;
      var overlay = inOverlayContext(el);
      var strong = ACCEPT_RE.test(t);
      if (!strong && bonus < 5) return;
      if (!overlay && !frameCmp && bonus < 5) return;
      var sc = bonus;
      if (strong) sc += 3;
      if (ACCEPT_RE.test(t) && /(accept|kabul|agree|allow|consent|zustimm|akzeptier|aceptar|accepter|accetta|akceptuj|aceitar|toestaan|akkoord)/i.test(t)) sc += 2;
      if (ALL_RE.test(t)) sc += 1;
      try {
        if (el.tagName === 'BUTTON' || el.getAttribute('role') === 'button' || el.type === 'submit') sc += 1;
      } catch (e) {}
      if (overlay) sc += 2;
      if (sc > bestScore) { bestScore = sc; best = el; bestText = t; bestSel = sel || ''; }
    }

    for (var r = 0; r < roots.length; r++) {
      var root = roots[r];
      for (var k = 0; k < KNOWN_SELECTORS.length; k++) {
        var sel = KNOWN_SELECTORS[k];
        var nodes;
        try { nodes = root.querySelectorAll(sel); } catch (e) { continue; }
        for (var i = 0; i < nodes.length; i++) consider(nodes[i], 5, sel);
      }
      var cands;
      try {
        cands = root.querySelectorAll('button,[role="button"],input[type="button"],input[type="submit"],a');
      } catch (e) { continue; }
      for (var j = 0; j < cands.length; j++) consider(cands[j], 0, '');
    }
    if (!best || bestScore < 3) return null;
    return { el: best, text: bestText, sel: bestSel };
  }

  function clickElement(el) {
    try { el.scrollIntoView && el.scrollIntoView({ block: 'center', inline: 'center' }); } catch (e) {}
    try { el.focus && el.focus(); } catch (e) {}
    var r = null;
    try { r = el.getBoundingClientRect(); } catch (e) {}
    var opts = {
      bubbles: true, cancelable: true, view: window, button: 0,
      clientX: r ? Math.round(r.left + r.width / 2) : 0,
      clientY: r ? Math.round(r.top + r.height / 2) : 0
    };
    function fireMouse(type, buttons) {
      try {
        var ev = new MouseEvent(type, Object.assign({}, opts, { buttons: buttons }));
        el.dispatchEvent(ev);
      } catch (e) {}
    }
    function firePointer(type, buttons) {
      try {
        if (!window.PointerEvent) return;
        var ev = new PointerEvent(type, Object.assign({}, opts, { buttons: buttons, pointerId: 1, pointerType: 'mouse', isPrimary: true }));
        el.dispatchEvent(ev);
      } catch (e) {}
    }
    firePointer('pointerdown', 1);
    fireMouse('mousedown', 1);
    firePointer('pointerup', 0);
    fireMouse('mouseup', 0);
    try { el.click(); } catch (e) {}
  }

  function hideConsent(el) {
    var n = el;
    var target = null;
    for (var i = 0; n && n.nodeType === 1 && i < 20; i++, n = parentAcrossShadow(n)) {
      if (n === document.body || n === document.documentElement) break;
      var ic = idClass(n);
      var isCmp = COOKIE_CONTEXT_RE.test(ic);
      if (!isCmp) {
        try {
          if (n.getAttribute && (n.getAttribute('role') === 'dialog' || n.getAttribute('aria-modal') === 'true')) isCmp = true;
        } catch (e) {}
      }
      if (!isCmp) continue;
      var s;
      try { s = getComputedStyle(n); } catch (e) { continue; }
      if (s.position === 'fixed' || s.position === 'absolute' || s.position === 'sticky') { target = n; break; }
      if (!target) target = n;
    }
    if (target && target !== document.body && target !== document.documentElement) {
      try {
        if (target.querySelector && target.querySelector('iframe[src*="hcaptcha"], .h-captcha, iframe[title*="hCaptcha"]')) return;
        target.style.setProperty('display', 'none', 'important');
        target.style.setProperty('pointer-events', 'none', 'important');
      } catch (e) {}
    }
    try {
      if (document.documentElement) document.documentElement.style.setProperty('overflow', 'auto', 'important');
      if (document.body) document.body.style.setProperty('overflow', 'auto', 'important');
    } catch (e) {}
  }

  var lastClickAt = 0;
  var lastEl = null;
  var lastText = '';
  var clickCount = 0;

  function tick() {
    try {
      if (isCaptchaFrame()) return;
      if (!document || !document.documentElement) return;
      if (document.readyState === 'loading' && !document.body) return;
      var now = Date.now();
      if (now - lastClickAt < 900) return;
      var found = findConsentButton();
      if (!found) return;
      if (found.el === lastEl && found.text === lastText && now - lastClickAt < 1800) return;
      lastClickAt = now;
      lastEl = found.el;
      lastText = found.text;
      clickCount++;
      clickElement(found.el);
      hideConsent(found.el);
      var info = { text: found.text, sel: found.sel, url: frameUrl(), count: clickCount };
      try { console.log('Captcha consent clicked: ' + found.text + ' (' + found.sel + ') @ ' + frameUrl()); } catch (e) {}
      try { if (ipc) ipc.send('captcha-consent-clicked', info); } catch (e) {}
    } catch (e) { /* ignore */ }
  }

  try { tick(); } catch (e) {}
  try { document.addEventListener('DOMContentLoaded', tick); } catch (e) {}
  try { window.addEventListener('load', tick); } catch (e) {}
  setInterval(tick, 700);
})();
