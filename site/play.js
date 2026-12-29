// /play/<code>: a friend's invite into Hound Legends (0524). With the game
// installed, the phone opens the game instead of this page (the game's
// entry in /.well-known/apple-app-site-association); this page is for
// everyone else: who invited you (hg_invite_who, signed out: just the name
// Hound shows on its boards), the App Store, and Open the game
// (houndgame://play/<code>), which the game turns into a friend request.
// No Google Play button until the game is approved there.
(function () {
  'use strict';

  var IOS = 'https://apps.apple.com/app/id6852155783';

  var ua = navigator.userAgent || '';
  var isAndroid = /Android/i.test(ua);

  var parts = window.location.pathname.split('/').filter(Boolean);
  var code = (parts[0] === 'play' ? parts[1] || '' : '').toLowerCase().replace(/[^a-z0-9]/g, '');
  var valid = /^[a-z2-9]{10}$/.test(code);

  var ios = document.getElementById('ios');
  var open = document.getElementById('open');
  if (isAndroid) {
    ios.remove();
  } else {
    ios.href = IOS;
    document.getElementById('soon-line').remove();
  }
  if (valid) open.href = 'houndgame://play/' + code;
  else open.remove();

  var cfg = window.HOUND_CONFIG || {};
  var ok = valid && window.supabase && cfg.supabaseUrl && cfg.supabasePublishableKey &&
    cfg.supabaseUrl.indexOf('YOUR_') !== 0;
  if (ok) {
    window.supabase.createClient(cfg.supabaseUrl, cfg.supabasePublishableKey)
      .rpc('hg_invite_who', { p_code: code })
      .then(function (res) {
        var name = res && !res.error && res.data && res.data.name;
        if (!name) return;
        document.getElementById('who').textContent = name + ' is waiting for you';
        document.querySelector('h1').textContent = 'Come and play with ' + name;
        document.title = name + ' invited you to Hound Legends';
      });
  }

  var film = document.querySelector('video');
  if (film && matchMedia('(prefers-reduced-motion: reduce)').matches) {
    film.removeAttribute('autoplay');
    film.pause();
  }
})();
