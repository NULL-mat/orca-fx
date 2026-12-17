# Quiet background light-theme textures

The dark textures live in the committed reference folder
`orca-quiet-bg/textures/<key>.webp` and are used unchanged.

The six `<key>-light.webp` files here are derived from the same pixels for the
light Orca theme: luminance is inverted and re-tinted onto each preset's light
base colour (ink uses an inverted ridge map so the mountains stay darker than
the paper). They are read by `src/ui/quiet-bg.ts` and `tools/quiet-bg-runtime.mjs`
so the panel thumbnail and the injected layer use the exact same pixels.
