// Bounded, cancellable loading shared by scene data and display images.
export const REPLAY_VERSION = 'fast-open-20261203';

export function abortable(promise, signal) {
  return new Promise((resolve, reject) => {
    const clean=()=>signal.removeEventListener('abort',aborted);
    const aborted = () => {clean();reject(signal.reason || new DOMException('加载已取消', 'AbortError'));};
    promise.then(value=>{clean();resolve(value);},error=>{clean();reject(error);});
    if (signal.aborted) aborted();
    else signal.addEventListener('abort', aborted, {once:true});
  });
}

export async function fetchResource(url, {signal, kind='json', onProgress=()=>{}}={}) {
  for (let attempt=0; attempt<3; attempt++) {
    const controller = new AbortController();
    const abort = () => controller.abort(signal.reason);
    if (signal?.aborted) throw signal.reason || new DOMException('加载已取消','AbortError');
    signal?.addEventListener('abort', abort, {once:true});
    let timer;
    const resetIdle=()=>{clearTimeout(timer);timer=setTimeout(()=>controller.abort(new DOMException('资源下载停滞，请重试','TimeoutError')),25000);};
    // Allow a slow, progressing transfer to finish instead of discarding it every 25 s.
    const deadline=setTimeout(()=>controller.abort(new DOMException('资源加载超时','TimeoutError')),90000);
    resetIdle();
    try {
      const response = await fetch(url, {signal:controller.signal});
      if (!response.ok) {
        const error = new Error(`资源暂不可用（${response.status}）`);
        error.permanent = response.status>=400 && response.status<500 && ![408,429].includes(response.status);
        throw error;
      }
      resetIdle();
      const total = Number(response.headers.get('Content-Length'));
      let blob;
      if (response.body?.getReader) {
        const reader=response.body.getReader(), chunks=[];
        let received=0;
        for (;;) {
          const {done,value}=await reader.read();
          if (done) break;
          resetIdle();chunks.push(value); received+=value.byteLength; onProgress(received,total);
        }
        blob=new Blob(chunks,{type:response.headers.get('Content-Type')||''});
      } else blob=await response.blob();
      return kind==='json' ? JSON.parse(await blob.text()) : blob;
    } catch (error) {
      if (signal?.aborted) throw signal.reason || error;
      if (error.permanent || attempt===2) {
        const failure=new Error(`${new URL(url,location.href).pathname.split('/').pop()}：${error.message}`);
        failure.name=controller.signal.reason?.name || error.name;
        throw failure;
      }
      onProgress(0,0,attempt+1);
      await new Promise(resolve=>setTimeout(resolve,500*(attempt+1)));
    } finally {
      clearTimeout(timer);clearTimeout(deadline); signal?.removeEventListener('abort',abort);
    }
  }
}

export async function loadImage(url, signal) {
  const blob=await fetchResource(url,{signal,kind:'blob'});
  const image=new Image(), objectURL=URL.createObjectURL(blob);
  try {
    image.src=objectURL;
    await abortable(image.decode(),signal);
    return image;
  } catch (error) { image.src=''; throw error; }
  finally { URL.revokeObjectURL(objectURL); }
}

let sharedVisionNodes;

export async function loadReplayAssets(stem, {signal, onProgress} = {}) {
  const base = `./media/${stem}`;
  const metadata = fetchResource(`${base}-display.json?v=${REPLAY_VERSION}`, {signal, onProgress});
  const firstImage = loadImage(`${base}-activity-0000.png?v=${REPLAY_VERSION}`, signal);
  const vision = sharedVisionNodes ? Promise.resolve(sharedVisionNodes) :
    fetchResource(`./media/vision-nodes.json?v=${REPLAY_VERSION}`, {signal}).then(rows => {
      sharedVisionNodes = rows;
      return rows;
    });
  // Inline geometry is still supported for older exports. Attach the error
  // handler immediately, because the independent request can finish first.
  const visionResult = vision.then(nodes => ({nodes}), error => ({error}));
  const geometry = metadata.then(async scene => {
    if (!scene.networkLayout?.sharedVision) return null;
    const {nodes, error} = await visionResult;
    if (error) throw error;
    if (!Array.isArray(nodes) || nodes.length !== scene.networkLayout.sampledNodesPerEye) {
      throw new Error('视觉节点布局不匹配');
    }
    return nodes;
  });
  const [scene, image, visionNodes] = await Promise.all([metadata, firstImage, geometry]);
  return {scene, firstImage: image, visionNodes};
}

export function showReplayStill(stem, signal, paint) {
  const controller = new AbortController();
  const cancel = () => {
    clearTimeout(timer);
    signal.removeEventListener('abort', cancel);
    controller.abort();
  };
  // Give the real video a head start. A short connection needs only one copy.
  const timer = setTimeout(() => {
    loadImage(`./media/${stem}-still.jpg?v=${REPLAY_VERSION}`, controller.signal).then(image => {
      if (!controller.signal.aborted) paint(image);
    }).catch(() => {});
  }, 1200);
  if (signal.aborted) cancel();
  else signal.addEventListener('abort', cancel, {once: true});
  return cancel;
}

export function waitForVideo(video, signal, source) {
  return new Promise((resolve, reject) => {
    const url = new URL(source, location.href).href;
    const events = ['loadeddata', 'canplay', 'loadedmetadata', 'progress', 'seeked'];
    const clean = () => {
      events.forEach(event => video.removeEventListener(event, loaded));
      video.removeEventListener('error', failed);
      signal.removeEventListener('abort', aborted);
      clearInterval(poll);
    };
    const loaded = () => {
      if (video.currentSrc !== url || video.readyState < 2) return;
      clean();
      resolve();
    };
    const failed = () => {
      clean();
      reject(new Error('飞行画面加载失败，请重试'));
    };
    const aborted = () => {
      clean();
      reject(signal.reason || new DOMException('回放已切换', 'AbortError'));
    };
    const poll = setInterval(loaded, 200);
    events.forEach(event => video.addEventListener(event, loaded));
    video.addEventListener('error', failed);
    signal.addEventListener('abort', aborted, {once: true});
    if (signal.aborted) aborted();
    else loaded();
  });
}
