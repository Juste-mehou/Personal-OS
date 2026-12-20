/* Foreground Web Audio activation. Does not promise background/locked alarms. */
let stage2AudioError='';
function stage2AudioContext() {
  try {
    // Not while the microphone records (v0.9.121): 'playback' would end the capture on an iPhone.
    if(navigator.audioSession&&navigator.audioSession.type!=='play-and-record') navigator.audioSession.type='playback';
  } catch {} // Experimental API; older browsers use their default session.
  try {
    if(!sn || sn.state==='closed') {
      const Audio=window.AudioContext||window.webkitAudioContext;
      if(!Audio) throw Error('This browser does not support Web Audio.');
      sn=new Audio();
    }
    if(sn.state==='suspended'||sn.state==='interrupted') {
      Promise.resolve(sn.resume()).catch(error=>{stage2AudioError=error.message||'Audio activation was blocked.';});
    }
    return sn;
  } catch(error) {stage2AudioError=error.message;return null;}
}
/* A new sound context in place of the old one (v0.9.155). After the app was left, an iPhone can keep the old one
   'interrupted', or 'running' and silent, and its resume() may never answer (WebKit bugs 281566, 291892); only closing
   the app helped. A new one starts in a tap, or while the microphone records (WebKit lets sound start then). */
function stage2FreshAudio() {
  const old=sn;sn=null;
  try {if(old&&old.state!=='closed') Promise.resolve(old.close()).catch(()=>{});} catch {}
  return stage2AudioContext();
}
function stage2ActivateAudio() {
  const audio=stage2AudioContext();
  if(!audio) return;
  // Start a real source inside a completed touch/click gesture, rather than
  // relying on pointerdown or resume alone to unlock mobile playback.
  try {
    const source=audio.createBufferSource();
    source.buffer=audio.createBuffer(1,1,audio.sampleRate);
    source.connect(audio.destination);source.start();
    source.onended=()=>source.disconnect();
  } catch(error) {stage2AudioError=error.message;}
}
function stage2InstallAudioGestures() {
  for(const type of ['click','touchend','keydown']) window.addEventListener(type,event=>{
    if(event.isTrusted&&(type!=='keydown'||['Enter',' '].includes(event.key))) stage2ActivateAudio();
  },{capture:true,passive:true});
}
function stage2OpenSound() {
  const existing=document.querySelector('dialog[data-pos-sound]');if(existing){existing.focus();return;}
  const dialog=document.createElement('dialog');dialog.dataset.posSound='true';dialog.setAttribute('aria-label','Pomodoro sound');
  dialog.style.cssText='max-width:420px;width:calc(100% - 40px);padding:20px;border:1px solid var(--border);border-radius:10px;background:var(--bg);color:var(--text)';
  const title=document.createElement('h3');title.textContent='Pomodoro sound';
  const note=document.createElement('p');note.textContent='Keep this page visible and the screen unlocked for reliable timer sound. Check media volume and Bluetooth output if playback starts but you hear nothing.';
  const volume=document.createElement('p');volume.textContent=cn<=0?'Your timer volume is muted. Raise it in the Pomodoro controls.':'Timer volume: '+Math.round(cn*100)+'%. The test chime uses a fixed volume.';
  const status=document.createElement('p');status.setAttribute('role','status');status.textContent='Tap Play test chime to activate audio.';
  const test=document.createElement('button');test.textContent='Play test chime';
  test.onclick=async()=>{
    stage2AudioError='';stage2ActivateAudio();const audio=sn;
    if(!audio){status.textContent=stage2AudioError||'Audio is unavailable.';return;}
    test.disabled=true;
    try {
      await Promise.race([audio.resume(),new Promise((_,reject)=>setTimeout(()=>reject(Error('Audio did not start. Tap again, or reload this page and retry.')),2500))]);
      if(audio.state!=='running') throw Error('Audio is '+audio.state+'. Tap again to enable it.');
      const time=audio.currentTime;
      for(let index=0;index<3;index++) {
        const tone=audio.createOscillator(),gain=audio.createGain(),start=time+index*.22;
        tone.frequency.value=index===1?1320:880;gain.gain.setValueAtTime(.0001,start);
        gain.gain.exponentialRampToValueAtTime(.25,start+.012);
        gain.gain.exponentialRampToValueAtTime(.0001,start+.18);
        tone.connect(gain);gain.connect(audio.destination);tone.start(start);tone.stop(start+.2);
        tone.onended=()=>{tone.disconnect();gain.disconnect();};
      }
      status.textContent='Playback started. Did you hear three chimes? If not, check media volume and Bluetooth output. This test cannot detect whether sound reached the speaker.';
    } catch(error) {status.textContent=error.message;}
    finally {test.disabled=false;}
  };
  const close=document.createElement('button');close.textContent='Close';close.onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  dialog.append(title,note,volume,status,test,close);document.body.append(dialog);dialog.showModal();
}
