(function () {
  var sp = document.getElementById('splash'); if (!sp) return;
  document.documentElement.classList.add('splashing');
  var t0 = Date.now(), done = false, ready = false;
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function finish() {
    if (done) return; done = true;
    var logo = sp.querySelector('.logo3'), brand = document.querySelector('header .brand');
    var end = function () { document.documentElement.classList.remove('splashing'); if (sp.parentNode) sp.parentNode.removeChild(sp); };
    var b = brand && brand.getBoundingClientRect(), a = logo.getBoundingClientRect();
    if (reduce || !b || b.width < 4 || !logo.animate) { sp.classList.add('fade'); setTimeout(end, 320); return; }
    var k = b.height / a.height;
    var dx = b.left - a.left, dy = b.top + (b.height - a.height * k) / 2 - a.top;
    sp.classList.add('out');
    var an = logo.animate([{ transform: 'none' }, { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + k + ')' }], { duration: 700, easing: 'cubic-bezier(.65,0,.25,1)', fill: 'forwards' });
    an.onfinish = end;
    setTimeout(end, 1200);
  }
  function go() { var wait = Math.max(0, 600 - (Date.now() - t0)); setTimeout(finish, wait); }
  window.addEventListener('sliceup-ready', function () { if (!ready) { ready = true; go(); } });
  setTimeout(finish, 6000);
  setTimeout(function () {
    if (ready) return;
    var de = /^de/i.test(document.documentElement.lang || '');
    var box = document.createElement('p');
    box.className = 'bootfail glass';
    box.setAttribute('role', 'alert');
    box.textContent = de ? 'sliceup konnte nicht starten. Bitte die Seite neu laden oder einen aktuellen Browser verwenden.' : 'sliceup could not start. Please reload the page or use a current browser.';
    document.body.appendChild(box);
  }, 9000);
})();
