// Read-only presentation: video, recorded camera crops and rounded telemetry.
const $ = id => document.getElementById(id);
const video = $('replay-source');
const cases = ['success', 'collision', 'timeout'];
const titles = ['绕障停稳', '碰撞障碍', '接近但未停稳'];
let scene, atlas, frame = 0, generation = 0, controller, active = 1;
const requestedScene = Number(new URLSearchParams(location.search).get('scene'));
let selected = Number.isInteger(requestedScene) && requestedScene >= 1 && requestedScene <= 3 ? requestedScene : 1;
const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = './crazyflie.css'; document.head.append(css);
document.body.classList.add('crazyflie');
document.querySelectorAll('[data-difficulty]').forEach(button => {
  const cf = button.dataset.difficulty === 'CF';
  button.classList.toggle('active', cf); button.setAttribute('aria-pressed', String(cf));
  button.onclick = () => { if (!cf) location.href = `./?task=${button.dataset.difficulty}`; };
});
document.querySelector('.model-tag').textContent = 'Crazyflie · FlyVis + MLP · 13,570 参数';
document.querySelector('.column-heading').innerHTML = '<h2>视觉输入</h2><span>单相机 / 双裁剪</span>';
document.querySelector('.eye-card .readout-caption').textContent = '相机经 BOX 缩放后的重叠裁剪';
$('eyes-title').textContent = '双重叠裁剪';
document.querySelectorAll('.eye-pair figcaption').forEach((el,i)=>el.textContent=i?'右裁剪':'左裁剪');
$('trajectory-view').textContent = '俯视 · X→ Y↑';
document.querySelector('.hex-card').innerHTML = '<div class="card-head"><h2>原始相机</h2><span class="card-tag">64 × 48</span></div><canvas id="cf-raw" width="64" height="48" aria-label="记录时的真实相机输入"></canvas><p class="readout-caption">实际策略输入 · 最近邻放大</p>';
document.querySelector('.t4-card').innerHTML = '<div class="card-head"><h2>停车判据</h2><span class="card-tag">连续 2 s</span></div><div class="cf-criteria"><p>距离 ≤ 0.25 m</p><p>速度 ≤ 0.08 m/s</p><p>朝向误差 ≤ 0.2 rad</p><p>高度误差 ≤ 0.12 m</p></div><strong id="cf-hold">0.00 / 2.00 s</strong><meter id="cf-hold-meter" min="0" max="2" value="0" aria-label="连续合格停车时间"></meter>';
document.querySelectorAll('.camera-card .badge')[0].textContent = '外部镜头 · MuJoCo';
document.querySelectorAll('.camera-card .badge')[1].textContent = '俯视轨迹 · 显示辅助';
$('camera-image').setAttribute('aria-label', 'Crazyflie 外部飞行画面');
$('topdown-image').setAttribute('aria-label', 'Crazyflie 同帧俯视轨迹');
$('trajectory').setAttribute('aria-label', 'Crazyflie 飞行路径、树障碍与停车目标，单位米');
document.querySelector('.legend-fly').parentElement.lastChild.textContent = '无人机';
document.querySelector('.position-readout small').textContent = '位置 · m';
document.querySelector('.output-card').setAttribute('aria-label', '当前帧物理单位动作输出');
document.querySelector('.output-card .right-head > span').textContent = '物理单位';
document.querySelector('.network-action-summary').innerHTML = '<div><span>前进 · m/s</span><strong id="network-action-0">—</strong><i id="network-action-bar-0"><b></b></i></div><div><span>偏航 · rad/s</span><strong id="network-action-1">—</strong><i id="network-action-bar-1"><b></b></i></div>';
document.querySelector('.output-caption').textContent = '30 Hz 策略指令 → 官方 PID';
document.querySelector('.quality-control').hidden = true;
$('panel-divider').hidden = true;
$('model-network').innerHTML = `<div class="network-heading"><h2>模型结构</h2><span class="network-flow-note">纯视觉 → 偏航 / 前进</span></div>
<div class="cf-model" role="img" aria-label="64乘48相机，两个32乘32裁剪，冻结FlyVis，固定eye_sumdiff变换，144到64到64到2的MLP，官方PID">
<div><strong>相机</strong><span>64 × 48</span><small>双重叠裁剪 · 32 × 32</small></div><b>→</b><div><strong>冻结 FlyVis</strong><span>7 子步 / 帧</span><small>保留神经动力学状态</small></div><b>→</b><div><strong>eye_sumdiff</strong><span>144 维</span><small>固定特征变换</small></div><b>→</b><div><strong>SiLU MLP</strong><span>144 → 64 → 64 → 2</span><small>13,570 个可训练参数</small></div><b>→</b><div><strong>官方 PID</strong><span>偏航 + 前进</span><small>定高由底层控制器处理</small></div></div>
<div class="network-legend"><span>结构示意 · 现有回放未记录逐帧神经活动</span><span id="cf-model-frame">同帧动作回放</span></div>`;
document.querySelector('.footer').innerHTML = '<span>ConnectomeFlight · FlyVis × Crazyflie</span><span>成功 / 碰撞 / 超时 · 冻结回放</span>';
document.querySelector('#info-dialog .info-content').innerHTML = `<p>Crazyflie 纯视觉策略：64 × 48 相机经两个重叠裁剪输入冻结 FlyVis，以固定 eye_sumdiff 变换接入 144→64→64→2 SiLU MLP。策略不读取 IMU、位姿、速度、距离、时钟或上一动作。轨迹与遥测仅用于显示。</p><p>训练方式为 BC + DAgger。2026-11-20 原始封存测试：64 场景 × 3 起点，168/192 成功（87.5%）、18 次碰撞、6 次超时；镜像和重复起点存在相关性。三段视频来自同一最终模型在 2026-11-23 记录的代表回放，不用于重新计算成功率。</p><p>策略频率 30 Hz，视频 15 fps，以正常速度回放；视频末尾约 1.5 s 为终帧停留。相机输入、轨迹、动作和停车时间按同一记录帧同步。模型区域展示实际结构，现有记录未保存逐帧神经活动。</p><p>底层调用官方 Crazyflie 固件 2025.12.1 PID 与 mixer。物理 1500 Hz、姿态环 500 Hz、位置/速度环 100 Hz。仿真使用真值状态和理想化电机，结果尚未经实机验证。</p>`;
$('info-open').onclick = () => $('info-dialog').showModal();
$('info-close').onclick = () => $('info-dialog').close();
for (const dialog of document.querySelectorAll('dialog')) dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
const enable = on => document.querySelectorAll('#play-button,#restart-button,#step-back,#step-forward,#timeline,#loop-button,#share-open,[data-camera-view],[data-playback-toggle],[data-playback-timeline]').forEach(el => { el.disabled = !on; });
function paint(id, x, y, w, h) {
  const canvas = $(id); canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d'); ctx.drawImage(video, x, y, w, h, 0, 0, w, h);
}
function input(id, dx, width, height) {
  const canvas = $(id); canvas.width = width; canvas.height = height;
  canvas.getContext('2d').drawImage(atlas, (frame % 8) * 128 + dx, Math.floor(frame / 8) * 48, width, height, 0, 0, width, height);
}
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
  frame = Math.min(scene.frames.length-1, Math.max(0, Math.floor(mediaTime*15+.001)));
  const row = scene.frames[frame];
  paint('camera-image',24,114,832,528); paint('topdown-image',884,513,372,248);
  input('cf-raw',0,64,48);input('eye-left',64,32,32);input('eye-right',96,32,32);drawMap();
  if($('camera-dialog').open) paint('camera-image-large', ...(active===1?[24,114,832,528]:[884,513,372,248]));
  $('position-xy').textContent = `${row[1].toFixed(2)}, ${row[2].toFixed(2)}`;
  $('distance').textContent = `${scene.distances[frame].toFixed(2)} m`;
  $('camera-position').textContent = `高度 ${row[3].toFixed(2)} m`;
  $('sim-time').textContent = $('topdown-time').textContent = `T + ${row[0].toFixed(3)} S`;
  $('cf-hold').textContent = `${row[8].toFixed(2)} / 2.00 s`; $('cf-hold-meter').value = row[8];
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
  $('cf-model-frame').textContent = `同帧动作 · ${row[0].toFixed(2)} s`;
}
async function load(index, target=0) {
  const token=++generation; controller?.abort(); controller=new AbortController();const signal=controller.signal;const loadController=controller;selected=index;
  video.pause();enable(false);scene=null;atlas=null;$('loading').classList.remove('hidden','load-failed');$('retry-load').hidden=true;
  $('playback-status').textContent='加载中';$('loading-message').textContent='正在准备 Crazyflie 同步回放…';$('loading-hint').textContent='飞行画面与真实相机输入来自同一条轨迹记录';
  const url=new URL(location.href);url.searchParams.set('task','CF');url.searchParams.set('scene',index);url.searchParams.delete('frame');history.replaceState({},'',url);
  document.querySelectorAll('[data-scene]').forEach((button,i)=>{button.classList.toggle('active',i===index-1);button.setAttribute('aria-pressed',String(i===index-1));button.querySelector('.scene-detail').textContent=titles[i];button.onclick=()=>load(i+1);});
  const stem=`./media/cf-${cases[index-1]}`;
  let timer=setTimeout(()=>loadController.abort(new Error('加载超时，请重试')),30000);
  try {
    const data=await fetch(`${stem}-display.json`,{signal}).then(r=>{if(!r.ok)throw new Error('回放数据载入失败');return r.json();});
    if(data.format!=='crazyflie-presentation-v1'||!data.frames.length)throw new Error('回放数据格式不匹配');
    const image=new Image();image.src=`${stem}-inputs.png`;
    const ready=new Promise((resolve,reject)=>{video.onloadeddata=resolve;video.onerror=()=>reject(new Error('视频载入失败'));});
    video.src=`${stem}.mp4`;video.load();
    await Promise.race([Promise.all([image.decode(),ready]),new Promise((_,reject)=>{if(signal.aborted)reject(new Error('加载已取消或超时'));else signal.addEventListener('abort',()=>reject(new Error('加载已取消或超时')),{once:true});})]);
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
function seek(n){if(scene)video.currentTime=Math.max(0,Math.min(scene.frames.length-1,n))/15;}
async function toggle(){if(!scene)return;if(video.paused){if(video.ended)video.currentTime=0;try{await video.play();}catch{ $('playback-status').textContent='点击播放以继续'; }}else video.pause();render();}
$('play-button').onclick=toggle;$('restart-button').onclick=()=>seek(0);
$('step-back').onclick=()=>{video.pause();seek(frame-1);};$('step-forward').onclick=()=>{video.pause();seek(frame+1);};
document.querySelectorAll('#timeline,[data-playback-timeline]').forEach(el=>el.oninput=()=>{video.pause();seek(Number(el.value));});
document.querySelectorAll('[data-playback-toggle]').forEach(el=>el.onclick=toggle);
$('speed').onchange=()=>{video.playbackRate=Number($('speed').value);};
$('loop-button').onclick=()=>{video.loop=!video.loop;$('loop-button').setAttribute('aria-pressed',String(video.loop));};
$('retry-load').onclick=()=>load(selected);$('startup-retry').hidden=true;
document.querySelectorAll('[data-camera-view]').forEach(button=>button.onclick=()=>{active=button.dataset.cameraView==='follow'?1:2;$('camera-dialog-title').textContent=active===1?'Crazyflie 外部镜头':'Crazyflie 俯视轨迹';$('camera-dialog-resolution').textContent=active===1?'832 × 528':'372 × 248';$('camera-dialog').showModal();render();});
$('camera-close').onclick=()=>$('camera-dialog').close();
$('camera-original').onclick=()=>{$('camera-original').href=$('camera-image-large').toDataURL();$('camera-original').download=`Crazyflie-${cases[selected-1]}-${frame}.png`;};
$('share-open').onclick=()=>{$('share-description').textContent=`Crazyflie · ${titles[selected-1]}`;updateShare();$('share-dialog').showModal();};
function updateShare(){const url=new URL(location.href);if($('share-frame').checked)url.searchParams.set('frame',frame);else url.searchParams.delete('frame');$('share-url').value=url.href;}
$('share-frame').onchange=updateShare;$('share-close').onclick=()=>$('share-dialog').close();
$('share-copy').onclick=async()=>{try{await navigator.clipboard.writeText($('share-url').value);$('share-feedback').textContent='链接已复制';}catch{$('share-url').select();$('share-feedback').textContent='请复制已选中的链接';}};
document.addEventListener('keydown',event=>{if(event.target.matches('input,select,textarea,button')||document.querySelector('dialog[open]'))return;if(event.code==='Space'){event.preventDefault();toggle();}if(event.key==='ArrowRight'){event.preventDefault();video.pause();seek(frame+1);}if(event.key==='ArrowLeft'){event.preventDefault();video.pause();seek(frame-1);}});
for(const event of ['seeked','loadeddata','pause','play','ended'])video.addEventListener(event,()=>render());
function tick(now,meta){render(meta.mediaTime);video.requestVideoFrameCallback(tick);}
if(video.requestVideoFrameCallback)video.requestVideoFrameCallback(tick);else video.addEventListener('timeupdate',()=>render());
const initialFrame=Number(new URLSearchParams(location.search).get('frame'))||0;
load(selected,initialFrame);
