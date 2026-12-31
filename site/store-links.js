// Campaign links for the App Store and Google Play (Steve, Dec 2026: "set
// that up for the website"). Every store button and link on the site is
// tagged with a campaign, so App Store Connect (Analytics → Acquisition →
// Campaigns) and Play Console (Acquisition reports, by UTM campaign) show
// how many installs came from the website, and from which page.
//
//   the campaign   the page's own (site-home, site-get, site-whats-new,
//                  site-guide, site-invite, site-challenge), unless the
//                  visit came with one: houndchallenge.net/get?c=ig-bio (or
//                  ?utm_campaign=ig-bio) makes every store link on the visit
//                  say ig-bio, so one website link per channel is enough to
//                  track both phones. Kept for the visit (sessionStorage).
//   App Store      apps.apple.com/app/apple-store/id…?pt=PROVIDER&ct=NAME&mt=8
//                  (needs Apple's provider token, APPLE_PT below: the pt= in
//                  any link App Store Connect generates; without it the
//                  links stay plain).
//   Google Play    …details?id=app.hound.mobile&referrer=utm_source=website
//                  &utm_medium=…&utm_campaign=NAME (URL-encoded)
//
// Links written later by a page's own script (the invite card) are tagged
// when they're clicked.
(function () {
  'use strict';

  // The pt= value from an App Store Connect campaign link (not secret: it's
  // in every public campaign link). Empty: App Store links stay as they are.
  var APPLE_PT = '15499';
  var APPLE_ID = '6816764199';
  var PLAY_ID = 'app.hound.mobile';

  var PAGE = {
    '/': 'site-home',
    '/index.html': 'site-home',
    '/get': 'site-get',
    '/download.html': 'site-get',
    '/whats-new': 'site-whats-new',
    '/whats-new.html': 'site-whats-new',
    '/guide': 'site-guide',
    '/guide.html': 'site-guide',
    '/new': 'site-new',
    '/new.html': 'site-new',
  };

  function clean(s) {
    return String(s || '')
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 30);
  }

  function pageCampaign() {
    var p = location.pathname.replace(/\/+$/, '') || '/';
    if (PAGE[p]) return PAGE[p];
    if (/^\/f\//.test(p) || p === '/f.html') return 'site-invite';
    if (/^\/c\//.test(p) || p === '/c.html') return 'site-challenge';
    if (/^\/g\//.test(p) || p === '/g.html') return 'site-global';
    if (/^\/[jr]\//.test(p) || p === '/j.html') return 'site-rivalry';
    return 'site-other';
  }

  // A campaign the visit came with wins over the page's, for the whole visit.
  var campaign = pageCampaign();
  var medium = 'website';
  try {
    var q = new URLSearchParams(location.search);
    var given = clean(q.get('c') || q.get('utm_campaign'));
    if (given) {
      sessionStorage.setItem('hound.campaign', given);
      if (q.get('utm_source')) sessionStorage.setItem('hound.campaign.src', clean(q.get('utm_source')));
    }
    var kept = sessionStorage.getItem('hound.campaign');
    if (kept) {
      campaign = kept;
      medium = sessionStorage.getItem('hound.campaign.src') || 'link';
    }
  } catch (e) {
    // No storage (a private window): the page's own campaign.
  }

  function tag(href) {
    var u;
    try {
      u = new URL(href, location.href);
    } catch (e) {
      return href;
    }
    if (u.hostname === 'apps.apple.com' && u.pathname.indexOf('id' + APPLE_ID) !== -1) {
      if (!APPLE_PT) return href;
      return 'https://apps.apple.com/app/apple-store/id' + APPLE_ID + '?pt=' + encodeURIComponent(APPLE_PT) + '&ct=' + encodeURIComponent(campaign) + '&mt=8';
    }
    if (u.hostname === 'play.google.com' && u.searchParams.get('id') === PLAY_ID) {
      var ref = 'utm_source=houndchallenge.net&utm_medium=' + medium + '&utm_campaign=' + campaign;
      return 'https://play.google.com/store/apps/details?id=' + PLAY_ID + '&referrer=' + encodeURIComponent(ref);
    }
    return href;
  }

  function tagAll() {
    var links = document.querySelectorAll('a[href*="apps.apple.com"], a[href*="play.google.com"]');
    for (var i = 0; i < links.length; i++) {
      var next = tag(links[i].getAttribute('href'));
      if (next !== links[i].getAttribute('href')) links[i].setAttribute('href', next);
    }
  }

  // Links a page's script adds later (the invite card) are tagged as they're tapped.
  document.addEventListener(
    'click',
    function (e) {
      var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
      if (!a) return;
      var next = tag(a.getAttribute('href'));
      if (next !== a.getAttribute('href')) a.setAttribute('href', next);
    },
    true,
  );

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', tagAll);
  else tagAll();

  window.HoundStoreLinks = { campaign: campaign, tag: tag };
})();
