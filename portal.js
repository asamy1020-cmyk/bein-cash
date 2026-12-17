(function(){
  const offers=[
    ['Mini Games - iOS - US - LV15','AdsWedMedia','15 completions','1.4k pts'],['Pogo - iOS, US, CPE','AdsWedMedia','9 completions','1.9k pts'],['Magic Tiles 3','Upwall','8 completions','1k pts'],['Cash Advance & Credit - US','AdsWedMedia','6 completions','875 pts'],['Pampers Registration','Gemiad','6 completions','216 pts'],['My Lines Calendar','Gemiad','5 completions','252 pts'],['Emily: AI Girlfriend Chat','Gemiad','5 completions','360 pts'],['Tiles Hop - iOS - US','AdsWedMedia','5 completions','495 pts'],['US Nielsen: Install','AdsWedMedia','5 completions','775 pts']
  ];
  const recent=[['Revtoo Surveys','Revtoo','$0.91'],['Cash Advance & Credit - US','AdsWedMedia','$0.88'],['Mini Games - iOS - US - LV15','AdsWedMedia','$1.44'],['Pogo - iOS, US, CPE','AdsWedMedia','$1.93']];
  const escape=v=>String(v).replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
  const toast=t=>{let e=document.getElementById('toast');if(!e)return;e.textContent=t;e.classList.add('show');setTimeout(()=>e.classList.remove('show'),2300)};
  const nav=(active)=>`<nav class="bottom-nav"><a class="${active==='overview'?'active':''}" href="../dashboard.html"><span>⌂</span><b>Overview</b></a><a class="${active==='earning'?'active':''}" href="../earn/offers/"><span>▣</span><b>Earning</b></a><a class="${active==='withdraw'?'active':''}" href="../cashout/"><span>$</span><b>Withdraw</b></a><a class="${active==='rewards'?'active':''}" href="../rewards/"><span>♧</span><b>Rewards</b></a><a class="${active==='referrals'?'active':''}" href="../referrals/"><span>♧</span><b>Referrals</b></a></nav>`;
  window.BeInCash={offers,recent,escape,toast,nav};
  document.addEventListener('click',e=>{const a=e.target.closest('[data-demo]');if(a){e.preventDefault();toast(a.dataset.demo)}});
  document.addEventListener('submit',e=>{if(e.target.matches('[data-demo-form]')){e.preventDefault();toast(e.target.dataset.demoForm||'Saved successfully');e.target.reset()}});
  document.querySelectorAll('[data-copy]').forEach(b=>b.addEventListener('click',async()=>{let text=b.dataset.copy;try{await navigator.clipboard.writeText(text)}catch(_){ }toast('Copied to clipboard')}));
})();
