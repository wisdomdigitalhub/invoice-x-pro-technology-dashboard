(function(){
  const root=document.getElementById('ixpCompanyCentre');
  if(!root) return;
  const titleMap={about:'About Invoice X Pro Technology',mission:'Mission & Vision',partnerships:'Partnerships',contact:'Contact & Support',help:'Help Centre',pricing:'Pricing & Plans',security:'Security & Data Protection',privacy:'Privacy Policy',terms:'Terms of Service',refunds:'Refund & Cancellation Policy',cookies:'Cookie & Browser Storage Policy'};
  const pages=[...root.querySelectorAll('[data-ixpc-content]')];
  const nav=[...root.querySelectorAll('[data-ixpc-page]')];
  function showPage(name){
    pages.forEach(p=>p.classList.toggle('ixpc-active',p.dataset.ixpcContent===name));
    nav.forEach(b=>{if(b.dataset.ixpcPage===name)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});
    const t=root.querySelector('#ixpcCurrentTitle'); if(t)t.textContent=titleMap[name]||titleMap.about;
    const content=root.querySelector('.ixpc-content'); if(content)content.scrollTop=0;
  }
  function open(name){
    root.classList.add('ixpc-open');root.setAttribute('aria-hidden','false');
    document.body.style.overflow='hidden';showPage(name||'about');
  }
  function close(){
    root.classList.remove('ixpc-open');root.setAttribute('aria-hidden','true');
    document.body.style.overflow='';
  }
  nav.forEach(b=>b.addEventListener('click',()=>showPage(b.dataset.ixpcPage)));
  root.querySelector('#ixpcCloseCentre')?.addEventListener('click',close);
  root.addEventListener('click',e=>{if(e.target===root)close()});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&root.classList.contains('ixpc-open'))close()});
  const bind=(id,page)=>document.getElementById(id)?.addEventListener('click',e=>{e.preventDefault();open(page)});
  ['ixpCompanyOpenDesktop','ixpCompanyOpenMobile'].forEach(id=>bind(id,'about'));
  bind('ixpCompanyAboutFooter','about');bind('ixpCompanyContactFooter','contact');
  bind('ixpCompanyHelpFooter','help');bind('ixpCompanyPoliciesFooter','privacy');
  window.ixpOpenCompanyCentre=open;
})();
