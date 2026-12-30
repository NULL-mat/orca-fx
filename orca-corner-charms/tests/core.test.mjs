import test from 'node:test';
import assert from 'node:assert/strict';
import {CHARMS,normalizeConfig,deriveState,resolveAnchor} from '../corner-charms.js';
test('six charms, invalid config and numeric limits',()=>{
  assert.equal(Object.keys(CHARMS).length,6);
  const c=normalizeConfig({charm:'nope',corner:'x',size:1000,speed:-1,offsetX:-999,trigger:'x'});
  assert.equal(c.charm,'santa');assert.equal(c.corner,'top-right');assert.equal(c.size,160);assert.equal(c.speed,.25);assert.equal(c.offsetX,-100);assert.equal(c.trigger,'always');
});
test('all corners and mirroring',()=>{
  for(const charm of Object.keys(CHARMS)){
    for(const corner of ['top-right','top-left','bottom-right','bottom-left']){
      const c=normalizeConfig({charm,corner});const a=resolveAnchor(c);
      assert.equal(a.mirror,corner.endsWith('left'));assert.equal(a.bottom,corner.startsWith('bottom'));assert.ok(a.x>0&&a.x<1&&a.y>=0&&a.y<=1);
    }
    const r=resolveAnchor(normalizeConfig({charm,corner:'top-right'}));const l=resolveAnchor(normalizeConfig({charm,corner:'top-left'}));assert.equal(r.x+l.x,1);
  }
});
test('trigger behavior, hidden, static, reduced motion',()=>{
  const fields={always:null,focus:'focused',typing:'typing','has-content':'hasContent',hover:'hovered',working:'working',send:'sending'};
  for(const [trigger,key] of Object.entries(fields)){
    const a=normalizeConfig({trigger,triggerBehavior:'animate'});
    const b=normalizeConfig({trigger,triggerBehavior:'show'});
    const active=key===null;
    assert.deepEqual(deriveState(a,{}),{active,show:true,animate:active});
    assert.equal(deriveState(b,{}).show,active);
    const s=key?{[key]:true}:{};
    assert.deepEqual(deriveState(a,s),{active:true,show:true,animate:true});
    assert.equal(deriveState(a,s,false).show,false);
    assert.equal(deriveState(a,s,true,true).animate,false);
  }
  assert.equal(deriveState(normalizeConfig({enabled:false}),{}).show,false);
  assert.equal(deriveState(normalizeConfig({animation:'static'}),{}).animate,false);
});
