// Light motion only: lines rise as they come into view, Moss's round is drawn, loops play only on screen.
(function () {
  var still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var films = document.querySelectorAll('video');
  if (still || !('IntersectionObserver' in window)) {
    films.forEach(function (v) { v.removeAttribute('autoplay'); v.pause(); });
    return;
  }
  document.documentElement.classList.add('motion');
  var seen = new IntersectionObserver(function (list) {
    list.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); seen.unobserve(e.target); } });
  }, { threshold: 0.2 });
  document.querySelectorAll('.rise, .map').forEach(function (n) { seen.observe(n); });
  var playing = new IntersectionObserver(function (list) {
    list.forEach(function (e) { if (e.isIntersecting) { var p = e.target.play(); if (p) p.catch(function () {}); } else e.target.pause(); });
  });
  films.forEach(function (v) { playing.observe(v); });
})();
