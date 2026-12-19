<h1 align="center">ConnectomeFlight</h1>

<p align="center">Replay simulated flights of a fruit fly or a drone, frame by frame.</p>
<p align="center">
  <strong><a href="https://zhaofanbo.com/ConnectomeFlight-Web/">Open viewer</a></strong> ·
  <a href="#choose-a-replay">9 replays</a> ·
  <a href="#中文导览">中文导览</a> ·
  <a href="#local-preview">Run locally</a>
</p>

[![A flight replay with two camera views, sensor readings and an overhead path on a shared timeline](assets/preview.jpg)](https://zhaofanbo.com/ConnectomeFlight-Web/)

## Start with a single frame

[Open a fly replay midway through the flight](https://zhaofanbo.com/ConnectomeFlight-Web/?task=D4&scene=2&frame=220). Compare the left and right antenna readings, then follow the fly’s path from above. Both cameras and the sensor panels share the same timeline.

- **Play or pause** with <kbd>Space</kbd>. Drag the timeline to jump ahead. Use <kbd>←</kbd> and <kbd>→</kbd> to step one frame at a time.
- **Inspect** a camera view by clicking it. Drag the activity graph to rotate it.
- **Share** a moment with **分享场景**. Leave **从当前帧开始** checked to include the current frame.

## Choose a replay

**Fly · Vision**<br>
Compare routes around the trees for three target positions.<br>
[Upper](https://zhaofanbo.com/ConnectomeFlight-Web/?task=D3&scene=1) · [Middle](https://zhaofanbo.com/ConnectomeFlight-Web/?task=D3&scene=2) · [Lower](https://zhaofanbo.com/ConnectomeFlight-Web/?task=D3&scene=3)

**Fly · Vision and smell**<br>
Watch the antenna readings as the fly approaches the scent source.<br>
[Lower](https://zhaofanbo.com/ConnectomeFlight-Web/?task=D4&scene=1) · [Upper](https://zhaofanbo.com/ConnectomeFlight-Web/?task=D4&scene=2) · [Middle](https://zhaofanbo.com/ConnectomeFlight-Web/?task=D4&scene=3)

**Crazyflie · Vision**<br>
Watch what happens as the drone approaches the QR target.<br>
[Stop](https://zhaofanbo.com/ConnectomeFlight-Web/?task=CF&scene=1) · [Collision](https://zhaofanbo.com/ConnectomeFlight-Web/?task=CF&scene=2) · [Timeout](https://zhaofanbo.com/ConnectomeFlight-Web/?task=CF&scene=3)

## 中文导览

[从一段飞行的中途看起](https://zhaofanbo.com/ConnectomeFlight-Web/?task=D4&scene=2&frame=220)。先看左右触角的气味读数，再看俯视图中的飞行轨迹。按空格键播放或暂停，用左右方向键逐帧查看。

[打开回放页](https://zhaofanbo.com/ConnectomeFlight-Web/)还可以切换到视觉导航，观察果蝇如何绕过树木，或对比无人机停稳、碰撞和超时的三段录像。点「分享场景」并勾选「从当前帧开始」，就能分享这一刻。

页面只播放已录制的仿真。单次飞行无法说明总体成功率，活动图也不能用来推断生物神经元的放电。

## Local preview

With Git and Python 3 installed, run the following commands. The repository includes the videos.

```sh
git clone --depth 1 https://github.com/FanboZhao/ConnectomeFlight-Web.git
cd ConnectomeFlight-Web
python3 serve.py
```

Open [127.0.0.1:8091](http://127.0.0.1:8091/). The [local server](serve.py) supports video seeking. No build step is required.

<details>
<summary>Run the browser checks</summary>

In a Python 3.12 environment, run the [deployment workflow](.github/workflows/deploy-pages.yml) checks locally.

```sh
python -m pip install playwright==1.63.0 Pillow==12.3.0
python -m playwright install chromium
python tests/check_loading.py
```

The [checks](tests/check_loading.py) cover all nine replays, including frame seeking, synchronization, slow connections and failed requests.

</details>

## About the recordings

This repository contains the [browser viewer](dist/) and recorded simulations. Individual flights cannot establish overall success rates or generalization. The activity graph shows model responses and cannot establish how biological neurons fire.

## Credits and license

- **FlyVis** supplied the visual model and connectome (Lappalainen et al., *Nature* 634, 1132–1140, 2024).
- **FlyBody** supplied the fly body and low-level flight controller (Vaxenburg et al., *Nature* 643, 1312–1320, 2025).
- [fly-brain](https://github.com/Lulzx/fly-brain) and [Neural Canvas](https://huggingface.co/spaces/Xenova/fruit-fly-simulation) informed the interface design.

The website code and presentation media are available under the [MIT License](LICENSE). Upstream components retain their original licenses. See [attribution](ATTRIBUTION.md) and [third-party notices](LICENSES/).
