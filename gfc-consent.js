/* Google-certified consent message (Funding Choices / Privacy & Messaging)
   and Google Consent Mode v2 defaults for the EEA, the UK and Switzerland. */
(function () {
  'use strict';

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

  /* Load the Google Funding Choices consent message for this publisher. */
  var s = document.createElement('script');
  s.async = true;
  s.src = 'https://fundingchoicesmessages.google.com/i/pub-5783852883880667?ers=1';
  (document.head || document.documentElement).appendChild(s);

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
