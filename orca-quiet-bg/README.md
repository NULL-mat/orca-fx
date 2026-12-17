# Orca Quiet Background FX

六款 1920×1080 程序化 WebP 纹理，独立 JS/CSS 装饰层。无第三方运行依赖。demo.html 需与 JS/CSS/textures 同目录；外部 standalone HTML 已内嵌素材，可直接打开。纹理生成需要 Python、Pillow、NumPy，仅开发时使用。

```html
<link rel="stylesheet" href="quiet-bg.css">
<script src="quiet-bg.js"></script>
```
```js
const fx = OrcaQuietBG.mount(existingElement, {
 theme:'sage', mask:.35, texture:1, animated:false, enabled:true
});
fx.update({theme:'ink', mask:.45});
fx.update({theme:'none'}); // 或 enabled:false
fx.destroy();
```

主题：graphite, sage, moon, coffee, ink, silk。mask/texture 均为 0~1。maskColor 自定义遮罩颜色；assets 可传入 {sage: '资源URL', ...} 适配插件打包路径。切换作用范围时 destroy 后挂载到新容器；同容器重复 mount 会更新已有实例。样例会给静态定位容器添加 relative 并建立 isolate 层叠上下文，实际接入优先选择已有定位容器，检查弹层 z-index 和内部不透明背景；卸载恢复自身所改的内联属性。此包不包含 Orca 宿主选择器或配置持久化逻辑，也不含浅色主题专用素材。
