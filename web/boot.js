(function () {
  var d = document.documentElement, th = null, lg = null;
  try { th = localStorage.getItem('sliceup.theme'); lg = localStorage.getItem('sliceup.lang'); } catch (e) { }
  if (th === 'dark' || th === 'light') d.setAttribute('data-theme', th);
  if (lg !== 'de' && lg !== 'en') lg = /^de/i.test(navigator.language || '') ? 'de' : 'en';
  d.lang = lg;
  var dark = th ? th === 'dark' : !!(window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
  var m = document.querySelector('meta[name="theme-color"]');
  if (m) m.setAttribute('content', dark ? '#070a12' : '#f2f5fa');
})();
