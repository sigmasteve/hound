// /play/<code>: a friend's link into Hound Legends. With the game
// installed, the phone opens the game instead of this page (the game's
// entry in /.well-known/apple-app-site-association); this page is for
// everyone else. It never looks the code up, so it says nothing about
// whose link it is.
(function () {
  // The game's store links. Fill these in once Hound Legends is on the
  // App Store and Google Play; until then the page points to /legends.
  var STORES = { ios: '', android: '' };

  var ua = navigator.userAgent || '';
  var isAndroid = /Android/i.test(ua);
  var isIos = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);

  var ios = document.getElementById('ios');
  var android = document.getElementById('android');
  var any = false;
  if (STORES.ios && !isAndroid) { ios.href = STORES.ios; any = true; } else ios.remove();
  if (STORES.android && !isIos) { android.href = STORES.android; any = true; } else android.remove();
  if (any) {
    document.getElementById('stores').hidden = false;
    document.getElementById('soon').querySelector('.btn').classList.add('ghost');
    document.getElementById('soon-line').remove();
    document.getElementById('stores').appendChild(document.getElementById('soon').firstElementChild);
    document.getElementById('soon').remove();
  }

  var film = document.querySelector('video');
  if (film && matchMedia('(prefers-reduced-motion: reduce)').matches) {
    film.removeAttribute('autoplay');
    film.pause();
  }
})();
