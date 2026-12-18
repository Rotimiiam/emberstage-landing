"use strict";
// First-visit locale redirect (Localization W1, landing index only).
// BETA_LOCALES mirrors locales/<lang>/meta.json "beta": true — beta locales are
// AI drafts pending native review and are NOT auto-redirected to yet. When a
// locale is promoted, flip its meta.json beta to false AND remove it here.
// Explicit choice always wins: the es_lang cookie is set when a locale
// switcher link is clicked (delegation below), and "en" stops redirects.
(() => {
  const SUPPORTED = ['es', 'fr', 'pt', 'de', 'ar'];
  const BETA_LOCALES = {es:true, fr:true, pt:true, de:true, ar:true};
  const cookieValue = name => {
    const match = String(document.cookie ?? '').match(new RegExp(`(?:^|; )${name}=([^;]*)`));
    return match ? decodeURIComponent(match[1]) : '';
  };
  document.addEventListener('click', event => {
    const link = event.target?.closest?.('a[href]');
    const match = link?.getAttribute?.('href')?.match(/^\/(es|fr|pt|de|ar)(?:\/|$)/);
    if (match) document.cookie = `es_lang=${match[1]}; path=/; max-age=31536000; SameSite=Lax`;
  });
  if (typeof navigator === 'undefined' || !Array.isArray(navigator.languages)) return;
  if (typeof location === 'undefined' || location.pathname !== '/') return;
  if (cookieValue('es_lang')) return;
  const detected = navigator.languages.map(tag => String(tag).toLowerCase().split('-')[0]).find(code => SUPPORTED.includes(code));
  if (detected && !BETA_LOCALES[detected] && typeof location.replace === 'function') location.replace(`/${detected}/`);
})();
(() => {
  // Illustration only. One playhead owns the room, Desk actions and simulated readouts.
  const ROOM=Object.freeze({width:512,height:382,monitor:{x:181,y:147,width:126,height:75},desk:{width:1280,height:704,scaleX:126/1280,scaleY:75/704}});
  const DURATION=40;
  const chapters=["camera","verse","media","song","captions","stream"];
  const starts=[0,6,13,19,26,33], staticTimes=[3.5,10.7,16,23.7,30.5,37];
  const captionCues=[
    [0,"Wireless camera","The room. From your phone.","A wireless picture arrives in Preview."],
    [4.1,"Wireless camera","One operator. One CUT.","The central Transitions control takes the phone feed to Program."],
    [6,"Auto Verse","Say the reference.","“John three sixteen” is recognized."],
    [7.5,"Auto Verse","The words arrive. The meters follow.","Input L/R responds to the illustrated speech. Gain stays at 0 dB."],
    [9.7,"Auto Verse","John 3:16. Ready in Preview.","Auto-cued, not auto-cut. The operator chooses CUT."],
    [13,"Media","Select the next slide.","Images stay in Media. Video feeds stay in Sources."],
    [17.1,"Media","Now bring it to Program.","The operator cuts the selected slide."],
    [19,"Planned · song follow","Select the song. Follow the singing.","Selected song: “A new morning”."],
    [20.6,"Planned · song follow","A sung line. An input level.","Illustrated singing drives the L/R meters, not the gain pill."],
    [23.1,"Planned · song follow","The matching lyric is ready.","Singing match cues Preview. The operator still makes the CUT."],
    [26,"Captions","Keep the words with them.","Spoken words become captions over Program."],
    [33,"Streaming","Know your Desk before you start.","CPU is this app’s share of the computer. Readings here are simulated."],
    [35.5,"Streaming","Ready is not streaming.","The operator explicitly chooses START STREAM."],
    [36.3,"Streaming","Start is still your call.","Only the depicted operator click starts this illustrated stream."],
    [38.3,"Emberstage","Keep your attention on the room.","One service. The actual Desk surface."]
  ];
  // [time, world focal x/y, desktop visible-world width, portrait visible-world width]
  // Establish complete native dock mosaic before any macro; Audio and Health have genuine holds.
  const shots=[
    [0,244,184,512,300],[.8,244,184,512,300],[2.7,244,184,168,135],[4,244,184,168,135],
    [4.7,240.5,159,78,24],[5.2,244,162,139,72],[6.8,209,164,105,64],[7.7,229.5,205,94,30,201.4],[9.1,229.5,205,94,30,201.4],
    [10.2,209,164,100,64],[11.2,209,164,100,64],[11.7,240.5,159,78,24],[12.1,240.5,159,123,49],
    [13.6,202,184,97,55],[14.8,202,184,97,55],[16,209,164,105,64],
    [17.3,240.5,159,78,24],[17.8,240.5,159,124,48],[19.5,271,183,85,36],[20.9,229.5,205,94,30,201.4],
    [22.7,229.5,205,94,30,201.4],[23.6,209,164,104,64],[24.8,240.5,159,78,24],[25,240.5,159,121,47],
    [27,279,164,97,62],[28.9,244,199,77,34],[29.6,244,199,77,34],[30.8,279,164,97,62],[33.6,299,190,52,22],
    [35.2,299,190,52,22],[36,293,182,49,23],[37.4,293,182,49,23],
    [38.4,244,184,180,130],[40,244,184,380,260]
  ];
  const actions=[
    {at:4.1,click:4.7,end:5.35,x:605,y:94,id:"cut"},
    {at:11.1,click:11.7,end:12.4,x:605,y:94,id:"cut"},
    {at:14,click:14.5,end:15,x:211,y:336,id:"selected-media"},
    {at:16.7,click:17.3,end:18,x:605,y:94,id:"cut"},
    {at:19.2,click:19.7,end:20.2,x:923,y:322,id:"song-row"},
    {at:24.2,click:24.8,end:25.5,x:605,y:94,id:"cut"},
    {at:28.6,click:29.2,end:29.9,x:627,y:490,id:"captions-switch"},
    {at:35.5,click:36.3,end:37.1,x:1134,y:319,id:"start"}
  ];
  // Authored syllables: fast 45–80ms attack and 190–320ms decay; no random/idle disco fill.
  // Each [onset, amplitude, attack, decay] models only a scripted speech/singing moment.
  const syllables=[
    [1.3,.025,.07,.25],[1.8,.018,.06,.22],[2.5,.032,.06,.28],
    [6.8,.17,.055,.23],[7.25,.23,.05,.28],[7.65,.14,.045,.2],[8.05,.28,.06,.31],[8.48,.19,.05,.25],
    [9.05,.06,.06,.25],
    [20.2,.23,.08,.32],[20.7,.28,.06,.32],[21.18,.34,.075,.32],[21.65,.25,.08,.31],[22.15,.31,.07,.32],[22.65,.23,.075,.32],
    [23.1,.19,.065,.28],[23.6,.16,.07,.3],
    [27.05,.16,.05,.24],[27.48,.2,.055,.25],[27.86,.13,.045,.2],[28.24,.23,.05,.28],[28.72,.17,.05,.23],[29.15,.13,.045,.24],
    [36.45,.12,.06,.24],[36.85,.18,.055,.25],[37.3,.1,.05,.23]
  ];
  const cpuSamples=[12.4,12.4,12.8,13.1,13.1,12.7,13.2,14.1,14.8,14.3,13.8,13.5,13.2,12.9,13.1,13.6,13.6,13.4,13.1,14.2,15.3,16.1,16.4,15.9,15.6,15.1,14.7,14.9,15.3,15.1,14.8,14.4,14.2,14.7,15.2,15.6,16.3,16.9,16.5,16.1,15.8];
  const $=id=>document.getElementById(id), film=$("film"), runway=$("film-runway"), world=$("world"), query=matchMedia("(prefers-reduced-motion: reduce)");
  const navigation=$("feature-navigation"),previous=$("previous"),next=$("next");
  const meterWell=$("meter-well"),outputLevel=$("output-level"),outputDb=$("output-db");
  const healthCpu=$("health-cpu"),statusCpu=$("status-cpu"),sessionClock=$("session-clock"),statusSession=$("status-session");
  const operatorPointer=$("operator"),eyebrowEl=$("eyebrow"),headlineEl=$("headline"),sublineEl=$("subline"),accessibleSceneEl=$("accessible-scene");
  const meterEls={
    "meter-l":{bar:$("meter-l"),raw:$("meter-raw-l"),clip:"",bottom:"",display:""},
    "meter-r":{bar:$("meter-r"),raw:$("meter-raw-r"),clip:"",bottom:"",display:""}
  };
  const actionEls={cut:$("cut"),"selected-media":$("selected-media"),"song-row":$("song-row"),"captions-switch":$("captions-switch"),start:$("start")};
  const datasetCache=Object.create(null);
  function setDataset(key,value){if(datasetCache[key]!==value){datasetCache[key]=value;film.dataset[key]=value;}}
  let viewportWidth=0,filmWidth=0,filmHeight=0;
  function syncViewport(){viewportWidth=innerWidth;filmWidth=film.clientWidth;filmHeight=film.clientHeight;}
  syncViewport();
  let reduced=query.matches,time=0,scrollTime=0,lastCaption=-1,lastChapter=-1,lastScreen="",lastCpu=-1,lastSecond=-1;
  let lastWorldTransform="",lastClip=null,lastOutWidth="",lastOutDb="",lastPressed=null,lastPointerOpacity="",lastPointerTransform="";
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),ease=p=>p*p*(3-2*p),lerp=(a,b,p)=>a+(b-a)*p;
  const stage='<img class="stage" src="stage-960w.webp" srcset="stage-480w.webp 480w, stage-960w.webp 960w" sizes="(max-width: 600px) 100vw, 560px" width="960" height="536" decoding="async" alt="">';
  const views={waiting:'<div class="picture-copy"><small>Preview / Program</small>Ready when you are.</div>',phone:stage,verse:'<div class="picture-copy"><small>John 3:16 · KJV</small>For God so loved<br>the world…</div>',media:'<div class="picture-copy"><small>Sunday service</small>A place<br>for everyone.</div>',song:'<div class="picture-copy"><small>A new morning</small>Let the morning<br>bring us hope.</div>'};
  function chapterAt(t){let n=0;starts.forEach((s,i)=>{if(t>=s)n=i});return n;}
  function shotIndexAt(t){let i=0;while(i<shots.length-2&&t>=shots[i+1][0])i++;return i;}
  // Only authored Audio macros need extra portrait clearance after removing the gutter.
  function shotFocalY(shot,portrait,h){return portrait?(shot[5]??shot[2])-(shot[5]!==undefined&&h>740?1.2:0):shot[2];}
  function shotVisibleWidth(shot,portrait,w,h){return portrait&&h<=620&&shot[5]!==undefined?Math.max(shot[4],w/9.8):shot[portrait?4:3];}
  function focusNameAt(t){return t>=33&&t<35.5?"health":(t>=7.5&&t<9.7)||(t>=20.6&&t<23.1)?"audio":"desk";}
  function camera(t){
    const i=shotIndexAt(t);
    if(!filmWidth||!filmHeight)syncViewport();
    const portrait=viewportWidth<=600,a=shots[i],b=shots[i+1],p=ease(clamp((t-a[0])/(b[0]-a[0]),0,1));
    const w=filmWidth,h=filmHeight;
    const x=lerp(a[1],b[1],p),y=lerp(shotFocalY(a,portrait,h),shotFocalY(b,portrait,h),p),visible=lerp(shotVisibleWidth(a,portrait,w,h),shotVisibleWidth(b,portrait,w,h),p);
    const s=Math.max(w/visible,w/ROOM.width,h/ROOM.height);
    const tx=clamp(w*.5-x*s,w-ROOM.width*s,0),ty=clamp(h*(portrait?.35:.43)-y*s,h-ROOM.height*s,0);
    const transform=`translate(${tx.toFixed(3)}px,${ty.toFixed(3)}px) scale(${s.toFixed(5)})`;
    if(transform!==lastWorldTransform){lastWorldTransform=transform;world.style.transform=transform;}
    setDataset("focus",focusNameAt(t));
  }
  function inputLevel(t,right=false){
    let value=0;
    for(const [onset,amp,attack,decay] of syllables){
      const dt=t-onset-(right?.022:0);
      if(dt<0)continue;
      const envelope=dt<attack?ease(dt/attack):Math.exp(-(dt-attack)/decay);
      value=Math.max(value,amp*envelope);
    }
    return Math.min(.46,value*(right?.91:1));
  }
  function meterAmount(peak){if(!Number.isFinite(peak)||peak<=0)return 0;return clamp((20*Math.log10(peak)+60)/60,0,1);}
  function displayStep(display,target,dt,direct=false){
    if(!Number.isFinite(target)||target<=0)return 0; // Silence/invalid is immediate, never a release tail.
    if(direct)return target;
    const tau=target>display ? .045 : .150;
    return display+(target-display)*(1-Math.exp(-Math.max(0,dt)/tau));
  }
  //20Hz is authored-film scaffolding, not a production sample cadence or freshness policy.
  const signalWindows=[[1.3,3],[6.8,9.4],[20.2,24],[27.05,29.5],[36.45,37.7]];
  function authoredSample(t){return signalWindows.some(([a,b])=>t>=a&&t<b)?[inputLevel(t),inputLevel(t,true)]:[0,0];}
  // Precompute display retargets so seeking reconstructs the SAME frame without replay or history drift.
  const meterHistory=Array.from({length:DURATION*20+1},(_,i)=>{
    const raw=authoredSample(i/20);return {raw,target:raw.map(meterAmount),display:[0,0]};
  });
  for(let i=1;i<meterHistory.length;i++){
    const previous=meterHistory[i-1],current=meterHistory[i];
    current.display=current.target.map((target,lane)=>target===0?0:displayStep(previous.display[lane],previous.target[lane],.05));
  }
  function meterState(t,direct=false){
    const sample=meterHistory[Math.min(DURATION*20,Math.floor(t*20+.000001))],dt=Math.max(0,t-Math.floor(t*20+.000001)/20);
    return {raw:sample.raw,target:sample.target,display:sample.target.map((target,lane)=>displayStep(sample.display[lane],target,dt,direct))};
  }
  function currentClip(raw){return raw.some(peak=>Number.isFinite(peak)&&peak>=1);}
  function paintMeter(id,display,raw){
    const amount=meterAmount(raw),m=meterEls[id];
    const clip=`inset(${((1-display)*100).toFixed(3)}% 0 0 0)`;
    if(m.clip!==clip){m.clip=clip;m.bar.style.clipPath=clip;}
    const bottom=(amount*100).toFixed(3)+"%";
    if(m.bottom!==bottom){m.bottom=bottom;m.raw.style.bottom=bottom;}
    const vis=amount>0?"block":"none";
    if(m.display!==vis){m.display=vis;m.raw.style.display=vis;} // Current raw boundary never interpolates.
    return amount;
  }
  function paintStreamOutput(t,display,raw){
    const [la,ra]=display,[l,r]=raw;
    const started=t>=36.3;
    // The stream strip is never animated before Start. Even here all output data is illustrative.
    const out=started?Math.max(la,ra):0;
    const outWidth=(out*100).toFixed(3)+"%";
    if(outWidth!==lastOutWidth){lastOutWidth=outWidth;outputLevel.style.width=outWidth;}
    const outDbText=!started?"n/a":Math.max(l,r)<.001?"—":String(Math.round(20*Math.log10(Math.max(l,r))));
    if(outDbText!==lastOutDb){lastOutDb=outDbText;outputDb.textContent=outDbText;}
    setDataset("streamOutput",started?"simulated":"n/a");
  }
  function paintCpuAndClock(t){
    const second=Math.min(40,Math.floor(t));
    if(second!==lastCpu){
      const cpu=cpuSamples[second].toFixed(1).replace(/\.0$/,"")+"%";
      healthCpu.textContent=cpu;statusCpu.textContent=cpu;setDataset("cpu",cpu);lastCpu=second;
    }
    if(second!==lastSecond){const clock="00:"+String(second).padStart(2,"0");sessionClock.textContent=clock;statusSession.textContent=clock;lastSecond=second;}
  }
  function readouts(t){
    const state=meterState(t,false),[l,r]=state.raw;
    const la=paintMeter("meter-l",state.display[0],l),ra=paintMeter("meter-r",state.display[1],r);
    const clipped=currentClip(state.raw);
    if(clipped!==lastClip){lastClip=clipped;meterWell.classList.toggle("clip",clipped);}
    setDataset("meterL",la.toFixed(4));setDataset("meterR",ra.toFixed(4));setDataset("gainDb","0.0");
    setDataset("meterDisplayL",state.display[0].toFixed(4));setDataset("meterDisplayR",state.display[1].toFixed(4));
    paintStreamOutput(t,[la,ra],[l,r]);
    paintCpuAndClock(t);
  }
  const screenNames={waiting:"Waiting",phone:"Phone camera",verse:"John 3:16",media:"Service slide",song:"A new morning"};
  const busNames=["waiting","phone","verse","media","song"];
  const previewEnds=[2.6,9.7,15.2,23.1,Infinity],programEnds=[4.7,11.7,17.3,24.8,Infinity];
  function busNameAt(ends,t){return busNames[ends.findIndex(until=>t<until)];}
  // Authored cue copy by chapter segment; each list ends at Infinity.
  const cueSegments=[
    {until:6,input:[[Infinity,"Wireless phone camera"]],result:[[2.6,"Feed arriving…"],[4.7,"Phone picture cued in Preview"],[Infinity,"Operator CUT · phone on Program"]]},
    {until:13,input:[[7.2,"Spoken: “John…”"],[Infinity,"Spoken: “John three sixteen”"]],result:[[8,"Recognizing spoken reference…"],[9.7,"Recognized: John 3:16"],[11.7,"John 3:16 → Preview · awaiting operator CUT"],[Infinity,"Operator CUT · John 3:16 on Program"]]},
    {until:19,input:[[Infinity,"Selected Media: A place for everyone"]],result:[[14.5,"Operator selects the service slide"],[15.2,"Media slide selected"],[17.3,"Selected slide → Preview"],[Infinity,"Operator CUT · slide on Program"]]},
    {until:26,input:[[19.7,"Planned · select A new morning"],[20.2,"Planned · selected song held ready"],[Infinity,"Planned · sung: “Let the morning bring us hope”"]],result:[[23.1,"Matching the selected song’s sung line"],[24.8,"Matched lyric → Preview · awaiting operator CUT"],[Infinity,"Operator CUT · matched lyric on Program"]]},
    {until:33,input:[[27.5,"Spoken: “Welcome…”"],[Infinity,"Spoken: “Welcome. There’s a place for you here.”"]],result:[[29.2,"Operator enables the caption overlay"],[Infinity,"Captions over Program · picture unchanged"]]},
    {until:Infinity,input:[[36.3,"Program ready · stream stopped"],[Infinity,"Stream started by depicted operator"]],result:[[Infinity,"Simulated readings · not live measurements"]]}
  ];
  function cueTextAt(entries,t){return entries.find(([until])=>t<until)[1];}
  function screenState(t){
    const segment=cueSegments.find(({until})=>t<until);
    return {t,preview:busNameAt(previewEnds,t),program:busNameAt(programEnds,t),captionOn:t>=29.2,started:t>=36.3,input:cueTextAt(segment.input,t),result:cueTextAt(segment.result,t)};
  }
  function paintBuses({preview,program,captionOn}){
    $("preview-picture").innerHTML=views[preview];$("program-picture").innerHTML=views[program]+(captionOn?'<div class="lower-caption">Welcome. There’s a place for you here.</div>':"");
    for(const [id,kind] of [["preview-picture",preview],["program-picture",program]])$(id).className=`picture ${["verse","media","song"].includes(kind)?kind+"-card":""}`;
    $("preview-kind").textContent=screenNames[preview];$("preview-foot").textContent=screenNames[preview]+" · Preview";$("program-kind").textContent=screenNames[program]+" · Program";
  }
  function paintCueStatus({t,started,input,result}){
    $("cue-input").textContent=input;$("cue-result").textContent=result;
    // Native air_lamp follows Intent::Go, NOT CUT or stream state. No Go action is depicted.
    $("air-state").textContent="OFF AIR";
    $("stream-state").textContent=started?"STREAM LIVE":"STREAM OFF";
    $("health-state").textContent=started?"STREAMING":"OFF";
    $("status-enc").textContent=started?"STREAMING":"OFF";
    $("status-rate").textContent=started?"warming up":"off";
    $("status-skipped").textContent=started?"warming up":"off";
    $("start").textContent=started?"STOP STREAM":"START STREAM";
    $("phone-state").textContent=t>=2.6?"connected":"standby";
  }
  function paintSelections({t,preview,captionOn}){
    $("selected-media").classList.toggle("selected",t>=14.5);
    $("phone-source").classList.toggle("selected",preview==="phone");
    $("song-row").classList.toggle("selected",t>=19.7);
    $("captions-switch").classList.toggle("selected",captionOn);
    $("scripture-tab").classList.toggle("active",t>=6&&t<19);
    $("songs-tab").classList.toggle("active",t>=19&&t<26);
  }
  function paintScreen(state){
    const sig=[state.preview,state.program,state.captionOn,state.started,state.input,state.result].join("|");
    if(sig===lastScreen)return;
    paintBuses(state);
    paintCueStatus(state);
    paintSelections(state);
    lastScreen=sig;
  }
  function paintPointerMotion(t){
    const action=actions.find(a=>t>=a.at&&t<=a.end);
    if(!action||reduced){
      if(lastPointerOpacity!=="0"){lastPointerOpacity="0";operatorPointer.style.opacity="0";}
      return null;
    }
    const clicked=t>=action.click&&t<action.click+.24;
    paintPointerPosition(action,t,clicked);
    return clicked?action.id:null;
  }
  function paintPointerPosition(action,t,clicked){
    const p=ease(clamp((t-action.at)/(action.click-action.at),0,1));
    const x=lerp(action.x-70,action.x,p),y=lerp(action.y+52,action.y,p);
    const opacity=t>action.end-.3?String((action.end-t)/.3):"1";
    if(opacity!==lastPointerOpacity){lastPointerOpacity=opacity;operatorPointer.style.opacity=opacity;}
    const transform=`translate(${x}px,${y}px) scale(${clicked?.88:1})`;
    if(transform!==lastPointerTransform){lastPointerTransform=transform;operatorPointer.style.transform=transform;}
  }
  function paintPressed(nextPressed){
    if(nextPressed===lastPressed)return;
    if(lastPressed)actionEls[lastPressed].classList.remove("pressed");
    if(nextPressed)actionEls[nextPressed].classList.add("pressed");
    lastPressed=nextPressed;
  }
  function paintPointer(t){
    paintPressed(paintPointerMotion(t));
  }
  function renderScreen(t){
    const state=screenState(t);
    paintScreen(state);
    paintPointer(t);
    setDataset("preview",state.preview);setDataset("program",state.program);setDataset("streaming",String(state.started));setDataset("captions",String(state.captionOn));
  }
  function render(t){
    camera(t);renderScreen(t);readouts(t);
    const chapter=chapterAt(t);
    if(chapter!==lastChapter){setDataset("chapter",chapters[chapter]);lastChapter=chapter;}
    let c=0;captionCues.forEach((cue,i)=>{if(t>=cue[0])c=i});
    if(c!==lastCaption){const [,eyebrow,headline,subline]=captionCues[c];eyebrowEl.textContent=eyebrow;headlineEl.textContent=headline;sublineEl.textContent=subline;accessibleSceneEl.textContent=eyebrow+". "+headline+" "+subline+" Illustrative walkthrough. Simulated readings.";lastCaption=c;}
    setDataset("time",t.toFixed(3));setDataset("reducedMotion",String(reduced));
    const opening=t<2.7,navHidden=opening&&!navigation.contains(document.activeElement);
    // Do not hide a focused arrow or move focus when native scrolling returns to the intro.
    if(navigation.hidden!==navHidden)navigation.hidden=navHidden;
    const prevDisabled=chapter===0;if(previous.disabled!==prevDisabled)previous.disabled=prevDisabled;
    const nextDisabled=navHidden||chapter===chapters.length-1;if(next.disabled!==nextDisabled)next.disabled=nextDisabled;
  }
  // The approved opening and native scroll input share this single transport.
  const PLAYBACK_COPY = Object.freeze({
    pauseLabel: "Pause",
    playLabel: "Play",
    pausedAnnouncement: "Story paused.",
    playingAnnouncement: "Story playing.",
    holdOnAnnouncement: "Automatic story held. Scrolling still lets you explore.",
    holdOffAnnouncement: "Automatic story will continue when focus leaves the film.",
    staticEntryAnnouncement: "Static scenes held. Use the Previous and Next feature controls to explore all six scenes. "
  });
  const clock = new EmberstageFilmClock();
  const intro = $("opening-intro"), cast = $("opening-cast"), taskCaption = document.querySelector(".caption");
  const openingDownload = $("opening-download");
  const hold = $("story-hold"), playbackToggle = $("playback-toggle"), announcement = $("user-announcement");
  const now = () => performance.now();
  let lastScroll = scrollY, painted = -1, rafId = null, rafGeneration = 0;
  let lastIntroOpacity = "", lastIntroFaded = null, lastCastOpacity = "", lastCaptionOpacity = "", lastCaptionAriaHidden = "", lastFilmReduced = null, lastPlaybackPaused = null;
  clock.setGate("reduced", reduced);
  clock.setGate("hidden", document.hidden);

  function scheduleFrame() {
    const generation = ++rafGeneration;
    rafId = requestAnimationFrame(timestamp => frame(timestamp, generation));
  }
  function cancelFrame() {
    if (rafId === null) return;
    if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(rafId);
    rafId = null;
    // Invalidate a queued callback that could not be cancelled (no
    // cancelAnimationFrame): on a quick hide/show it must not tick or
    // reschedule alongside its replacement.
    rafGeneration++;
  }
  function syncLoop() {
    if (!clock.blocked && clock.time < clock.end) {
      if (rafId === null) scheduleFrame();
    } else cancelFrame();
  }
  function paintIntroChrome(p) {
    const openingHasFocus = document.activeElement === openingDownload;
    const introOpacity = String(openingHasFocus ? 1 : 1 - ease(clamp((p - 3.5) / 0.9, 0, 1)));
    if (introOpacity !== lastIntroOpacity) { lastIntroOpacity = introOpacity; intro.style.opacity = introOpacity; }
    const introFaded = p >= 4.4 && !openingHasFocus;
    if (introFaded !== lastIntroFaded) {
      lastIntroFaded = introFaded;
      intro.classList.toggle("is-faded", introFaded);
      openingDownload.hidden = introFaded;
    }
    // A fading action leaves the Tab order; existing focus keeps its promise legible.
    const dlTabIndex = openingHasFocus || p <= 3.5 ? 0 : -1;
    if (openingDownload.tabIndex !== dlTabIndex) openingDownload.tabIndex = dlTabIndex;
    paintCastFade(p, openingHasFocus);
  }
  function paintCastFade(p, openingHasFocus) {
    const castOpacity = String(openingHasFocus ? 1 : 1 - ease(clamp((p - 3.5) / 1.5, 0, 1)));
    if (castOpacity !== lastCastOpacity) { lastCastOpacity = castOpacity; cast.style.opacity = castOpacity; }
  }
  function paintCaptionChrome(p) {
    const taskHasFocus = taskCaption.contains(document.activeElement);
    const captionOpacity = String(taskHasFocus ? 1 : ease(clamp((p - 4.7) / 0.3, 0, 1)));
    if (captionOpacity !== lastCaptionOpacity) { lastCaptionOpacity = captionOpacity; taskCaption.style.opacity = captionOpacity; }
    const captionAriaHidden = String(p < 5 && !taskHasFocus);
    if (captionAriaHidden !== lastCaptionAriaHidden) { lastCaptionAriaHidden = captionAriaHidden; taskCaption.setAttribute("aria-hidden", captionAriaHidden); }
    // Never hide a focused task arrow, including a deliberate reverse seek into the opening.
    const navHidden = p < 5 && !navigation.contains(document.activeElement) || navigation.hidden;
    if (navigation.hidden !== navHidden) navigation.hidden = navHidden;
  }
  function syncPlaybackControl() {
    if (!playbackToggle) return;
    const isPaused = clock.held || clock.reduced;
    if (isPaused === lastPlaybackPaused) return;
    lastPlaybackPaused = isPaused;
    playbackToggle.setAttribute("aria-pressed", String(isPaused));
    playbackToggle.textContent = isPaused ? PLAYBACK_COPY.playLabel : PLAYBACK_COPY.pauseLabel;
  }
  function paint() {
    time = clock.authored;
    render(time);
    const p = clock.time;
    paintIntroChrome(p);
    paintCaptionChrome(p);
    syncPlaybackControl();
    setDataset("playhead", p.toFixed(3));
    setDataset("playing", String(!clock.blocked && p < clock.end));
    setDataset("userHeld", String(clock.held));
    setDataset("opening", String(p < 5));
    if (lastFilmReduced !== reduced) { lastFilmReduced = reduced; document.documentElement.classList.toggle("film-reduced", reduced); }
    painted = p;
  }
  function updateGate(name, value) { clock.setGate(name, value); syncLoop(); }
  function canScrollSeek(delta) {
    // A page/footer anchor remains ordinary navigation, not a movie seek gesture.
    return Math.abs(delta) <= innerHeight * 1.5 && !reduced && document.activeElement !== openingDownload;
  }
  function onScroll() {
    const delta = scrollY - lastScroll; lastScroll = scrollY;
    const prevTime = clock.time;
    if (canScrollSeek(delta)) clock.scroll(delta, now());
    if (clock.time !== prevTime || painted !== clock.time) paint();
    syncLoop();
  }
  function seekChapter(i, announce = false) {
    if (i < 0 || i >= chapters.length) return;
    const authored = reduced || clock.held ? staticTimes[i] : starts[i];
    clock.seek(clock.intro + authored, now());
    paint();
    syncLoop();
    if (announce) announcement.textContent = captionCues.find(c => c[0] >= starts[i])[1] + ". " + headlineEl.textContent;
  }
  function canNavigateTo(target) {
    return target >= 0 && target < chapters.length && !navigation.hidden;
  }
  function navigateChapter(delta) {
    const target = chapterAt(clock.authored) + delta;
    if (!canNavigateTo(target)) return;
    history.pushState(null, "", "#" + chapters[target]);
    seekChapter(target, true);
  }
  previous.addEventListener("click", () => navigateChapter(-1));
  next.addEventListener("click", () => navigateChapter(1));
  function isModifiedClick(event) {
    return event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || (event.button ?? 0) !== 0;
  }
  function togglePlayback() {
    const shouldPause = !(clock.held || clock.reduced);
    hold.checked = shouldPause;
    if (!shouldPause && clock.reduced) updateGate("reduced", false);
    updateGate("held", shouldPause);
    announcement.textContent = shouldPause ? PLAYBACK_COPY.pausedAnnouncement : PLAYBACK_COPY.playingAnnouncement;
    paint();
  }
  if (playbackToggle) playbackToggle.addEventListener("click", togglePlayback);
  $("static-scene-entry").addEventListener("click", event => {
    if (isModifiedClick(event)) return;
    // Explicit static entry replaces the prototype's removed below-film summaries.
    event.preventDefault();
    hold.checked = true; updateGate("held", true);
    history.pushState(null, "", "#camera");
    seekChapter(0);
    announcement.textContent = PLAYBACK_COPY.staticEntryAnnouncement + $("headline").textContent;
  });
  hold.addEventListener("change", () => {
    updateGate("held", hold.checked);
    announcement.textContent = hold.checked ? PLAYBACK_COPY.holdOnAnnouncement : PLAYBACK_COPY.holdOffAnnouncement;
    paint();
  });
  function isFilmFocusHeld(element) {
    return Boolean(element) && film.contains(element) && (!playbackToggle || !playbackToggle.contains(element));
  }
  film.addEventListener("focusin", () => { updateGate("focused", isFilmFocusHeld(document.activeElement)); paint(); });
  film.addEventListener("focusout", () => queueMicrotask(() => {
    updateGate("focused", isFilmFocusHeld(document.activeElement)); paint();
  }));
  addEventListener("scroll", onScroll, { passive: true });
  addEventListener("resize", () => { syncViewport(); lastScroll = scrollY; paint(); });
  document.addEventListener("visibilitychange", () => {
    updateGate("hidden", document.hidden); lastScroll = scrollY; paint();
  });
  const observer = new IntersectionObserver(entries => {
    updateGate("offscreen", !entries[0].isIntersecting); lastScroll = scrollY; paint();
  }, { threshold: 0 });
  observer.observe(film);
  // Element-only size changes (no window resize) refresh the cached geometry
  // once per change; frames keep using the cache with no layout reads.
  if (typeof ResizeObserver === "function") {
    const sizeObserver = new ResizeObserver(() => {
      const prevWidth = viewportWidth, prevFilmWidth = filmWidth, prevFilmHeight = filmHeight;
      syncViewport();
      if (viewportWidth === prevWidth && filmWidth === prevFilmWidth && filmHeight === prevFilmHeight) return;
      lastScroll = scrollY; paint();
    });
    sizeObserver.observe(film);
  }
  query.addEventListener("change", () => {
    reduced = query.matches; updateGate("reduced", reduced);
    lastScroll = scrollY; paint();
  });
  function restoreFragment() {
    const i = chapters.indexOf(location.hash.slice(1));
    if (i >= 0) seekChapter(i, true);
  }
  addEventListener("popstate", restoreFragment);
  addEventListener("hashchange", restoreFragment);
  addEventListener("pageshow", () => { clock.last = null; syncViewport(); lastScroll = scrollY; paint(); syncLoop(); });
  // Read-only diagnostics; no secondary clock or transport control.
  window.emberstageFilm = Object.freeze({ inspect: () => ({
    playhead: clock.time, authored: clock.authored, blocked: clock.blocked,
    held: clock.held, reduced: clock.reduced, hidden: clock.hidden, offscreen: clock.offscreen,
    chapter: chapters[chapterAt(clock.authored)], rate: clock.time < 5 ? 1 : 0.5
  }) });
  function frame(timestamp, generation) {
    if (rafId === null || generation !== rafGeneration) return;
    rafId = null;
    clock.tick(timestamp);
    if (painted !== clock.time) paint();
    syncLoop();
  }
  const initial = chapters.indexOf(location.hash.slice(1));
  if (initial >= 0) seekChapter(initial); else paint();
  syncLoop();
})();
