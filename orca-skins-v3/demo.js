const grid=document.querySelector('#grid'),instances=[];
for(const [key,p] of Object.entries(OrcaMaterialFX.presets)){
 const tile=document.createElement('section');tile.className='tile';
 tile.innerHTML=`<div class="tilehead"><div class="swatch" style="background:linear-gradient(135deg,${p.edge.join(',')})"></div><h2>${p.name}</h2><span class="en">${p.label}</span><span class="desc">${p.description}</span></div><div class="composer orca-material-glow"><textarea aria-label="${p.name}输入框" placeholder="输入消息，@ 引用，/ 选择操作" rows="1"></textarea><div class="tools"><button class="add" aria-label="插入示例">＋</button><button aria-pressed="false">⌕ Search</button><button aria-pressed="false">✧ Think</button><div class="spacer"></div><select aria-label="演示模式"><option>Pro</option><option>Auto</option></select><button class="send" aria-label="演示发送">↑</button></div></div>`;
 grid.append(tile);const host=tile.querySelector('.composer'),input=tile.querySelector('textarea');instances.push(OrcaMaterialFX.mount(host,key));
 tile.querySelectorAll('[aria-pressed]').forEach(b=>b.onclick=()=>b.setAttribute('aria-pressed',String(b.getAttribute('aria-pressed')!=='true')));
 tile.querySelector('.add').onclick=()=>{input.value+=(input.value?' ':'')+'@example.ts';input.focus();};
 tile.querySelector('.send').onclick=()=>{if(input.value.trim()){document.querySelector('#status').textContent='本地演示：已提交 '+p.name+' 的输入（未发送至网络）';input.value='';}else input.focus();};
}
function apply(){const intensity=Number(document.querySelector('#strength').value)/100,speed=Number(document.querySelector('#speed').value)/100,animated=document.querySelector('#animate').checked;document.querySelector('#strengthLabel').textContent=Math.round(intensity*100)+'%';document.querySelector('#speedLabel').textContent=speed.toFixed(1)+'×';instances.forEach(s=>s.update({intensity,speed,animated}));}
document.querySelectorAll('.controls input').forEach(e=>e.addEventListener('input',apply));apply();
