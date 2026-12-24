document.documentElement.classList.add('neo-js');
window.setTimeout(function () {
  if (document.querySelector('.neo-ssr-fallback')) {
    document.documentElement.classList.remove('neo-js');
  }
}, 4000);
