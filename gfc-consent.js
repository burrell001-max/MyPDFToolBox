/* HTTPS enforcement, Google-certified consent message (Funding Choices /
   Privacy & messaging), Google Consent Mode v2 defaults for the EEA, the UK
   and Switzerland, and a local fallback banner when that message cannot load. */
(function () {
  'use strict';

  /* Send every visitor to HTTPS. GitHub Pages also has an "Enforce HTTPS"
     setting; this redirect covers a visitor who types the http:// address. */
  if (location.protocol === 'http:' && /(^|\.)mypdftoolbox\.xyz$/i.test(location.hostname)) {
    location.replace('https://' + location.host + location.pathname + location.search + location.hash);
    return;
  }

  window.dataLayer = window.dataLayer || [];
  function gtag() { window.dataLayer.push(arguments); }
  if (!window.gtag) window.gtag = gtag;

  var EEA_UK_CH = ['AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'IS', 'LI', 'NO', 'GB', 'CH'];

  window.googlefc = window.googlefc || {};
  window.googlefc.callbackQueue = window.googlefc.callbackQueue || [];

  /* In the EEA, the UK and Switzerland, advertising and analytics storage
     stay denied until the Google consent message records a choice. */
  gtag('consent', 'default', {
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
    analytics_storage: 'denied',
    region: EEA_UK_CH,
    wait_for_update: 500
  });
  /* Elsewhere, grant by default. */
  gtag('consent', 'default', {
    ad_storage: 'granted',
    ad_user_data: 'granted',
    ad_personalization: 'granted',
    analytics_storage: 'granted'
  });
  gtag('set', 'ads_data_redaction', true);
  gtag('set', 'url_passthrough', true);

  function isEeaOrUk() {
    try {
      var zone = (Intl.DateTimeFormat().resolvedOptions().timeZone || '');
      if (/^Europe\//.test(zone) || zone === 'Atlantic/Canary' || zone === 'Atlantic/Madeira' || zone === 'Atlantic/Rejkjavik') {
        return true;
      }
      var lang = (navigator.language || '').toLowerCase();
      return /-(?:gb|ie|fr|de|es|it|pt|nl|be|at|dk|fi|se|no|pl|cz|sk|si|hr|ro|bg|gr|hu|ee|lv|lt|lu|mt|cy|is|li|ch)$/.test(lang);
    } catch (error) {
      return false;
    }
  }

  var TEXT = {
    en: ['We use cookies for ads and analytics. Your files are never uploaded. You can accept or reject non-essential cookies.', 'Accept', 'Essential only'],
    es: ['Usamos cookies para anuncios y analítica. Tus archivos nunca se suben. Puedes aceptar o rechazar las cookies no esenciales.', 'Aceptar', 'Solo esenciales'],
    fr: ['Nous utilisons des cookies pour les annonces et les statistiques. Vos fichiers ne sont jamais envoyés. Vous pouvez accepter ou refuser les cookies non essentiels.', 'Accepter', 'Essentiels seulement'],
    de: ['Wir verwenden Cookies für Anzeigen und Statistik. Ihre Dateien werden nie hochgeladen. Sie können nicht notwendige Cookies annehmen oder ablehnen.', 'Annehmen', 'Nur notwendige'],
    pt: ['Usamos cookies para anúncios e análise. Os seus ficheiros nunca são enviados. Pode aceitar ou recusar os cookies não essenciais.', 'Aceitar', 'Só essenciais'],
    it: ['Usiamo cookie per annunci e statistiche. I tuoi file non vengono mai caricati. Puoi accettare o rifiutare i cookie non essenziali.', 'Accetta', 'Solo essenziali']
  };

  function applyConsent(value) {
    var granted = value === 'granted' ? 'granted' : 'denied';
    try {
      localStorage.setItem('mypdftoolbox-consent', granted);
    } catch (error) {}
    gtag('consent', 'update', {
      ad_storage: granted,
      ad_user_data: granted,
      ad_personalization: granted,
      analytics_storage: granted
    });
  }

  function hideBanner() {
    var node = document.getElementById('cookie-consent');
    if (node && node.parentNode) node.parentNode.removeChild(node);
  }

  function showBanner() {
    if (document.getElementById('cookie-consent') || !document.body) return;
    var lang = (document.documentElement.lang || 'en').slice(0, 2);
    var words = TEXT[lang] || TEXT.en;
    var base = document.documentElement.getAttribute('data-lang-base') || '';
    var style = document.createElement('style');
    style.textContent =
      '#cookie-consent{position:fixed;left:16px;right:16px;bottom:16px;z-index:9999;max-width:720px;margin:0 auto;' +
      'padding:16px 18px;border:1px solid var(--border-strong,#d5d6e6);border-radius:16px;background:var(--surface,#fff);' +
      'color:var(--ink,#2b2d3a);box-shadow:0 22px 40px -20px rgba(43,45,58,.4);font:15px/1.55 Inter,system-ui,sans-serif}' +
      '#cookie-consent p{margin:0 0 12px}' +
      '#cookie-consent a{color:var(--accent-text,#4f46e5)}' +
      '#cookie-consent .cc-actions{display:flex;flex-wrap:wrap;gap:8px}' +
      '#cookie-consent button{cursor:pointer;border-radius:10px;padding:8px 14px;font:inherit;font-weight:600;border:1px solid var(--border-strong,#d5d6e6);background:var(--surface,#fff);color:var(--ink,#2b2d3a)}' +
      '#cookie-consent button.cc-accept{background:var(--accent,#4f46e5);border-color:var(--accent,#4f46e5);color:#fff}';
    document.head.appendChild(style);

    var box = document.createElement('div');
    box.id = 'cookie-consent';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'Cookie consent');
    var text = document.createElement('p');
    text.textContent = words[0] + ' ';
    var link = document.createElement('a');
    link.href = base + 'privacy.html';
    link.textContent = 'Privacy policy';
    text.appendChild(link);
    var actions = document.createElement('div');
    actions.className = 'cc-actions';
    var accept = document.createElement('button');
    accept.type = 'button';
    accept.className = 'cc-accept';
    accept.textContent = words[1];
    accept.addEventListener('click', function () { applyConsent('granted'); hideBanner(); });
    var reject = document.createElement('button');
    reject.type = 'button';
    reject.textContent = words[2];
    reject.addEventListener('click', function () { applyConsent('denied'); hideBanner(); });
    actions.appendChild(accept);
    actions.appendChild(reject);
    box.appendChild(text);
    box.appendChild(actions);
    document.body.appendChild(box);
  }

  /* A stored choice from the fallback banner stays in force on the next page. */
  var stored = null;
  try {
    stored = localStorage.getItem('mypdftoolbox-consent');
  } catch (error) {}
  if (stored === 'granted' || stored === 'denied') {
    gtag('consent', 'update', {
      ad_storage: stored,
      ad_user_data: stored,
      ad_personalization: stored,
      analytics_storage: stored
    });
  }

  /* Load the Google Funding Choices consent message for this publisher. */
  var fcLoaded = false;
  var s = document.createElement('script');
  s.async = true;
  s.src = 'https://fundingchoicesmessages.google.com/i/pub-5783852883880667?ers=1';
  s.onload = function () {
    fcLoaded = true;
    hideBanner();
  };
  s.onerror = function () {
    if (isEeaOrUk() && !stored) showBanner();
  };
  (document.head || document.documentElement).appendChild(s);

  /* If the Google message script is blocked or has not answered shortly,
     EEA and UK visitors still get a banner with a real accept / reject choice. */
  if (isEeaOrUk() && !stored) {
    setTimeout(function () {
      if (!fcLoaded) showBanner();
    }, 2500);
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', function () {
        if (!fcLoaded && !stored) setTimeout(function () { if (!fcLoaded) showBanner(); }, 2500);
      });
    }
  }

  function signalGooglefcPresent() {
    if (window.frames['googlefcPresent']) return;
    if (document.body) {
      var iframe = document.createElement('iframe');
      iframe.style = 'width:0;height:0;border:none;z-index:-1000;left:-1000px;top:-1000px;';
      iframe.style.display = 'none';
      iframe.name = 'googlefcPresent';
      document.body.appendChild(iframe);
    } else {
      setTimeout(signalGooglefcPresent, 0);
    }
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', signalGooglefcPresent);
  } else {
    signalGooglefcPresent();
  }

  /* Links marked data-gfc-revoke reopen the Google consent message. */
  document.addEventListener('click', function (e) {
    var t = e.target && e.target.closest ? e.target.closest('[data-gfc-revoke]') : null;
    if (!t) return;
    e.preventDefault();
    if (window.googlefc && typeof window.googlefc.showRevocationMessage === 'function') {
      window.googlefc.callbackQueue.push(window.googlefc.showRevocationMessage);
    }
  });
})();
