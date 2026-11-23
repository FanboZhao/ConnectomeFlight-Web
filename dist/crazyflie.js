import { ModelNetwork } from './model-network.js?v=cf-sensors-20261123';
// Read-only presentation: video, recorded camera crops and rounded telemetry.
const $ = id => document.getElementById(id);
const video = $('replay-source');
const cases = ['success', 'collision', 'timeout'];
const titles = ['绕障停稳', '碰撞障碍', '接近但未停稳'];
let scene, atlas, frame = 0, selectedCell = 0, generation = 0, controller, active = 1;
const requestedScene = Number(new URLSearchParams(location.search).get('scene'));
let selected = Number.isInteger(requestedScene) && requestedScene >= 1 && requestedScene <= 3 ? requestedScene : 1;
const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = './crazyflie.css?v=cf-sensors-20261123'; document.head.append(css);
document.body.classList.add('crazyflie');
document.querySelectorAll('[data-difficulty]').forEach(button => {
  const cf = button.dataset.difficulty === 'CF';
  button.classList.toggle('active', cf); button.setAttribute('aria-pressed', String(cf));
  button.onclick = () => { if (!cf) location.href = `./?task=${button.dataset.difficulty}`; };
});
document.querySelector('.model-tag').textContent = 'Crazyflie · FlyVis + MLP · 13,570 参数';
document.querySelector('.column-heading').innerHTML = '<h2>视觉输入</h2><span>单相机 / 双裁剪</span>';
document.querySelector('.eye-card .readout-caption').textContent = 'BOX 缩放 → RGB 均值 / 255 → FlyVis';
$('eyes-title').textContent = '灰度裁剪';
document.querySelectorAll('.eye-pair figcaption').forEach((el,i)=>el.textContent=i?'右裁剪':'左裁剪');
$('trajectory-view').textContent = '俯视 · X→ Y↑';
document.querySelector('.hex-card').innerHTML = '<div class="card-head"><h2>原始相机</h2><span class="card-tag">64 × 48</span></div><canvas id="cf-raw" width="64" height="48" aria-label="记录时的真实相机输入"></canvas><p class="readout-caption">记录时的彩色相机画面</p>';
document.querySelector('.eye-card').classList.add('cf-sensor-stack');
document.querySelector('.eye-card').insertAdjacentHTML('beforeend', '<div class="cf-hex-heading"><h3>六边形采样</h3><span>721 / 裁剪</span></div><div class="hex-pair cf-hex-pair"><figure><canvas id="hex-left" aria-label="左裁剪经 FlyVis BoxEye 六边形采样"></canvas><figcaption>左裁剪</figcaption></figure><figure><canvas id="hex-right" aria-label="右裁剪经 FlyVis BoxEye 六边形采样"></canvas><figcaption>右裁剪</figcaption></figure></div><div class="scale-line"><span>0</span><i class="visual-scale"></i><span>≥0.7</span></div>');
// The original T4/T5 card and its eight cell-type controls match the fly tasks.
document.querySelectorAll('.t4-card figcaption').forEach((el,i)=>el.firstChild.textContent=i?'右裁剪 ':'左裁剪 ');
document.querySelectorAll('.camera-card .badge')[0].textContent = '外部镜头 · MuJoCo';
document.querySelectorAll('.camera-card .badge')[1].textContent = '固定俯视 · MuJoCo 环境相机';
$('camera-image').setAttribute('aria-label', 'Crazyflie 外部飞行画面');
$('topdown-image').setAttribute('aria-label', 'Crazyflie 从同一物理状态渲染的固定俯视环境相机');
$('trajectory').setAttribute('aria-label', 'Crazyflie 飞行路径、树障碍与停车目标，单位米');
document.querySelector('.legend-fly').parentElement.lastChild.textContent = '无人机';
document.querySelector('.position-readout small').textContent = '位置 · m';
document.querySelector('.output-card').setAttribute('aria-label', '当前帧物理单位动作输出');
document.querySelector('.output-card .right-head > span').textContent = '物理单位';
document.querySelector('.network-action-summary').innerHTML = '<div><span>前进 · m/s</span><strong id="network-action-0">—</strong><i id="network-action-bar-0"><b></b></i></div><div><span>偏航 · rad/s</span><strong id="network-action-1">—</strong><i id="network-action-bar-1"><b></b></i></div>';
document.querySelector('.output-caption').textContent = '30 Hz 策略指令 → 官方 PID';
document.querySelector('.quality-control').hidden = true;
$('panel-divider').hidden = true;
// Keep the same interactive model canvas and dialogs as the other tasks.
$('network-dialog-title').textContent='Crazyflie · 冻结 FlyVis + MLP · 13,570 参数';
document.querySelector('.network-flow-note').textContent = '灰度视觉 → FlyVis → MLP → 动作';
const inputs=document.querySelector('.input-column');
inputs.insertBefore(document.querySelector('.hex-card'),document.querySelector('.eye-card'));
document.querySelector('.footer').innerHTML = '<span>ConnectomeFlight · FlyVis × Crazyflie</span><span>成功 / 碰撞 / 超时 · 冻结回放</span>';
document.querySelector('#info-dialog .info-content').innerHTML = `<p>Crazyflie 纯视觉策略：64 × 48 彩色相机经两个重叠裁剪、BOX 缩放及 RGB 均值归一化后，以灰度输入冻结 FlyVis，以固定 eye_sumdiff 变换接入 144→64→64→2 SiLU MLP。策略不读取 IMU、位姿、速度、距离、时钟或上一动作。轨迹与遥测仅用于显示。</p><p>训练方式为 BC + DAgger。2026-11-20 原始封存测试：64 场景 × 3 起点，168/192 成功（87.5%）、18 次碰撞、6 次超时；镜像和重复起点存在相关性。三段视频来自同一最终模型在 2026-11-23 记录的代表回放，不用于重新计算成功率。</p><p>策略频率 30 Hz，视频 15 fps，以正常速度回放；视频末尾约 1.5 s 为终帧停留。相机输入、轨迹、动作和停车时间按同一记录帧同步。模型区域由同一相机记录在冻结 FlyVis 与原 MLP 中离线重建，节点亮度表示连续模型活动，不是生物脉冲。连接抽样自真实视觉连接与 MLP 权重；精确活动和权重不公开。终止帧与末尾停留保持最后一次执行动作的模型状态。</p><p>底层调用官方 Crazyflie 固件 2025.12.1 PID 与 mixer。物理 1500 Hz、姿态环 500 Hz、位置/速度环 100 Hz。仿真使用真值状态和理想化电机，结果尚未经实机验证。</p>`;
const details=document.createElement('details');details.innerHTML='<summary>视觉细胞与显示说明</summary><p id="network-population"></p><p id="network-sampling"></p><p id="network-validation"></p><div id="network-cell-types" class="network-cell-types"></div>';
document.querySelector('#info-dialog .info-content').append(details);
const network=new ModelNetwork();network.crazyflie=true;
let requestedFrame=null, resumeAfterBuffer=false;
async function ensureNetwork(target) {
  if(!scene || network.hasFrame(target))return;
  const token=generation;requestedFrame=target;resumeAfterBuffer=!video.paused || resumeAfterBuffer;video.pause();
  $('playback-status').textContent='缓冲中';
  try {await network.ensureFrame(target);if(token!==generation || requestedFrame!==target)return;requestedFrame=null;render(target/15);if(resumeAfterBuffer){resumeAfterBuffer=false;await video.play();}}
  catch(error){if(token===generation && !controller.signal.aborted){resumeAfterBuffer=false;$('playback-status').textContent='加载失败';$('loading-message').textContent=error.message;$('retry-load').hidden=false;$('loading').classList.remove('hidden');}}
}
$('cell-types-open').onclick=()=>$('info-dialog').showModal();
$('info-open').onclick = () => $('info-dialog').showModal();
$('info-close').onclick = () => $('info-dialog').close();
for (const dialog of document.querySelectorAll('dialog')) dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
const enable = on => document.querySelectorAll('#network-expand,[data-network-reset],#play-button,#restart-button,#step-back,#step-forward,#timeline,#loop-button,#share-open,[data-camera-view],[data-playback-toggle],[data-playback-timeline]').forEach(el => { el.disabled = !on; });
function paint(id, x, y, w, h) {
  const canvas = $(id); canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d'); ctx.drawImage(video, x, y, w, h, 0, 0, w, h);
}
function input(id, dx, width, height) {
  const canvas = $(id); canvas.width = width; canvas.height = height;
  canvas.getContext('2d').drawImage(atlas, (frame % 8) * 128 + dx, Math.floor(frame / 8) * 48, width, height, 0, 0, width, height);
}
const hexPaths=new WeakMap();
function drawHex(canvas,kind,eye) {
  const width=canvas.clientWidth,height=canvas.clientHeight;
  if(width<1||height<1||!scene)return;
  const dpr=Math.min(devicePixelRatio||1,2);
  if(canvas.width!==Math.round(width*dpr)||canvas.height!==Math.round(height*dpr)){canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);}
  const ctx=canvas.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);
  let cached=hexPaths.get(canvas);
  if(!cached||cached.width!==width||cached.height!==height||cached.uv!==scene.hexUV){
    const unit=Math.min((width-9)/28.8,(height-9)/32.5),radius=unit/Math.sqrt(3)*.97;
    const paths=scene.hexUV.map(([u,v])=>{const x=width/2+v*Math.sqrt(3)/2*unit,y=height/2+(u+v/2)*unit,path=new Path2D();for(let p=0;p<6;p++){const angle=p*Math.PI/3,px=x+Math.cos(angle)*radius,py=y+Math.sin(angle)*radius;if(p===0)path.moveTo(px,py);else path.lineTo(px,py);}path.closePath();return path;});
    cached={width,height,uv:scene.hexUV,paths};hexPaths.set(canvas,cached);
  }
  ctx.fillStyle='#0d1820';ctx.fillRect(0,0,width,height);
  for(let i=0;i<scene.hexUV.length;i++){
    const index=kind==='visual'?scene.sensorOffsets.hexVisual+eye*721+i:scene.sensorOffsets.hexActivity+(eye*8+selectedCell)*721+i;
    ctx.fillStyle=network.colorAt(index);ctx.fill(cached.paths[i]);
  }
}
document.querySelectorAll('[data-cell]').forEach(button=>{
  button.onclick=()=>{selectedCell=Number(button.dataset.cell);document.querySelectorAll('[data-cell]').forEach(el=>{const active=Number(el.dataset.cell)===selectedCell;el.classList.toggle('selected',active);el.setAttribute('aria-pressed',String(active));});render();};
  button.addEventListener('keydown',event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();const next=event.key==='Home'?0:event.key==='End'?7:(Number(button.dataset.cell)+(event.key==='ArrowRight'?1:7))%8;const target=document.querySelector(`[data-cell="${next}"]`);target.focus();target.click();});
});
new ResizeObserver(()=>{if(scene)render();}).observe(document.querySelector('.input-column'));
function drawMap() {
  const canvas = $('trajectory'), ctx = canvas.getContext('2d'); canvas.width = 300; canvas.height = 260;
  const xy = (x,y) => [18+x/6*264, 232-y/4*204];
  ctx.fillStyle = '#101e28'; ctx.fillRect(0,0,300,260);
  ctx.strokeStyle = '#253b47'; ctx.lineWidth = 1;
  for(let x=0;x<=6;x++){ctx.beginPath();ctx.moveTo(...xy(x,0));ctx.lineTo(...xy(x,4));ctx.stroke();}
  for(let y=0;y<=4;y++){ctx.beginPath();ctx.moveTo(...xy(0,y));ctx.lineTo(...xy(6,y));ctx.stroke();}
  for(const t of scene.trees){ctx.beginPath();ctx.arc(...xy(t.x,t.y),t.r*44,0,Math.PI*2);ctx.fillStyle='#78967f';ctx.fill();}
  ctx.beginPath();ctx.arc(...xy(...scene.goal),.25*44,0,Math.PI*2);ctx.strokeStyle='#b9e8d3';ctx.lineWidth=2;ctx.stroke();
  const path = (end, color, dash) => {ctx.beginPath();ctx.setLineDash(dash);scene.frames.slice(0,end+1).forEach((p,i)=>ctx[i?'lineTo':'moveTo'](...xy(p[1],p[2])));ctx.strokeStyle=color;ctx.lineWidth=2;ctx.stroke();ctx.setLineDash([]);};
  path(scene.frames.length-1,'#415461',[3,4]);path(frame,'#b9e8d3',[]);
  ctx.beginPath();ctx.arc(...xy(scene.frames[0][1],scene.frames[0][2]),4,0,Math.PI*2);ctx.strokeStyle='#9bb0bd';ctx.stroke();
  const p=scene.frames[frame];ctx.beginPath();ctx.arc(...xy(p[1],p[2]),4,0,Math.PI*2);ctx.fillStyle='#e8c78e';ctx.fill();
}
function render(mediaTime = video.currentTime) {
  if(!scene || !atlas || video.readyState<2 || video.seeking) return;
  const nextFrame=Math.min(scene.frames.length-1, Math.max(0, Math.round(mediaTime*15)));
  if(!network.hasFrame(nextFrame)){ensureNetwork(nextFrame);return;}
  frame=nextFrame;network.setFrame(frame);network.setPlaybackActive(!video.paused);
  const row = scene.frames[frame];
  paint('camera-image',0,0,640,400); paint('topdown-image',640,0,640,400);
  input('cf-raw',0,64,48);input('eye-left',64,32,32);input('eye-right',96,32,32);drawMap();
  if($('camera-dialog').open) paint('camera-image-large', ...(active===1?[0,0,640,400]:[640,0,640,400]));
  $('position-xy').textContent = `${row[1].toFixed(2)}, ${row[2].toFixed(2)}`;
  $('distance').textContent = `${scene.distances[frame].toFixed(2)} m`;
  $('camera-position').textContent = `高度 ${row[3].toFixed(2)} m`;
  $('sim-time').textContent = $('topdown-time').textContent = `T + ${row[0].toFixed(3)} S`;
  for(let eye=0;eye<2;eye++){drawHex($(eye?'hex-right':'hex-left'),'visual',eye);drawHex($(eye?'t4-right':'t4-left'),'activity',eye);}
  $('network-action-0').textContent = row[5].toFixed(3);$('network-action-1').textContent = row[4].toFixed(3);
  for(const [i,value,limit] of [[0,row[5],.6],[1,row[4],.8]]) {
    const bar=$(`network-action-bar-${i}`);
    bar.style.setProperty('--value',`${Math.min(1,Math.abs(value)/limit)*50}%`);
    bar.classList.toggle('negative',value<0);
  }
  $('frame-label').textContent = `${frame+1} / ${scene.frames.length}`;
  document.querySelectorAll('#timeline,[data-playback-timeline]').forEach(el=>{el.max=scene.frames.length-1;el.value=frame;el.style.setProperty('--progress',`${frame/(scene.frames.length-1)*100}%`);});
  document.querySelectorAll('[data-playback-time]').forEach(el=>el.textContent=`${row[0].toFixed(2)} / ${scene.frames.at(-1)[0].toFixed(2)} s`);
  $('timeline-state').textContent = `距离 ${row[7].toFixed(2)} m · 速度 ${row[6].toFixed(2)} m/s`;
  $('playback-status').textContent = video.ended?'回放结束':video.paused?'已暂停':'播放中';
  document.querySelector('.top-status').dataset.state=video.paused?'paused':'playing';
  $('play-button').textContent=video.paused?'▶':'Ⅱ';$('play-button').setAttribute('aria-label',video.paused?'播放':'暂停');
  document.querySelectorAll('[data-playback-toggle]').forEach(el=>el.textContent=video.paused?'▶ 播放':'Ⅱ 暂停');

}
async function load(index, target=0) {
  const token=++generation; controller?.abort(); controller=new AbortController();const signal=controller.signal;const loadController=controller;selected=index;requestedFrame=null;resumeAfterBuffer=false;network.clearScene();
  video.pause();enable(false);scene=null;atlas=null;$('loading').classList.remove('hidden','load-failed');$('retry-load').hidden=true;
  $('playback-status').textContent='加载中';$('loading-message').textContent='正在准备 Crazyflie 同步回放…';$('loading-hint').textContent='飞行画面与真实相机输入来自同一条轨迹记录';
  const url=new URL(location.href);url.searchParams.set('task','CF');url.searchParams.set('scene',index);url.searchParams.delete('frame');history.replaceState({},'',url);
  document.querySelectorAll('[data-scene]').forEach((button,i)=>{button.classList.toggle('active',i===index-1);button.setAttribute('aria-pressed',String(i===index-1));button.querySelector('.scene-detail').textContent=titles[i];button.onclick=()=>load(i+1);});
  const stem=`./media/cf-${cases[index-1]}`;
  let timer=setTimeout(()=>loadController.abort(new Error('加载超时，请重试')),30000);
  try {
    const data=await fetch(`${stem}-display.json?v=cf-sensors-20261123`,{signal}).then(r=>{if(!r.ok)throw new Error('回放数据载入失败');return r.json();});
    if(data.format!=='crazyflie-presentation-v1'||!data.frames.length)throw new Error('回放数据格式不匹配');
    if(token!==generation)return;
    const networkReady=network.loadScene({...data,frames:data.frames.length},`Crazyflie · ${titles[index-1]}`,signal);
    const image=new Image();image.src=`${stem}-inputs.png?v=cf-sensors-20261123`;
    const ready=new Promise((resolve,reject)=>{video.onloadeddata=resolve;video.onerror=()=>reject(new Error('视频载入失败'));});
    video.src=`${stem}.mp4?v=cf-sensors-20261123`;video.load();
    await Promise.race([Promise.all([image.decode(),ready,networkReady]),new Promise((_,reject)=>{if(signal.aborted)reject(new Error('加载已取消或超时'));else signal.addEventListener('abort',()=>reject(new Error('加载已取消或超时')),{once:true});})]);
    if(token!==generation)return;
    if(Math.abs(video.duration-data.frames.length/15)>.11)throw new Error('视频帧数不匹配');
    scene=data;atlas=image;let distance=0;scene.distances=scene.frames.map((p,i)=>{if(i){const q=scene.frames[i-1];distance+=Math.hypot(p[1]-q[1],p[2]-q[2],p[3]-q[3]);}return distance;});
    $('task-summary').textContent=`场景 0${index} · ${titles[index-1]} · 二维码前停车`;
    $('scene-id').textContent=data.scene;
    $('loading').classList.add('hidden');enable(true);render();
    if(target)seek(target);
  } catch(error) {
    if(token!==generation)return;
    $('playback-status').textContent='加载失败';$('loading-message').textContent=error.message;$('loading').classList.add('load-failed');$('retry-load').hidden=false;
  } finally {clearTimeout(timer);}
}
function seek(n){requestedFrame=null;resumeAfterBuffer=false;if(scene)video.currentTime=Math.max(0,Math.min(scene.frames.length-1,n))/15+.001;}
async function toggle(){if(!scene)return;if(requestedFrame!==null&&resumeAfterBuffer){resumeAfterBuffer=false;video.pause();return;}if(video.paused){if(video.ended)video.currentTime=0;try{await video.play();}catch{ $('playback-status').textContent='点击播放以继续'; }}else {resumeAfterBuffer=false;video.pause();}render();}
$('play-button').onclick=toggle;$('restart-button').onclick=()=>seek(0);
$('step-back').onclick=()=>{video.pause();seek(frame-1);};$('step-forward').onclick=()=>{video.pause();seek(frame+1);};
document.querySelectorAll('#timeline,[data-playback-timeline]').forEach(el=>el.oninput=()=>{video.pause();seek(Number(el.value));});
document.querySelectorAll('[data-playback-toggle]').forEach(el=>el.onclick=toggle);
$('speed').onchange=()=>{video.playbackRate=Number($('speed').value);};
$('loop-button').onclick=()=>{video.loop=!video.loop;$('loop-button').setAttribute('aria-pressed',String(video.loop));};
$('retry-load').onclick=()=>load(selected);$('startup-retry').hidden=true;
document.querySelectorAll('[data-camera-view]').forEach(button=>button.onclick=()=>{active=button.dataset.cameraView==='follow'?1:2;$('camera-dialog-title').textContent=active===1?'Crazyflie 外部镜头':'Crazyflie 固定俯视环境相机';$('camera-dialog-resolution').textContent='640 × 400 · MuJoCo 同帧环境渲染';$('camera-dialog').showModal();render();});
$('camera-close').onclick=()=>$('camera-dialog').close();
$('camera-original').onclick=()=>{$('camera-original').href=$('camera-image-large').toDataURL();$('camera-original').download=`Crazyflie-${cases[selected-1]}-${frame}.png`;};
$('share-open').onclick=()=>{$('share-description').textContent=`Crazyflie · ${titles[selected-1]}`;updateShare();$('share-dialog').showModal();};
function updateShare(){const url=new URL(location.href);if($('share-frame').checked)url.searchParams.set('frame',frame);else url.searchParams.delete('frame');$('share-url').value=url.href;}
$('share-frame').onchange=updateShare;$('share-close').onclick=()=>$('share-dialog').close();
$('share-copy').onclick=async()=>{try{await navigator.clipboard.writeText($('share-url').value);$('share-feedback').textContent='链接已复制';}catch{$('share-url').select();$('share-feedback').textContent='请复制已选中的链接';}};
document.addEventListener('keydown',event=>{if(event.target.matches('input,select,textarea,button')||document.querySelector('dialog[open]'))return;if(event.code==='Space'){event.preventDefault();toggle();}if(event.key==='ArrowRight'){event.preventDefault();video.pause();seek(frame+1);}if(event.key==='ArrowLeft'){event.preventDefault();video.pause();seek(frame-1);}});
for(const event of ['seeked','loadeddata','pause','play','ended'])video.addEventListener(event,()=>render());
function tick(now,meta){render(video.paused?video.currentTime:meta.mediaTime);video.requestVideoFrameCallback(tick);}
if(video.requestVideoFrameCallback)video.requestVideoFrameCallback(tick);else video.addEventListener('timeupdate',()=>render());
const initialFrame=Number(new URLSearchParams(location.search).get('frame'))||0;
load(selected,initialFrame);
