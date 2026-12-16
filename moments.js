/* Invoice X Pro Moments — automatic, date-aware seasonal experience.
   No Firebase writes, no external dependencies, no changes to business workflows. */
(() => {
  'use strict';
  const TZ = 'Africa/Lagos';
  const STORAGE_KEY = 'ixpMomentsDismissed';
  const REDUCED = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const dateParts = new Intl.DateTimeFormat('en-CA', {timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
  const part = type => Number(dateParts.find(p => p.type === type)?.value || 0);
  const today = {year:part('year'),month:part('month'),day:part('day')};
  const ymd = (y,m,d) => y*10000+m*100+d;
  const current = ymd(today.year,today.month,today.day);
  const inRange = (start,end) => current >= start && current <= end;
  const fixed = (m,d,fromY=today.year,toY=today.year) => inRange(ymd(fromY,m,d),ymd(toY,m,d));
  const nthWeekday = (year,month,weekday,nth) => { const first=new Date(Date.UTC(year,month-1,1)).getUTCDay(); return 1+((weekday-first+7)%7)+(nth-1)*7; };
  const easterSunday = year => { // Gregorian computus
    const a=year%19,b=Math.floor(year/100),c=year%100,d=Math.floor(b/4),e=b%4,f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3),h=(19*a+b-d-g+15)%30,i=Math.floor(c/4),k=c%4,l=(32+2*e+2*i-h-k)%7,m=Math.floor((a+11*h+22*l)/451),month=Math.floor((h+l-7*m+114)/31),day=((h+l-7*m+114)%31)+1;
    return new Date(Date.UTC(year,month-1,day));
  };
  const easterWindow = year => { const easter=easterSunday(year), start=new Date(easter); start.setUTCDate(start.getUTCDate()-2); const end=new Date(easter); end.setUTCDate(end.getUTCDate()+1); const n=d=>ymd(d.getUTCFullYear(),d.getUTCMonth()+1,d.getUTCDate()); return inRange(n(start),n(end)); };
  const dayWindow = (year,month,day,before,after) => { const d=new Date(Date.UTC(year,month-1,day)); d.setUTCDate(d.getUTCDate()-before); const s=ymd(d.getUTCFullYear(),d.getUTCMonth()+1,d.getUTCDate()); d.setUTCDate(d.getUTCDate()+before+after); return inRange(s,ymd(d.getUTCFullYear(),d.getUTCMonth()+1,d.getUTCDate())); };

  const events = [
    {id:'new-year',title:'A fresh year. New possibilities.',message:'Wishing you clarity, growth and remarkable business wins this year.',icon:'✧',priority:100,active:()=>inRange(ymd(today.year,1,1),ymd(today.year,1,3)) || inRange(ymd(today.year,12,31),ymd(today.year,12,31))},
    {id:'christmas',title:'Season’s greetings from Invoice X Pro',message:'Wishing you a peaceful Christmas and a season filled with joy.',icon:'✦',priority:90,active:()=>inRange(ymd(today.year,12,15),ymd(today.year,12,26))},
    {id:'valentine',title:'Celebrate the people behind every business.',message:'Happy Valentine’s season from Invoice X Pro.',icon:'♡',priority:70,active:()=>inRange(ymd(today.year,2,12),ymd(today.year,2,15))},
    {id:'easter',title:'Wishing you a peaceful Easter.',message:'May this season bring renewed hope and fresh beginnings.',icon:'✿',priority:65,active:()=>easterWindow(today.year)},
    {id:'eid',title:'Eid Mubarak',message:'Wishing you and your loved ones peace, joy and blessings.',icon:'☾',priority:65,active:()=>{
      // Approximate Gregorian dates; local moon-sighting may shift observance by a day.
      const dates={2026:[[3,20],[5,27]],2027:[[3,10],[5,17]],2028:[[2,27],[5,6]],2029:[[2,15],[4,26]],2030:[[2,5],[4,15]]};
      return (dates[today.year]||[]).some(([m,d])=>dayWindow(today.year,m,d,1,1));
    }},
    {id:'workers-day',title:'Happy Workers’ Day',message:'Celebrating the dedication and ideas that move businesses forward.',icon:'✧',priority:55,active:()=>fixed(5,1)},
    {id:'mothers-day',title:'Celebrating mothers and their impact.',message:'Happy Mother’s Day from Invoice X Pro.',icon:'♡',priority:50,active:()=>today.month===5&&today.day===nthWeekday(today.year,5,0,2)},
    {id:'childrens-day',title:'Happy Children’s Day',message:'Celebrating bright futures, curiosity and possibility.',icon:'✿',priority:50,active:()=>fixed(5,27)},
    {id:'democracy-day',title:'Happy Democracy Day, Nigeria',message:'Celebrating unity, progress and the promise of tomorrow.',icon:'✧',priority:50,active:()=>fixed(6,12)},
    {id:'fathers-day',title:'Celebrating fathers and father figures.',message:'Happy Father’s Day from Invoice X Pro.',icon:'✦',priority:45,active:()=>today.month===6&&today.day===nthWeekday(today.year,6,0,3)},
    {id:'independence',title:'Happy Independence Day, Nigeria',message:'Proudly celebrating the spirit, creativity and resilience of Nigeria.',icon:'✧',priority:60,active:()=>fixed(10,1)}
  ];
  const event=events.filter(e=>{try{return e.active()}catch(_){return false}}).sort((a,b)=>b.priority-a.priority)[0];
  if(!event)return;

  const addStyles=()=>{if(document.getElementById('ixp-moments-style'))return;const l=document.createElement('link');l.id='ixp-moments-style';l.rel='stylesheet';l.href='./moments.css';document.head.appendChild(l);};
  const render=()=>{
    if(document.getElementById('ixp-moments-root'))return;
    addStyles();
    const root=document.createElement('div');root.id='ixp-moments-root';root.dataset.theme=event.id==='workers-day'||event.id==='childrens-day'||event.id==='democracy-day'?'independence':event.id;
    document.documentElement.dataset.ixpMoment = root.dataset.theme;
    document.documentElement.classList.add('ixp-seasonal-active');
    const dismissed=(()=>{try{return JSON.parse(localStorage.getItem(STORAGE_KEY)||'{}')}catch(_){return {}}})();
    const greeting=document.createElement('aside');greeting.id='ixp-moments-greeting';greeting.setAttribute('role','status');greeting.setAttribute('aria-live','polite');
    greeting.innerHTML=`<span class="ixp-moments-mark" aria-hidden="true">${event.icon}</span><span class="ixp-moments-copy"><span class="ixp-moments-eyebrow">INVOICE X PRO · MOMENTS</span><strong>${event.title}</strong><span class="ixp-moments-message">${event.message}</span></span><button type="button" aria-label="Dismiss seasonal greeting" title="Dismiss">×</button>`;
    if(dismissed[event.id])greeting.hidden=true;
    greeting.querySelector('button').addEventListener('click',()=>{greeting.hidden=true;try{dismissed[event.id]=true;localStorage.setItem(STORAGE_KEY,JSON.stringify(dismissed))}catch(_){}});
    document.body.appendChild(root);document.body.appendChild(greeting);
    if(!REDUCED){
      const symbols={christmas:['✧','❄','✦'], 'new-year':['✧','·','✦'],valentine:['♡','·','✧'],easter:['✿','·','✧'],eid:['✦','☾','·'],independence:['✧','·','✦'],'workers-day':['✧','·'],'childrens-day':['✿','·'],'democracy-day':['✧','·'],'mothers-day':['♡','✧'],'fathers-day':['✦','·']};
      const choices=symbols[event.id]||['✧','·'];
      for(let i=0;i<7;i++){const el=document.createElement('span');el.className='ixp-moment-spark';el.textContent=choices[i%choices.length];el.style.left=`${4+(i*15)%93}%`;el.style.top='-24px';el.style.fontSize=`${10+(i%3)*3}px`;el.style.setProperty('--ixp-moment-duration',`${9+i*1.4}s`);el.style.setProperty('--ixp-moment-drift',`${(i%2?1:-1)*(10+i*3)}px`);el.style.animationDelay=`${i*1.15}s`;root.appendChild(el);}
    }
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',render,{once:true});else render();
})();
