// Runs before first paint so the saved light/dark theme applies without a flash.
// Kept as a file (not inline) because the CSP in public/_headers blocks inline scripts.
(function(){
  var choice='system';
  try { var saved=localStorage.getItem('kzm_theme');if(['light','dark','system'].includes(saved))choice=saved; }catch(e){}
  var dark=choice==='dark'||(choice==='system'&&window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme=dark?'dark':'light';
  document.documentElement.style.colorScheme=dark?'dark':'light';
})();
