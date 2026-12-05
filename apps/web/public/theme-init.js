// Aplica o tema antes da pintura para evitar flash (preferência salva > sistema).
(function () {
  var pref = 'system';
  try {
    pref = localStorage.getItem('elb.theme') || 'system';
  } catch (e) {}
  var dark =
    pref === 'dark' ||
    (pref === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
})();
