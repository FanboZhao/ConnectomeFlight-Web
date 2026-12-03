import { loadImage, REPLAY_VERSION } from './resource.js?v=fast-open-20261203b';
/* Interactive display renderer. Inputs are RGBA appearance pixels and display geometry. */
const byId = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const COLORS = Array.from({ length: 257 }, (_, i) => {
  const t = (i - 128) / 128, a = [34, 68, 60];
  const start = t > .7 ? [165, 228, 176] : a;
  const end = t < 0 ? [122, 178, 226] : t <= .7 ? [165, 228, 176] : [252, 219, 145];
  const k = t < 0 ? -t : t <= .7 ? t / .7 : (t - .7) / .3;
  return `rgb(${start.map((v, j) => Math.round(v + (end[j] - v) * k)).join(',')})`;
});
const STAGES = [
  { id: 'eyes', x: .06, name: '双眼画面', detail: '32 × 32 RGB / 眼' },
  { id: 'vision', x: .265, name: 'FlyVis 视觉网络', detail: '真实细胞活动 · 节点抽样' },
  { id: 'pooled', x: .50, name: '运动特征', detail: '144 · T4/T5 × 3×3 × 双眼' },
  { id: 'readout', x: .625, name: '特征整合', detail: '80 · ReLU' },
  { id: 'latent', x: .735, name: '视觉编码', detail: '32 · ReLU' },
  { id: 'control', x: .835, name: '动作控制', detail: '32 · tanh' },
  { id: 'actions', x: .945, name: '飞行动作', detail: '3 · tanh' },
];
const COMPACT_LABELS = {
  eyes: ['双眼画面', 'RGB'], vision: ['视觉网络', 'FlyVis'], pooled: ['运动特征', '144维'],
  readout: ['特征整合', '80维'], latent: ['视觉编码', '32维'], control: ['动作控制', '32维'],
  actions: ['飞行动作', '3项'],
  compressed: ['固定压缩', '104维'], memory: ['时序记忆', '50 ms'],
};
const VIS115_STAGES = [
  STAGES[0], STAGES[1], { ...STAGES[2], x:.46 },
  { id:'compressed', x:.56, name:'固定压缩', detail:'104 · z-score + pooling' },
  { id:'readout', x:.65, name:'视觉读出', detail:'1 · ReLU' },
  { id:'latent', x:.725, name:'视觉编码', detail:'1 · ReLU' },
  { id:'memory', x:.80, name:'时序记忆', detail:'1 · EMA 50 ms' },
  { id:'control', x:.87, name:'动作控制', detail:'2 · tanh' },
  { ...STAGES[6], x:.955 },
];
// The Vis115 residual policy retains its visual action branch and adds a
// separate odor-conditioned correction before the final tanh.
const RESIDUAL_STAGES = [
  STAGES[0], { ...STAGES[1], name:'视觉网络', detail:'FlyVis' },
  { id:'pooled', x:.435, y:.28, name:'运动特征', detail:'144 · T4/T5' },
  { id:'compressed', x:.535, y:.28, name:'固定压缩', detail:'104 · pooling' },
  { id:'readout', x:.625, y:.28, name:'视觉读出', detail:'1 · ReLU' },
  { id:'latent', x:.69, y:.28, name:'视觉编码', detail:'1 · ReLU' },
  { id:'memory', x:.755, y:.28, name:'视觉记忆', detail:'1 · EMA 50 ms' },
  { id:'control', x:.825, y:.28, name:'基础控制', detail:'2 · tanh' },
  { id:'baseLogits', x:.895, y:.28, name:'基础输出', detail:'3 · linear' },
  { id:'odorInput', x:.52, y:.74, name:'嗅觉输入', detail:'2 · normalized' },
  { id:'odorMemory', x:.635, y:.74, name:'嗅觉记忆', detail:'32 · RNN tanh' },
  { id:'residualHidden', x:.755, y:.74, name:'视嗅融合', detail:'32 · tanh' },
  { id:'residualLogits', x:.835, y:.74, name:'残差修正', detail:'3 · linear' },
  { id:'logits', x:.895, y:.74, name:'逐项相加', detail:'3 · +' },
  { id:'actions', x:.965, y:.74, name:'飞行动作', detail:'3 · tanh' },
];
const residualDescription = {
  memory:'视觉编码的因果 EMA，时间常数 50 ms',
  control:'视觉记忆经基础动作头的标量 tanh 控制',
  baseLogits:'视觉基础动作输出，尚未经过最终 tanh',
  odorMemory:'包含上一时刻状态的嗅觉 RNN 记忆；跨时间连线省略',
  residualHidden:'视觉 EMA 与嗅觉 RNN 记忆共同输入的残差隐藏层',
  residualLogits:'嗅觉条件残差修正量，尚未经过最终 tanh',
  logits:'基础输出与残差修正逐项相加',
  actions:'对相加结果逐项取 tanh 后的实际飞行动作',
};
function drawResidualLabels(ctx, stages, width, height) {
  const narrow = width < 760;
  for (const stage of stages) {
    const x = stage.x * width, lower = stage.y > .5;
    const label = stage.name || stage.id;
    const lines = narrow && label.length > 2 ? [label.slice(0,2), label.slice(2)] : [label];
    const top = lower ? height * .49 : 18;
    ctx.textAlign = 'center'; ctx.fillStyle = lower ? '#d6bcf1' : '#dceae7';
    ctx.font = `600 ${width < 520 ? 9 : 11}px -apple-system, sans-serif`;
    lines.forEach((line, i) => ctx.fillText(line, x, top + i * 12));
    if (stage.id === 'eyes' || stage.id === 'vision' || stage.id === 'actions') continue;
    ctx.fillStyle = '#99bba5'; ctx.font = `${width < 520 ? 8 : 9}px ui-monospace, monospace`;
    const detail = stage.id === 'memory' ? '50 ms' : narrow ? stage.detail.split(' · ')[0] : stage.detail;
    const baseline = lower ? height - 10 : ['pooled','compressed'].includes(stage.id) ? height * .46 : height * .40;
    ctx.fillText(detail, x, baseline);
  }
}
// Fit the explanatory projection to both dimensions; display nodes retain their original placement.
const projectionScale = (width, height, overview = false) => Math.min(Math.max(0, height - 54) / 310, width / (overview ? 600 : 950), 2.4);

export class ModelNetwork {
  constructor() {
    this.small = byId('network-canvas'); this.large = byId('network-canvas-large');
    this.dialog = byId('network-dialog'); this.frame = 0; this.playing = false;
    this.hasActivity = false; this.invalidate(); this.lastPaint = 0;
    this.yaw = -.22; this.pitch = .10; this.focus = 'all'; this.cellType = -1;
    this.data = null; this.loadId = 0; this.projected = new Map();
    this.eyeCanvas = [document.createElement('canvas'), document.createElement('canvas')];
    this.eyeCanvas.forEach(c => { c.width = c.height = 32; });
    this.bind();
  }

  applyTopology(topology, visionNodes) {
    if (topology.format !== 'rendered-rgba-v1') throw new Error('模型活动版本不匹配');
    this.topology = topology;
    this.layerById = new Map(topology.layers.map(layer => [layer.id, layer]));
    this.crazyflie = topology.family === 'crazyflie';
    this.multimodal = topology.layers.some(l => l.id === 'odorMemory');
    this.residualPolicy = topology.layers.some(l => l.id === 'baseLogits');
    const stages = (this.residualPolicy ? RESIDUAL_STAGES : topology.layers.some(l => l.id === 'memory') ? VIS115_STAGES : STAGES).map(stage => {
      const layer = topology.layers.find(item => item.id === stage.id);
      return layer ? { ...stage, detail: stage.detail.replace(/^\d+/, String(layer.width)) } : stage;
    });
    this.stages = this.multimodal && !this.residualPolicy ? [...stages,
      { id:'odorInput', x:.625 }, { id:'odorMemory', x:.735 }] : stages;
    if(this.crazyflie) this.stages = [
      {id:'eyes',x:.06,name:'灰度裁剪',detail:'32 × 32 / 裁剪'},
      {id:'vision',x:.265,name:'FlyVis 视觉网络',detail:'连续模型活动'},
      {id:'pooled',x:.46,name:'T4/T5 特征',detail:'144 · 标准化'},
      {id:'compressed',x:.585,name:'和差变换',detail:'144 · 固定'},
      {id:'readout',x:.71,name:'隐藏层 1',detail:'64 · SiLU'},
      {id:'latent',x:.83,name:'隐藏层 2',detail:'64 · SiLU'},
      {id:'actions',x:.955,name:'动作输出',detail:'前进 / 偏航'},
    ];
    if(this.crazyflie && topology.layers.some(l=>l.id==='memory')) this.stages=[
      {id:'eyes',x:.06,name:'灰度裁剪',detail:'32 × 32 / 裁剪'},
      {id:'vision',x:.265,name:'FlyVis 视觉网络',detail:'连续活动'},
      {id:'pooled',x:.46,name:'运动特征',detail:'144 · 标准化'},
      {id:'compressed',x:.56,name:'固定池化',detail:'104 维'},
      {id:'readout',x:.65,name:'视觉读出',detail:'2 · tanh'},
      {id:'latent',x:.725,name:'视觉编码',detail:'2 · tanh'},
      {id:'memory',x:.80,name:'时序记忆',detail:'2 · EMA 400 ms'},
      {id:'control',x:.87,name:'动作控制',detail:'2 · tanh'},
      {id:'actions',x:.955,name:'动作输出',detail:'前进 / 偏航'},
    ];
    // Unknown display layers still get a finite position and inspectable label.
    const remaining = topology.layers.filter(l => !this.stages.some(s => s.id === l.id) && l.id !== 'logits');
    remaining.forEach((layer, index) => this.stages.push({id:layer.id, x:.5 + .4 * (index + 1)/(remaining.length + 1),
      y:.5, name:layer.title || layer.id, detail:`${layer.width}`}));
    this.projectionCache = new Map(); this.hover = null; this.cellType = -1; this.focus = 'all';
    byId('network-population').textContent = `${(topology.fullNodesPerEye * 2).toLocaleString()} 个视觉单元 · 显示 ${(topology.sampledNodesPerEye * 2).toLocaleString()} 个 · ${topology.cellTypes.length} 类细胞`;
    byId('network-sampling').textContent = '节点使用量化后的显示颜色；图形布局与交互保留，精确活动数值不公开。';
    this.buildNodes(visionNodes); this.buildTypeControls(); this.updateFocusButtons();
  }

  clearScene() {
    this.loadId++; this.chunkCache = new Map(); this.chunkPending = new Map(); this.data = null; this.frame = 0; this.hasActivity = false; this.hover = null;
    this.topology = null;
    byId('network-load').classList.remove('hidden');
    byId('network-load').textContent = '正在加载同一回放的真实模型活动…';
    byId('network-validation').textContent = '正在读取展示颜色贴图…';
    byId('network-expand').disabled = true;
    this.showInspection('悬停查看类型 · 拖动调整视角');
    this.updateReadouts();
    this.invalidate();
  }

  async loadScene(scene, taskName, signal, {firstImage, visionNodes} = {}) {
    const loadId=++this.loadId;
    this.scene=scene; this.taskName=taskName; this.signal=signal;
    this.chunkCache=new Map(); this.chunkPending=new Map();
    const layout=scene.networkLayout;
    if (!Array.isArray(layout.appearanceChunks) || !layout.appearanceChunks.length) throw new Error('场景分段信息缺失，请刷新页面');
    this.applyTopology(layout, visionNodes);
    this.stride=layout.imageWidth*layout.rowsPerFrame;
    this.eyeSize=scene.sensorOffsets.eyeSize;
    this.eyeCanvas.forEach(c=>{c.width=c.height=this.eyeSize;});
    await this.ensureFrame(0, firstImage);
    if (loadId!==this.loadId || signal.aborted) return;
    this.frame=0; this.rgbCache=new Map(); this.hasActivity=true;
    this.setFrame(0);
    byId('network-load').classList.add('hidden'); byId('network-expand').disabled=false;
    byId('network-validation').textContent='显示颜色与同一回放帧同步；按播放进度载入。';
  }

  chunkFor(frame) {
    return this.scene?.networkLayout.appearanceChunks.find(c=>frame>=c.start && frame<c.start+c.frames);
  }

  hasFrame(frame) { return this.chunkCache?.has(this.chunkFor(frame)?.start); }

  async ensureFrame(frame, firstImage) {
    const chunk=this.chunkFor(frame);
    if (!chunk) throw new Error('回放分段不存在');
    const cache=this.chunkCache, pending=this.chunkPending;
    if (cache.has(chunk.start)) return cache.get(chunk.start);
    if (pending.has(chunk.start)) return pending.get(chunk.start);
    const layout=this.scene.networkLayout, signal=this.signal;
    const promise=(async()=>{
      const version = layout.sharedVision ? REPLAY_VERSION : this.crazyflie ? 'cf-sim228-20261201' : 'loading-20261118b';
      const image = firstImage || await loadImage(`${chunk.url}?v=${version}`, signal);
      const canvas=document.createElement('canvas');
      try {
        if (signal.aborted) throw signal.reason || new DOMException('回放已切换','AbortError');
        if (image.width!==layout.imageWidth || image.height!==chunk.height) throw new Error('回放分段尺寸不匹配');
        canvas.width=image.width; canvas.height=image.height;
        const ctx=canvas.getContext('2d',{willReadFrequently:true});
        if (!ctx) throw new Error('当前设备无法读取画面，请换用浏览器重试');
        ctx.drawImage(image,0,0);
        const data={pixels:ctx.getImageData(0,0,image.width,image.height).data,start:chunk.start,frames:chunk.frames,eyes:chunk.frames*layout.rowsPerFrame*layout.imageWidth};
        cache.set(chunk.start,data);
        // Retain the displayed segment and at most two neighbouring segments.
        while(cache.size>3) {
          const victim=[...cache.keys()].find(k=>k!==this.data?.start && k!==chunk.start);
          if(victim===undefined)break;
          cache.delete(victim);
        }
        return data;
      } finally { canvas.width=canvas.height=1;image.src=''; }
    })();
    pending.set(chunk.start,promise);
    try { return await promise; } finally { pending.delete(chunk.start); }
  }

  buildNodes(visionNodes) {
    this.nodes = [];
    if (this.topology.sharedVision) {
      for (const eye of [0, 1]) {
        for (const [type, unit, u, v, dx, dy, dz] of visionNodes) {
          this.nodes.push({stage:'vision', eye, type, unit, original:unit, u, v, dx, dy, dz, index:this.nodes.length});
        }
      }
    }
    for (const [stage, eye, type, unit, u, v, dx, dy, dz] of this.topology.nodes) {
      this.nodes.push({stage, eye, type, unit, original:unit, u, v, dx, dy, dz, index:this.nodes.length});
    }
    this.layerNodes = new Map(this.topology.layers.map(layer => [layer.id, []]));
    this.nodes.forEach((node, index) => this.layerNodes.get(node.stage)?.push(index));
    this.residualEdgeCache = this.topology.edges.map(([source,target],index)=>({source,target,index}));
    this.visionCount = this.topology.sampledNodesPerEye * 2;
    this.invalidate();
  }

  pixelOffset(index) { return ((this.frame - this.data.start) * this.stride + index) * 4; }

  colorAt(index) {
    const p = this.pixelOffset(index), data = this.data.pixels;
    const key = data[p] * 65536 + data[p+1] * 256 + data[p+2];
    if (!this.rgbCache.has(key)) this.rgbCache.set(key, `rgb(${data[p]},${data[p+1]},${data[p+2]})`);
    return this.rgbCache.get(key);
  }

  buildTypeControls() {
    const container = byId('network-cell-types'); container.replaceChildren();
    this.topology.cellTypes.forEach((info, type) => {
      const button = document.createElement('button'); button.type = 'button';
      button.textContent = info.name; button.dataset.type = String(type); button.setAttribute('aria-pressed', 'false');
      button.title = `${info.name} · 每眼 ${info.count} 个节点`;
      button.addEventListener('click', () => {
        this.cellType = this.cellType === type ? -1 : type; this.focus = this.cellType >= 0 ? 'vision' : 'all';
        this.updateFocusButtons(); this.updateReadouts(); this.invalidate();
      }); container.append(button);
    });
  }

  setPlaybackActive(value) {
    if(this.playing===Boolean(value))return;
    this.playing = Boolean(value);
    if (this.playing && this.data) this.hasActivity = true;
    this.updateReadouts(); this.invalidate();
  }

  setFrame(frame) {
    const f=clamp(Math.round(frame),0,this.scene.frames-1);
    const chunk=this.chunkFor(f), data=this.chunkCache.get(chunk?.start);
    if (!data) return false;
    if (this.data === data && this.frame === f) return true;
    this.data=data; this.frame=f; this.hasActivity=true;
    this.updateEyes(); this.updateReadouts(); this.invalidate();
    // Prefetch only one segment ahead; failures remain recoverable on demand.
    const next=chunk.start+chunk.frames;
    if ((chunk.start === 0 || f-chunk.start>=chunk.frames/2) && next<this.scene.frames) {
      this.ensureFrame(next).catch(()=>{});
    }
    return true;
  }

  value(node) { return node.stage === 'actions' ? this.scene.actions[this.frame][node.unit] : 0; }

  normalized(node) {
    if (!this.hasActivity) return 0;
    const alpha = this.data.pixels[this.pixelOffset(node.index) + 3] / 255;
    return clamp(node.stage === 'vision' ? (alpha - .30) / .66 : (alpha - .60) / .40, 0, 1);
  }

  updateEyes() {
    if (!this.data) return;
    const size = this.eyeSize;
    for(let eye=0;eye<2;eye++) {
      const ctx = this.eyeCanvas[eye].getContext('2d'), image = ctx.createImageData(size,size);
      const width=this.topology.imageWidth, columns=Math.floor(width/size), tile=(this.frame-this.data.start)*2+eye;
      for(let y=0;y<size;y++) {
        const start=(this.data.eyes+(Math.floor(tile/columns)*size+y)*width+(tile%columns)*size)*4;
        image.data.set(this.data.pixels.subarray(start,start+size*4),y*size*4);
      }
      ctx.putImageData(image,0,0);
    }
  }

  paintRawCamera(canvas) {
    const [width, height] = this.scene.sensorOffsets.cameraSize;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const ctx = canvas.getContext('2d');
    const image = this.rawCameraImage ??= ctx.createImageData(width, height);
    const stride = this.topology.imageWidth * 4;
    const top = (this.chunkFor(this.frame).height - height) * stride;
    const left = (this.frame - this.data.start) * width * 4;
    for (let y = 0; y < height; y++) {
      const offset = top + left + y * stride;
      image.data.set(this.data.pixels.subarray(offset, offset + width * 4), y * width * 4);
    }
    ctx.putImageData(image, 0, 0);
  }

  updateReadouts() {
    const status = !this.data ? '等待展示数据' : `${this.taskName} · ${this.playing ? '同步播放' : this.frame===0?'就绪':'已暂停'} · ${this.frame+1} / ${this.scene.frames} 帧`;
    byId('network-sync').textContent = status; byId('network-dialog-status').textContent = status;
    for(let a=0;a<(this.crazyflie?2:3);a++) {
      const v = this.data && this.hasActivity ? this.scene.actions[this.frame][a] : 0;
      byId(`network-action-${a}`).textContent = this.hasActivity ? v.toFixed(3) : '—';
      byId(`network-action-bar-${a}`).style.setProperty('--value', `${Math.abs(v)*50}%`);
      byId(`network-action-bar-${a}`).classList.toggle('negative',v<0);
    }
    if (this.hover && this.data) this.showInspection(this.inspect(this.nodes[this.hover.index]));
    else if(this.cellType>=0) this.showInspection(`${this.topology.cellTypes[this.cellType].name} · 拖动调整视角 · 显示颜色已量化`);
    else this.showInspection(this.residualPolicy ? '上路：视觉基础动作 · 下路：视嗅残差修正 · 相加后经 tanh 产生动作' : this.multimodal ? '上路：视觉编码 · 下路：嗅觉记忆 · 拖动调整视角' : '悬停查看类型 · 拖动调整视角');
  }

  updateFocusButtons() {
    document.querySelectorAll('#network-cell-types button').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.type) === this.cellType)));
    byId('cell-types-open').textContent = this.cellType >= 0 ? this.topology.cellTypes[this.cellType].name : '细胞类型';
  }

  residualEdges() { return this.residualEdgeCache; }
  residualNodeAlpha(node,index) { return this.hasActivity ? this.data.pixels[this.pixelOffset(index)+3]/255 : node.stage==='vision'?.30:.6; }
  residualNodeColor(node,index) { return this.hasActivity ? this.colorAt(index) : COLORS[128]; }
  residualEdgeAppearance(edge) {
    const index=this.nodes.length+edge.index;
    const alpha=this.hasActivity?this.data.pixels[this.pixelOffset(index)+3]/255:.035;
    return {strength:clamp((alpha-.035)/.30,0,1),color:this.hasActivity?this.colorAt(index):'#b0deb0'};
  }

  residualLayout(canvas, width, height) {
    const compact = canvas === this.small;
    const anchors = {pooled:.34, compressed:.435, readout:.515, latent:.58, memory:.66,
      control:.74, baseLogits:.82, odorInput:.35, odorMemory:.47, residualHidden:.66,
      residualLogits:.82, logits:.895, actions:.966};
    const upperTop=compact?40:56, upperBottom=height*.46-22;
    const lowerTop=height*.53+35, lowerBottom=height*.97-25;
    const visualTop=36, visualBottom=height-20, rowHeight=(visualBottom-visualTop)/2;
    const eyeSize=Math.max(24,Math.min(width*.09,rowHeight-25,104));
    const visualScale=Math.max(.15,Math.min((rowHeight-12)/150,width*.00105,1.8));
    return {compact, anchors, upper:(upperTop+upperBottom)/2, lower:(lowerTop+lowerBottom)/2,
      gridUpper:Math.max(20,upperBottom-upperTop),gridLower:Math.max(20,lowerBottom-lowerTop),
      visualScale,eyeSize,eyeX:width*.055,visionX:width*.18,
      eyeY:[visualTop+rowHeight*.5,visualTop+rowHeight*1.5]};
  }

  projectResidual(canvas, width, height) {
    const l = this.residualLayout(canvas,width,height);
    const key = `residual/${width}/${height}/${l.compact}/${this.yaw}/${this.pitch}`;
    const cached = this.projectionCache?.get(canvas);
    if (cached?.key === key) return cached.points;
    const points = new Float32Array(this.nodes.length*2);
    const cy=Math.cos(this.yaw),sy=Math.sin(this.yaw),cp=Math.cos(this.pitch),sp=Math.sin(this.pitch);
    this.nodes.forEach((node,i)=>{
      let x,y;
      if(node.stage==='vision') {
        const rx=node.dx*cy+node.dz*sy,rz=-node.dx*sy+node.dz*cy;
        x=l.visionX+rx*l.visualScale;y=l.eyeY[node.eye]+(node.dy*cp-rz*sp)*l.visualScale;
      } else {
        const stage=node.stage, unit=node.unit;
        x=(l.anchors[stage]??.6)*width;
        y=['odorInput','odorMemory','residualHidden','residualLogits'].includes(stage)?l.lower:l.upper;
        if(['pooled','compressed','odorMemory','residualHidden'].includes(stage)) {
          const n=this.layerById.get(stage).width;
          const cols=stage==='pooled'?12:stage==='compressed'?8:4,rows=Math.ceil(n/cols);
          const gridW=width*(stage==='pooled'?.072:stage==='compressed'?.052:.060);
          const gridH=['odorMemory','residualHidden'].includes(stage)?l.gridLower:l.gridUpper;
          x+=((unit%cols)/(cols-1)-.5)*gridW;
          y+=(Math.floor(unit/cols)/(rows-1)-.5)*gridH;
        } else if(stage==='odorInput') y+=(unit-.5)*Math.min(16,height*.06);
        else if(['baseLogits','residualLogits'].includes(stage)) y+=(unit-1)*Math.min(height*.055,28);
        else if(stage==='logits') y=(l.upper+l.lower)/2+(unit-1)*Math.min((l.lower-l.upper)*.68,(height-104)/2);
        else if(stage==='actions') y=(l.upper+l.lower)/2+(unit-1)*Math.min((l.lower-l.upper)*.68,(height-104)/2);
      }
      points[i*2]=x;points[i*2+1]=y;
    });
    this.projected.set(canvas,points);
    if(!this.projectionCache)this.projectionCache=new Map();
    const bounds=[];
    for(const id of ['pooled','compressed','odorMemory','residualHidden']) {
      const indices=this.layerNodes.get(id);if(!indices?.length)continue;
      const xs=indices.map(i=>points[i*2]),ys=indices.map(i=>points[i*2+1]);
      const x=Math.min(...xs)-5,y=Math.min(...ys)-5;
      bounds.push({id,x,y,width:Math.max(...xs)-x+5,height:Math.max(...ys)-y+5});
    }
    this.projectionCache.set(canvas,{key,points,bounds});return points;
  }

  drawResidual(canvas) {
    if(!this.topology||canvas.clientWidth<2)return;
    const w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(window.devicePixelRatio||1,2);
    if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);}
    const ctx=canvas.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);
    const layout=this.residualLayout(canvas,w,h),compact=layout.compact,p=this.projectResidual(canvas,w,h);
    ctx.fillStyle='#0b141b';ctx.fillRect(0,0,w,h);
    const box=(x,y,width,height,fill,stroke,r=8)=>{ctx.beginPath();ctx.roundRect(x,y,width,height,r);ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=.7;ctx.stroke();}};
    box(8,8,w*.265-12,h-16,'#0e1b2380','#b4d5d810');
    box(w*.285,8,w*.565,h*.46-10,'#10221f6e','#a5d9bd1b');
    box(w*.285,h*.53,w*.565,h*.44-4,'#201d2b63','#c6b9dd1a');
    const text=(value,x,y,size=11,color='#c8d9d6',align='center')=>{ctx.textAlign=align;ctx.font=`${size}px -apple-system, sans-serif`;ctx.fillStyle=color;ctx.fillText(value,x,y);};
    text('双眼 · FlyVis',w*.14,compact?23:30,compact?10:13,'#b9d5cf');
    if(compact){
      const fs=w<380?9:w<520?10:11;
      text('视觉编码',w*.44,25,fs);text('视觉记忆',w*.66,25,fs);text('基础动作',w*.79,25,fs);
      text('嗅觉记忆',w*.42,h*.53+18,fs,'#cbbfdf');text('残差修正',w*.71,h*.53+18,fs,'#cbbfdf');
      text('动作',w*.935,25,fs);
      text('144 → 104 → 1 → 1',w*.44,h*.46-9,w<520?8:9,'#789e94');
      text('EMA · 50 ms',w*.66,h*.46-9,w<520?8:9,'#9cc5af');
      text('1 → 3',w*.79,h*.46-9,9,'#789e94');
      text('2 → 32 · RNN',w*.42,h*.97-12,w<520?8:9,'#a899bc');
      text('33 → 32 → 3',w*.71,h*.97-12,w<520?8:9,'#a899bc');
      text('＋ → tanh',w*.93,h-10,9,'#96aaa8');
    }else{
      for(const stage of this.stages.filter(s=>layout.anchors[s.id]!==undefined&& !['logits','actions'].includes(s.id))){
        const lower=['odorInput','odorMemory','residualHidden','residualLogits'].includes(stage.id),x=layout.anchors[stage.id]*w;
        text(stage.name,x,lower?h*.53+25:32,11,lower?'#cbbfdf':'#bfd7cd');
        text(stage.id==='memory'?'1 · EMA 50 ms':stage.detail,x,lower?h*.97-10:h*.46-8,10,lower?'#9a8dab':'#7d9e91');
      }
      text('动作合成',w*.93,29,12,'#cdd8cf');text('逐项相加',w*.895,h*.22,11,'#a4b7af');text('tanh',w*.966,h*.22,11,'#a4b7af');
    }
    // Matrix backplates follow the individual nodes; they do not aggregate values.
    for(const {id,x,y,width,height} of this.projectionCache.get(canvas).bounds){
      box(x,y,width,height,'#0b141b65',id.startsWith('odor')||id==='residualHidden'?'#bba8d518':'#a6d1b51c',5);
    }
    // Eye frames and visual-network silhouettes are structural decoration only.
    for(let eye=0;eye<2;eye++){
      const x=layout.visionX,y=layout.eyeY[eye],r=75*layout.visualScale;
      ctx.beginPath();ctx.ellipse(x,y,r,r*.92,-.18,0,Math.PI*2);ctx.strokeStyle='#b3d5c322';ctx.lineWidth=.8;ctx.stroke();
      const size=layout.eyeSize;
      box(layout.eyeX-size/2-3,y-size/2-3,size+6,size+6,'#0b141b','#91b5a73a',4);
      if(this.eyeCanvas?.[eye]&&this.data){ctx.imageSmoothingEnabled=false;ctx.drawImage(this.eyeCanvas[eye],layout.eyeX-size/2,y-size/2,size,size);ctx.imageSmoothingEnabled=true;}
      text(eye?'R':'L',layout.eyeX,y+size/2+16,9,'#829c98');
      ctx.strokeStyle='#9fc6b82d';ctx.lineWidth=.7;ctx.setLineDash([2,5]);ctx.beginPath();ctx.moveTo(layout.eyeX+size/2+6,y);ctx.lineTo(x-r-5,y);ctx.stroke();ctx.setLineDash([]);
    }
    if(this.data)for(const edge of this.residualEdges())this.drawResidualEdge(ctx,p,edge,w,h,compact);
    const hover=this.hover?.canvas===canvas?this.hover.index:-1;
    this.nodes.forEach((node,i)=>{
      const vision=node.stage==='vision',focused=this.cellType<0||!vision||node.type===this.cellType;
      const x=p[i*2],y=p[i*2+1];
      let alpha=this.residualNodeAlpha(node,i);
      alpha*=vision?(this.cellType>=0&&focused?.85:compact?.48:.58):1;
      if(!focused)alpha*=.12;
      ctx.globalAlpha=alpha;ctx.fillStyle=this.residualNodeColor(node,i);
      if(vision){const size=compact?1.1:1.35;ctx.fillRect(x-size/2,y-size/2,size,size);return;}
      const matrix=['pooled','compressed','odorMemory','residualHidden'].includes(node.stage);
      const cols=node.stage==='pooled'?12:node.stage==='compressed'?8:4;
      const gridH=['odorMemory','residualHidden'].includes(node.stage)?layout.gridLower:layout.gridUpper;
      const radius=matrix?Math.min(compact?2.5:3,Math.max(1.1,gridH/Math.max(1,Math.ceil((this.layerById.get(node.stage)?.width||1)/cols)-1)*.30)):node.stage==='actions'?(compact?6:7):node.stage==='memory'?(compact?5:6):compact?4:5;
      ctx.beginPath();ctx.arc(x,y,radius,0,Math.PI*2);ctx.fill();
      if(!matrix){ctx.globalAlpha=.7;ctx.strokeStyle=node.stage==='memory'?'#bfe5ca80':'#a8c6bb32';ctx.lineWidth=.8;ctx.beginPath();ctx.arc(x,y,radius+(node.stage==='memory'?4:2),0,Math.PI*2);ctx.stroke();}
      ctx.globalAlpha=1;
      if(node.stage==='actions')text(['前进','转向','升降'][node.unit],x,y+(compact?16:21),compact?9:11,'#bcd0c7');
      if(node.stage==='logits'){ctx.strokeStyle='#bfcdc6';ctx.lineWidth=.8;ctx.beginPath();ctx.moveTo(x-2,y);ctx.lineTo(x+2,y);ctx.moveTo(x,y-2);ctx.lineTo(x,y+2);ctx.stroke();}
    });ctx.globalAlpha=1;
    if(hover>=0){ctx.strokeStyle='#f1d590';ctx.lineWidth=1.2;ctx.beginPath();ctx.arc(p[hover*2],p[hover*2+1],7,0,Math.PI*2);ctx.stroke();}
  }

  drawResidualEdge(ctx,p,edge,width,height,compact) {
    const source=this.nodes[edge.source],target=this.nodes[edge.target];
    const visible=this.cellType<0||(source.stage!=='vision'&&target.stage!=='vision')||source.type===this.cellType||target.type===this.cellType;
    const hover=this.hover?.canvas===ctx.canvas?this.hover.index:-1;
    const incident=hover>=0&&(edge.source===hover||edge.target===hover);
    const appearance=this.residualEdgeAppearance(edge);
    const sensory=source.stage==='vision',branch=source.stage==='memory'&&target.stage==='residualHidden';
    let alpha=(.03+appearance.strength*.08)*(sensory?.32:branch?.20:1);
    if(incident)alpha=.62;else if(hover>=0)alpha*=.35;
    if(!visible)alpha*=.1;
    ctx.globalAlpha=alpha;ctx.strokeStyle=appearance.color;ctx.lineWidth=incident?1.25:compact?.65:.8;
    const x1=p[edge.source*2],y1=p[edge.source*2+1],x2=p[edge.target*2],y2=p[edge.target*2+1];
    ctx.beginPath();ctx.moveTo(x1,y1);
    if(branch){const corridor=x1+Math.min(width*.025,30);ctx.bezierCurveTo(corridor,y1+height*.14,corridor,y2-height*.14,x2,y2);}
    else {const bend=(x2-x1)*.5;ctx.bezierCurveTo(x1+bend,y1,x2-bend,y2,x2,y2);}
    ctx.stroke();ctx.globalAlpha=1;
  }

  project(canvas, width, height) {
    if(this.residualPolicy)return this.projectResidual(canvas,width,height);
    const cache = this.projectionCache?.get(canvas);
    const key = `${width}/${height}/${this.yaw}/${this.pitch}/${this.multimodal}`;
    if (cache?.key === key) return cache.points;
    const points = new Float32Array(this.nodes.length * 2), anchors = Object.fromEntries(this.stages.map(s => [s.id, s.x * width]));
    const s = projectionScale(width, height, canvas === this.small), center = height * .51;
    // Policy layers use the available vertical space independently of the two-eye projection.
    const policyX = Math.min(width / 720, 2), policyY = Math.max(0,height-88)/144;
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw), cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    this.nodes.forEach((node, i) => {
      const x = node.dx * cy + node.dz * sy, z = -node.dx * sy + node.dz * cy;
      const y = node.dy * cp - z * sp;
      points[i * 2] = anchors[node.stage] + x * s;
      points[i * 2 + 1] = center + y * s + (node.stage === 'vision' ? (node.eye ? 92 : -92) * s : 0);
      if (node.stage !== 'vision' && node.stage !== 'actions') {
        points[i * 2] = anchors[node.stage] + x * policyX;
        points[i * 2 + 1] = center + y * (node.stage==='pooled'?Math.max(0,height-88)/121:policyY);
      }
      if (this.multimodal && ['readout', 'latent', 'odorInput', 'odorMemory'].includes(node.stage)) {
        const lower = node.stage.startsWith('odor');
        points[i * 2 + 1] = height * (lower ? .76 : .34) + y * policyY * .43;
      }
      if (node.stage === 'actions') points[i * 2 + 1] = center + node.dy * Math.max(0,height-160)/150;
      if (this.residualPolicy && node.stage !== 'vision') {
        const stage = this.stages.find(s => s.id === node.stage);
        const vertical = node.stage === 'actions' ? Math.min(height / 700, .7) : Math.min(height / 640, .65);
        points[i * 2] = anchors[node.stage] + x * Math.min(width / 1050, 1.1);
        points[i * 2 + 1] = height * (stage.y ?? .5) + node.dy * vertical;
      }
    });
    this.projected.set(canvas, points);
    if (!this.projectionCache) this.projectionCache = new Map();
    this.projectionCache.set(canvas, { key, points }); return points;
  }

  draw(canvas) {
    if(this.residualPolicy)return this.drawResidual(canvas);
    if (!this.topology || canvas.clientWidth < 2) return;
    const width = canvas.clientWidth, height = canvas.clientHeight, dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) { canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr); }
    const ctx = canvas.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const bg = ctx.createLinearGradient(0, 0, width, height); bg.addColorStop(0, '#0b1520'); bg.addColorStop(.48, '#0c1a20'); bg.addColorStop(1, '#0b141b');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, width, height);
    ctx.lineWidth = 1;
    for (const stage of this.stages.filter(stage => ['pooled', 'readout', 'latent', 'control'].includes(stage.id))) {
      const bandWidth = width * (stage.id === 'pooled' ? .095 : .078);
      ctx.fillStyle = '#afcbd005'; ctx.fillRect(stage.x * width - bandWidth / 2, 43, bandWidth, height - 76);
      ctx.strokeStyle = '#afcbd012'; ctx.beginPath(); ctx.moveTo(stage.x * width - bandWidth / 2, 43); ctx.lineTo(stage.x * width - bandWidth / 2, height - 33); ctx.stroke();
    }
    const compact = width < 760 || height < 320;
    if (this.residualPolicy) drawResidualLabels(ctx, this.stages, width, height);
    else {
    for (const stage of this.stages.filter(stage => stage.name)) {
      const layer = this.topology.layers.find(item => item.id === stage.id);
      const compactLabels = this.crazyflie ? [stage.name,stage.detail] : [layer?.title || COMPACT_LABELS[stage.id]?.[0] || stage.name, stage.id === 'memory' ? 'EMA 50 ms' : layer ? `${layer.width}${stage.id === 'actions' ? '项' : '维'}` : COMPACT_LABELS[stage.id]?.[1] || stage.detail];
      const x = stage.x * width, labels = [compact || width < 1100 ? compactLabels[0] : stage.name, compactLabels[1]];
      ctx.textAlign = 'center'; ctx.fillStyle = '#dceae7'; ctx.font = `600 ${width < 640 ? 11 : 12}px -apple-system, sans-serif`;
      // Keep semantic names readable when several stages share a narrow panel.
      const titleLines = compact && width < 520 ? [labels[0].slice(0, 2), labels[0].slice(2)] : [labels[0]];
      titleLines.forEach((line, i) => ctx.fillText(line, x, titleLines.length > 1 ? 17 + i * 14 : compact ? 20 : 26));
      ctx.fillStyle = '#99bba5'; ctx.font = '10px ui-monospace, monospace'; if (stage.id!=='vision' && (!this.multimodal || !['readout', 'latent'].includes(stage.id))) ctx.fillText(labels[1], x, height - (compact ? 12 : 18));
    }
    if (this.multimodal) {
      ctx.fillStyle = '#d6bcf1'; ctx.font = '10px -apple-system, sans-serif'; ctx.textAlign = 'center';
      if (width < 520) {
        ctx.font = '9px -apple-system, sans-serif';
        ctx.fillText('嗅觉', width * .625, height * .60); ctx.fillText('输入', width * .625, height * .60 + 12);
        ctx.fillText('RNN', width * .735, height * .60); ctx.fillText('记忆', width * .735, height * .60 + 12);
      } else {
        ctx.fillText('嗅觉输入', width * .625, height * .62);
        ctx.fillText('RNN 记忆', width * .735, height * .62);
      }
      ctx.fillStyle = '#99aebb'; ctx.font = '9px -apple-system, sans-serif';
      ctx.fillText('2维 → 32维 · tanh', width * .68, height - 30);
    }
    }
    const overview = canvas === this.small;
    const p = this.project(canvas, width, height), s = projectionScale(width, height, overview), center = height * .51;
    for (let eye = 0; eye < 2; eye++) {
      const y = center + (eye ? 92 : -92) * s, x = .265 * width;
      const glow = ctx.createRadialGradient(x, y, 4, x, y, 92 * s); glow.addColorStop(0, '#92deb81b'); glow.addColorStop(1, '#92deb800');
      ctx.fillStyle = glow; ctx.fillRect(x - 100 * s, y - 100 * s, 200 * s, 200 * s);
      ctx.strokeStyle = '#75b49740'; ctx.beginPath(); ctx.ellipse(x, y, 80 * s, 74 * s, -.20, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#b1d5bd'; ctx.font = `${compact ? 9 : 10}px ui-monospace,monospace`; if(!compact)ctx.fillText(eye ? 'RIGHT NETWORK' : 'LEFT NETWORK', x, y - 82 * s);
      ctx.imageSmoothingEnabled = false; const imageSize = Math.min(width*.10,height*.26,100);
      if (this.data) ctx.drawImage(this.eyeCanvas[eye], .06 * width - imageSize / 2, y - imageSize / 2, imageSize, imageSize);
      ctx.strokeStyle = '#9fc8ad70'; ctx.strokeRect(.06 * width - imageSize / 2 - 3, y - imageSize / 2 - 3, imageSize + 6, imageSize + 6);
      ctx.fillStyle = '#a1bcaa'; ctx.fillText(eye ? 'R' : 'L', .06 * width + imageSize / 2 + 12, y + 16);
      // These arrows describe the preprocessing flow, not inferred synapses.
      ctx.strokeStyle = '#96d5ad50'; ctx.setLineDash([3, 6]); ctx.beginPath(); ctx.moveTo(.06 * width + imageSize / 2 + 8, y); ctx.lineTo(x - 86 * s, y); ctx.stroke(); ctx.setLineDash([]);
    }
    if (this.data) this.topology.edges.forEach(([source,target],index) => this.drawEdge(ctx,p,{source,target,index}));
    this.nodes.forEach((node, i) => {
      const x = p[i * 2], y = p[i * 2 + 1], norm = this.normalized(node);
      const focused = (this.focus === 'all' || this.focus === node.stage) && (this.cellType < 0 || node.stage !== 'vision' || node.type === this.cellType);
      ctx.globalAlpha = focused ? (this.hasActivity ? this.data.pixels[this.pixelOffset(i)+3]/255 : node.stage === 'vision' ? .30 : .6) : .13;
      ctx.fillStyle = this.hasActivity ? this.colorAt(i) : COLORS[128];
      const size = node.stage === 'actions' ? (compact ? 7 : 10) : node.stage === 'vision' ? Math.max(overview ? .9 : 0, (1 + Math.abs(norm) * .8) * s) : Math.max(this.crazyflie?(this.layerById.get(node.stage)?.width<=2?4.5:1.5):['readout','latent','memory','control'].includes(node.stage)?4.5:overview?1.5:0,(this.crazyflie?1.8+Math.abs(norm):3.3+Math.abs(norm)*1.5)*s);
      if (node.stage !== 'vision') {
        ctx.beginPath(); ctx.arc(x, y, size, 0, Math.PI * 2); ctx.fill();
        if (node.stage !== 'actions') { ctx.strokeStyle = '#9bbfb43d'; ctx.lineWidth = .55; ctx.stroke(); }
      }
      else ctx.fillRect(x - size / 2, y - size / 2, size, size);
      if (node.stage === 'actions') {
        ctx.globalAlpha = 1; ctx.textAlign = 'center'; ctx.fillStyle = '#e7edda'; ctx.font = `600 ${compact ? 10 : 12}px -apple-system, sans-serif`;
        ctx.fillText((this.crazyflie ? ['前进','偏航'] : ['前进', '转向', '升降'])[node.unit], x, y + (compact || this.residualPolicy ? 16 : 25));
        if (!compact && !this.residualPolicy) {
          ctx.fillStyle = '#e9d395'; ctx.font = '700 12px ui-monospace,monospace'; ctx.fillText(this.hasActivity ? this.value(node).toFixed(3) : '—', x, y + 43);
        }
      }
    }); ctx.globalAlpha = 1;
    if (this.hover?.canvas === canvas) {
      const i = this.hover.index, node = this.nodes[i], x = p[i * 2], y = p[i * 2 + 1];
      ctx.strokeStyle = '#f6d88d'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.stroke();
    }
  }

  drawEdge(ctx,p,edge) {
    const src = this.nodes[edge.source], dst = this.nodes[edge.target];
    const index = this.nodes.length + edge.index;
    const alpha = this.hasActivity ? this.data.pixels[this.pixelOffset(index)+3]/255 : .035;
    const strength = clamp((alpha-.035)/.30,0,1);
    const focused = this.focus==='all' || src.stage===this.focus || dst.stage===this.focus;
    ctx.globalAlpha = focused ? alpha : .018;
    ctx.strokeStyle = this.hasActivity ? this.colorAt(index) : '#b0deb0';
    ctx.lineWidth = (ctx.canvas===this.small ? .65 : .45) + strength;
    const x1=p[edge.source*2],y1=p[edge.source*2+1],x2=p[edge.target*2],y2=p[edge.target*2+1];
    ctx.beginPath(); ctx.moveTo(x1,y1); ctx.bezierCurveTo(x1+(x2-x1)*.4,y1,x1+(x2-x1)*.6,y2,x2,y2); ctx.stroke(); ctx.globalAlpha=1;
  }

  inspect(node) {
    if (!this.hasActivity) return '点击播放或拖动时间轴后查看活动画面。';
    if (node.stage==='vision') return `${node.eye?'右':'左'}眼 ${this.topology.cellTypes[node.type].name} · 节点 ${node.original} · (u,v)=(${node.u},${node.v}) · 显示颜色已量化`;
    const layer=this.topology.layers.find(l=>l.id===node.stage);
    return `${layer.title} · 单元 ${node.unit}${this.residualPolicy && residualDescription[node.stage] ? ` · ${residualDescription[node.stage]}` : ''} · 显示颜色已量化`;
  }

  showInspection(text) {
    byId('network-inspector').textContent = text;
    byId('network-dialog-inspector').textContent = text;
    byId('model-network').classList.toggle('has-inspection', Boolean(this.hover) || (this.hasActivity && this.cellType >= 0));
  }

  bindCanvas(canvas) {
    canvas.addEventListener('keydown', event => {
      if (event.target !== canvas || event.altKey || event.ctrlKey || event.metaKey
          || !['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home'].includes(event.key)) return;
      event.preventDefault(); event.stopPropagation();
      if (!this.topology) return;
      const step = event.shiftKey ? 3 : 1;
      if (event.key === 'Home') { this.yaw = -.22; this.pitch = .10; }
      else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') this.yaw = clamp(this.yaw + (event.key === 'ArrowLeft' ? -1 : 1) * .06 * step, -.8, .8);
      else this.pitch = clamp(this.pitch + (event.key === 'ArrowUp' ? -1 : 1) * .04 * step, -.4, .4);
      this.hover = null; this.drag = null; this.updateReadouts(); this.invalidate();
    });
    canvas.addEventListener('pointerdown', e => { if (e.pointerType === 'touch' || e.button !== 0) return; canvas.focus({preventScroll:true}); canvas.setPointerCapture(e.pointerId); this.drag = { canvas, id: e.pointerId, x: e.clientX, y: e.clientY }; });
    canvas.addEventListener('pointermove', e => {
      if (this.drag?.canvas === canvas && this.drag.id === e.pointerId) {
        this.yaw = clamp(this.yaw + (e.clientX - this.drag.x) * .006, -.8, .8); this.pitch = clamp(this.pitch + (e.clientY - this.drag.y) * .004, -.4, .4);
        this.drag.x = e.clientX; this.drag.y = e.clientY; this.invalidate(); return;
      }
      if (!this.data) return;
      const p = this.projected.get(canvas); if (!p) return;
      const rect = canvas.getBoundingClientRect(), x = e.clientX - rect.left, y = e.clientY - rect.top;
      let nearest = -1, distance = 100;
      for (let i = 0; i < this.nodes.length; i++) { const d = (p[i * 2] - x) ** 2 + (p[i * 2 + 1] - y) ** 2; if (d < distance) { nearest = i; distance = d; } }
      if ((nearest < 0 && !this.hover) || (this.hover?.canvas === canvas && this.hover.index === nearest)) return;
      this.hover = nearest < 0 ? null : { canvas, index: nearest }; this.invalidate();
      if (nearest >= 0) this.showInspection(this.inspect(this.nodes[nearest]));
      else this.updateReadouts();
    });
    const release = () => { this.drag = null; };
    canvas.addEventListener('pointerup', release); canvas.addEventListener('pointercancel', release); canvas.addEventListener('lostpointercapture', release);
    canvas.addEventListener('pointerleave', () => { this.hover = null; this.updateReadouts(); this.invalidate(); });
  }

  bind() {
    this.bindCanvas(this.small); this.bindCanvas(this.large);
    byId('network-expand').addEventListener('click', () => { this.dialog.showModal(); this.invalidate(); });
    byId('network-close').addEventListener('click', () => this.dialog.close());
    document.querySelectorAll('[data-network-reset]').forEach(button=>button.addEventListener('click',()=>{this.yaw=-.22;this.pitch=.10;this.hover=null;this.drag=null;this.updateReadouts();this.invalidate();}));
    this.dialog.addEventListener('close',()=>{this.hover=null;this.drag=null;this.updateReadouts();this.invalidate();});
    document.addEventListener('visibilitychange',()=>{if(document.hidden){cancelAnimationFrame(this.drawRequest);this.drawRequest=null;}else this.invalidate();});
    window.addEventListener('resize', () => { this.invalidate(); });
    this.resizeObserver = new ResizeObserver(() => { this.invalidate(); });
    this.resizeObserver.observe(this.small.parentElement);
    this.resizeObserver.observe(this.large.parentElement);
    this.overviewVisible = false;
    this.visibilityObserver = new IntersectionObserver(([entry]) => {
      this.overviewVisible = entry.isIntersecting;
      if (this.overviewVisible) this.invalidate();
    });
    this.visibilityObserver.observe(this.small.parentElement);
  }

  invalidate() {
    this.needsDraw=true;
    if(this.drawRequest==null&&document.visibilityState==='visible'&&(this.overviewVisible||this.dialog.open))this.drawRequest=requestAnimationFrame(now=>this.loop(now));
  }

  loop(now) {
    this.drawRequest=null;
    if(document.visibilityState!=='visible'||!this.topology||!this.needsDraw)return;
    if(now-this.lastPaint<40){this.drawRequest=requestAnimationFrame(next=>this.loop(next));return;}
    if(this.dialog.open)this.draw(this.large);
    else if(this.overviewVisible)this.draw(this.small);
    this.lastPaint=now;this.needsDraw=false;
  }
}
