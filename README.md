<h1 align="center">ConnectomeFlight</h1>

<p align="center">
  Follow a simulated fly or drone frame by frame. See what it sensed, how the model responded and where it flew.
</p>

<p align="center">
  <strong><a href="https://zhaofanbo.com/ConnectomeFlight-Web/">Open the replay viewer ↗</a></strong> ·
  <a href="#中文导览">中文导览</a> ·
  <a href="#local-preview">Local preview</a>
</p>

**Three tasks, nine recorded simulations.** Both camera views, sensor inputs, model activity and actions share one timeline. The viewer plays saved data in your browser. It runs no training or policy inference.

[![Two camera views of a simulated flight alongside eye and antenna inputs, a trajectory and the model graph](assets/preview.jpg)](https://zhaofanbo.com/ConnectomeFlight-Web/)

## Choose a replay

| Task | What to watch | Open a scene |
| --- | --- | --- |
| Fly · vision | Compare routes around trees for three different goal positions. | [Upper](https://zhaofanbo.com/ConnectomeFlight-Web/?task=D3&scene=1) · [Middle](https://zhaofanbo.com/ConnectomeFlight-Web/?task=D3&scene=2) · [Lower](https://zhaofanbo.com/ConnectomeFlight-Web/?task=D3&scene=3) |
| Fly · vision and smell | Compare the two antenna readings as the fly approaches the odor source. | [Lower](https://zhaofanbo.com/ConnectomeFlight-Web/?task=D4&scene=1) · [Upper](https://zhaofanbo.com/ConnectomeFlight-Web/?task=D4&scene=2) · [Middle](https://zhaofanbo.com/ConnectomeFlight-Web/?task=D4&scene=3) |
| Crazyflie · vision | Watch the drone approach the QR target and compare three outcomes. | [Stop](https://zhaofanbo.com/ConnectomeFlight-Web/?task=CF&scene=1) · [Collision](https://zhaofanbo.com/ConnectomeFlight-Web/?task=CF&scene=2) · [Timeout](https://zhaofanbo.com/ConnectomeFlight-Web/?task=CF&scene=3) |

**Inspect one moment.** [Jump into a fly replay](https://zhaofanbo.com/ConnectomeFlight-Web/?task=D4&scene=2&frame=220). Drag the timeline, then use <kbd>←</kbd> and <kbd>→</kbd> to step through the recording. Compare the antenna readings with the path in the overhead view.

- Press <kbd>Space</kbd> to play or pause. Use the playback controls to change speed or loop a scene.
- Click a camera to enlarge it. Drag the model graph to rotate it and hover over a node to inspect it. Press <kbd>Esc</kbd> to close a dialog.
- Choose **分享场景** to copy a link. Leave **从当前帧开始** checked to include the current frame.

## 中文导览

[打开回放](https://zhaofanbo.com/ConnectomeFlight-Web/) 后，先选任务，再选场景。三个任务各有三段仿真录像。双镜头、感知输入、模型活动和动作按同一时间轴播放，浏览器只播放已保存的记录，不进行训练或在线推理。

- **视觉导航**　观察数字果蝇如何绕开树木，飞向不同位置的球形目标。
- **视嗅导航**　对照左右触角的气味读数和俯视轨迹，观察果蝇接近气味源时的转向。
- **Crazyflie**　对比无人机在仿真中停稳、碰撞和超时的三种结局。

按空格键播放或暂停，用左右方向键逐帧查看。点击镜头可放大，拖动模型图可旋转视角。点击「分享场景」并勾选「从当前帧开始」，即可分享当前画面。

录像用于观察单次飞行过程，无法代表整体成功率。模型活动图显示连续的模型响应，不能据此推断生物神经元的放电。本仓库只提供展示页面和回放素材，不含训练代码或模型权重。

## Local preview

Run these commands with Git and Python 3 installed. The viewer needs no build step.

```sh
git clone --depth 1 https://github.com/FanboZhao/ConnectomeFlight-Web.git
cd ConnectomeFlight-Web
python3 serve.py
```

Open [127.0.0.1:8091](http://127.0.0.1:8091/). The included server supports byte-range requests so you can seek through the videos.

## About the recordings

The nine scenes illustrate individual flights. They cannot establish an overall success rate or generalization to new environments. The activity view shows continuous model responses. It does not record biological spikes or map the entire brain.

The public repository contains the viewer, rendered media, display geometry, quantized colors and rounded readouts. Training code, weights, checkpoints, normalization statistics, experiment logs and precise intermediate arrays remain outside this repository.

<details>
<summary>Scene index and model information</summary>

| Task | Scene 01 | Scene 02 | Scene 03 |
| --- | --- | --- | --- |
| D3 · visual | Upper goal, five trees · 197 frames | Middle goal, four trees · 194 frames | Lower goal, five trees · 213 frames |
| D4 · vision and smell | Lower source · 417 frames | Upper source, mirrored trees · 420 frames | Middle source, alternate layout · 399 frames |
| CF · Crazyflie | Stop at QR target · 195 frames | Collision · 209 frames | Timeout · 272 frames |

| Task | Display model | Trainable parameters | Recorded inputs |
| --- | --- | ---: | --- |
| D3 | ConnectomeFlight-V | 115 | 32 × 32 binocular RGB |
| D4 | ConnectomeFlight-VO | 2,454 | 64 × 64 binocular RGB and two antennal odor channels |
| CF | FlyVis + Tiny BIO | 228 | Grayscale camera crops |

For the two fly tasks, [ATTRIBUTION.md](ATTRIBUTION.md) describes the visual and odor components. For Crazyflie, both cameras show the same MuJoCo state. A gold ring and the **DRONE** label mark the aircraft. The sensor panel shows the grayscale input, BoxEye maps and T4/T5 responses.

</details>

<details>
<summary>Files, loading behavior and browser checks</summary>

| Path | Contents |
| --- | --- |
| [dist/](dist/) | Static viewer, nine replays and display data |
| [assets/preview.jpg](assets/preview.jpg) | Repository preview |
| [serve.py](serve.py) | Local server with MP4 seeking |
| [tests/check_loading.py](tests/check_loading.py) | Browser checks for synchronization and recovery |
| [deploy-pages.yml](.github/workflows/deploy-pages.yml) | File, schema and playback checks before deployment |

The viewer loads video, scene data and the first two frames of activity in parallel. A still from the selected scene appears while the video buffers. Playback starts when all views are ready. The viewer loads later activity segments on demand and keeps up to three decoded segments. Crazyflie camera crops travel with each segment. The fly replays offer smooth and HD video.

Essential requests have a retry limit and deadline. If startup fails, select reload. A missing odor background does not block playback.

To run the browser checks locally in a Python environment, use the same dependencies as the deployment workflow.

```sh
python -m pip install playwright==1.63.0 Pillow==12.3.0
python -m playwright install chromium
python tests/check_loading.py
```

The checks cover six fly scenes and three Crazyflie scenes, including frame seeking, sensor alignment, slow video loads and recovery from failed requests.

</details>

## Credits and license

- **FlyVis** supplied the visual model and connectome (Lappalainen et al., *Nature* 634, 1132–1140, 2024).
- **FlyBody** supplied the fly body and low-level flight controller (Vaxenburg et al., *Nature* 643, 1312–1320, 2025).
- [fly-brain](https://github.com/Lulzx/fly-brain) and [Neural Canvas](https://huggingface.co/spaces/Xenova/fruit-fly-simulation) informed the interface design.

The website code and presentation media are available under the [MIT License](LICENSE). Upstream components retain their original licenses. See [attribution](ATTRIBUTION.md) and [third-party notices](LICENSES/).
