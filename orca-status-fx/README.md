# Orca Status Signal FX
无依赖 Canvas 2D 渲染器。12 种独立动效，额外静态、活动波形、历史微时间线。独立运行 demo.html 或上级 standalone HTML。将 status-fx.js 注入宿主后调用 window.OrcaStatusFX.mount。

```js
const fx=OrcaStatusFX.mount(statusBarElement, {
  mode:'perState', state:'working', mapping:{working:'particle'},
  position:'both', thickness:4, brightness:.65, speed:.45
});
fx.setState('tool'); // 真实事件触发
fx.pushActivity(.72); // 宿主实测指标归一化为 0–1 后输入
fx.update({mode:'uniform',style:'history'});
fx.destroy();
```

状态键 working/thinking/tool/waiting/approval/completed/failed/idle。样式键 fiber/pulse/soft/digital/spectrum/pixel/gather/particle/aurora/neural/lattice/comet/static/activity/history。位置 top/bottom/both/local/dots/wave；dots 和 wave 为独立局部布局，分别强制粒子和波形（activity 时使用实测数据）。spectrum 是装饰性频谱，不代表实际音频。完成和失败在真实状态下使用短暂过渡后静态显示。颜色接受 #RRGGBB。mapping 支持字符串或 {style,color}。enabled/animated/brightness/speed/thickness/density/trail/glow/fps 可动态更新。历史仅记录当前实例接收的状态，保留最近 500 个状态变化，画面展示最近 5 分钟；不推断缺失状态或进度。状态栏标签由宿主维护，本引擎只绘制装饰。局部位置应按宿主状态文字实际占位适配。配置持久化、真实事件订阅、多 Agent 聚合和历史悬停明细由宿主负责。可为每个真实会话状态栏分别挂载，统一 RAF 调度、隐藏区域跳过绘制。

宿主应选择非替换型容器（div 等），不可直接挂载到 input。原有 CSS 如 overflow、布局与定位需按实际宿主验证。测试仅覆盖独立 Chromium，不代表 Orca 已接入。
