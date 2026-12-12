
const $ = id => document.getElementById(id);
let ctx, stream, source, inputGain, driveHighpass, drivePreGain, shaper, driveToneFilter, driveLevel, distHighpass, distPreGain, distShaper, distToneFilter, distLevel, filter, delayNode, delayFeedback, delayWet, convolver, reverbWet, master, monitorGain, analyser, mediaDest, recorder, chunks=[];
let clips=[], activeAudio=null, loopOn=false, startedAt=0, timerRAF, meterRAF;
const audioSupported = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.AudioContext);
function setStatus(text,live){$('statusText').textContent=text;$('statusDot').classList.toggle('live',!!live)}
function updateLatencyReadout(){if(!ctx)return;const parts=[];if(Number.isFinite(ctx.baseLatency))parts.push(ctx.baseLatency*1000);if(Number.isFinite(ctx.outputLatency))parts.push(ctx.outputLatency*1000);const total=parts.reduce((a,b)=>a+b,0);$('latencyValue').textContent=parts.length?total.toFixed(1)+' ms':'Not reported';$('latencyNote').textContent=parts.length?'Оценка по показателям браузера (base + output). Bluetooth-кодек и задержка самих наушников не учитываются.':'Браузер не сообщил показатели задержки. Bluetooth-задержка не измеряется.';}
function makeCurve(amount){const n=44100,curve=new Float32Array(n),k=1+amount*18,norm=Math.tanh(k);for(let i=0;i<n;i++){const x=i*2/(n-1)-1;curve[i]=Math.tanh(k*x)/norm;}return curve}
function makeHardClipCurve(amount){const n=44100,curve=new Float32Array(n),drive=1+amount*24,limit=1/(1+amount*2.2);for(let i=0;i<n;i++){const x=(i*2/(n-1)-1)*drive;curve[i]=Math.max(-limit,Math.min(limit,x))/limit;}return curve}
function impulse(seconds=2.1,decay=2.4){const rate=ctx.sampleRate,length=rate*seconds,b=ctx.createBuffer(2,length,rate);for(let c=0;c<2;c++){const d=b.getChannelData(c);for(let i=0;i<length;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/length,decay)}return b}

/* Sound Lab audio graph, in the same script scope as the core engine */
let labOutput, labGate, labCabLow, labCabHigh, labComp, labChorusDelay, labChorusWet, labChorusLfo, labPhaser, labPhaserLfo, labFlangeDelay, labFlangeWet, labFlangeLfo;
function connectSoundLab(){
 labOutput=ctx.createGain();
 labGate=ctx.createDynamicsCompressor();labGate.knee.value=0;labGate.ratio.value=20;labGate.attack.value=.003;labGate.release.value=.09;
 labCabLow=ctx.createBiquadFilter();labCabLow.type='highpass';labCabHigh=ctx.createBiquadFilter();labCabHigh.type='lowpass';
 labComp=ctx.createDynamicsCompressor();labComp.knee.value=18;labComp.attack.value=.008;labComp.release.value=.16;
 const chorusIn=ctx.createGain(),chorusDry=ctx.createGain(),chorusWetIn=ctx.createGain();
 labChorusDelay=ctx.createDelay(.05);labChorusDelay.delayTime.value=.018;labChorusWet=ctx.createGain();labChorusLfo=ctx.createOscillator();const chorusDepth=ctx.createGain();labChorusLfo.frequency.value=.8;chorusDepth.gain.value=.0035;labChorusLfo.connect(chorusDepth);chorusDepth.connect(labChorusDelay.delayTime);labChorusLfo.start();
 labPhaser=ctx.createBiquadFilter();labPhaser.type='allpass';labPhaser.frequency.value=900;labPhaser.Q.value=.7;labPhaserLfo=ctx.createOscillator();const phaseDepth=ctx.createGain();labPhaserLfo.frequency.value=.35;phaseDepth.gain.value=650;labPhaserLfo.connect(phaseDepth);phaseDepth.connect(labPhaser.frequency);labPhaserLfo.start();
 const flangeIn=ctx.createGain(),flangeDry=ctx.createGain(),flangeWetIn=ctx.createGain();
 labFlangeDelay=ctx.createDelay(.04);labFlangeDelay.delayTime.value=.006;labFlangeWet=ctx.createGain();labFlangeLfo=ctx.createOscillator();const flangeDepth=ctx.createGain();labFlangeLfo.frequency.value=.25;flangeDepth.gain.value=.0025;labFlangeLfo.connect(flangeDepth);flangeDepth.connect(labFlangeDelay.delayTime);labFlangeLfo.start();
 master.connect(labGate);labGate.connect(labCabLow);labCabLow.connect(labCabHigh);labCabHigh.connect(labComp);
 labComp.connect(chorusIn);chorusIn.connect(chorusDry);chorusIn.connect(labChorusDelay);labChorusDelay.connect(labChorusWet);
 chorusDry.connect(labPhaser);labChorusWet.connect(labPhaser);
 labPhaser.connect(flangeIn);flangeIn.connect(flangeDry);flangeIn.connect(labFlangeDelay);labFlangeDelay.connect(labFlangeWet);
 flangeDry.connect(labOutput);labFlangeWet.connect(labOutput);
 applySoundLab();
}
function applySoundLab(){
 if(!ctx||!labOutput)return;
 const now=ctx.currentTime;
 labGate.threshold.setTargetAtTime($('gateOn').checked?+$('gateThreshold').value:-100,now,.03);
 const cabMap={vintage:[75,6200],modern:[90,7600],open:[85,6800],bright:[110,9200]};
 const cab=cabMap[$('cabType').value]||cabMap.vintage;
 labCabLow.frequency.setTargetAtTime($('cabOn').checked?cab[0]:10,now,.04);
 labCabHigh.frequency.setTargetAtTime($('cabOn').checked?cab[1]:20000,now,.04);
 const comp=+$('compAmount').value/100;
 labComp.threshold.setTargetAtTime($('compOn').checked?-12-comp*32:0,now,.04);
 labComp.ratio.setTargetAtTime($('compOn').checked?2+comp*8:1,now,.04);
 labChorusWet.gain.setTargetAtTime($('chorusOn').checked?+$('chorusDepth').value/100*.65:0,now,.04);
 labChorusLfo.frequency.setTargetAtTime(.15+(+$('chorusDepth').value/100)*1.7,now,.04);
 labPhaser.frequency.setTargetAtTime(400+(+$('phaserRate').value)*18,now,.04);
 labPhaserLfo.frequency.setTargetAtTime(.08+(+$('phaserRate').value/100)*1.4,now,.04);
 labFlangeWet.gain.setTargetAtTime($('flangerOn').checked?+$('flangerDepth').value/100*.65:0,now,.04);
 labFlangeLfo.frequency.setTargetAtTime(.08+(+$('flangerDepth').value/100)*.9,now,.04);
}

function connectGraph(){
 source=ctx.createMediaStreamSource(stream);
 inputGain=ctx.createGain();driveHighpass=ctx.createBiquadFilter();driveHighpass.type='highpass';driveHighpass.frequency.value=105;driveHighpass.Q.value=.707;
 drivePreGain=ctx.createGain();shaper=ctx.createWaveShaper();shaper.oversample='4x';driveToneFilter=ctx.createBiquadFilter();driveToneFilter.type='lowpass';driveToneFilter.frequency.value=6500;driveLevel=ctx.createGain();
 distHighpass=ctx.createBiquadFilter();distHighpass.type='highpass';distHighpass.frequency.value=130;distHighpass.Q.value=.707;
 distPreGain=ctx.createGain();distShaper=ctx.createWaveShaper();distShaper.oversample='4x';distToneFilter=ctx.createBiquadFilter();distToneFilter.type='lowpass';distToneFilter.frequency.value=5200;distLevel=ctx.createGain();
 filter=ctx.createBiquadFilter();filter.type='lowpass';filter.frequency.value=9000;
 delayNode=ctx.createDelay(1);delayNode.delayTime.value=.28;
 delayFeedback=ctx.createGain();delayFeedback.gain.value=.24;
 delayWet=ctx.createGain();delayWet.gain.value=0;
 convolver=ctx.createConvolver();convolver.buffer=impulse();
 reverbWet=ctx.createGain();reverbWet.gain.value=0;
 master=ctx.createGain();monitorGain=ctx.createGain();analyser=ctx.createAnalyser();analyser.fftSize=2048;
 mediaDest=ctx.createMediaStreamDestination();
 source.connect(inputGain);inputGain.connect(driveHighpass);driveHighpass.connect(drivePreGain);drivePreGain.connect(shaper);shaper.connect(driveToneFilter);driveToneFilter.connect(driveLevel);driveLevel.connect(distHighpass);distHighpass.connect(distPreGain);distPreGain.connect(distShaper);distShaper.connect(distToneFilter);distToneFilter.connect(distLevel);distLevel.connect(filter);
 filter.connect(delayNode);delayNode.connect(delayFeedback);delayFeedback.connect(delayNode);delayNode.connect(delayWet);
 filter.connect(convolver);convolver.connect(reverbWet);
 const sum=ctx.createGain();filter.connect(sum);delayWet.connect(sum);reverbWet.connect(sum);
 sum.connect(master);connectSoundLab();labOutput.connect(analyser);labOutput.connect(mediaDest);labOutput.connect(monitorGain);monitorGain.connect(ctx.destination);
 applyControls();
}
function applyControls(){
 if(!ctx)return;
 inputGain.gain.setTargetAtTime(+$('gain').value/100,ctx.currentTime,.025);
 const driveAmount=$('overdriveOn').checked?+$('drive').value/100:0;shaper.curve=driveAmount>0?makeCurve(driveAmount):null;
 drivePreGain.gain.setTargetAtTime(driveAmount>0?1+driveAmount*11:1,ctx.currentTime,.025);
 driveToneFilter.frequency.setTargetAtTime(900+Math.pow(+$('odTone').value/100,1.5)*10500,ctx.currentTime,.03);
 const level=+$('odLevel').value/100;const compensation=driveAmount>0?1/(1+driveAmount*1.35):1;
 driveLevel.gain.setTargetAtTime(driveAmount>0?level*compensation:1,ctx.currentTime,.03);
 const distAmount=$('distortionOn').checked?+$('distAmount').value/100:0;
 distShaper.curve=distAmount>0?makeHardClipCurve(distAmount):null;
 distPreGain.gain.setTargetAtTime(distAmount>0?1+distAmount*15:1,ctx.currentTime,.025);
 distHighpass.frequency.setTargetAtTime(90+distAmount*100,ctx.currentTime,.03);
 distToneFilter.frequency.setTargetAtTime(700+Math.pow(+$('distTone').value/100,1.4)*10500,ctx.currentTime,.03);
 const distOut=+$('distLevel').value/100;
 distLevel.gain.setTargetAtTime(distAmount>0?distOut/(1+distAmount*1.1):1,ctx.currentTime,.03);
 filter.frequency.setTargetAtTime($('toneOn').checked?+$('tone').value/100*11500+250:20000,ctx.currentTime,.03);
 delayWet.gain.setTargetAtTime($('delayOn').checked?+$('delay').value/100*.65:0,ctx.currentTime,.03);
 reverbWet.gain.setTargetAtTime($('reverbOn').checked?+$('reverb').value/100*.65:0,ctx.currentTime,.03);
 master.gain.setTargetAtTime(+$('master').value/100,ctx.currentTime,.03);
 applySoundLab();
 monitorGain.gain.setTargetAtTime($('monitor').checked?1:0,ctx.currentTime,.03);
}
function updateLabels(){['gain','drive','tone','reverb','delay','master','odTone','odLevel','distAmount','distTone','distLevel'].forEach(id=>$(id+'Val').textContent=$(''+id).value+'%');applyControls()}
['gain','drive','tone','reverb','delay','master','odTone','odLevel','distAmount','distTone','distLevel'].forEach(id=>$(id).addEventListener('input',updateLabels));
['overdriveOn','distortionOn','reverbOn','delayOn','toneOn','monitor'].forEach(id=>$(id).addEventListener('change',()=>{
 if(id==='overdriveOn' && $('overdriveOn').checked && +$('drive').value===0)$('drive').value=45;
 updateLabels();
 if(id==='monitor'){$('liveState').textContent=$('monitor').checked?'ON':'OFF';$('liveState').classList.toggle('off',!$('monitor').checked)}
}));
async function refreshDevices(){try{const devices=await navigator.mediaDevices.enumerateDevices();const mics=devices.filter(d=>d.kind==='audioinput');$('deviceSelect').innerHTML='<option value="">Default microphone</option>';mics.forEach((d,i)=>{const o=document.createElement('option');o.value=d.deviceId;o.textContent=d.label||`Microphone ${i+1}`;$('deviceSelect').append(o)})}catch(e){}}
$('startBtn').onclick=async()=>{
 if(!audioSupported){alert('Microphone capture needs a modern browser and HTTPS or localhost.');return}
 try{
  stream=await navigator.mediaDevices.getUserMedia({audio:{deviceId:$('deviceSelect').value?{exact:$('deviceSelect').value}:undefined,echoCancellation:false,noiseSuppression:false,autoGainControl:false}});
  const latencyMode=$('latencyMode').value;ctx=new AudioContext({latencyHint:latencyMode});await ctx.resume();connectGraph();updateLatencyReadout();
  $('startBtn').disabled=true;$('stopBtn').disabled=false;$('recordBtn').disabled=false;
  setStatus('Microphone active',true);await refreshDevices();draw();
 }catch(e){alert('Could not start microphone: '+e.message)}
};
$('stopBtn').onclick=()=>{
 if(recorder&&recorder.state==='recording')recorder.stop();
 stopPlayback();
 if(metroTimer){clearInterval(metroTimer);metroTimer=null;$('metroBtn').textContent='▶ Start metronome';$('metroBtn').classList.remove('active');$('metroStatus').textContent='Metronome stopped';}
 if(stream)stream.getTracks().forEach(t=>t.stop());
 if(ctx)ctx.close();ctx=null;stream=null;$('latencyValue').textContent='-- ms';$('latencyNote').textContent='Запусти движок, чтобы увидеть доступные показатели. Задержка Bluetooth сюда не входит.';
 $('startBtn').disabled=false;$('stopBtn').disabled=true;$('recordBtn').disabled=true;
 setStatus('Audio engine stopped',false);cancelAnimationFrame(meterRAF);$('liveState').textContent='OFF';$('liveState').classList.add('off');
};
function draw(){if(!ctx)return;const canvas=$('scope'),c=canvas.getContext('2d'),w=canvas.width=canvas.clientWidth*devicePixelRatio,h=canvas.height=canvas.clientHeight*devicePixelRatio;const data=new Uint8Array(analyser.fftSize);
 const frame=()=>{if(!ctx)return;analyser.getByteTimeDomainData(data);c.clearRect(0,0,w,h);c.beginPath();for(let i=0;i<data.length;i++){const x=i/(data.length-1)*w,y=(data[i]/255)*h;i?c.lineTo(x,y):c.moveTo(x,y)}c.strokeStyle='#aa91ff';c.lineWidth=2*devicePixelRatio;c.stroke();
 let sum=0;for(let i=0;i<data.length;i++){const v=(data[i]-128)/128;sum+=v*v}const rms=Math.sqrt(sum/data.length),db=rms>0?20*Math.log10(rms):-60;$('meterBar').style.width=Math.min(100,Math.max(0,(db+55)/55*100))+'%';$('levelText').textContent=db.toFixed(1)+' dB';meterRAF=requestAnimationFrame(frame)};frame()}
function timeString(ms){const s=ms/1000,m=Math.floor(s/60),sec=Math.floor(s%60),t=Math.floor((s%1)*10);return `${String(m).padStart(2,'0')}:${String(sec).padStart(2,'0')}.${t}`}
function tick(){if(recorder&&recorder.state==='recording')$('timer').textContent=timeString(performance.now()-startedAt);timerRAF=requestAnimationFrame(tick)}
$('recordBtn').onclick=()=>{
 if(!mediaDest)return;
 chunks=[];recorder=new MediaRecorder(mediaDest.stream);recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
 recorder.onstop=()=>{const blob=new Blob(chunks,{type:recorder.mimeType||'audio/webm'}),url=URL.createObjectURL(blob);clips.push({blob,url,name:`Take ${clips.length+1}`,duration:performance.now()-startedAt});renderClips();$('playBtn').disabled=false};
 recorder.start();startedAt=performance.now();$('recordBtn').disabled=true;$('stopRecBtn').disabled=false;$('recordBtn').classList.add('recording');tick();
};
$('stopRecBtn').onclick=()=>{if(recorder&&recorder.state==='recording')recorder.stop();$('recordBtn').disabled=false;$('stopRecBtn').disabled=true;$('recordBtn').classList.remove('recording');cancelAnimationFrame(timerRAF)};
function stopPlayback(resetLoop=true){if(activeAudio){activeAudio.pause();activeAudio.currentTime=0;activeAudio=null} $('stopPlayBtn').disabled=true;$('loopBtn').disabled=true;if(resetLoop){loopOn=false;$('loopBtn').textContent='↻ Repeat: Off'}}
function playClip(index=clips.length-1){if(index<0||!clips[index])return;stopPlayback(false);activeAudio=new Audio(clips[index].url);activeAudio.loop=loopOn;activeAudio.onended=()=>{$('stopPlayBtn').disabled=true};activeAudio.play().catch(err=>console.error('Playback failed:',err));$('stopPlayBtn').disabled=false;$('loopBtn').disabled=false;$('playBtn').disabled=false}
$('playBtn').onclick=()=>playClip();
$('loopBtn').onclick=()=>{loopOn=!loopOn;$('loopBtn').textContent='↻ Repeat: '+(loopOn?'On':'Off');if(activeAudio)activeAudio.loop=loopOn};
$('stopPlayBtn').onclick=stopPlayback;
function renderClips(){const root=$('clips');root.innerHTML='';clips.forEach((clip,i)=>{const row=document.createElement('div');row.className='clip';const info=document.createElement('div');info.innerHTML=`<strong>${clip.name}</strong><br><small>${timeString(clip.duration)}</small>`;const actions=document.createElement('div');const play=document.createElement('button');play.textContent='▶';play.title='Play take';play.onclick=()=>playClip(i);const download=document.createElement('button');download.textContent='↓';download.title='Download take';download.onclick=()=>{const a=document.createElement('a');a.href=clip.url;a.download=`amphoria-${i+1}.webm`;a.click()};actions.append(play,download);row.append(info,actions);root.append(row)})}
refreshDevices();


// --- Preset library: built-in sounds + locally saved user presets ---
const presetValues = {
 clean:{gain:100,master:65,drive:0,odTone:68,odLevel:100,tone:82,delay:0,reverb:8,distAmount:25,distTone:60,distLevel:75,overdriveOn:false,distortionOn:false,toneOn:true,delayOn:false,reverbOn:true},
 crunch:{gain:115,master:60,drive:42,odTone:58,odLevel:95,tone:62,delay:8,reverb:12,distAmount:35,distTone:55,distLevel:75,overdriveOn:true,distortionOn:false,toneOn:true,delayOn:false,reverbOn:true},
 metal:{gain:110,master:55,drive:18,odTone:70,odLevel:90,tone:48,delay:4,reverb:10,distAmount:82,distTone:46,distLevel:78,overdriveOn:false,distortionOn:true,toneOn:true,delayOn:false,reverbOn:true},
 ambient:{gain:95,master:62,drive:0,odTone:60,odLevel:100,tone:72,delay:42,reverb:68,distAmount:20,distTone:62,distLevel:75,overdriveOn:false,distortionOn:false,toneOn:true,delayOn:true,reverbOn:true}
};
const presetControlIds=['gain','master','drive','odTone','odLevel','tone','delay','reverb','distAmount','distTone','distLevel'];
function applyPreset(p){
 presetControlIds.forEach(id=>{if(p[id]!==undefined)$(id).value=p[id]});
 ['overdriveOn','distortionOn','toneOn','delayOn','reverbOn'].forEach(id=>{if(p[id]!==undefined)$(id).checked=!!p[id]});
 updateLabels();
 $('liveState').textContent=$('monitor').checked?'ON':'OFF';
}
$('loadPresetBtn').addEventListener('click',()=>{
 const key=$('presetSelect').value;
 const custom=JSON.parse(localStorage.getItem('amphoria-presets')||'{}');
 const p=presetValues[key]||custom[key];
 if(p){applyPreset(p);$('presetStatus').textContent='Loaded: '+$('presetSelect').selectedOptions[0].textContent}
});
$('savePresetBtn').addEventListener('click',()=>{
 const name=prompt('Name this preset:');if(!name||!name.trim())return;
 const custom=JSON.parse(localStorage.getItem('amphoria-presets')||'{}');
 const p={};presetControlIds.forEach(id=>p[id]=+$(id).value);
 ['overdriveOn','distortionOn','toneOn','delayOn','reverbOn'].forEach(id=>p[id]=$(id).checked);
 custom[name.trim()]=p;localStorage.setItem('amphoria-presets',JSON.stringify(custom));
 const option=document.createElement('option');option.value=name.trim();option.textContent='★ '+name.trim();$('presetSelect').append(option);$('presetSelect').value=name.trim();
 $('presetStatus').textContent='Saved locally: '+name.trim();
});
(function restoreCustomPresets(){
 const custom=JSON.parse(localStorage.getItem('amphoria-presets')||'{}');
 Object.keys(custom).forEach(name=>{const o=document.createElement('option');o.value=name;o.textContent='★ '+name;$('presetSelect').append(o)});
})();

// --- Metronome: uses the existing audio context when the engine is running ---
let metroTimer=null,metroNext=0,metroBeat=0;
$('bpm').addEventListener('input',()=>{$('bpmVal').textContent=$('bpm').value});
function metroClick(){
 if(!ctx||ctx.state!=='running')return;
 const osc=ctx.createOscillator(),amp=ctx.createGain();
 osc.type='sine';osc.frequency.value=(metroBeat%4===0)?1200:850;
 amp.gain.setValueAtTime(.0001,ctx.currentTime);
 amp.gain.exponentialRampToValueAtTime(.16,ctx.currentTime+.004);
 amp.gain.exponentialRampToValueAtTime(.0001,ctx.currentTime+.065);
 osc.connect(amp);amp.connect(ctx.destination);osc.start();osc.stop(ctx.currentTime+.07);
 metroBeat++;
}
$('metroBtn').addEventListener('click',()=>{
 if(metroTimer){clearInterval(metroTimer);metroTimer=null;$('metroBtn').textContent='▶ Start metronome';$('metroBtn').classList.remove('active');$('metroStatus').textContent='Metronome stopped';return}
 if(!ctx){$('metroStatus').textContent='Start the audio engine first';return}
 metroBeat=0;metroClick();metroTimer=setInterval(metroClick,60000/+$('bpm').value);
 $('metroBtn').textContent='Ⅱ Stop metronome';$('metroBtn').classList.add('active');$('metroStatus').textContent='Ticking at '+$('bpm').value+' BPM';
});
$('bpm').addEventListener('change',()=>{if(metroTimer){clearInterval(metroTimer);metroTimer=setInterval(metroClick,60000/+$('bpm').value);$('metroStatus').textContent='Ticking at '+$('bpm').value+' BPM'}});


/* Sound Lab controls */
['gateOn','cabOn','compOn','chorusOn','phaserOn','flangerOn','gateThreshold','cabType','compAmount','chorusDepth','phaserRate','flangerDepth'].forEach(id=>{
 const node=$(id);node.addEventListener('input',()=>{const out=$(id+'Val');if(out)out.textContent=id==='gateThreshold'?node.value+' dB':id==='cabType'?node.selectedOptions[0].textContent:node.value+'%';applySoundLab()});
});
$('toneGenerate').addEventListener('click',()=>{
 const q=$('tonePrompt').value.toLowerCase().trim();
 if(!q){$('toneStatus').textContent='Describe the sound first.';return}
 const dark=/dark|djent|metal|heavy|symphonic|skillet|aggressive/.test(q),clean=/clean|crystal|bright|acoustic/.test(q),ambient=/ambient|dream|space|wide|ethereal/.test(q),crunch=/crunch|classic|rock|warm/.test(q);
 const set=(id,v)=>{ $(id).value=v;const out=$(id+'Val');if(out)out.textContent=id==='gateThreshold'?v+' dB':v+'%'; };
 if(dark){set('gain',112);set('master',58);set('drive',18);set('distAmount',78);set('distTone',48);set('distLevel',76);$('overdriveOn').checked=false;$('distortionOn').checked=true;$('gateOn').checked=true;set('gateThreshold',-43);$('cabOn').checked=true;$('cabType').value='modern';$('compOn').checked=true;set('compAmount',54);$('reverbOn').checked=true;set('reverb',18);$('delayOn').checked=false;$('chorusOn').checked=false;$('phaserOn').checked=false;$('flangerOn').checked=false;}
 else if(clean){set('gain',95);set('master',68);set('tone',82);$('distortionOn').checked=false;$('overdriveOn').checked=false;$('cabOn').checked=true;$('cabType').value='bright';$('compOn').checked=true;set('compAmount',24);$('chorusOn').checked=false;}
 else if(ambient){set('master',62);set('tone',70);$('cabOn').checked=true;$('cabType').value='open';$('reverbOn').checked=true;set('reverb',68);$('delayOn').checked=true;set('delay',45);$('chorusOn').checked=true;set('chorusDepth',58);$('phaserOn').checked=true;set('phaserRate',22);}
 else if(crunch){set('gain',108);set('drive',46);$('overdriveOn').checked=true;$('distortionOn').checked=false;$('cabOn').checked=true;$('cabType').value='vintage';$('compOn').checked=true;set('compAmount',35);$('reverbOn').checked=true;set('reverb',15);}
 else{$('toneStatus').textContent='Try dark metal, clean, ambient, or classic rock.';return;}
 updateLabels();applySoundLab();$('toneStatus').textContent='Tone built locally. Tweak it, then save it as a preset.';
});
$('exportPresets').addEventListener('click',()=>{const custom=JSON.parse(localStorage.getItem('amphoria-presets')||'{}');const blob=new Blob([JSON.stringify({app:'AMPHORIA',version:1,presets:custom},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='amphoria-presets.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);$('exchangeStatus').textContent='Preset file exported.'});
$('importPresets').addEventListener('click',()=>$('presetFile').click());
$('presetFile').addEventListener('change',async()=>{const file=$('presetFile').files[0];if(!file)return;try{const data=JSON.parse(await file.text()),incoming=data.presets||data;if(!incoming||typeof incoming!=='object'||Array.isArray(incoming))throw new Error('Invalid preset file');const custom=JSON.parse(localStorage.getItem('amphoria-presets')||'{}');Object.entries(incoming).forEach(([name,p])=>{if(p&&typeof p==='object')custom[name]=p});localStorage.setItem('amphoria-presets',JSON.stringify(custom));$('exchangeStatus').textContent='Imported '+Object.keys(incoming).length+' preset(s). Reload to refresh the preset list.';}catch(e){$('exchangeStatus').textContent='Import failed: '+e.message;} $('presetFile').value='';});
function labAutoCorrelate(buf,sr){let rms=0;for(let i=0;i<buf.length;i++)rms+=buf[i]*buf[i];rms=Math.sqrt(rms/buf.length);if(rms<.012)return -1;let best=-1,bestCorr=0;for(let lag=40;lag<buf.length/2;lag++){let corr=0;for(let i=0;i<buf.length/2;i++)corr+=buf[i]*buf[i+lag];corr/=buf.length/2;if(corr>bestCorr){bestCorr=corr;best=lag;}if(corr<bestCorr*.85&&best>0)break;}return best>0?sr/best:-1;}
let labRAF=0;
function drawSoundLab(){if(!ctx||!analyser)return;const can=$('spectrumCanvas'),g=can.getContext('2d'),w=can.width=Math.max(1,Math.floor(can.clientWidth*devicePixelRatio)),h=can.height=Math.max(1,Math.floor(can.clientHeight*devicePixelRatio)),freq=new Uint8Array(analyser.frequencyBinCount),time=new Float32Array(analyser.fftSize);analyser.getByteFrequencyData(freq);analyser.getFloatTimeDomainData(time);g.clearRect(0,0,w,h);for(let i=0;i<64;i++){const v=freq[Math.floor(i/64*freq.length)]/255,bh=v*h*.94;g.fillStyle='#e9a83b';g.fillRect(i*w/64,h-bh,Math.max(1,w/64-2),bh);}const hz=labAutoCorrelate(time,ctx.sampleRate);if(hz>0&&hz<1400){const midi=Math.round(69+12*Math.log2(hz/440)),target=440*Math.pow(2,(midi-69)/12),names=['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'],note=names[(midi%12+12)%12]+(Math.floor(midi/12)-1),cents=Math.round(1200*Math.log2(hz/target));$('tunerNote').textContent=note;$('tunerHz').textContent=hz.toFixed(1)+' Hz';$('tunerCents').textContent=(cents>0?'+':'')+cents+'¢';$('tunerNeedle').style.left=Math.max(2,Math.min(98,50+cents/50*45))+'%';}else{$('tunerNote').textContent='--';$('tunerHz').textContent='Play a clear note';$('tunerCents').textContent='0¢';$('tunerNeedle').style.left='50%';}labRAF=requestAnimationFrame(drawSoundLab);}
$('startBtn').addEventListener('click',()=>{const wait=()=>{if(ctx&&analyser){cancelAnimationFrame(labRAF);drawSoundLab();}else if(!ctx)setTimeout(wait,100);};setTimeout(wait,250);});
$('stopBtn').addEventListener('click',()=>{cancelAnimationFrame(labRAF);$('tunerNote').textContent='--';$('tunerHz').textContent='Start engine to tune';$('tunerCents').textContent='0¢';const can=$('spectrumCanvas'),g=can.getContext('2d');g.clearRect(0,0,can.width,can.height);});


// AMPHORIA 6.0 page navigation
(function initPageNavigation(){
 const links=[...document.querySelectorAll('.nav-link[data-page]')];
 const title=document.getElementById('pageTitle');
 const labels={studio:'STUDIO',pedalboard:'PEDALBOARD',lab:'SOUND LAB',tools:'PRESETS & TOOLS',recordings:'RECORDINGS'};
 function showPage(page){
  if(!labels[page])page='studio';
  document.body.dataset.page=page;
  links.forEach(link=>link.classList.toggle('active',link.dataset.page===page));
  if(title)title.textContent=labels[page];
  history.replaceState(null,'','#'+page);
 }
 links.forEach(link=>link.addEventListener('click',event=>{
  event.preventDefault();
  showPage(link.dataset.page);
 }));
 const initial=location.hash.replace('#','');
 showPage(labels[initial]?initial:'studio');
})();
