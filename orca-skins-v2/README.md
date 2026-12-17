# Orca FX skins V2

Open `demo.html` with the CSS and JS files in the same directory. The standalone HTML is also available separately. No package dependencies.

- `skins.css`: base surfaces, edge masks, shadows, motion, reduced-motion.
- `skins.js`: procedural SVG artwork for the original four materials.
- `renderers/`: the per-skin material renderers. `frost`, `aurora`, `metal` and `pixel` are standalone; `nebula`, `ripple`, `obsidian`, `dawn`, `cyber`, `jade`, `silk` and `lava` share `renderers/shared/v3-materials.js`, which owns one WebGL context, a 30 fps scheduler and a detailed Canvas 2D fallback using the V3 textures.
- `renderers/CONTRACT.md`: the renderer API, options and per-material tuning controls.
- `demo.html`: editable text preview, intensity and animation controls; toolbar is decorative.

Integration: load the stylesheet and scripts, use `applyOrcaSkin(editorShell, 'frost', {strength: 0.8, motion: true})`. Add `skin-content` to the existing foreground content container (or adapt its positioning/z-index in host CSS). The function adds a non-interactive SVG layer to the shell without reparenting the editor. Use the returned cleanup function when unmounting. For switching, call the previous cleanup before applying another skin. Inspect host selectors, backgrounds, stacking and clipping before integrating. The example uses SVG gradients and curves, not a real optical/refraction or fluid shader. It has no real caret tracking or send behavior. The demonstration is dark theme only.
