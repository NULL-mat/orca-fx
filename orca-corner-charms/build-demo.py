from pathlib import Path
import base64,json
p=Path(__file__).parent
assets={f.stem:'data:image/webp;base64,'+base64.b64encode(f.read_bytes()).decode() for f in (p/'assets').glob('*.webp')}
template=(p/'demo-template.html').read_text()
assert len(assets)==6
html=template.replace('/* CORE_CSS */',(p/'corner-charms.css').read_text()).replace('/* CORE_JS */',(p/'corner-charms.js').read_text()).replace('/* CORE_ASSETS */',json.dumps(assets,ensure_ascii=False))
(p/'orca-corner-charms-demo.html').write_text(html)
