(function(){
  function applyDeviceLayout(){
    try {
      var dpr = Math.max(1, Number(window.devicePixelRatio) || 1);
      var screenWidth = Math.min(
        Number(window.screen && window.screen.width) || 9999,
        Number(window.screen && window.screen.availWidth) || 9999
      );
      /* Android Chrome Desktop-site mode often reports a ~980px CSS viewport.
         Divide the reported screen width by DPR to recover the phone-sized layout width. */
      var estimatedDeviceCssWidth = screenWidth / dpr;
      var narrow = estimatedDeviceCssWidth <= 800 || window.innerWidth <= 800 ||
                   (window.matchMedia && window.matchMedia('(pointer: coarse)').matches && screenWidth <= 1200);
      document.documentElement.classList.toggle('ixp-phone-layout', narrow);
    } catch(e) {
      if (window.innerWidth <= 800) document.documentElement.classList.add('ixp-phone-layout');
    }
  }
  function prepareTables(root){
    if(!root || !root.querySelectorAll) return;
    root.querySelectorAll('table').forEach(function(table){
      if(table.dataset.ixpResponsiveReady === '1') return;
      table.dataset.ixpResponsiveReady = '1';
      var shell = table.parentElement;
      if(!shell || !shell.classList.contains('ixp-responsive-table-shell')){
        shell = document.createElement('div');
        shell.className = 'ixp-responsive-table-shell';
        table.parentNode.insertBefore(shell, table);
        shell.appendChild(table);
      }
      if(table.querySelector('#repTableBody') || table.id === 'repTable' || table.querySelector('tbody#repTableBody')) shell.classList.add('ixp-representative-table');
    });
  }
  function start(){
    applyDeviceLayout();
    prepareTables(document);
    if(window.MutationObserver){
      var observer = new MutationObserver(function(records){
        records.forEach(function(record){
          record.addedNodes.forEach(function(node){
            if(node.nodeType === 1){ if(node.matches && node.matches('table')) prepareTables(node.parentNode); else prepareTables(node); }
          });
        });
      });
      observer.observe(document.body,{childList:true,subtree:true});
    }
    window.addEventListener('resize',applyDeviceLayout,{passive:true});
    window.addEventListener('orientationchange',function(){setTimeout(applyDeviceLayout,150);},{passive:true});
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded',start,{once:true}); else start();
})();
