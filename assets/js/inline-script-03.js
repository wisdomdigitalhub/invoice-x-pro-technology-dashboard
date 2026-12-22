// Independent of the main module script on purpose: if Firebase's SDK
  // itself fails to load (network down, ad-blocker, CDN outage), the
  // module script below never even starts running — so this plain script
  // is the only thing that can still rescue someone stuck on the splash.
  setTimeout(function(){
    var splash = document.getElementById("authLoadingScreen");
    var landing = document.getElementById("landing");
    if(splash && !splash.classList.contains("hidden") && !window.__isVerifyMode){
      splash.classList.add("hidden");
      if(landing) landing.classList.remove("hidden");
    }
  }, 10000);
