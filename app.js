
const $ = id => document.getElementById(id);
let ctx, stream, source, inputGain, driveHighpass, drivePreGain, shaper, driveToneFilter, driveLevel, distHighpass, distPreGain, distShaper, distToneFilter, distLevel, filter, delayNode, delayFeedback, delayWet, convolver, reverbWet, master, monitorGain, analyser, mediaDest, recorder, chunks=[];
let clips=[], activeAudio=null, loopOn=false, startedAt=0, timerRAF, meterRAF;
const audioSupported = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.AudioContext);
function setStatus(text,live){$('statusText').textContent=text;$('statusDot').classList.toggle('live',!!live)}
function updateLatencyReadout(){if(!ctx)return;const parts=[];if(Number.isFinite(ctx.baseLatency))parts.push(ctx.baseLatency*1000);if(Number.isFinite(ctx.outputLatency))parts.push(ctx.outputLatency*1000);const total=parts.reduce((a,b)=>a+b,0);$('latencyValue').textContent=parts.length?total.toFixed(1)+' ms':'Not reported';$('latencyNote').textContent=parts.length?'Оценка по показателям браузера (base + output). Bluetooth-кодек и задержка самих наушников не учитываются.':'Браузер не сообщил показатели задержки. Bluetooth-задержка не измеряется.';}
function makeCurve(amount){const n=44100,curve=new Float32Array(n),k=1+amount*18,norm=Math.tanh(k);for(let i=0;i<n;i++){const x=i*2/(n-1)-1;curve[i]=Math.tanh(k*x)/norm;}return curve}
function makeHardClipCurve(amount){const n=44100,curve=new Float32Array(n),drive=1+amount*24,limit=1/(1+amount*2.2);for(let i=0;i<n;i++){const x=(i*2/(n-1)-1)*drive;curve[i]=Math.max(-limit,Math.min(limit,x))/limit;}return curve}
function impulse(seconds=2.1,decay=2.4){const rate=ctx.sampleRate,length=rate*seconds,b=ctx.createBuffer(2,length,rate);for(let c=0;c<2;c++){const d=b.getChannelData(c);for(let i=0;i<length;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/length,decay)}return b}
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
 sum.connect(master);master.connect(analyser);master.connect(mediaDest);master.connect(monitorGain);monitorGain.connect(ctx.destination);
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
