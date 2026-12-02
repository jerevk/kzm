import {createPushManager} from './js/push.js?v=20261201-native-push1';
import {createBiometricControl} from './js/biometric.js?v=20261201-bio1';
import {createNavigation} from './js/navigation.js?v=20261123-back1';
import {getSeasonClubRanking} from './js/season-rules.js?v=20261123-clubs1';
import {createServerClock,getRoundCountdown} from './js/countdown.js?v=20261123-player1';
import {calculatePersonalStats} from './js/personal-stats.js?v=20261201-draw-stats1';
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const attr=esc;
const state={selectedSeason:2026,archiveScope:'all',boot:null,view:'round',round:1,cycle:1,scope:'1',roundData:null,admin:null,teams:null,passwordTarget:null,sequence:0,busy:false,loginPlayers:[],editingPick:null,pushDiagnostics:null,adminPickPlayerId:null,adminPickRound:null,registration:null,liveRefreshing:false,adminPanelView:null,adminOpenPanels:[],dashboard:null};
let roundCountdownTimer=null,roundCountdownContext=null;
let lastBackgroundRefresh=0,lastRenderSnapshot=null,lastRenderKey='';
function refreshSnapshot(view,data,silent=false){
 // Ignore the moving server clock; it is already handled by the local countdown.
 const key=view+'|'+state.round+'|'+state.scope+'|'+state.selectedSeason;
 const next=JSON.stringify(data,(field,value)=>field==='serverTime'?null:value);
 if(silent&&lastRenderKey===key&&lastRenderSnapshot===next)return true;
 lastRenderKey=key;lastRenderSnapshot=next;return false;
}
function pickFormHasUnsavedChanges(){
 const form=$('#pick-form');if(!form)return false;
 const selected=form.querySelector('#pick-team')?.value||'';
 const previous=state.roundData?.myPick?.team_id||'';
 const doubled=!!form.elements.double?.checked;
 return state.editingPick===state.round||selected!==previous||doubled!==!!state.roundData?.myPick?.is_double||!!form.querySelector('.team-picker-menu.open,.kzm-pick-confirm.open');
}
function stopRoundCountdown(){if(roundCountdownTimer!==null)clearInterval(roundCountdownTimer);roundCountdownTimer=null;}
function rememberRoundClock(d){
 const key=String(d.round.number)+'|'+String(d.round.deadline);
 roundCountdownContext={key,round:Number(d.round.number),now:createServerClock(d.serverTime),refreshRequested:roundCountdownContext?.key===key&&roundCountdownContext.refreshRequested};
}
function updateRoundCountdown(){
 const host=$('#round-countdown'),d=state.roundData,clock=roundCountdownContext;
 if(!host||!state.boot||state.view!=='round'||!d||!clock||clock.round!==Number(state.round)||document.visibilityState==='hidden')return;
 const countdown=getRoundCountdown(d.round.deadline,clock.now());
 host.dataset.status=countdown.status;host.dataset.urgency=countdown.urgency;
 const heading=host.querySelector?.('.kzm-round-head>span:first-child');if(heading)heading.textContent='KOLO '+d.round.number+' · '+(countdown.status==='open'?'OTVORENO':countdown.status==='unset'?'ROK NIJE POSTAVLJEN':'ZAKLJUČANO');
 const statusLabel=host.querySelector?.('.kzm-live-status');if(statusLabel)statusLabel.lastChild.textContent=countdown.status==='open'?' otvoreno':' zatvoreno';
 const title=$('#round-countdown-title'),value=$('#round-countdown-value'),note=$('#round-countdown-note');
 const titleText=countdown.status==='open'?'Do zaključavanja kola':'Rok za odabir';
 const noteText=countdown.status==='unset'?'Odabiri čekaju postavljanje roka.':d.myPick?'Tvoj je odabir spremljen.':countdown.status==='locked'?'Nema spremljenog odabira.':'Još nisi spremio odabir.';
 if(title&&title.textContent!==titleText)title.textContent=titleText;
 if(value&&value.textContent!==countdown.label)value.textContent=countdown.label;
 const secs=countdown.remainingSeconds;
 if(countdown.status==='open'&&Number.isFinite(secs)){
  const pieces=[Math.floor(secs/86400),Math.floor(secs%86400/3600),Math.floor(secs%3600/60),secs%60];
  pieces.forEach((v,i)=>{const el=$('#kzm-clock-'+i),text=String(v).padStart(2,'0');if(el&&el.textContent!==text){el.textContent=text;if(el.animate&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches)el.animate([{opacity:.55,transform:'translateY(-4px)'},{opacity:1,transform:'none'}],{duration:160,easing:'ease-out'});}});
 }
 const dashboardClock=$('#dashboard-deadline');if(dashboardClock){const label=countdown.status==='open'?countdown.label:countdown.status==='unset'?'Nema roka':'Zaključano';if(dashboardClock.textContent!==label)dashboardClock.textContent=label;dashboardClock.closest('.dashboard-tile')?.setAttribute('data-urgency',countdown.urgency);}
 if(note&&note.textContent!==noteText)note.textContent=noteText;
 if(countdown.status==='locked'&&!d.round.locked){
  document.querySelectorAll('#pick-form input, #pick-form button, [data-action="change-pick"]').forEach(control=>{control.disabled=true;});
   $('#team-picker-menu')?.classList.remove('open');$('#pick-confirm')?.classList.remove('open');
  if(!clock.refreshRequested&&!state.busy&&!state.liveRefreshing){clock.refreshRequested=true;liveRefreshTick(true).catch(error=>{if(state.boot&&state.view==='round')toast(error.message||'Osvježi prikaz kola.');});}
 }
}
function startRoundCountdown(d){
 const key=String(d.round.number)+'|'+String(d.round.deadline);
 if(roundCountdownContext?.key!==key)rememberRoundClock(d);
 stopRoundCountdown();updateRoundCountdown();
 if(!d.round.locked&&getRoundCountdown(d.round.deadline,roundCountdownContext.now()).status!=='unset')roundCountdownTimer=setInterval(updateRoundCountdown,1000);
}
function roundCountdownCard(d){
 const round=d?.round||state.roundData?.round||{};
 return `<section id="round-countdown" class="round-countdown kzm-round-hero" aria-label="Rok za odabir"><div class="kzm-round-head"><span>KOLO ${esc(round.number??state.round)} · ${round.locked?'ZAKLJUČANO':'OTVORENO'}</span><span class="kzm-live-status"><i></i> ${round.locked?'zatvoreno':'otvoreno'}</span></div><div id="round-countdown-title" class="countdown-title">Do zaključavanja kola</div><div id="round-countdown-value" class="countdown-value" role="timer" aria-live="off"></div><div class="kzm-clock" aria-hidden="true">${['dana','sati','min','sek'].map((l,i)=>`<div><strong id="kzm-clock-${i}">00</strong><small>${l}</small></div>`).join('')}</div><div class="kzm-deadline">Rok: ${esc(formatTime(round.deadline))}</div><p id="round-countdown-note" role="status"></p></section>`;
}
function currentRoute(){return {view:state.view,selectedSeason:state.selectedSeason,round:state.round,cycle:state.cycle,scope:state.scope,archiveScope:state.archiveScope};}
function normalizeRoute(value){
 const route=value&&typeof value==='object'?value:{},boot=state.boot;
 const season=Number(boot?.season||2026),rounds=boot?.rounds||[],cycles=boot?.cycles||[];
 const round=rounds.some(r=>Number(r.number)===Number(route.round))?Number(route.round):Number(boot?.activeRound??boot?.currentRound??1);
 const cycle=cycles.some(c=>Number(c.id)===Number(route.cycle))?Number(route.cycle):Number(rounds.find(r=>Number(r.number)===round)?.cycle||1);
 const scopes=['all','1','2','3','4'];
 let selectedSeason=[season,season-1].includes(Number(route.selectedSeason))?Number(route.selectedSeason):season;
 let view=['round','results','mine','stats','standings','rules','archive','admin','system','more'].includes(route.view)?route.view:'round';
 if(['admin','system'].includes(view)&&!boot?.user?.admin){view='round';selectedSeason=season;}
 if(view==='archive'&&selectedSeason===season)selectedSeason=season-1;
 if(selectedSeason!==season&&!['archive','rules','more'].includes(view))view='archive';
 return {view,selectedSeason,round,cycle,scope:scopes.includes(String(route.scope))?String(route.scope):String(cycle),archiveScope:scopes.includes(String(route.archiveScope))?String(route.archiveScope):'all'};
}
function updateBackButton(canGoBack){const button=$('#back-nav');if(button)button.disabled=!canGoBack;}
function closeNavigationOverlays(){
 setMenu(false);
 $('#team-picker-menu')?.classList.remove('open');$('#pick-confirm')?.classList.remove('open');
 const dialog=$('#password-dialog');if(dialog?.open)dialog.close();
 const winner=$('#winner-popup-host'),wake=$('#wake-popup-host');
 if(winner)winner.innerHTML='';if(wake)wake.innerHTML='';
}
async function restoreRoute(route){
 if(!state.boot)return;
 Object.assign(state,normalizeRoute(route));state.editingPick=null;
 closeNavigationOverlays();await load(state.view,false,'skip');
}
const navigation=createNavigation({history:window.history,normalizeRoute,onRestore:restoreRoute,onChange:updateBackButton});
window.addEventListener('popstate',event=>{navigation.handlePop(event.state).catch(error=>{if(state.boot)toast(error.message||'Povratak nije uspio.');});});
const formatTime=s=>s?new Intl.DateTimeFormat('hr-HR',{timeZone:'Europe/Zagreb',dateStyle:'short',timeStyle:'short'}).format(new Date(s*1000)):'Nije postavljen';
const score=f=>f.home_score===null||f.away_score===null?'vs':`${f.home_score} : ${f.away_score}`;
const empty=msg=>`<div class="empty">${esc(msg)}</div>`;
const clubKey=name=>String(name||'').trim().toLowerCase().replace(/&/g,'and').replace(/\./g,'').replace(/\s+/g,' ');
const CLUB_IDS={
 'arsenal':57,'manchester city':65,'manchester utd':66,'manchester united':66,'aston villa':58,'liverpool':64,
 'bournemouth':1044,'afc bournemouth':1044,'sunderland':71,'brighton':397,'brighton and hove albion':397,
 'brentford':402,'chelsea':61,'fulham':63,'newcastle':67,'newcastle united':67,'everton':62,'leeds':341,
 'leeds united':341,'crystal palace':354,'nottingham forest':351,'tottenham':73,'tottenham hotspur':73,
 'coventry':1076,'coventry city':1076,'ipswich':349,'ipswich town':349,'hull':322,'hull city':322,
 'west ham':563,'west ham united':563,'wolves':76,'wolverhampton wanderers':76,'burnley':328
};
function teamByName(name){const key=clubKey(name);return (state.boot?.teams||[]).find(t=>clubKey(t.name)===key)||(state.teams||[]).find(t=>clubKey(t.name)===key)||null;}
function teamById(id){return (state.boot?.teams||[]).find(t=>t.id===id)||(state.teams||[]).find(t=>t.id===id)||null;}
function clubBadgeUrl(name){const t=teamByName(name);const id=Number(t?.api_id||CLUB_IDS[clubKey(name)]||0);return id?`https://crests.football-data.org/${id}.png`:'';}
function clubBadge(name,extra=''){const url=clubBadgeUrl(name);return url?`<img class="club-badge ${extra}" src="${attr(url)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">`:'';}
function teamColor(name){return teamByName(name)?.color||'#37003C';}
function teamPill(name){return `<span class="team-pill" style="background:${attr(teamColor(name))}">${clubBadge(name)}${esc(name)}</span>`;}
const hero=(title,sub,badge='',season=state.selectedSeason||2026)=>`<div class="hero"><div><span class="eyebrow">KO ZADNJI MAGARAC / ${Number(season)}-${Number(season)+1}</span><h2>${esc(title)}</h2><p>${esc(sub)}</p></div>${badge?`<span class="hero-badge">${esc(badge)}</span>`:''}</div>`;

async function api(path,body){
 const start=performance.now(),options={credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(25000)};
 if(body!==undefined){options.method='POST';options.headers={'Content-Type':'application/json','X-KZM-Request':'1'};options.body=JSON.stringify(body);}
 let response;try{response=await fetch('/api'+path,options);}catch(e){throw new Error('Veza nije odgovorila. Prije ponovnog spremanja osvjezi podatke i provjeri je li promjena spremljena.');}
 const data=await response.json().catch(()=>({error:'Posluzitelj nije vratio ispravan odgovor.'}));
 if(!response.ok||data.ok===false){if(response.status===401&&path!=='/login')showLogin();throw new Error(data.error||'Zahtjev nije uspio.');}
 const latency=$('#latency');if(latency)latency.textContent=`Zadnji zahtjev: ${Math.round(performance.now()-start)} ms`;
 return data;
}
function toast(s){const t=$('#toast');t.textContent=s;t.classList.add('visible');clearTimeout(toast.timer);toast.timer=setTimeout(()=>t.classList.remove('visible'),3500);}
function renderRegistrationEntry(){
 const box=$('#registration-box'),button=$('#registration-open-button'),status=$('#registration-status'),form=$('#registration-form');if(!box||!button||!status)return;
 const r=state.registration;if(!r){box.hidden=true;return;}box.hidden=false;
 const occupied=Number(r.occupiedPlayers??r.activePlayers??0),pending=Number(r.pendingPlayers||0)+Number(r.approvedWaiting||0);
 status.textContent=r.full?`Limit mjesta je popunjen (${occupied}/${r.maxPlayers}).`:r.open?`Registracija je otvorena · ${r.activePlayers} aktivnih${pending?` · ${pending} zahtjeva čeka`:''}. Svaki zahtjev mora odobriti administrator, a novi igrač ulazi tek od sljedećeg kruga.`:`Registracija je trenutno zatvorena · ${r.activePlayers} aktivnih igrača.`;
 button.disabled=!r.open||r.full;button.textContent=r.full?'LIMIT MJESTA POPUNJEN':r.open?'POŠALJI ZAHTJEV ZA IGRU':'REGISTRACIJA ZATVORENA';
 if((!r.open||r.full)&&form)form.hidden=true;
}
function filterLoginPlayers(query=''){
 const select=$('#login-form').elements.name;if(!select)return;
 const normalized=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
 let remembered='';try{remembered=localStorage.getItem('kzm_novi_name')||'';}catch{}
 const previous=select.value||remembered;
 const list=(state.loginPlayers||[]).filter(p=>normalized(p.name).includes(normalized(query)));
 select.innerHTML='<option value="">Odaberi igrača</option>'+list.map(p=>`<option value="${attr(p.name)}">${esc(p.name)}</option>`).join('');
 if(list.some(p=>p.name===previous))select.value=previous;
 else if(query.trim()&&list.length===1)select.value=list[0].name;
}
async function loadLoginPlayers(){
 const select=$('#login-form').elements.name;if(!select)return;
 try{
  const d=await api('/login-players');state.loginPlayers=d.players||[];state.registration=d.registration||null;
  filterLoginPlayers($('#login-search')?.value||'');renderRegistrationEntry();
 }catch(e){select.innerHTML='<option value="">Ne mogu učitati igrače</option>';state.registration=null;renderRegistrationEntry();}
}
function showLogin(){if(window.KzmAndroid)pushLogout();state.boot=null;state.sequence++;stopRoundCountdown();roundCountdownContext=null;navigation.stop();rememberAdminPanels(null);closeNavigationOverlays();$('#loading').hidden=true;$('#app').hidden=true;$('#login').hidden=false;$('#login-form').elements.password.value='';if($('#login-search'))$('#login-search').value='';const rf=$('#registration-form');if(rf){rf.hidden=true;rf.reset();}const re=$('#registration-error');if(re)re.textContent='';loadLoginPlayers();}
function setMenu(open){const panel=$('#nav');panel.classList.remove('open');const v=$('#veil');v.hidden=true;v.classList.remove('open');if(open&&state.boot&&state.view!=='more')load('more');}
function roundStatus(r){
 if(r.finished)return 'closed';
 if(Number(r.number)===Number(state.boot.activeRound??state.boot.currentRound))return 'current';
 return 'open';
}
function roundStatusLabel(r){return {closed:'Završeno kolo',current:'Aktualno kolo',open:'Buduće kolo'}[roundStatus(r)];}
async function goHome(){
 if(!state.boot||state.busy)return;
 try{const b=await api('/bootstrap');if(!state.boot)return;state.boot=b;state.selectedSeason=Number(b.season);state.round=b.activeRound??b.currentRound;state.cycle=b.rounds.find(r=>Number(r.number)===Number(state.round))?.cycle||1;state.editingPick=null;await load('round');}catch(e){toast(e.message);}
}
function nav(){
 const archived=Number(state.selectedSeason)!==Number(state.boot.season);
 const seasonSelect=$('#season-select');if(seasonSelect)seasonSelect.value=String(state.selectedSeason);
 document.querySelectorAll('[data-view]').forEach(b=>{b.hidden=archived&&!['archive','rules'].includes(b.dataset.view);});

 document.querySelectorAll('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===state.view));
 document.querySelectorAll('[data-mobile-tab]').forEach(b=>{const tab=b.dataset.mobileTab,selected=tab==='more'?state.view==='more':tab==='round'?state.view==='round':tab===state.view;b.classList.toggle('active',selected);if(selected)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
 const admin=!!state.boot.user.admin;$('#admin-nav').hidden=!admin;$('#admin-section').hidden=!admin;
 const notices=[];
 if(state.boot.settings.picks_enabled!=='1')notices.push('SPREMANJE ODABIRA JE TRENUTNO ZAUSTAVLJENO');
 const paid=state.boot.payments.find(p=>p.cycle===state.cycle)?.paid;if(paid===0)notices.push('CLANARINA / UPLATA ZA OVAJ KRUG NIJE OZNACENA KAO PLACENA');
 const box=$('#safety-banner');box.textContent=notices.join('  |  ');box.hidden=!notices.length;
}
const pushManager=createPushManager({
 api,
 getPlayerId:()=>state.boot?.user?.id||null,
 getButton:()=>$('#push-nav'),
 toast
});
const initPushUser=()=>pushManager.initUser();
const togglePush=()=>pushManager.toggle();
const pushLogout=()=>pushManager.logout();
const biometric=createBiometricControl({bridge:window.KzmBiometric,getButton:()=>$('#biometric-nav'),toast});
async function enter(restoreHistory=true){
 rankingAnimationShown=false;
 state.boot=await api('/bootstrap');state.selectedSeason=Number(state.boot.season);state.view='round';
 state.round=state.boot.activeRound??state.boot.currentRound;state.cycle=state.boot.rounds.find(r=>r.number===state.round)?.cycle||1;
 state.scope=String(state.cycle);state.archiveScope='all';state.editingPick=null;
 // Reopening the round screen follows the active football round, not an old selection.
 const savedView=window.history.state?.kzmNavigation?.route?.view;
 Object.assign(state,navigation.start(currentRoute(),{restore:restoreHistory&&savedView!=='round'}));
 $('#drawer-user').textContent=state.boot.user.name;
 $('#loading').hidden=true;$('#login').hidden=true;$('#app').hidden=false;
 await load(state.view,false,'skip');
 lastBackgroundRefresh=Date.now();
 if(state.boot?.wakeUp?.active)setTimeout(()=>{if(state.boot)showWakeUpPopup(state.boot.wakeUp.message||'Magarac jedan probudi se!');},120);
 initPushUser();
 biometric.refresh();
}
function scopeSelect(){return `<div class="scope-wrap"><label>Prikaži rezultat</label><select class="scope" aria-label="Odabir kruga" id="scope">${[1,2,3,4].map(c=>`<option value="${c}" ${state.scope===String(c)?'selected':''}>Krug ${c} · kola ${state.boot.cycles.find(x=>x.id===c)?.from||''}–${state.boot.cycles.find(x=>x.id===c)?.to||''}</option>`).join('')}<option value="all" ${state.scope==='all'?'selected':''}>Ukupna tablica · sva 4 kruga</option></select></div>`;}
async function load(view=state.view,silent=false,historyMode='push'){
 if(!state.boot)return;
 if(!silent||view!=='round')stopRoundCountdown();
 if(silent&&view==='admin'&&adminFormOpen())return;
 rememberAdminPanels(view);
 state.view=view;$('#nav')?.classList.toggle('more-page',view==='more');if(!silent&&historyMode!=='skip')navigation.record(currentRoute());
 nav();setMenu(false);$('#main').classList?.toggle('kzm-enter',!silent);const seq=++state.sequence;if(!silent)$('#main').innerHTML='<div class="loading"><div class="spinner"></div>Ucitavam podatke...</div>';
 try{let data;
  if(view==='more'){$('#main').innerHTML='';}
  if(view==='rules'){renderRules();}
  if(view==='archive'){data=await api('/archive?season='+state.selectedSeason+'&scope='+state.archiveScope);if(seq!==state.sequence)return;renderArchive(data);}
   if(view==='round'){
    data=await api('/round/'+state.round+(Number(state.round)===Number(state.boot.activeRound??state.boot.currentRound??state.round)?'':'?mini=0'));
    if(seq!==state.sequence||(silent&&!data.round.locked&&(state.busy||pickFormHasUnsavedChanges())))return;
    // Reuse existing fixture data. Bootstrap is refreshed only on completion.
    if(silent&&data.round.finished&&Number(data.round.number)===Number(state.boot.activeRound??state.boot.currentRound)&&state.boot.rounds?.some(r=>Number(r.number)===Number(data.round.number)&&!r.finished)){
     let nextBoot=null;try{nextBoot=await api('/bootstrap');}catch{/* retry on next refresh */}
     if(seq!==state.sequence)return;
     if(nextBoot){
      state.boot=nextBoot;
      const nextRound=nextBoot.activeRound??nextBoot.currentRound;
      if(Number(nextRound)!==Number(state.round)){
       state.round=Number(nextRound);state.cycle=nextBoot.rounds.find(r=>Number(r.number)===state.round)?.cycle||state.cycle;state.editingPick=null;
       return load('round');
      }
     }
    }
    if(refreshSnapshot(view,data,silent))return;
    state.dashboard=data.overview||null;state.roundData=data;rememberRoundClock(data);renderRound(data,silent);
   }
  if(view==='results'){data=await api('/results?scope='+state.scope);if(seq!==state.sequence||refreshSnapshot(view,data,silent))return;renderResults(data,silent);}
  if(view==='mine'){data=await api('/mine');if(seq!==state.sequence||refreshSnapshot(view,data,silent))return;renderMine(data);}
  if(view==='stats'){data=await api('/stats?scope='+state.scope);if(seq!==state.sequence||refreshSnapshot(view,data,silent))return;renderStats(data);}
  if(view==='standings'){data=await api('/standings');if(seq!==state.sequence||refreshSnapshot(view,data,silent))return;renderStandings(data);}
  if(view==='admin'){data=await api('/admin/panel');if(seq!==state.sequence||silent&&(state.busy||adminFormOpen())||refreshSnapshot(view,data,silent))return;state.admin=data;renderAdmin();}
  if(view==='system'){const x=await Promise.all([api('/admin/teams'),api('/round/'+state.round),api('/admin/points-diagnostics?round='+state.round)]);if(seq!==state.sequence)return;state.teams=x[0].teams;state.roundData=x[1];state.pointsDiagnostics=x[2];renderSystem();}
 }catch(e){if(!silent&&seq===state.sequence)$('#main').innerHTML=`<div class="error" role="alert">${esc(e.message)}</div><button data-action="refresh">Pokusaj ponovno</button>`;}
}
function liveWindowOpen(){
 const now=Math.floor(Date.now()/1000);
 return (state.roundData?.fixtures||[]).some(f=>Number(f.manual_score)!==1&&Number(f.kickoff)>0&&Number(f.kickoff)<=now&&Number(f.kickoff)>=now-3*60*60&&!['FINISHED','AWARDED','POSTPONED','CANCELLED'].includes(String(f.status||'').toUpperCase()));
}
let lastLiveUiRevision=null,lastLiveUiContext='',lastLiveUiFull=0;
async function liveRefreshTick(force=false){
 if(document.visibilityState==='hidden'||!state.boot||state.busy||state.liveRefreshing)return;
 if(!['round','results','mine','stats','standings','admin'].includes(state.view))return;
 if(state.view==='admin'&&adminFormOpen())return;
 // Never replace the form while someone is choosing a team or editing DOUBLE.
 if(state.view==='round'&&pickFormHasUnsavedChanges()&&getRoundCountdown(state.roundData?.round?.deadline,roundCountdownContext?.now()??Date.now()/1000).status!=='locked')return;
 const activeLive=state.view==='admin'&&Number(state.admin?.sourceRaceActive||0)>0||liveWindowOpen();
 // Keep live scoring responsive; other screens need no full reload every 15 seconds.
 const refreshInterval=activeLive?15000:300000;
 if(!force&&Date.now()-lastBackgroundRefresh<refreshInterval)return;
 lastBackgroundRefresh=Date.now();
 state.liveRefreshing=true;
 try{
  if(activeLive){
   const context=[state.view,state.round,state.scope,state.selectedSeason].join(':');
   try{
    const pulse=await api('/live/pulse',{});
    // Scores, minutes and pick audits are globally versioned. No need to fetch and
    // re-render hundreds of rows on every player's 15-second tick when unchanged.
    const unchanged=!force&&pulse.revision&&pulse.revision===lastLiveUiRevision&&context===lastLiveUiContext&&Date.now()-lastLiveUiFull<90000;
    lastLiveUiRevision=pulse.revision||null;lastLiveUiContext=context;
    if(unchanged)return;
   }catch(e){console.warn('KZM live pulse:',e?.message||e);}
  }
  await load(state.view,true);
  if(activeLive)lastLiveUiFull=Date.now();
 }finally{state.liveRefreshing=false;}
}
setInterval(liveRefreshTick,15000);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){updateRoundCountdown();liveRefreshTick(true);}});

function doubleBadge(p,label='x2 DOUBLE'){
 const raw=p?.points,points=typeof raw==='number'||(typeof raw==='string'&&raw.trim()!=='')?Number(raw):NaN;
 const settled=p?.settled===true||p?.settled===1;
 const outcome=settled&&Number.isFinite(points)&&points>=0?(points>0?'hit':'miss'):'pending';
 const description=outcome==='hit'?`Pogođeni DOUBLE · ${points} bodova`:outcome==='miss'?'Promašeni DOUBLE · 0 bodova':'DOUBLE · čeka ishod';
 const accessibleLabel=label==='x2 DOUBLE'?description:`${label} · ${description}`;
 return `<span class="double-result double-${outcome}" title="${attr(description)}" aria-label="${attr(accessibleLabel)}">${esc(label)}</span>`;
}

function fixtureHtml(f,p){const mine=p&&(p.team_id===f.home_id||p.team_id===f.away_id);const live=String(f.status)==='IN_PLAY';const timer=live?(Number.isInteger(f.live_minute)&&f.live_minute>=0?'LIVE '+f.live_minute+"'":'LIVE'):f.kickoff?formatTime(f.kickoff):f.status;return `<div class="fixture ${mine?'my-fixture':''}"><div class="home">${esc(f.home_name)}${clubBadge(f.home_name,'fixture-badge')}</div><div class="score">${score(f)}<small>${esc(timer)}</small></div><div class="away">${clubBadge(f.away_name,'fixture-badge')}${esc(f.away_name)}</div></div>`;}
function pickedMatchVisual(p,fx){
 if(!fx)return '<p class="fine">Podaci o utakmici još nisu dostupni.</p>';
 const team=(name,id)=>`<div class="pick-match-club ${String(id)===String(p.team_id)?'is-picked':''}" title="${attr(name)}" aria-label="${attr(name)}${String(id)===String(p.team_id)?' - tvoj odabir':''}">${clubBadge(name,'pick-match-crest')||'<span class="pick-match-fallback">'+esc(name.slice(0,3).toUpperCase())+'</span>'}${String(id)===String(p.team_id)?'<span class="pick-match-chosen">✓</span>':''}</div>`;
 const date=fx.kickoff?new Intl.DateTimeFormat('hr-HR',{timeZone:'Europe/Zagreb',day:'numeric',month:'short'}).format(new Date(Number(fx.kickoff)*1000)):'Termin nije poznat';
 const time=fx.kickoff?new Intl.DateTimeFormat('hr-HR',{timeZone:'Europe/Zagreb',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(Number(fx.kickoff)*1000)):'–';
 const hasScore=fx.home_score!==null&&fx.home_score!==undefined&&fx.away_score!==null&&fx.away_score!==undefined;
 const live=String(fx.status)==='IN_PLAY';
 const finished=['FINISHED','AWARDED'].includes(String(fx.status));
 const matchLabel=live?(Number.isInteger(fx.live_minute)&&fx.live_minute>=0?'LIVE '+fx.live_minute+"'":'LIVE'):finished?'KRAJ':hasScore?'REZULTAT':'POČETAK';
 return `<div class="pick-match-visual" aria-label="Utakmica ${attr(fx.home_name)} protiv ${attr(fx.away_name)}">
 <div class="pick-match-date">${esc(date)}</div>
 <div class="pick-match-row">${team(fx.home_name,fx.home_id)}<div class="pick-match-center"><span class="pick-match-time">${hasScore?esc(score(fx)):esc(time)}</span><span class="pick-match-vs">${esc(matchLabel)}</span></div>${team(fx.away_name,fx.away_id)}</div>
 <div class="pick-match-caption"><span class="pick-match-dot"></span>Označeni grb je tvoj odabir</div>
 </div>`;
}
function pickSummary(p,d){
 if(!p)return '';
 const fx=d.fixtures.find(f=>String(f.home_id)===String(p.team_id)||String(f.away_id)===String(p.team_id));
 return `<div class="selected-summary"><div class="pick-status-row"><span class="pick-status-label">Tvoj odabir</span><div class="pick-status-right">${p.is_double?doubleBadge(p):''}<span class="pick-earned-points">${p.points??'–'} <small>bodova</small></span></div></div>${pickedMatchVisual(p,fx)}</div>`;
}
function savedOpenPick(p,d){
 if(!p)return '';
 const fx=d.fixtures.find(f=>String(f.home_id)===String(p.team_id)||String(f.away_id)===String(p.team_id));
 return `<div class="selected-summary"><div class="pick-status-row"><span class="pick-status-label"><span class="pick-saved-indicator"></span> Spremljeno</span>${p.is_double?doubleBadge({...p,settled:false}):''}</div>${pickedMatchVisual(p,fx)}<button type="button" class="secondary full pick-change-button" data-action="change-pick">PROMIJENI PICK</button></div>`;
}
function roundPickStats(d){
 if(!d?.round?.revealed)return [];
 const counts=new Map();
 for(const x of d.players||[]){if(!x.pick?.team_name)continue;const k=clubKey(x.pick.team_name);const cur=counts.get(k)||{name:x.pick.team_name,count:0};cur.count++;counts.set(k,cur);}
 return [...counts.values()].sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name,'hr'));
}
function renderRoundPickStats(d){
 if(!d?.round?.revealed)return '';
 const rows=roundPickStats(d);if(!rows.length)return '';
 const max=Math.max(1,...rows.map(x=>x.count));const total=rows.reduce((n,x)=>n+x.count,0);
 return `<div class="card"><div class="card-head"><h2>Statistika odabira</h2><span class="pill">${total} pickova</span></div><p class="fine">Dostupno nakon zaključavanja kola.</p><div class="pick-stats-list">${rows.map(x=>`<div class="pick-stat-row"><div class="pick-stat-club">${clubBadge(x.name,'sm')}<span>${esc(x.name)}</span></div><div class="pick-stat-track"><span style="width:${Math.round(100*x.count/max)}%"></span></div><div class="pick-stat-count">${x.count}</div></div>`).join('')}</div></div>`;
}
function roundComplete(d){
 return !!(d?.round?.revealed&&(d.fixtures||[]).length&&(d.fixtures||[]).every(f=>['FINISHED','AWARDED'].includes(String(f.status||'').toUpperCase())&&f.home_score!==null&&f.home_score!==undefined&&f.away_score!==null&&f.away_score!==undefined));
}
function roundTopScorers(d){
 if(!roundComplete(d))return null;
 const valid=(d.players||[]).filter(x=>x.chosen&&x.pick&&x.pick.points!==null&&x.pick.points!==undefined&&!Number.isNaN(Number(x.pick.points)));
 if(!valid.length)return null;
 const max=Math.max(...valid.map(x=>Number(x.pick.points)));return {points:max,names:valid.filter(x=>Number(x.pick.points)===max).map(x=>x.name)};
}
function renderRoundTopScorers(d){
 const top=roundTopScorers(d);if(!top||!top.names.length)return '';
 const label=top.names.length===1?'Pobjednik kola':'Pobjednici kola';
 return `<div class="round-top-scorer"><div class="round-top-scorer-icon">🏆</div><div class="round-top-scorer-main"><div class="round-top-scorer-label">${label}</div><div class="round-top-scorer-name">${esc(top.names.join(', '))}</div></div><div class="round-top-scorer-points">${esc(top.points)}<span>bodova</span></div></div>`;
}
function roundZeroScorers(d){
 if(!roundComplete(d))return [];
 return (d.players||[]).filter(x=>x.chosen&&x.pick&&Number(x.pick.points)===0).map(x=>x.name);
}
function renderRoundPenas(d){
 const names=roundZeroScorers(d);if(!names.length)return '';
 const label=names.length===1?'Pena kola':'Pene kola';
 return `<div class="round-top-scorer"><div class="round-top-scorer-icon">🫏</div><div class="round-top-scorer-main"><div class="round-top-scorer-label">${label}</div><div class="round-top-scorer-name">${esc(names.join(', '))}</div></div><div class="round-top-scorer-points">0<span>bodova</span></div></div>`;
}
function closeWakeUpPopup(){const host=$('#wake-popup-host');if(host)host.innerHTML='';}
function showWakeUpPopup(message){
 const host=$('#wake-popup-host');if(!host)return;
 host.innerHTML=`<div class="wake-popup-backdrop"><div class="wake-popup" role="dialog" aria-modal="true" aria-label="Upozorenje za zadnje mjesto"><div class="wake-popup-icon">🫏</div><div class="wake-popup-title">${esc(message||'Magarac jedan probudi se!')}</div><button class="wake-popup-btn" type="button" data-action="close-wake">Dobro, dobro...</button></div></div>`;
}
function closeWinnerPopup(){const host=$('#winner-popup-host');if(host)host.innerHTML='';}
function winnerPopup(title,message,key){
 try{if(localStorage.getItem(key)==='1')return;localStorage.setItem(key,'1');}catch{}
 const host=$('#winner-popup-host');if(!host)return;
 host.innerHTML=`<div class="winner-popup-backdrop"><div class="winner-popup" role="dialog" aria-modal="true" aria-label="${attr(title)}"><div class="winner-popup-trophy">🏆</div><div class="winner-popup-title">${esc(title)}</div><div class="winner-popup-message">${message}</div><button class="winner-popup-btn" type="button" data-action="close-winner">Bravo!</button></div></div>`;
}
function showRoundWinnerPopup(d){
 const top=roundTopScorers(d);if(!top||!top.names.length)return;
 const names=top.names.join(', '),plural=top.names.length>1;
 winnerPopup(`${plural?'Pobjednici':'Pobjednik'} ${d.round.number}. kola`,plural?`Čestitamo, <strong>${esc(names)}</strong> su pobjednici kola s <strong>${esc(top.points)} bodova</strong>!`:`Čestitamo, <strong>${esc(names)}</strong> je pobjednik kola s <strong>${esc(top.points)} bodova</strong>!`,`kzm_round_winner_${d.round.number}_${top.names.join('|')}_${top.points}`);
}
function renderCycleWinner(d){
 const c=d.cycleInfo;if(!c)return '';
 if(!c.finished)return '';
 if(!c.winners?.length)return '';
 return `<div class="cycle-winner"><div class="cycle-winner-icon">🏆</div><div><div class="cycle-winner-kicker">Završen ${c.id}. krug</div><div class="cycle-winner-name">${c.winners.length>1?'Pobjednici':'Pobjednik'}: ${esc(c.winners.map(x=>x.name).join(', '))}</div></div><div class="cycle-winner-score">${esc(c.winners[0].points)}<span>bodova</span></div></div>`;
}
function showCycleWinnerPopup(d){
 const c=d.cycleInfo;if(!c?.finished||!c.winners?.length)return;
 const names=c.winners.map(x=>x.name),plural=names.length>1;
 winnerPopup(`${plural?'Pobjednici':'Pobjednik'} ${c.id}. kruga`,plural?`Čestitam, <strong>${esc(names.join(', '))}</strong>, vi niste magarci, pobijedili ste <strong>${c.id}. krug</strong>, POT je vaš!`:`Čestitam, <strong>${esc(names[0])}</strong>, ti nisi magarac, pobijedio si <strong>${c.id}. krug</strong>, POT je tvoj!`,`kzm_cycle_winner_${c.id}_${names.join('|')}_${c.winners[0].points}`);
}
function opposingPickPlayerIds(d){
 // An opponent is a player who picked the other club in the same fixture.
 // Never calculate or render rival information before the round is revealed.
 const ids=new Set();
 if(!d?.round?.revealed)return ids;
 const byTeam=new Map();
 for(const player of d.players||[]){
  const teamId=player.pick?.team_id;
  if(teamId===null||teamId===undefined)continue;
  const key=String(teamId);
  if(!byTeam.has(key))byTeam.set(key,[]);
  byTeam.get(key).push(player.id);
 }
 for(const fixture of d.fixtures||[]){
  const home=byTeam.get(String(fixture.home_id))||[];
  const away=byTeam.get(String(fixture.away_id))||[];
  if(!home.length||!away.length)continue;
  // Rival highlights are private: only show opponents of the signed-in player's own pick.
  if(!d.myPick||![String(fixture.home_id),String(fixture.away_id)].includes(String(d.myPick.team_id)))continue;
  const myTeam=String(d.myPick.team_id);
  const opponents=myTeam===String(fixture.home_id)?away:home;
  for(const id of opponents)ids.add(id);
 }
 return ids;
}
function miniStandingsHtml(d){
 const all=d.miniStandings||[];
 const mine=all.findIndex(x=>x.mine);
 const start=Math.max(0,Math.min(all.length-5,mine-2));
 const nearby=all.slice(start,start+5);
 const rows=nearby.map(p=>`<div class="mini-ranking-row ${p.mine?'is-me':''}" aria-label="${attr(p.place+'. mjesto: '+p.name+', '+p.points+' bodova')}"><span class="mini-ranking-place">${Number(p.place)}.</span><span class="mini-ranking-name">${esc(p.name)}${p.mine?' <span class="mini-ranking-you">TI</span>':''}</span><strong class="mini-ranking-points">${Number(p.points)}</strong></div>`).join('');
 return `<div class="dashboard-tile dashboard-mini-ranking"><div class="mini-ranking-header"><span class="dashboard-label">Mini tablica · ${Number(d.round.cycle)}. krug</span><span class="mini-ranking-hint">Tvoje susjedstvo</span></div><div class="mini-ranking-list">${rows||'<span class="dashboard-caption">Nema poretka.</span>'}</div></div>`;
}
function mobileRoundDashboard(d){
 if(Number(d?.round?.number)!==Number(state.boot?.activeRound??state.boot?.currentRound))return '';
 return '<section class="mobile-dashboard" aria-label="Tvoje susjedstvo"><div class="dashboard-tiles">'+miniStandingsHtml(d)+'</div></section>';
}
function roundNavigationHtml(d){
 const cycles=state.boot.cycles||[],rounds=(state.boot.rounds||[]).filter(r=>Number(r.cycle)===Number(d.round.cycle));
 return `<div class="kzm-round-navigation"><h1 class="kzm-page-title kzm-home-brand"><img src="/icons/kzm-transparent-192.png" alt="" width="44" height="44"><span>Ko zadnji magarac</span></h1><div class="kzm-cycle-tabs" aria-label="Krugovi">${cycles.map(c=>`<button type="button" data-cycle="${Number(c.id)}" class="${Number(c.id)===Number(d.round.cycle)?'active':''}">${Number(c.id)}. krug</button>`).join('')}</div><div class="kzm-round-chips" aria-label="Kola u krugu">${rounds.map(r=>`<button type="button" data-round="${Number(r.number)}" class="${Number(r.number)===Number(d.round.number)?'active':''}" aria-pressed="${Number(r.number)===Number(d.round.number)}"><small>KOLO</small><strong>${Number(r.number)}</strong><i class="${roundStatus(r)}" title="${roundStatusLabel(r)}"></i></button>`).join('')}</div></div>`;
}
function pickEditorHtml(d,p,disabled){
 const current=p?.team_id||'',currentTeam=d.available.find(t=>String(t.id)===String(current))||teamById(current);
 const available=new Map((d.available||[]).map(t=>[String(t.id),t]));
 const inFixtures=new Set();
 const option=(id,name,away,hasFixture=true)=>{
  const t=available.get(String(id)),known=t||teamById(id);const allowed=!!t&&!disabled;
  const base=known?.base;
  const points=Number.isFinite(Number(base))&&base!==undefined?Number(base)+(away?1:0):null;
  return `<button type="button" class="team-picker-option kzm-team-choice ${String(current)===String(id)?'selected':''}" data-pick-team="${attr(id)}" data-pick-name="${attr(name)}" ${allowed?'':'disabled'}><span class="kzm-choice-logo">${clubBadge(name,'kzm-choice-crest')}</span><strong>${esc(name)}</strong><span class="kzm-choice-points">${points===null?'–':'+'+points}<span class="kzm-choice-unit"> bod.</span></span><small>${!allowed?'Iskorišteno u krugu':hasFixture?(away?'U gostima · remi +1':'Doma'):'Termin nije dostupan'}</small></button>`;
 };
 const games=(d.fixtures||[]).map(f=>{inFixtures.add(String(f.home_id));inFixtures.add(String(f.away_id));return `<article class="kzm-match-option"><div class="kzm-match-time">${esc(f.kickoff?formatTime(f.kickoff):'Termin nije poznat')}</div><div class="kzm-match-choices">${option(f.home_id,f.home_name,false)}${option(f.away_id,f.away_name,true)}</div></article>`;}).join('');
 const remaining=(d.available||[]).filter(t=>!inFixtures.has(String(t.id))).map(t=>option(t.id,t.name,false,false)).join('');
 const pending=(d.players||[]).filter(x=>!x.chosen&&!x.mine).length;
 return `<form id="pick-form"><input type="hidden" name="team" id="pick-team" value="${attr(current)}"><div class="team-picker-wrap">
 <p class="kzm-pick-intro">${p?'Odaberi novu ekipu za ovo kolo.':('Još nisi odabrao ekipu za ovo kolo.'+(pending?' '+pending+' drugih igrača još čeka.':''))}</p>
 <button type="button" class="team-picker-button primary full" data-action="team-picker" ${disabled?'disabled':''}><span class="team-picker-current" id="team-picker-current">${currentTeam?clubBadge(currentTeam.name,'sm')+`<span>${esc(currentTeam.name)}</span>`:'<span>ODABERI EKIPU</span>'}</span><span class="team-picker-arrow" aria-hidden="true">›</span></button>
 <div class="team-picker-menu kzm-team-sheet" id="team-picker-menu" role="dialog" aria-modal="true" aria-label="Odaberi ekipu"><button type="button" class="kzm-modal-backdrop" data-action="close-picker" aria-label="Zatvori"></button><div class="kzm-sheet-inner"><div class="kzm-sheet-handle"></div><div class="kzm-sheet-head"><div><h2>Odaberi ekipu · Kolo ${Number(d.round.number)}</h2><p>Dodirni klub za potvrdu. Prikazani bodovi vrijede za pobjedu. Zasivljeni klubovi nisu dostupni.</p></div><button type="button" class="kzm-close" data-action="close-picker" aria-label="Zatvori">×</button></div><div class="kzm-match-options">${games||'<p class="fine">Raspored još nije dostupan.</p>'}${remaining?'<h3>Ostale raspoložive ekipe</h3><div class="kzm-match-choices">'+remaining+'</div>':''}</div></div></div>
 <div class="kzm-pick-confirm" id="pick-confirm" role="dialog" aria-modal="true" aria-label="Potvrda odabira"><button type="button" class="kzm-modal-backdrop" data-action="back-to-picker" aria-label="Odaberi drugu ekipu"></button><div class="kzm-confirm-inner"><div class="kzm-confirm-head"><span>KOLO ${Number(d.round.number)} · TVOJ ODABIR</span><div id="kzm-confirm-logo"></div><h2 id="kzm-confirm-name"></h2><p id="kzm-confirm-opponent"></p></div><div class="kzm-confirm-body"><div class="kzm-confirm-points"><span>Bodovi za pobjedu</span><strong id="kzm-confirm-points">–</strong></div><label class="double-toggle kzm-double-line"><div><strong>DOUBLE ×2</strong><small>${d.doubleAvailable?'Jednom po krugu · još dostupan':'DOUBLE je već iskorišten u ovom krugu'}</small></div><input name="double" type="checkbox" ${p?.is_double?'checked':''} ${!d.doubleAvailable||disabled?'disabled':''}></label><button class="primary full" type="submit" ${disabled?'disabled':''}>POTVRDI EKIPU</button><button type="button" class="kzm-back-choice" data-action="back-to-picker">Odaberi drugu ekipu</button></div></div></div>
 </div>${p?'<button type="button" class="secondary full pick-cancel" data-action="cancel-pick-edit">ODUSTANI</button>':''}</form>`;
}
function updatePickConfirmation(){
 const d=state.roundData,form=$('#pick-form'),id=form?.elements.team?.value;
 if(!d||!form||!id)return;
 const t=(d.available||[]).find(x=>String(x.id)===String(id));if(!t)return;
 const f=(d.fixtures||[]).find(x=>String(x.home_id)===String(id)||String(x.away_id)===String(id));
 const away=f&&String(f.away_id)===String(id),base=Number(t.base)+(away?1:0);
 const points=base*(form.elements.double.checked?2:1);
 $('#kzm-confirm-logo').innerHTML=clubBadge(t.name,'kzm-confirm-crest');
 $('#kzm-confirm-name').textContent=t.name;
 $('#kzm-confirm-opponent').textContent=f?((away?'U gostima kod ':'Doma protiv ')+(away?f.home_name:f.away_name)+' · '+(f.kickoff?formatTime(f.kickoff):'termin nije poznat')):'Termin utakmice još nije dostupan.';
 $('#kzm-confirm-points').textContent='+'+points;
}
function showPickConfetti(){
 if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 const host=document.createElement('div');host.className='kzm-confetti';host.setAttribute('aria-hidden','true');
 for(let i=0;i<20;i++){const part=document.createElement('i');part.style.setProperty('--dx',Math.round(Math.cos(i*2.4)*160)+'px');part.style.setProperty('--dy',Math.round(Math.sin(i*2.4)*110-50)+'px');part.style.background=['#00ff85','#04f5ff','#e90052','#a44fbb'][i%4];host.appendChild(part);}
 document.body.appendChild(host);setTimeout(()=>host.remove(),950);
}
function centerRoundChip(strip){
 const chip=strip?.querySelector('button.active');if(!chip)return;
 const bounds=strip.getBoundingClientRect(),target=chip.getBoundingClientRect();
 strip.scrollLeft+=target.left+target.width/2-bounds.left-strip.clientLeft-strip.clientWidth/2;
}
window.addEventListener('resize',()=>{if(state.view==='round')centerRoundChip($('.kzm-round-chips'));});
function renderRound(d,silent=false){
 const previousStrip=$('.kzm-round-chips');
 const previousRound=previousStrip?.querySelector('button.active')?.dataset.round;
 const previousScroll=previousStrip?.scrollLeft;
 const p=d.myPick,disabled=d.round.locked||state.boot.settings.picks_enabled!=='1';
 let pick='';
 if(!d.round.locked){
  if(p&&state.editingPick!==d.round.number){pick+=savedOpenPick(p,d);}
  else{
   if(disabled)pick+=`<p class="muted">Administrator još nije omogućio spremanje odabira.</p>`;
   pick+=pickEditorHtml(d,p,disabled);
  }
 }else if(p){pick+=pickSummary(p,d);}
 else pick+='<p class="muted">Nema spremljenog odabira.</p>';

 const fixtures=d.fixtures.map(f=>fixtureHtml(f,p)).join('');
 const notPicked=d.players.filter(x=>!x.chosen);
 let right='';
 if(d.round.revealed){
  const opponents=opposingPickPlayerIds(d);
  const picksTable=d.players.map(x=>`<tr class="${x.mine?'me':''} ${opponents.has(x.id)?'opposing-pick':''}"><td><strong>${esc(x.name)}</strong>${opponents.has(x.id)?' <span class="opposing-pick-label" title="Igra protiv ekipe koju je odabrao drugi igrač">PROTIV</span>':''}</td><td>${x.pick?teamPill(x.pick.team_name):'<span class="muted">Nije birao</span>'}</td><td>${x.pick?.is_double?doubleBadge(x.pick):'-'}</td><td class="points right">${x.pick?.points??'-'}</td></tr>`).join('');
  right+=`<div class="card"><div class="card-head"><h2>Odabiri igrača</h2><span class="pill">${d.players.filter(x=>x.chosen).length} pickova</span></div><p class="fine opposing-pick-note">Crveno su označeni samo tvoji izravni suparnici u ovom kolu. Ostali igrači ne vide te oznake.</p><div class="table-wrap"><table><thead><tr><th>Igrač</th><th>Odabir</th><th>DOUBLE</th><th class="right">Bodovi</th></tr></thead><tbody>${picksTable}</tbody></table></div></div>`;
  right+=renderRoundTopScorers(d);
  right+=renderRoundPenas(d);
 }
 right+=`<div class="card"><div class="card-head"><h2>Nisu birali</h2><span class="pill pink">${notPicked.length}</span></div><div class="not-picked">${notPicked.map(x=>`<span>${esc(x.name)}</span>`).join('')||'<div class="green">Svi su odabrali ✓</div>'}</div></div>`;
 right+=renderRoundPickStats(d);

 $('#main').innerHTML=roundNavigationHtml(d)+roundCountdownCard(d)+`<div class="grid"><div><div class="card"><div class="card-head"><h2>Tvoj odabir</h2><span class="badge ${d.round.locked?'lock':'open'}">${d.round.locked?'ZAKLJUČANO':'OTVORENO'}</span></div>${pick}</div>${mobileRoundDashboard(d)}<div class="card"><div class="card-head"><h2>Raspored</h2><span class="pill">${d.fixtures.length} utakmica</span></div><div class="fixtures">${fixtures||empty('Raspored nije uvezen.')}</div></div></div><div>${right}</div></div>`;
 const strip=$('.kzm-round-chips');
 if(strip&&silent&&Number(previousRound)===Number(d.round.number)&&previousScroll!=null)strip.scrollLeft=previousScroll;
 else centerRoundChip(strip);
 startRoundCountdown(d);
 if(roundComplete(d))setTimeout(()=>showRoundWinnerPopup(d),80);
}

function renderRules(){
 const season=Number(state.boot.season),label=season+'/'+String((season+1)%100).padStart(2,'0');
 const previousSeason=season-1,previousLabel=previousSeason+'/'+String(season%100).padStart(2,'0');
 const cycleRanges=state.boot.cycles.map(c=>`${Number(c.id)}. krug: ${Number(c.from)}.–${Number(c.to)}. kolo`).join(' · ');
 const ranking=getSeasonClubRanking(state.boot.teams||[],season),teams=ranking.rows;
 const teamRows=teams.map((t,i)=>`<tr class="${[6,11,16].includes(t.previousPosition)||t.promoted&&!teams[i-1]?.promoted?'rules-band-start':''}"><td>${t.previousPosition?`<strong>${Number(t.previousPosition)}.</strong>`:t.promoted?'<span class="rules-newcomer">Novi prvoligaš</span>':'–'}</td><td><span class="club-inline">${clubBadge(t.name,'sm')}<strong>${esc(t.name)}</strong></span></td><td class="points right">${Number(t.base)}</td><td class="points right">${Number(t.base)+1}</td></tr>`).join('');
 $('#main').innerHTML=hero('Pravila i bodovanje','Pravila igre i bodovi ekipa za sezonu '+label,'',season)+`<div class="rules-content">
  <section class="card"><h2>Kako se igra</h2><ol class="rules-list">
   <li><strong>Sezona ima 38 kola i četiri kruga.</strong> ${esc(cycleRanges)}.</li>
   <li>U svakom kolu biraš jednu ekipu. Istu ekipu smiješ odabrati samo jednom unutar istog kruga. U novom krugu sve su ekipe ponovno dostupne.</li>
   <li><strong>DOUBLE koristiš jednom po krugu.</strong> Njime udvostručuješ konačne bodove osvojene u odabranom kolu.</li>
   <li>Odabiri se zaključavaju <strong>dva sata prije prve utakmice kola</strong>.</li>
   <li>Prije zaključavanja tuđi odabiri i DOUBLE ostaju skriveni. Nakon zaključavanja vidljivi su odabiri svih igrača i njihov DOUBLE status.</li>
   <li>Registraciju novog igrača mora odobriti administrator. Igrač se uključuje tek od sljedećeg kruga.</li>
  </ol></section>
  <section class="card"><h2>Bodovanje utakmice</h2><div class="table-wrap"><table class="rules-table"><thead><tr><th scope="col">Rezultat ekipe</th><th scope="col">Kod kuće</th><th scope="col">U gostima</th></tr></thead><tbody>
   <tr><th scope="row">Pobjeda</th><td>Osnovni bodovi ekipe</td><td>Osnovni bodovi ekipe + 1</td></tr>
   <tr><th scope="row">Remi</th><td>0</td><td>1</td></tr>
   <tr><th scope="row">Poraz</th><td>0</td><td>0</td></tr>
  </tbody></table></div><p>DOUBLE množi konačni rezultat bodovanja s 2. Primjer: ekipa koja vrijedi 5 bodova za pobjedu u gostima donosi 6 bodova, odnosno 12 uz DOUBLE.</p><p class="double-legend" aria-label="Značenje boja za DOUBLE"><span class="double-result double-hit">Pogođeni DOUBLE</span> <span class="double-result double-miss">Promašeni DOUBLE</span> <span class="double-result double-pending">Čeka ishod</span></p></section>
  <section class="card"><h2>Poredak klubova i osnovni bodovi</h2><p>Osnovni bodovi za sezonu ${esc(label)} određuju se prema <strong>konačnom poretku Premier League iz sezone ${esc(previousLabel)}</strong>. Taj redoslijed ostaje isti tijekom cijele aktualne sezone.</p>
   <div class="table-wrap"><table class="rules-table rules-points-bands"><thead><tr><th scope="col">Plasman prošle sezone</th><th scope="col" class="right">Osnovni bodovi</th></tr></thead><tbody><tr><td>1.–5. mjesto</td><td class="points right">3</td></tr><tr><td>6.–10. mjesto</td><td class="points right">4</td></tr><tr><td>11.–15. mjesto</td><td class="points right">5</td></tr><tr><td>16.–17. mjesto</td><td class="points right">6</td></tr><tr><td>Tri nova prvoligaša · underdogovi</td><td class="points right">7</td></tr></tbody></table></div>
   <p>Novopridošli klubovi navedeni su na dnu. Osnovni bodovi vrijede za pobjedu kod kuće, a pobjeda u gostima donosi jedan bod više.</p>
   ${ranking.sourceUrl?'':`<p class="fine">Povijesni poredak klubova za ${esc(previousLabel)} još nije unesen.</p>`}
   ${teams.length?`<div class="table-wrap"><table class="rules-table rules-club-ranking"><thead><tr><th scope="col">Mjesto ${esc(previousLabel)}</th><th scope="col">Klub</th><th scope="col" class="right">Pobjeda doma</th><th scope="col" class="right">Pobjeda u gostima</th></tr></thead><tbody>${teamRows}</tbody></table></div>`:empty('Bodovi klubova trenutačno nisu dostupni.')}
   ${ranking.sourceUrl?`<p class="fine rules-source">Izvori: <a href="${attr(ranking.sourceUrl)}" target="_blank" rel="noopener noreferrer">konačna tablica Premier League ${esc(previousLabel)}</a> · <a href="${attr(ranking.promotionSourceUrl)}" target="_blank" rel="noopener noreferrer">novi prvoligaši ${esc(label)}</a>.</p>`:''}
  </section>
  <section class="card"><h2>Prošla sezona</h2><p>Pregledaj ukupni poredak igrača i osvojene bodove po krugovima.</p><div class="actions"><button type="button" class="secondary" data-view="archive">Poredak igrača ${esc(previousLabel)}</button><button type="button" class="small-btn" data-action="home">${Number(state.selectedSeason)!==season?'Vrati se u aktualnu sezonu':'Trenutno kolo'}</button></div></section>
 </div>`;
}
function renderArchive(d){
 const label=d.season+'/'+String((Number(d.season)+1)%100).padStart(2,'0');
 const opts=[['all','Ukupna tablica'],['1','1. krug'],['2','2. krug'],['3','3. krug'],['4','4. krug']];
 const picker='<div class="scope-wrap"><label>Prikaži arhivski poredak</label><select id="archive-scope" aria-label="Arhivski krug">'+opts.map(([v,n])=>`<option value="${v}" ${d.scope===v?'selected':''}>${n}</option>`).join('')+'</select></div>';
 const table=d.rows.length?`<div class="table-wrap"><table><thead><tr><th>#</th><th>Igrač</th><th class="right">Bodovi</th></tr></thead><tbody>${d.rows.map(r=>`<tr><td><span class="pos">${Number(r.place)}</span></td><td><strong>${esc(r.name)}</strong></td><td class="points right">${Number(r.points)}</td></tr>`).join('')}</tbody></table></div>`:empty('Za ovu sezonu i odabrani krug još nisu uneseni podaci sa starih fotografija.');
 $('#main').innerHTML=hero('Arhiva sezone '+label,'Povijesna tablica, odvojena od aktualnog natjecanja','ARHIVA')+picker+'<div class="card">'+table+'</div>';
}
function rankMovementBadge(row,comparison){
 const change=row.placeChange;
 if(!comparison||!Number.isInteger(change)||!Number.isInteger(row.previousPlace))return '<span class="place-change place-change-none" aria-label="Još nema usporedbe">–</span>';
 const label=change>0?'Napredak za '+change+' mjesta':change<0?'Pad za '+Math.abs(change)+' mjesta':'Bez promjene mjesta';
 const description=label+'. Prije '+Number(comparison.round)+'. kola: '+row.previousPlace+'. mjesto.';
 return `<span class="place-change ${change>0?'place-change-up':change<0?'place-change-down':'place-change-none'}" title="${attr(description)}" aria-label="${attr(description)}"><span aria-hidden="true">${change>0?'↑':change<0?'↓':'→'}</span>${change===0?'':`<small>${Math.abs(change)}</small>`}</span>`;
}
function pickFormDots(form){
 const entries=(form||[]).filter(x=>x.settled&&x.points!==null&&Number.isFinite(Number(x.points)));
 if(!entries.length)return '<span class="ranking-form-empty" aria-label="Još nema završenih pickova">–</span>';
 const dots=entries.map(x=>{
  const hit=Number(x.points)>0;
  const kind=hit&&x.double?'double':hit?'hit':'miss';
  const label=`Kolo ${Number(x.round)}: ${hit?'pogođeno':'promašeno'}${x.double?' (DOUBLE)':''}, ${Number(x.points)} bodova`;
  return `<span class="ranking-form-dot ranking-form-${kind}" title="${attr(label)}" aria-label="${attr(label)}"></span>`;
 }).join('');
 return `<div class="ranking-form-dots" aria-label="Pogodci i promašaji">${dots}</div>`;
}
let rankingAnimationRun=0,rankingAnimationBase=null,rankingAnimationShown=false;
function claimFirstRankingAnimation(silent,comparison){
 if(silent||rankingAnimationShown)return false;
 rankingAnimationShown=true;
 return !!comparison;
}
async function animateRankingRows(){
 const run=++rankingAnimationRun;
 const body=$('.ranking-table tbody');
 if(!body)return;
 const rows=rankingAnimationBase?.body===body?rankingAnimationBase.rows:Array.from(body.querySelectorAll('tr[data-previous-place]'));
 rankingAnimationBase={body,rows};
 for(const row of rows){row.getAnimations?.().forEach(x=>x.cancel());body.appendChild(row);}
 if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 const previous=rows.slice().sort((x,y)=>Number(x.dataset.previousPlace)-Number(y.dataset.previousPlace)||rows.indexOf(x)-rows.indexOf(y));
 if(previous.every((r,i)=>r===rows[i]))return;
 previous.forEach(row=>body.appendChild(row));
 const current=()=>run===rankingAnimationRun&&body.isConnected&&state.view==='results';
 for(let i=0;i<rows.length;i++){
  if(!current())return;
  const row=rows[i],at=body.children[i];
  if(row===at)continue;
  const before=new Map(Array.from(body.children,r=>[r,r.offsetTop]));
  body.insertBefore(row,at||null);
  const animations=[];
  row.classList.add('ranking-moving-up');
  row.style.position='relative';row.style.zIndex='5';
  try{
   for(const r of body.children){
    const dy=before.get(r)-r.offsetTop;
    if(!dy)continue;
    const primary=r===row;
    const animation=r.animate?.([{transform:'translateY('+dy+'px)'},{transform:'translateY(0)'}],{duration:primary?700:500,easing:'cubic-bezier(.22,.72,.25,1)'});
    if(animation)animations.push(animation.finished.catch(()=>{}));
   }
   await Promise.all(animations);
  }finally{
   row.classList.remove('ranking-moving-up');
   row.style.removeProperty('position');row.style.removeProperty('z-index');
  }
  if(!current())return;
  await new Promise(resolve=>setTimeout(resolve,80));
 }
}
function renderResults(d,silent=false){
 rankingAnimationRun++;rankingAnimationBase=null;
 const cycleBlock=renderCycleWinner(d);
 const paymentHtml=r=>(state.scope==='all'?[1,2,3,4]:[Number(state.scope)]).map(c=>`<span class="ranking-payment ${r.payments[c]===true?'is-paid':r.payments[c]===false?'is-unpaid':'is-unknown'}" title="${state.scope==='all'?c+'. krug · ':''}${r.payments[c]===true?'Plaćeno':r.payments[c]===false?'Nije plaćeno':'Nije označeno'}">${state.scope==='all'?'<small>K'+c+'</small>':''}${r.payments[c]===true?'DA':r.payments[c]===false?'NE':'–'}</span>`).join('');
 const rows=d.rows.map(r=>{
  const mine=r.id===state.boot.user.id;
  const doubles=(r.doubleRounds||[]).map(x=>doubleBadge(x,`Kolo ${x.round}`)).join(' ')||'<span class="muted">–</span>';
  const payment=mine||state.boot.user.admin?paymentHtml(r):'';
  return `<tr class="${mine?'me':''}" data-previous-place="${Number(r.previousPlace??r.place)}"><td class="ranking-col-place"><div class="table-position"><span class="pos ${d.cycleInfo?.finished&&r.place===1?'champ':''}">${r.place}</span>${rankMovementBadge(r,d.comparison)}</div></td>
  <td class="ranking-col-player"><div class="ranking-player-line"><strong>${esc(r.name)}</strong></div>${r.active?'':'<span class="ranking-inactive">Neaktivan</span>'}<div class="ranking-mobile-details"><span class="ranking-mobile-double">${doubles}</span><span class="ranking-mobile-payments">${payment}</span></div><div class="ranking-form-mobile">${pickFormDots(r.form)}</div></td>
  <td class="ranking-col-form">${pickFormDots(r.form)}</td><td class="ranking-col-double">${doubles}</td><td class="ranking-col-payment"><div class="ranking-payments">${payment}</div></td><td class="ranking-col-points points right"><strong>${Number(r.points)}</strong><small class="ranking-points-unit">bod.</small></td></tr>`;
 }).join('');
 $('#main').innerHTML=hero('Tablica',state.scope==='all'?'Ukupni poredak cijele sezone':`Poredak ${state.scope}. kruga`)+scopeSelect()+cycleBlock+`<div class="card cycle-results-card"><div class="card-head"><h2>${state.scope==='all'?'Ukupna tablica':(d.cycleInfo?.finished?'Rezultat '+state.scope+'. kruga':state.scope+'. krug')}</h2>${state.scope!=='all'?`<span class="pill ${d.cycleInfo?.finished?'green':''}">Kola ${d.cycleInfo?.from||''}–${d.cycleInfo?.to||''}</span>`:''}</div><div class="table-wrap ranking-table-wrap"><table class="ranking-table"><thead><tr><th class="ranking-col-place">Mjesto</th><th class="ranking-col-player">Igrač</th><th class="ranking-col-form">Forma</th><th class="ranking-col-double">DOUBLE (kolo)</th><th class="ranking-col-payment">Uplata${state.scope==='all'?' K1 / K2 / K3 / K4':''}</th><th class="ranking-col-points right">Bodovi</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
 if(claimFirstRankingAnimation(silent,d.comparison)){
  const run=rankingAnimationRun;
  requestAnimationFrame(()=>{if(run===rankingAnimationRun&&state.view==='results')animateRankingRows();});
 }
 if(d.cycleInfo?.finished)setTimeout(()=>showCycleWinnerPopup(d),80);
}
function renderPersonalStats(rows){
 const stats=calculatePersonalStats(rows),percent=value=>value===null?'–':new Intl.NumberFormat('hr-HR',{maximumFractionDigits:1}).format(value)+' %';
 const clubRounds=name=>rows.filter(r=>r.team_name===name&&(r.settled===true||r.settled===1)&&r.points!=null&&Number(r.points)>0).map(r=>Number(r.round_no)).filter(n=>Number.isInteger(n)&&n>0).sort((a,b)=>a-b);
 const clubRoundLabel=name=>{const rounds=clubRounds(name);return rounds.length?(rounds.length===1?'Kolo ':'Kola ')+rounds.join(', '):'';};
 const bestClubCard='<article class="personal-stat"><h3>'+(stats.bestClubs.length>1?'Klubovi s najviše bodova':'Klub s najviše bodova')+'</h3><div class="personal-stat-value personal-best-clubs">'+(stats.bestClubs.length?stats.bestClubs.map(c=>'<div class="personal-best-club" title="'+attr(c.name)+'" aria-label="'+attr(c.name+': '+c.points+' bodova')+'">'+(clubBadge(c.name,'personal-club-crest')||'<span class="personal-club-fallback">'+esc(c.name)+'</span>')+'<div class="personal-best-club-info"><strong>'+Number(c.points)+' <small>bod.</small></strong><span class="personal-best-club-round">'+esc(clubRoundLabel(c.name))+'</span></div></div>').join(''):'–')+'</div></article>';
 const statCard=(label,value,detail)=>`<article class="personal-stat"><h3>${esc(label)}</h3><div class="personal-stat-value">${esc(value)}</div><p>${esc(detail)}</p></article>`;
 return `<section class="card personal-stats-card"><div class="card-head"><h2>Moja statistika</h2><span class="pill">${state.scope==='all'?'Cijela sezona':Number(state.scope)+'. krug'}</span></div><p class="fine">${stats.settledPicks} završenih odabira · ${stats.pendingPicks} čeka ishod · ${stats.confirmedPoints} potvrđenih bodova</p><div class="personal-stat-grid">`+
  statCard('Pobjede / Remi / Bez bodova',stats.settledPicks?stats.hits+' / '+stats.draws+' / '+stats.misses:'–',stats.settledPicks?percent(stats.hitRate)+' pobjeda':'Još nema završenih odabira.')+
  bestClubCard+
  '</div><p class="fine personal-stats-note">P / R / B = pobjede / gostujući remiji / bez bodova. Odabiri koji čekaju ishod nisu uključeni.</p></section>';
}
function renderMine(d){
 const rows=d.rows.filter(r=>state.scope==='all'||r.cycle===Number(state.scope));
 $('#main').innerHTML=hero('Statistika','Tvoji rezultati po krugu ili za cijelu sezonu')+scopeSelect()+`<div class="card"><div class="card-head"><h2>Povijest odabira</h2></div><div class="table-wrap"><table><thead><tr><th>Kolo</th><th>Ekipa</th><th>DOUBLE</th><th>Rezultat</th><th class="right">Bodovi</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${r.round_no}</td><td>${teamPill(r.team_name)}</td><td>${r.is_double?doubleBadge(r,'x2'):'-'}</td><td>${r.home_score===null||r.home_score===undefined?'-':r.home_score+' : '+r.away_score}</td><td class="points right">${r.points??'-'}</td></tr>`).join('')}</tbody></table></div>${rows.length?'':empty('Nema odabira za ovaj prikaz.')}</div>`+renderPersonalStats(rows);
}
function renderStats(d){const max=Math.max(1,...d.rows.map(r=>r.count));$('#main').innerHTML=hero('Statistika odabira klubova','Koliko je puta koji klub biran')+scopeSelect()+`<div class="card"><div class="pick-stats-list">${d.rows.map(r=>`<div class="pick-stat-row"><div class="pick-stat-club">${clubBadge(r.name,'sm')}<span>${esc(r.name)}</span></div><div class="pick-stat-track"><span style="width:${Math.round(100*r.count/max)}%"></span></div><div class="pick-stat-count">${r.count}</div></div>`).join('')||empty('Jos nema odabira u zakljucanim kolima.')}</div></div>`;}
function renderStandings(d){$('#main').innerHTML=hero('Premier League uzivo','Poredak iz spremljenih zavrsenih utakmica')+`<div class="card"><div class="table-wrap"><table><thead><tr><th>#</th><th>Klub</th><th>Od.</th><th>P</th><th>N</th><th>I</th><th>Golovi</th><th>GR</th><th class="right">Bodovi</th></tr></thead><tbody>${d.rows.map(r=>`<tr><td><span class="pos">${r.place}</span></td><td><span class="club-inline">${clubBadge(r.name,'sm')}<strong>${esc(r.name)}</strong></span></td><td>${r.played}</td><td>${r.wins}</td><td>${r.draws}</td><td>${r.losses}</td><td>${r.gf}:${r.ga}</td><td>${r.gf-r.ga}</td><td class="points right">${r.points}</td></tr>`).join('')}</tbody></table></div><p class="fine">${esc(d.notice)}</p></div>`;}
function adminPickEntry(playerId,round){return (state.admin?.picks||[]).find(p=>p.player_id===playerId&&Number(p.round_no)===Number(round))||null;}
function syncAdminPickEditor(){
 const f=$('#admin-pick-form');if(!f||!state.admin)return;
 const players=state.admin.players||[];
 if(!state.adminPickPlayerId||!players.some(p=>p.id===state.adminPickPlayerId))state.adminPickPlayerId=players[0]?.id||'';
 if(!state.adminPickRound)state.adminPickRound=state.boot?.currentRound||1;
 f.elements.playerId.value=state.adminPickPlayerId;
 f.elements.round.value=String(state.adminPickRound);
 const p=adminPickEntry(state.adminPickPlayerId,state.adminPickRound);
 f.elements.teamId.value=p?.team_id||'';
 f.elements.double.checked=!!p?.is_double;
 const player=players.find(x=>x.id===state.adminPickPlayerId);
 const info=$('#admin-pick-current');
 if(info)info.innerHTML=p?`Trenutno: <strong>${esc(player?.name||'Igrač')}</strong> / ${state.adminPickRound}. kolo / ${teamPill(p.team_name)}${p.is_double?' '+doubleBadge(p):''}`:`Trenutno: <strong>${esc(player?.name||'Igrač')}</strong> nema spremljen pick u ${state.adminPickRound}. kolu.`;
 const del=$('[data-action="admin-delete-pick"]');if(del)del.disabled=!p;
}
function raceClock(s){return s?new Intl.DateTimeFormat('hr-HR',{timeZone:'Europe/Zagreb',hour:'2-digit',minute:'2-digit',second:'2-digit'}).format(new Date(Number(s)*1000)):'-';}
function sourceRaceHtml(d){
 const rows=(d.sourceRace||[]).filter(r=>r.source==='ESPN'||r.source==='Rezultati.com');
 const groups=new Map();
 for(const r of rows){
  if(r.home_score===null||r.away_score===null)continue;
  const t=Number(r.observed_at)||0;
  const key=`${r.fixture_id}|${r.home_score}:${r.away_score}`;
  let g=groups.get(key);
  if(!g){g={fixture_id:r.fixture_id,home_name:r.home_name,away_name:r.away_name,score:`${r.home_score}:${r.away_score}`,sources:{},first:t};groups.set(key,g);}
  g.first=Math.min(g.first,t);
  if(!g.sources[r.source]||t<g.sources[r.source])g.sources[r.source]=t;
 }
 const list=[...groups.values()].sort((a,b)=>b.first-a.first).slice(0,30);
 let espnWins=0,rezultatiWins=0,ties=0;
 const body=list.map(g=>{
  const e=g.sources.ESPN||null,r=g.sources['Rezultati.com']||null;
  let verdict='Čeka drugi izvor';
  if(e&&r){const delta=r-e;if(delta===0){ties++;verdict='Isti trenutak';}else if(delta>0){espnWins++;verdict=`ESPN ranije ${delta} s`;}else{rezultatiWins++;verdict=`Rezultati.com ranije ${Math.abs(delta)} s`;}}
  return `<tr><td><strong>${esc(g.home_name)} – ${esc(g.away_name)}</strong></td><td><strong>${esc(g.score)}</strong></td><td>${raceClock(e)}</td><td>${raceClock(r)}</td><td>${esc(verdict)}</td></tr>`;
 }).join('');
 const status=Number(d.sourceRaceActive||0)>0?'LIVE PRAĆENJE':'ČEKA UTAKMICU';
 return `<div class="card" data-admin-panel="source-race"><div class="card-head"><h2>ESPN vs. Rezultati.com</h2><span class="pill ${Number(d.sourceRaceActive||0)>0?'green':''}">${status}</span></div>
 <p class="fine">Oba izvora provjeravaju se tijekom utakmice. Prikazano vrijeme je trenutak kada je KZM prvi put zaprimio pojedini rezultat, a ne službeno vrijeme gola. KZM preuzima prvu korisnu promjenu rezultata od bržeg izvora. Ako prvi izvor još prikazuje stari rezultat, koristi promjenu drugog. Jednakost znači isti zabilježeni sekund.</p>
 <div class="source-race-totals"><span><strong>ESPN prvi: ${espnWins}</strong></span><span><strong>Rezultati.com prvi: ${rezultatiWins}</strong></span><span>Istodobno: ${ties}</span></div>
 ${d.sourceRaceEspnError?`<div class="error">ESPN: ${esc(d.sourceRaceEspnError)}</div>`:''}
 ${d.sourceRaceRezultatiError?`<div class="error">Rezultati.com: ${esc(d.sourceRaceRezultatiError)}</div>`:''}
 <div class="table-wrap"><table><thead><tr><th>Utakmica</th><th>Rezultat</th><th>ESPN</th><th>Rezultati.com</th><th>Tko je prvi?</th></tr></thead><tbody>${body||'<tr><td colspan="5">Još nema usporedivih promjena rezultata. Podaci će se pojaviti tijekom utakmica.</td></tr>'}</tbody></table></div></div>`;
}

function registrationCycleText(c){return c?`${Number(c)}. krug`:'sljedeća sezona';}
function adminFormOpen(){return !!($('#password-dialog')?.open||$('#main details[data-admin-panel][open] form'));}
function rememberAdminPanels(view){
 if(!['admin','system'].includes(view)||state.adminPanelView!==view){state.adminPanelView=['admin','system'].includes(view)?view:null;state.adminOpenPanels=[];return;}
 const panels=document.querySelectorAll('#main details[data-admin-panel]');
 if(panels.length)state.adminOpenPanels=[...panels].filter(panel=>panel.open).map(panel=>panel.dataset.adminPanel);
}
function collapseAdminPanels(view){
 const main=$('#main');
 main.querySelectorAll('.card[data-admin-panel]').forEach(card=>{
  const title=card.querySelector(':scope > h2, :scope > .card-head > h2, :scope > strong');
  if(!title)return;
  const panel=document.createElement('details'),summary=document.createElement('summary'),body=document.createElement('div');
  panel.className=card.className+' admin-panel';panel.dataset.adminPanel=card.dataset.adminPanel;
  panel.dataset.adminGroup=card.parentElement.closest('[data-admin-panel]')?.dataset.adminPanel||view;
  panel.setAttribute('name','kzm-admin-'+panel.dataset.adminGroup);
  summary.className='admin-panel-summary';body.className='admin-panel-body';
  const heading=document.createElement('h2');heading.textContent=title.textContent;summary.append(heading);title.remove();
  const head=card.querySelector(':scope > .card-head');
  if(head){head.querySelectorAll(':scope > .pill, :scope > .badge').forEach(badge=>summary.append(badge));if(!head.children.length)head.remove();}
  while(card.firstChild)body.append(card.firstChild);
  panel.append(summary,body);panel.open=state.adminOpenPanels.includes(panel.dataset.adminPanel);card.replaceWith(panel);
  panel.addEventListener('toggle',()=>{
   if(!panel.isConnected)return;
   if(panel.open){main.querySelectorAll('details[data-admin-panel]').forEach(other=>{if(other!==panel&&other.dataset.adminGroup===panel.dataset.adminGroup)other.open=false;});}
   else panel.querySelectorAll('details').forEach(child=>{child.open=false;});
   rememberAdminPanels(view);
  });
 });
}
function registrationRequestCard(d){
 const rows=(d.registrations||[]).filter(r=>r.status!=='active').sort((a,b)=>(Number(b.requestedAt||0)-Number(a.requestedAt||0))||String(a.name).localeCompare(String(b.name),'hr'));
 const pending=rows.filter(r=>r.status==='pending').length,approved=rows.filter(r=>r.status==='approved').length;
 const body=rows.map(r=>{
  const status=r.status==='pending'?'<span class="pill pink">ČEKA ODOBRENJE</span>':r.status==='approved'?`<span class="pill green">ODOBREN · ${esc(registrationCycleText(r.eligibleCycle))}</span>`:'<span class="pill">ODBIJEN</span>';
  const approveText=r.status==='rejected'?'PONOVNO ODOBRI':'ODOBRI';
  return `<tr><td><strong>${esc(r.name)}</strong></td><td>${status}</td><td>${esc(registrationCycleText(r.eligibleCycle))}</td><td>${r.requestedAt?formatTime(r.requestedAt):'-'}</td><td><div class="actions"><button class="small-btn" data-reg-approve="${attr(r.playerId)}" ${r.status==='approved'?'disabled':''}>${approveText}</button><button class="small-btn danger" data-reg-reject="${attr(r.playerId)}" ${r.status==='rejected'?'disabled':''}>ODBIJ</button></div></td></tr>`;
 }).join('');
 return `<div class="card" data-admin-panel="registration-requests"><div class="card-head"><h2>Zahtjevi za registraciju</h2><span class="pill ${pending?'pink':approved?'green':''}">${pending} čeka · ${approved} odobreno</span></div><p class="fine"><strong>Nitko tko se sam registrira ne može odmah igrati.</strong> Prvo moraš odobriti zahtjev. I nakon odobrenja igrač ostaje neaktivan do sljedećeg kruga; sustav ga automatski aktivira tek kada završi prethodni krug. Odbijeni zahtjev nema pristup igri.</p><div class="table-wrap"><table><thead><tr><th>Igrač</th><th>Status</th><th>Najraniji ulazak</th><th>Zahtjev</th><th>Odluka</th></tr></thead><tbody>${body||'<tr><td colspan="5">Nema zahtjeva na čekanju.</td></tr>'}</tbody></table></div></div>`;
}
function pushDiagnosticsHtml(){
 const rows=state.pushDiagnostics;
 const head=`<div class="card-head"><h2>Push obavijesti</h2><button class="small-btn" data-action="push-diagnostics">PROVJERI PRETPLATE</button></div>`;
 if(!rows)return `<div class="card" data-admin-panel="push-notifications">${head}<p class="fine">Provjera cita OneSignal stanje po KZM external ID-u. Ne salje obavijest i ne mijenja pretplate.</p><div class="empty">Klikni PROVJERI PRETPLATE da vidis tko stvarno ima aktivan push uredjaj povezan s KZM racunom.</div></div>`;
 const ok=rows.filter(x=>Number(x.enabledPush)>0).length;
 const body=rows.map(x=>{const good=Number(x.enabledPush)>0,status=x.error?`<span class="pill pink">GRESKA</span>`:good?`<span class="pill green">${x.enabledPush} AKTIVAN</span>`:`<span class="pill">NEMA AKTIVNOG</span>`;const note=x.error?esc(x.error):x.found?`${Number(x.totalPush||0)} push zapisa${x.types?.length?` · ${esc(x.types.join(', '))}`:''}`:'External ID nije pronadjen u OneSignalu';return `<tr><td><strong>${esc(x.name)}</strong></td><td>${status}<div class="fine">${note}</div></td><td>${good?`<button class="small-btn" data-push-test-player="${attr(x.playerId)}">TEST</button>`:'-'}</td></tr>`;}).join('');
 return `<div class="card" data-admin-panel="push-notifications">${head}<p class="fine"><strong>${ok}/${rows.length}</strong> aktivnih igraca trenutno ima barem jednu aktivnu OneSignal push pretplatu povezanu s KZM external ID-em.</p><div class="table-wrap"><table><thead><tr><th>Igrac</th><th>OneSignal</th><th>Test</th></tr></thead><tbody>${body}</tbody></table></div></div>`;
}

function pickFailuresHtml(d){
 const items=Array.isArray(d.pickFailures)?d.pickFailures:[];
 const rows=items.map(x=>`<tr><td>${formatTime(x.createdAt)}</td><td><strong>${esc(x.player)}</strong></td><td>${x.round===null?'–':Number(x.round)+'.'}</td><td>${esc(x.reason)}</td><td>${Number(x.status)}</td></tr>`).join('');
 return `<div class="card" data-admin-panel="pick-failures"><div class="card-head"><h2>Neuspjela spremanja pickova</h2><span class="pill ${items.length?'pink':''}">${items.length} zapisa</span></div>
 <p class="fine">Zadnjih 100 odbijenih pokušaja koje je zaprimio server. Bilježi se igrač, kolo, vrijeme i razlog. PIN-ovi i podaci prijave ne spremaju se. Ako zahtjev zbog prekida veze nije stigao do servera, ne može se pojaviti ovdje. Evidencija počinje od uvođenja ove funkcije.</p>
 <div class="table-wrap"><table><thead><tr><th>Vrijeme</th><th>Igrač</th><th>Kolo</th><th>Razlog</th><th>HTTP</th></tr></thead><tbody>${rows||'<tr><td colspan="5">Nema zabilježenih odbijenih spremanja.</td></tr>'}</tbody></table></div></div>`;
}
function renderAdmin(){
 rememberAdminPanels('admin');
 const d=state.admin;
 const players=d.players||[],teams=(state.boot?.teams||[]).slice().sort((x,y)=>x.name.localeCompare(y.name,'hr'));
 const regByPlayer=new Map((d.registrations||[]).map(r=>[r.playerId,r])),pickPlayers=players.filter(p=>p.active||!regByPlayer.has(p.id));
 if(!state.adminPickPlayerId||!pickPlayers.some(p=>p.id===state.adminPickPlayerId))state.adminPickPlayerId=pickPlayers[0]?.id||'';
 if(!state.adminPickRound)state.adminPickRound=state.boot?.currentRound||1;
 const playerOptions=pickPlayers.map(p=>`<option value="${attr(p.id)}">${esc(p.name)}${p.active?'':' (neaktivan)'}</option>`).join('');
 const roundOptions=Array.from({length:38},(_,i)=>i+1).map(n=>`<option value="${n}">${n}. kolo</option>`).join('');
 const teamOptions='<option value="">Odaberi ekipu</option>'+teams.map(t=>`<option value="${attr(t.id)}">${esc(t.name)}</option>`).join('');
 const activePlayers=players.filter(p=>p.active).length,regState=d.registration||{},occupiedPlayers=Number(regState.occupiedPlayers??activePlayers),maxPlayers=Math.max(occupiedPlayers,Number(d.settings.max_players||40)),registrationOpen=d.settings.registration_open!=='0';
 const playerRows=players.map(p=>{const rr=regByPlayer.get(p.id),tag=rr&&!p.active?(rr.status==='pending'?' <span class="pill pink">ČEKA ODOBRENJE</span>':rr.status==='approved'?` <span class="pill green">ODOBREN ZA ${esc(registrationCycleText(rr.eligibleCycle))}</span>`:rr.status==='rejected'?' <span class="pill">ODBIJEN</span>':''):'';const activeButton=p.is_admin?'':rr&&!p.active?'':`<button class="small-btn ${p.active?'danger':''}" data-active="${esc(p.id)}">${p.active?'Deaktiviraj':'Aktiviraj'}</button>`;return `<tr class="${!p.active?'inactive':''}"><td><strong>${esc(p.name)}</strong>${p.is_admin?' <span class="pill">ADMIN</span>':''}${tag}</td>${[1,2,3,4].map(c=>`<td><button class="pay ${p.payments[c]===true?'yes':p.payments[c]===false?'no':'unknown'}" data-pay="${esc(p.id)}" data-pay-cycle="${c}">${p.payments[c]===true?'PLACENO':p.payments[c]===false?'NEPLACENO':'NIJE OZNACENO'}</button></td>`).join('')}<td><div class="actions"><button class="small-btn" data-password="${esc(p.id)}">PIN</button>${activeButton}</div></td></tr>`;}).join('');
 $('#main').innerHTML=hero('Admin postavke','Klikni naslov odjeljka koji želiš otvoriti.','SAMO ADMIN')+
 `<div class="card" data-admin-panel="registration-settings"><div class="card-head"><h2>Registracija i limit igrača</h2><span class="pill ${registrationOpen?'green':''}">${occupiedPlayers} / ${maxPlayers}</span></div>
  <form id="registration-settings-form" class="form-grid">
   <label>Registracija<select name="registrationOpen"><option value="1" ${registrationOpen?'selected':''}>OTVORENA</option><option value="0" ${!registrationOpen?'selected':''}>ZATVORENA</option></select></label>
   <label>Limit igrača<input name="maxPlayers" type="number" min="${occupiedPlayers}" max="200" value="${maxPlayers}" required></label>
   <div><label>&nbsp;</label><button class="primary full" type="submit">SPREMI REGISTRACIJU</button></div>
  </form><p class="fine">Limit uključuje aktivne igrače i odobrene igrače koji čekaju početak sljedećeg kruga. Neodobreni zahtjevi ne zauzimaju mjesto i nikad ne daju trenutačan pristup igri.</p></div>`+
 registrationRequestCard(d)+
 pickFailuresHtml(d)+
 `<div class="card" data-admin-panel="archive-import"><h2>Arhiva 2025/26</h2><p>Podaci iz dostavljenih fotografija: 1., 2., 3. i 4. krug te ukupni poredak. Uvoz ne mijenja bodove ni odabire aktualne sezone.</p><button type="button" class="primary" data-action="import-archive-2025">UVEZI PROŠLU SEZONU</button></div>`+
 `<div class="card" data-admin-panel="pick-correction"><div class="card-head"><h2>Ispravi pick igrača</h2><span class="pill pink">ADMIN ISPRAVAK</span></div>
  <p class="fine">Za pogrešno spremljene pickove. Radi i nakon zaključavanja kola. Pravilo jedne ekipe i jednog DOUBLE-a po krugu i dalje vrijedi, a svaka promjena ulazi u zapis promjena.</p>
  <form id="admin-pick-form" class="form-grid">
   <label>Igrač<select name="playerId" required>${playerOptions}</select></label>
   <label>Kolo<select name="round" required>${roundOptions}</select></label>
   <label>Ekipa<select name="teamId" required>${teamOptions}</select></label>
   <label class="double-toggle"><input type="checkbox" name="double"> DOUBLE</label>
   <button class="primary" type="submit">SPREMI ISPRAVAK PICKA</button>
   <button class="danger" type="button" data-action="admin-delete-pick">OBRIŠI PICK</button>
  </form><div id="admin-pick-current" class="fine" style="margin-top:12px"></div></div>`+
 `<div class="card" data-admin-panel="add-player"><div class="card-head"><h2>Dodaj igrača</h2><span class="pill green">${players.filter(p=>p.active).length} aktivnih</span></div><form id="player-form" class="form-grid"><label>Ime i prezime<input name="name" required maxlength="80"></label><label>PIN<input name="password" type="password" inputmode="numeric" pattern="[0-9]*" required minlength="4" maxlength="12" autocomplete="new-password"></label><div><label>&nbsp;</label><button class="primary full">DODAJ IGRACA</button></div></form></div>`+
 `<div class="card" data-admin-panel="players-payments"><div class="card-head"><h2>Igrači i plaćanja</h2><button data-action="refresh" class="small-btn">OSVJEZI</button></div><div class="admin-table-wrap"><table><thead><tr><th>Igrac</th>${[1,2,3,4].map(c=>`<th>Krug ${c}</th>`).join('')}<th>Akcije</th></tr></thead><tbody>${playerRows}</tbody></table></div></div>`+
 pushDiagnosticsHtml()+
 sourceRaceHtml(d)+
 `<div class="card" data-admin-panel="past-results"><h2>Ispravljanje starih rezultata</h2><p class="fine">Otvori uredivanje utakmica i odaberi bilo koje od 38 kola, ukljucujuci zavrsena.</p><button class="primary" data-view="system">UREDI REZULTATE SVIH KOLA</button></div>\n <div class="card" data-admin-panel="system-actions"><div class="card-head"><h2>Sustav i raspored</h2><span class="pill">D1</span></div><div class="actions"><button class="secondary" data-view="system">KLUBOVI, ROKOVI I REZULTATI</button><button data-action="toggle-picks" class="${d.settings.picks_enabled==='1'?'danger':'primary'}">${d.settings.picks_enabled==='1'?'ZAUSTAVI ODABIRE':'OMOGUCI ODABIRE'}</button><button data-action="sync">RUČNO OSVJEŽI CIJELI RASPORED</button><button data-action="espn-test" class="secondary">TEST ESPN</button><button data-action="push-test" class="secondary">TEST PUSH</button></div><p class="fine"><strong>Auto live:</strong> svake minute i dodatno preko browser live-pulsea. ESPN i Rezultati.com uspoređuju se tijekom utakmica; football-data.org provjerava raspored jednom tjedno.<br>Zadnji live dohvat: ${formatTime(Number(d.settings.last_sync)||null)}${d.settings.last_sync_source?` · izvor: <strong>${esc(d.settings.last_sync_source)}</strong>`:''}</p>${d.settings.last_sync_error?`<div class="error">${esc(d.settings.last_sync_error)}</div>`:''}<details><summary>Zapis zadnjih promjena</summary><div class="table-wrap"><table>${d.audit.map(a=>`<tr><td>${formatTime(a.created_at)}</td><td>${esc(a.actor||'Sustav')}</td><td>${esc(a.action)}</td></tr>`).join('')}</table></div></details></div>`;
 collapseAdminPanels('admin');syncAdminPickEditor();
}

function datetimeValue(timestamp){
 const n=Number(timestamp);
 if(!Number.isFinite(n)||n<=0)return '';
 const d=new Date(n*1000);
 if(Number.isNaN(d.getTime()))return '';
 const pad=v=>String(v).padStart(2,'0');
 return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function renderSystem(){
 rememberAdminPanels('system');
 const q=state.pointsDiagnostics||{};
 const report=`<div class="card" data-admin-panel="points-diagnostics"><h2>Provjera bodova - kolo ${state.round}</h2><p><strong>Utakmice:</strong> ${q.finished||0} / ${q.fixtures||0} zavrsenih &nbsp; <strong>Odabiri:</strong> ${q.picks||0} &nbsp; <strong>Obracunati:</strong> ${q.scored||0} &nbsp; <strong>Bez bodova:</strong> ${q.pending||0}</p><p class="fine">${!q.locked?'Rok kola jos nije prosao (ili nije postavljen): bodovi su skriveni do zakljucavanja.':q.missingMatch?'Neki odabrani klubovi nemaju povezanu utakmicu u ovom kolu. Provjeri raspored i klubove.':q.pending?'Neki odabiri nemaju rezultat sa statusom FINISHED ili IN_PLAY. Provjeri utakmice.':q.imported?'Dio bodova dolazi iz ranijeg uvoza. Za zamjenu ispravljenim rezultatima koristi obracun ispod.':'Bodovi su obracunati; otvori tablicu ili osvjezi prikaz.'}</p></div>`;
 const d=state.roundData,ts=state.teams,opt=ts.map(t=>`<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('');
 $('#main').innerHTML=hero('Uređivanje lige','Odaberi odjeljak za uređivanje klubova, rokova ili rezultata.')+report+`<div class="actions" style="margin-bottom:16px"><button data-view="admin">Natrag na administraciju</button></div><div class="card" data-admin-panel="round-picker"><h2>Ispravi rezultat iz bilo kojeg kola</h2><p class="fine">Odaberi prethodno ili tekuce kolo, zatim kod utakmice klikni Uredi. Rucni rezultat se ne prepisuje automatski.</p><div class="actions" style="flex-wrap:wrap;gap:6px">${Array.from({length:38},(_,i)=>i+1).map(n=>`<button type="button" class="small-btn ${n===state.round?'primary':'secondary'}" data-round="${n}" aria-pressed="${n===state.round}">${n}. kolo</button>`).join('')}</div></div><div class="card" data-admin-panel="round-deadline"><div class="card-head"><h2>Rok kola ${state.round}</h2><span class="pill">ROK</span></div><form id="deadline-form"><label>Rok<input name="deadline" type="datetime-local" value="${datetimeValue(d.round.deadline)}" required></label><label class="double-toggle"><input type="checkbox" name="reopen"> Potvrdjujem ponovno otvaranje ako je kolo zakljucano.</label><button class="primary">Spremi rok</button></form></div><div class="card" data-admin-panel="round-fixtures"><div class="card-head"><h2>Utakmice kola ${state.round}</h2><span class="pill">${d.fixtures.length}</span></div><div class="table-wrap"><table>${d.fixtures.map(f=>`<tr><td><span class="club-inline">${clubBadge(f.home_name,'sm')}${esc(f.home_name)}</span> - <span class="club-inline">${clubBadge(f.away_name,'sm')}${esc(f.away_name)}</span></td><td>${score(f)}</td><td><button data-fixture="${esc(f.id)}">Uredi</button></td></tr>`).join('')}</table></div><h3 id="fixture-form-title">Nova utakmica</h3><form id="fixture-form" class="form-grid"><input type="hidden" name="id"><label>Domacin<select name="homeId" required>${opt}</select></label><label>Gost<select name="awayId" required>${opt}</select></label><label>Pocetak<input name="kickoff" type="datetime-local"></label><label>Golovi domacin<input name="homeScore" type="number" min="0" max="99"></label><label>Golovi gost<input name="awayScore" type="number" min="0" max="99"></label><label>Status<select name="status">${['SCHEDULED','TIMED','IN_PLAY','PAUSED','FINISHED','POSTPONED','CANCELLED','SUSPENDED','AWARDED'].map(s=>`<option>${s}</option>`).join('')}</select></label><button class="primary">Spremi utakmicu</button><button type="button" data-action="reset-fixture">Nova utakmica</button></form><p class="fine">Rucno spremljen rezultat ne prepisuje nogometni API. Ako je kolo uvezeno sa starim bodovima, oni imaju prednost dok ne pokrenes ponovni obracun.</p><div class="card" data-admin-panel="recalculate-points"><strong>Ponovni obračun bodova</strong><p>Prvo provjeri da utakmice imaju rezultat i status FINISHED, te da je rok kola prosao. Zatim klikni gumb ispod. Pozor: mijenja prethodno uvezene bodove SAMO odabranog kola prema novim rezultatima.</p><button class="danger" data-action="recalculate">OBRACUNAJ BODOVE IZ REZULTATA - KOLO ${state.round}</button></div></div><div class="card" data-admin-panel="clubs"><h2>Klubovi i osnovni bodovi</h2><div class="table-wrap"><table><thead><tr><th>Klub</th><th>Bodovi</th><th>API ID</th><th></th></tr></thead><tbody>${ts.map(t=>`<tr><td><span class="club-inline">${clubBadge(t.name,'sm')}<strong>${esc(t.name)}</strong></span></td><td>${t.base}</td><td>${t.api_id??'-'}</td><td><button data-team="${esc(t.id)}">Uredi</button></td></tr>`).join('')}</tbody></table></div><h3 id="team-form-title">Novi klub</h3><form id="team-form" class="form-grid"><input type="hidden" name="id"><label>Naziv<input name="name" required maxlength="80"></label><label>Osnovni bodovi<input name="base" type="number" min="0" max="100" required></label><label>API ID<input name="apiId" type="number" min="1"></label><label>Boja<input name="color" type="color" value="#37003c"></label><button class="primary">Spremi klub</button></form></div>`;
 collapseAdminPanels('system');
}

async function mutation(button,fn){if(state.busy)return;state.busy=true;if(button)button.disabled=true;try{await fn();}catch(e){toast(e.message);}finally{state.busy=false;if(button)button.disabled=false;}}
$('#login-form').addEventListener('submit',e=>{e.preventDefault();const f=e.target;mutation(f.querySelector('[type=submit]'),async()=>{$('#login-error').textContent='';try{await api('/login',{name:f.elements.name.value,password:f.elements.password.value});localStorage.setItem('kzm_novi_name',f.elements.name.value);f.elements.password.value='';await enter(false);}catch(x){$('#login-error').innerHTML=`<div class="error">${esc(x.message)}</div>`;}});});
$('#registration-form').addEventListener('submit',e=>{e.preventDefault();const f=e.target;mutation(f.querySelector('[type=submit]'),async()=>{const error=$('#registration-error');error.textContent='';const name=f.elements.name.value.trim(),password=f.elements.password.value;if(password!==f.elements.password2.value){error.innerHTML='<div class="error">PIN-ovi se ne podudaraju.</div>';return;}try{const d=await api('/register',{name,password});f.reset();f.hidden=true;await loadLoginPlayers();error.innerHTML=`<div class="fine"><strong>Zahtjev je poslan.</strong><br>${esc(d.message||'Administrator ga mora odobriti prije nego što možeš igrati.')}</div>`;toast('Zahtjev za registraciju je poslan administratoru.');}catch(x){error.innerHTML=`<div class="error">${esc(x.message)}</div>`;await loadLoginPlayers();}});});
$('#login-search')?.addEventListener('input',e=>filterLoginPlayers(e.target.value));
$('#veil').addEventListener('click',()=>setMenu(false));
$('#winner-popup-host').addEventListener('click',e=>{if(e.target.classList.contains('winner-popup-backdrop')||e.target.closest('[data-action="close-winner"]'))closeWinnerPopup();});
$('#wake-popup-host').addEventListener('click',e=>{if(e.target.classList.contains('wake-popup-backdrop')||e.target.closest('[data-action="close-wake"]'))closeWakeUpPopup();});
const themePreference=()=>{
 try{let v=localStorage.getItem('kzm_theme_explicit_v2');if(v===null){const legacy=localStorage.getItem('kzm_theme');if(legacy==='dark'||legacy==='light')v=legacy;}return ['light','dark'].includes(v)?v:'light';}catch{return 'light';}
};
function applyTheme(choice){
 const dark=choice==='dark';
 choice=dark?'dark':'light';
 document.documentElement.dataset.theme=dark?'dark':'light';
 document.documentElement.style.colorScheme=dark?'dark':'only light';
 if(typeof window!=='undefined'&&window.KzmChrome)try{window.KzmChrome.postMessage(choice);}catch{}
 const picker=$('#theme-select');if(picker)picker.value=choice;
}
applyTheme(themePreference());
document.addEventListener('change',e=>{if(e.target.id==='theme-select'){const choice=e.target.value;if(!['light','dark'].includes(choice))return;try{localStorage.setItem('kzm_theme_explicit_v2',choice);}catch{}applyTheme(choice);return;}if(e.target.id==='season-select'){const season=Number(e.target.value);state.selectedSeason=season;state.archiveScope='all';load(season===Number(state.boot.season)?'round':'archive');return;}if(e.target.id==='archive-scope'){state.archiveScope=e.target.value;load('archive');return;}if(e.target.id==='scope'){state.scope=e.target.value;load();return;}const f=e.target.closest?.('#admin-pick-form');if(f&&(e.target.name==='playerId'||e.target.name==='round')){state.adminPickPlayerId=f.elements.playerId.value;state.adminPickRound=Number(f.elements.round.value);syncAdminPickEditor();}});
document.addEventListener('click',async e=>{
 const b=e.target.closest('button');
 if(b?.form&&b.type==='submit'&&Object.keys(b.dataset).length===0)return;
 if(!b){const menu=$('#team-picker-menu');if(menu&&!e.target.closest('.team-picker-wrap'))menu.classList.remove('open');return;}
 if(b.dataset.view){
  const view=b.dataset.view,currentSeason=Number(state.boot.season);
  if(view==='archive'){if(Number(state.selectedSeason)===currentSeason)state.selectedSeason=currentSeason-1;state.archiveScope='all';await load('archive');return;}
  if(view==='rules'){await load('rules');return;}
  if(Number(state.selectedSeason)!==currentSeason){await load('archive');return;}
  if(view==='results'||view==='mine')state.scope=String(state.boot.rounds.find(r=>Number(r.number)===Number(state.boot.currentRound))?.cycle||1);await load(view);return;
 }
 if(b.dataset.cycle){state.cycle=Number(b.dataset.cycle);state.round=state.boot.rounds.find(r=>r.cycle===state.cycle).number;load(state.view==='system'?'system':'round');return;}
 if(b.dataset.round){state.round=Number(b.dataset.round);state.cycle=state.boot.rounds.find(r=>Number(r.number)===state.round)?.cycle||state.cycle;state.editingPick=null;load(state.view==='system'?'system':'round');return;}
 if(b.dataset.pickTeam){
  if(b.disabled||state.busy||!state.roundData?.available?.some(t=>String(t.id)===String(b.dataset.pickTeam)))return;
  const hidden=$('#pick-team'),menu=$('#team-picker-menu');if(!hidden||!menu)return;
  hidden.value=b.dataset.pickTeam;menu.querySelectorAll('.team-picker-option').forEach(x=>x.classList.toggle('selected',x===b));
  menu.classList.remove('open');updatePickConfirmation();$('#pick-confirm')?.classList.add('open');return;
 }
 const a=b.dataset.action;
 if(b.dataset.mobileTab){const tab=b.dataset.mobileTab;if(tab==='more'){await load('more');return;}if(tab==='round'){await goHome();return;}if(tab==='results'){state.selectedSeason=Number(state.boot.season);state.scope=String(state.boot.rounds.find(r=>Number(r.number)===Number(state.boot.currentRound))?.cycle||1);await load('results');return;}if(tab==='mine'){state.selectedSeason=Number(state.boot.season);state.scope=String(state.boot.rounds.find(r=>Number(r.number)===Number(state.boot.currentRound))?.cycle||1);await load('mine');return;}}
 if(a==='back'){navigation.back();return;}
 if(a==='show-registration'){const f=$('#registration-form');if(f&&!b.disabled){f.hidden=false;f.elements.name.focus();}return;}
 if(a==='cancel-registration'){const f=$('#registration-form');if(f){f.reset();f.hidden=true;}const x=$('#registration-error');if(x)x.textContent='';return;}
 if(a==='menu'){await load('more');return;}
 if(a==='team-picker'){if(!b.disabled&&!state.busy){$('#pick-confirm')?.classList.remove('open');$('#team-picker-menu')?.classList.add('open');}return;}
 if(a==='close-picker'){if(state.busy)return;$('#team-picker-menu')?.classList.remove('open');$('#pick-confirm')?.classList.remove('open');state.editingPick=null;renderRound(state.roundData);return;}
 if(a==='back-to-picker'){if(!state.busy){$('#pick-confirm')?.classList.remove('open');$('#team-picker-menu')?.classList.add('open');}return;}
 if(a==='change-pick'){state.editingPick=state.round;renderRound(state.roundData);$('#team-picker-menu')?.classList.add('open');return;}
 if(a==='cancel-pick-edit'){state.editingPick=null;renderRound(state.roundData);return;}
 if(a==='logout'){pushLogout();b.disabled=true;try{await api('/logout',{});setMenu(false);showLogin();}catch(e){toast('Odjava nije uspjela: '+e.message);}finally{b.disabled=false;}return;}
 if(a==='push'){await mutation(b,async()=>{await togglePush();});return;}
 if(a==='biometric'){await mutation(b,async()=>{await biometric.toggle();});return;}
 if(a==='home'){await goHome();return;}
 if(a==='refresh'){await load();return;}
 if(a==='close-dialog'){$('#password-dialog').close();return;}
 if(a==='reset-fixture'){$('#fixture-form').reset();$('#fixture-form').elements.id.value='';$('#fixture-form-title').textContent='Nova utakmica';return;}
 if(b.dataset.regApprove){const id=b.dataset.regApprove,r=(state.admin.registrations||[]).find(x=>x.playerId===id);if(!confirm(`Odobriti registraciju za ${r?.name||'ovog igrača'}? Igrač neće moći igrati prije ${registrationCycleText(r?.eligibleCycle)}.`))return;await mutation(b,async()=>{await api(`/admin/registrations/${id}`,{action:'approve'});state.admin=await api('/admin/panel');renderAdmin();toast('Registracija je odobrena. Aktivacija će biti tek od dopuštenog kruga.');});return;}
 if(b.dataset.regReject){const id=b.dataset.regReject,r=(state.admin.registrations||[]).find(x=>x.playerId===id);if(!confirm(`Odbiti registraciju za ${r?.name||'ovog igrača'}?`))return;await mutation(b,async()=>{await api(`/admin/registrations/${id}`,{action:'reject'});state.admin=await api('/admin/panel');renderAdmin();toast('Registracija je odbijena.');});return;}
 if(b.dataset.password){state.passwordTarget=state.admin.players.find(p=>p.id===b.dataset.password);$('#password-name').textContent=state.passwordTarget.name;$('#password-form').reset();$('#password-dialog').showModal();return;}
 if(b.dataset.fixture){const f=state.roundData.fixtures.find(x=>x.id===b.dataset.fixture),form=$('#fixture-form');for(const [k,v]of Object.entries({id:f.id,homeId:f.home_id,awayId:f.away_id,kickoff:datetimeValue(f.kickoff),homeScore:f.home_score??'',awayScore:f.away_score??'',status:f.status}))form.elements[k].value=v;$('#fixture-form-title').textContent='Uredi utakmicu';form.scrollIntoView({behavior:'smooth',block:'center'});return;}
 if(b.dataset.team){const t=state.teams.find(x=>x.id===b.dataset.team),f=$('#team-form');for(const [k,v]of Object.entries({id:t.id,name:t.name,base:t.base,color:t.color,apiId:t.api_id??''}))f.elements[k].value=v;$('#team-form-title').textContent='Uredi klub';f.scrollIntoView({behavior:'smooth',block:'center'});return;}
 if(a==='admin-delete-pick'){
  const f=$('#admin-pick-form');if(!f)return;const playerId=f.elements.playerId.value,round=Number(f.elements.round.value),player=state.admin.players.find(p=>p.id===playerId),existing=adminPickEntry(playerId,round);if(!existing){toast('Ovaj igrač nema pick u tom kolu.');return;}
  if(!confirm(`Obrisati pick ${player?.name||'igrača'} za ${round}. kolo (${existing.team_name}${existing.is_double?' + DOUBLE':''})?`))return;
  await mutation(b,async()=>{await api('/admin/picks/delete',{playerId,round});state.admin.picks=state.admin.picks.filter(p=>!(p.player_id===playerId&&Number(p.round_no)===round));renderAdmin();toast('Pick je obrisan.');});return;
 }
 await mutation(b,async()=>{
  if(b.dataset.pay){const p=state.admin.players.find(p=>p.id===b.dataset.pay),c=Number(b.dataset.payCycle),next=p.payments[c]===true?false:p.payments[c]===false?null:true;await api(`/admin/players/${p.id}/payment`,{cycle:c,paid:next});p.payments[c]=next;if(p.id===state.boot.user.id){const old=state.boot.payments.find(x=>x.cycle===c);if(old)old.paid=next===null?null:Number(next);else state.boot.payments.push({cycle:c,paid:next===null?null:Number(next)});nav();}renderAdmin();toast('Placanje spremljeno.');}
  if(b.dataset.active){const p=state.admin.players.find(p=>p.id===b.dataset.active),active=!p.active;if(!confirm(`${active?'Aktivirati':'Deaktivirati'} ${p.name}? Rezultati ostaju sacuvani.`))return;await api(`/admin/players/${p.id}/active`,{active});p.active=Number(active);renderAdmin();toast('Status spremljen.');}
  if(a==='toggle-picks'){const enabled=state.admin.settings.picks_enabled!=='1';if(!confirm(enabled?'Omoguciti odabire u produkcijskoj bazi?':'Zaustaviti spremanje odabira?'))return;await api('/admin/settings',{picksEnabled:enabled});state.admin.settings.picks_enabled=enabled?'1':'0';state.boot.settings.picks_enabled=enabled?'1':'0';nav();renderAdmin();toast('Postavka spremljena.');}
  if(a==='import-archive-2025'){
  if(!confirm('Uvesti arhivske tablice iz slika za sezonu 2025/26? Ovo zamjenjuje postojece arhivske tablice te sezone, ali NE mijenja aktualnu sezonu.'))return;
  await mutation(b,async()=>{
   const res=await fetch('/archive-2025-26.json',{cache:'no-store'});
   if(!res.ok)throw new Error('Arhivska datoteka nije dostupna.');
   const archive=await res.json();
   if(archive.season!==2025||!archive.scopes)throw new Error('Neispravna arhiva.');
   for(const scope of ['1','2','3','4','all']){
    const rows=archive.scopes[scope];
    if(!Array.isArray(rows)||!rows.length)throw new Error('Nedostaje krug '+scope);
    await api('/admin/archive',{season:2025,scope,sourceNote:archive.sourceNote,rows});
   }
   toast('Arhiva 2025/26 je spremljena: sva 4 kruga i ukupni poredak.');
   state.selectedSeason=2025;state.archiveScope='all';await load('archive');
  });
  return;
 }
 if(a==='sync'){toast('Dohvacam nogometni API...');const d=await api('/admin/sync',{});toast(`Spremljeno: ${d.fixtures} utakmica.`);state.boot=await api('/bootstrap');load('admin');}
  if(a==='espn-test'){toast('Testiram ESPN iz Cloudflare Workera...');const d=await api('/admin/espn-test',{});toast(`ESPN radi · dohvaćeno događaja: ${d.events}.`);}
  if(a==='push-diagnostics'){toast('Provjeravam OneSignal pretplate...');const d=await api('/admin/push-diagnostics');state.pushDiagnostics=d.rows||[];renderAdmin();toast(`Aktivan push: ${d.withEnabledPush}/${d.activePlayers} igrača.`);}
  if(b.dataset.pushTestPlayer){const playerId=String(b.dataset.pushTestPlayer||'');const p=(state.admin?.players||[]).find(x=>String(x.id)===playerId);const d=await api('/admin/push-test-player',{playerId});toast(`Test push poslan: ${p?.name||d.player?.name||'igrač'}.`);}
  if(a==='push-test'){await api('/admin/push-test',{});toast('Test push je poslan na tvoj račun.');}
  if(a==='recalculate'){if(!confirm(`Zamijeniti sacuvane povijesne bodove kola ${state.round} novim izracunom iz rasporeda? Prvo napravi backup.`))return;await api(`/admin/rounds/${state.round}/recalculate`,{confirm:true});toast('Obracun kola ${state.round} osvjezen.');await load('system');}
 });
});
document.addEventListener('change',e=>{if(e.target.matches('#pick-form input[name="double"]'))updatePickConfirmation();});
document.addEventListener('keydown',e=>{if(e.key!=='Escape'||state.busy)return;if($('#pick-confirm.open')){$('#pick-confirm').classList.remove('open');$('#team-picker-menu')?.classList.add('open');e.preventDefault();}else if($('#team-picker-menu.open')){state.editingPick=null;renderRound(state.roundData);e.preventDefault();}});
document.addEventListener('submit',e=>{
 const f=e.target;if(f.getAttribute('id')==='login-form'||f.getAttribute('id')==='registration-form')return;if(!['pick-form','admin-pick-form','registration-settings-form','player-form','password-form','deadline-form','fixture-form','team-form'].includes(f.getAttribute('id')))return;e.preventDefault();const val=k=>f.elements[k].value;
 mutation(f.querySelector('[type=submit]')||f.querySelector('button'),async()=>{
  if(f.getAttribute('id')==='pick-form'){if(!f.querySelector('#pick-confirm.open')||!val('team'))throw new Error('Odaberi i potvrdi ekipu.');await api('/pick',{round:state.round,teamId:val('team'),double:f.elements.double.checked});state.editingPick=null;toast('Pick je spremljen. Za novu izmjenu prvo klikni PROMIJENI PICK.');await load('round');if(state.view==='round')showPickConfetti();}
  if(f.getAttribute('id')==='admin-pick-form'){
   const playerId=val('playerId'),round=Number(val('round')),teamId=val('teamId');if(!teamId)throw new Error('Odaberi ekipu.');
   const d=await api('/admin/picks',{playerId,round,teamId,double:f.elements.double.checked});
   const i=state.admin.picks.findIndex(p=>p.player_id===playerId&&Number(p.round_no)===round);if(i>=0)state.admin.picks[i]=d.pick;else state.admin.picks.push(d.pick);
   state.adminPickPlayerId=playerId;state.adminPickRound=round;renderAdmin();toast('Pick igrača je ispravljen.');
  }
  if(f.getAttribute('id')==='registration-settings-form'){const d=await api('/admin/settings',{registrationOpen:val('registrationOpen')==='1',maxPlayers:Number(val('maxPlayers'))});state.admin.settings.registration_open=d.registration.open?'1':'0';state.admin.settings.max_players=String(d.registration.maxPlayers);state.admin.registration=d.registration;renderAdmin();toast('Registracija i limit igrača su spremljeni.');}
  if(f.getAttribute('id')==='player-form'){await api('/admin/players',{name:val('name'),password:val('password')});state.admin=await api('/admin/panel');renderAdmin();toast('Igrac dodan.');}
  if(f.getAttribute('id')==='password-form'){const d=await api(`/admin/players/${state.passwordTarget.id}/password`,{password:val('password')});$('#password-dialog').close();toast('PIN promijenjen.');if(d.relogin)showLogin();}
  if(f.getAttribute('id')==='deadline-form'){await api(`/admin/rounds/${state.round}/deadline`,{deadline:Math.floor(new Date(val('deadline')).getTime()/1000),confirmReopen:f.elements.reopen.checked});state.boot=await api('/bootstrap');toast('Rok spremljen.');await load('system');}
  if(f.getAttribute('id')==='fixture-form'){await api('/admin/fixtures',{id:val('id')||undefined,round:state.round,homeId:val('homeId'),awayId:val('awayId'),kickoff:val('kickoff')?Math.floor(new Date(val('kickoff')).getTime()/1000):null,homeScore:val('homeScore')===''?null:Number(val('homeScore')),awayScore:val('awayScore')===''?null:Number(val('awayScore')),status:val('status')});toast('Utakmica spremljena.');await load('system');}
  if(f.getAttribute('id')==='team-form'){await api('/admin/teams',{id:val('id')||undefined,name:val('name'),base:Number(val('base')),color:val('color'),apiId:val('apiId')===''?null:Number(val('apiId'))});toast('Klub spremljen.');await load('system');}
 });
});
enter().catch(e=>{showLogin();if(!/Prijavi|Sesija/i.test(e.message))$('#login-error').innerHTML=`<div class="error">${esc(e.message)}</div>`;});

