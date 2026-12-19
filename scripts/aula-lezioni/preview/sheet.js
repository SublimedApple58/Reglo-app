// Segnali toccabili: foglio dal basso (telefono) o finestra al centro (computer), solo transform e opacità.
(function(){
  const root=document.createElement('div');
  root.className='sheetRoot';
  root.innerHTML='<div class="scrim"></div><div class="sheet" role="dialog" aria-modal="true"><button class="iconBtn sheetX" aria-label="Chiudi"><svg width="16" height="16" viewBox="0 0 16 16"><path d="M3 3l10 10M13 3L3 13" stroke="#222" stroke-width="2" stroke-linecap="round"/></svg></button><div class="sheetTile"><img alt=""></div><h3 class="sheetName"></h3><p class="sheetText"></p></div>';
  document.body.appendChild(root);
  const img=root.querySelector('img'),nm=root.querySelector('.sheetName'),tx=root.querySelector('.sheetText');
  const close=()=>root.classList.remove('open');
  root.querySelector('.scrim').onclick=close;root.querySelector('.sheetX').onclick=close;
  document.addEventListener('keydown',e=>{if(e.key==='Escape')close();});
  document.querySelectorAll('[data-img]').forEach(b=>b.addEventListener('click',()=>{img.src=b.dataset.img;nm.textContent=b.dataset.name;tx.textContent=b.dataset.text||'';tx.hidden=!b.dataset.text;root.classList.add('open');}));
})();
