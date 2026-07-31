// Cutting Table UI. Classic script; index.html loads orbifold.js first,
// so the engine globals (SIGNATURES, unfold, …) are in scope.
(function(){
  const $=id=>document.getElementById(id);
  const fileInput=$('file'),drop=$('drop'),dropLabel=$('dropLabel');
  const master=$('master'),work=$('work'),srcDisp=$('srcDisp'),cropCanvas=$('crop');
  const hero=$('hero');
  const stageCore=$('stageCore'),stageTile=$('stageTile'),
        stageCoreFig=$('stageCoreFig'),stageArrow1=$('stageArrow1');
  const cmIn=$('cm'),dpiIn=$('dpi'),exportLine=$('exportLine'),exportWarn=$('exportWarn');
  const cropSizeIn=$('cropSize'),cropSizeVal=$('cropSizeVal');
  const repsIn=$('reps'),repsVal=$('repsVal'),seamsIn=$('seams');
  const rulerTop=$('rulerTop'),rulerLeft=$('rulerLeft');
  const bolt=$('bolt'),welcome=$('welcome'),welcomeBtn=$('welcomeBtn'),
        frame=$('frame'),boltbar=$('boltbar'),stages=$('stages');
  const resultName=$('resultName'),resultNote=$('resultNote'),controlPane=$('controlPane');
  const TILE=512;                      // master working resolution
  let img=null;
  let disp={w:0,h:0,scale:1};
  let crop={cx:0,cy:0,side:0};
  // THE CORE — the irreducible piece the repeat is built from. The crop says
  // which part of the photo the pattern uses; the core says which part of THAT
  // is actually drawn, everything else being generated from it by mirrors and
  // turns. It used to be locked to the crop centre. {u,v} is its position as a
  // fraction of the slack, so 0.5,0.5 is centred whatever the signature and the
  // value survives switching between them.
  let core={u:0.5,v:0.5};
  const clamp01=t=>t<0?0:t>1?1:t;
  const genBtn=$('genBtn'),genStatus=$('genStatus'),materialBlock=$('materialBlock');
  const strengthIn=$('strength'),strengthVal=$('strengthVal'),genResults=$('genResults');
  const GEN_HINT='Takes about 20 seconds. Make a few and pick your favourite.';
  let genTile=null,generating=false;                 // the model's redraw, made seamless
  let genList=[],genSel=-1;                          // recent redraws, for pick-from-a-few

  // ---------- the two axes ----------
  // Everything the app makes is one choice of MATERIAL (what the ink is) and one
  // choice of REPEAT (how it is laid down). They used to be welded together into
  // three modes — Generate, Symmetry, Motifs — which made ten of the fifteen
  // combinations unreachable. See design/04-one-toolkit.md.
  const material=()=>document.querySelector('input[name=material]:checked').value;
  const repeatOf=()=>document.querySelector('input[name=method]:checked').value;
  // Three lattice repeats that impose no mirror and no turn — plus the 17
  // signatures. A lattice repeat is not seamless by construction the way a fold
  // is, so `plain` carries the min-cut that makes it so.
  const LATTICE=[
    {key:'plain',label:'Plain',     hint:'Straight repeat, the join cut along a seam that follows the pattern'},
    {key:'drop', label:'Half-drop', hint:'Every other column drops half a step — the commonest repeat in textiles'},
    {key:'brick',label:'Brick',     hint:'Every other row shifts half a step'},
  ];
  const isLattice=k=>LATTICE.some(l=>l.key===k);
  const MAT_NOTE={
    photo:'Your photograph, as it is.',
    cutouts:'Shapes lifted off your cloth, set on a fresh ground.',
    redraw:'Your fabric redrawn flat and clean by the model.',
  };
  const ARR_NOTE={
    plain:'Repeated straight — the join is cut along a seam that follows the pattern.',
    drop:'Every other column drops half a step.',
    brick:'Every other row shifts half a step.',
    fold:'Folded into one tile that repeats seamlessly.',
  };


  // ---------- file ----------
  // note: `drop` is a <label> wrapping the input, so a plain click already opens the picker
  ['dragover','dragenter'].forEach(e=>drop.addEventListener(e,ev=>{ev.preventDefault();drop.classList.add('over');}));
  ['dragleave','drop'].forEach(e=>drop.addEventListener(e,ev=>{ev.preventDefault();drop.classList.remove('over');}));
  drop.addEventListener('drop',ev=>{if(ev.dataTransfer.files[0])loadFile(ev.dataTransfer.files[0]);});
  fileInput.addEventListener('change',()=>{if(fileInput.files[0])loadFile(fileInput.files[0]);});
  // welcome / empty state: the big panel is a drop target and the button opens the picker
  welcomeBtn.addEventListener('click',()=>fileInput.click());
  ['dragover','dragenter'].forEach(e=>welcome.addEventListener(e,ev=>{ev.preventDefault();welcome.classList.add('dropping');}));
  ['dragleave','drop'].forEach(e=>welcome.addEventListener(e,ev=>{ev.preventDefault();welcome.classList.remove('dropping');}));
  welcome.addEventListener('drop',ev=>{if(ev.dataTransfer.files[0])loadFile(ev.dataTransfer.files[0]);});
  // once the drop box has gone, dropping a photo anywhere on the page still
  // swaps it — and "Change photo" is the deliberate way in
  $('changePhoto').addEventListener('click',()=>fileInput.click());
  window.addEventListener('dragover',ev=>ev.preventDefault());
  window.addEventListener('drop',ev=>{
    if(ev.defaultPrevented)return;      // the drop box or the welcome panel took it
    ev.preventDefault();
    if(ev.dataTransfer&&ev.dataTransfer.files[0])loadFile(ev.dataTransfer.files[0]);
  });
  function loadFile(f){
    if(!/image\/(png|jpeg)/.test(f.type)){alert('Please choose a PNG or JPEG.');return;}
    dropLabel.textContent=f.name;
    const r=new FileReader();
    r.onload=()=>{const i=new Image();i.onload=()=>{img=i;setupCrop();};i.src=r.result;};
    r.readAsDataURL(f);
  }

  // ---------- crop ----------
  function setupCrop(){
    // fresh image → drop any previous redraw, and fall back to the photograph
    genTile=null;genList=[];genSel=-1;
    genResults.hidden=true;genResults.innerHTML='';
    genBtn.textContent='Redraw this fabric';genStatus.className='genstatus';
    genStatus.textContent=GEN_HINT;
    document.querySelector('input[name=material][value=photo]').checked=true;
    const maxW=298;
    disp.scale=Math.min(1,maxW/img.width);
    disp.w=Math.round(img.width*disp.scale);
    disp.h=Math.round(img.height*disp.scale);
    srcDisp.width=disp.w;srcDisp.height=disp.h;
    srcDisp.getContext('2d').drawImage(img,0,0,disp.w,disp.h);
    cropCanvas.width=disp.w;cropCanvas.height=disp.h;
    resetCropBox();
    ['cropWrap','controlPane','materialBlock','sizeBlock'].forEach(id=>$(id).hidden=false);
    $('imgBlock').hidden=true;      // its job is done; the crop takes the room
    syncMaterial();
    render();
  }
  function resetCropBox(){
    const m=Math.min(disp.w,disp.h/aspect());
    cropSizeIn.value=82;cropSizeVal.textContent='82%';
    crop.side=m*0.82;crop.cx=disp.w/2;crop.cy=disp.h/2;clampCrop();
    core={u:0.5,v:0.5};dragWhat='crop';
  }
  // The crop box is one translational cell of the pattern: width `side`, height
  // `side·aspect` (√3-taller for the hexagonal signatures).
  function clampCrop(){
    const a=aspect();
    crop.side=Math.max(24,Math.min(crop.side,disp.w,disp.h/a));
    const hw=crop.side/2,hh=crop.side*a/2;
    crop.cx=Math.max(hw,Math.min(crop.cx,disp.w-hw));
    crop.cy=Math.max(hh,Math.min(crop.cy,disp.h-hh));
  }
  function drawCrop(){
    const ctx=cropCanvas.getContext('2d');
    ctx.clearRect(0,0,disp.w,disp.h);ctx.drawImage(srcDisp,0,0);
    const a=aspect(),s=crop.side,sh=s*a;
    const x=crop.cx-s/2,y=crop.cy-sh/2;
    ctx.fillStyle='rgba(28,24,20,.52)';
    ctx.fillRect(0,0,disp.w,y);ctx.fillRect(0,y+sh,disp.w,disp.h-(y+sh));
    ctx.fillRect(0,y,x,sh);ctx.fillRect(x+s,y,disp.w-(x+s),sh);
    ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.strokeRect(x+1,y+1,s-2,sh-2);
    ctx.strokeStyle='rgba(0,0,0,.35)';ctx.lineWidth=1;ctx.strokeRect(x+.5,y+.5,s-1,sh-1);
    drawDomainOverlay(ctx,x,y,s,sh);
  }
  // Slack available to the core, in cell-x units: how far its bounding box can
  // travel inside the crop before it runs off an edge. Zero on the axes where
  // the domain is already the full width or height of the cell (p2, p3, …), and
  // then the core simply does not move that way.
  function coreSlack(sig){
    const [bx0,by0,bx1,by1]=sig.box;
    return [Math.max(0,1-(bx1-bx0)),Math.max(0,sig.aspect-(by1-by0))];
  }
  // Show the core — the part of the crop the symmetry actually uses; the rest of
  // the cell is generated from it by mirrors/turns. MUST agree with prepDomain's
  // extraction window, which is what `coreSlack` × core.{u,v} reproduces.
  let corePts=null;                    // last drawn outline, in crop-canvas px
  function drawDomainOverlay(ctx,x,y,w,h){
    corePts=null;
    if(isLattice(repeatOf()))return;  // a lattice repeat has no core
    const sig=curSig();
    if(!sig||sig.sig==='o')return;
    const [bx0,by0]=sig.box,[su,sv]=coreSlack(sig);
    const ou=su*core.u-bx0, ov=sv*core.v-by0;
    const pts=sig.domain.map(([u,v])=>[x+(u+ou)*w,y+((v+ov)/sig.aspect)*h]);
    corePts=pts;
    ctx.save();
    ctx.beginPath();ctx.rect(x,y,w,h);
    ctx.moveTo(pts[0][0],pts[0][1]);
    for(let i=1;i<pts.length;i++)ctx.lineTo(pts[i][0],pts[i][1]);
    ctx.closePath();
    ctx.fillStyle='rgba(252,251,248,.24)';ctx.fill('evenodd');   // gently dim the rest of the cell
    ctx.beginPath();
    ctx.moveTo(pts[0][0],pts[0][1]);
    for(let i=1;i<pts.length;i++)ctx.lineTo(pts[i][0],pts[i][1]);
    ctx.closePath();
    ctx.strokeStyle='rgba(255,255,255,.85)';ctx.lineWidth=1.5;ctx.stroke();
    ctx.strokeStyle='rgba(51,81,126,.7)';ctx.lineWidth=.8;ctx.stroke();
    ctx.restore();
  }
  let dragging=false,doff={x:0,y:0};
  // Which of the two things in this canvas the pointer took hold of. Grabbing
  // INSIDE the core outline moves the core within the crop; anywhere else moves
  // the crop, as it always did. No extra chrome, and the outline is already
  // drawn — but it also decides what the arrow keys nudge, so the last thing she
  // dragged stays the thing she can place exactly.
  let dragWhat='crop';
  const evPos=ev=>{const r=cropCanvas.getBoundingClientRect();
    const px=(ev.touches?ev.touches[0].clientX:ev.clientX)-r.left;
    const py=(ev.touches?ev.touches[0].clientY:ev.clientY)-r.top;
    return {x:px*(cropCanvas.width/r.width),y:py*(cropCanvas.height/r.height)};};
  const inCore=p=>{
    if(!corePts)return false;
    let hit=false;
    for(let i=0,j=corePts.length-1;i<corePts.length;j=i++){
      const [xi,yi]=corePts[i],[xj,yj]=corePts[j];
      if((yi>p.y)!==(yj>p.y)&&p.x<(xj-xi)*(p.y-yi)/(yj-yi)+xi)hit=!hit;
    }
    return hit;
  };
  // px → core.{u,v}. The core's travel is `slack` cell-x units and the cell is
  // crop.side px wide, so one px is 1/(side·slack) of the trip.
  function nudgeCore(dx,dy){
    const sig=curSig();if(!sig)return;
    const [su,sv]=coreSlack(sig);
    if(su>1e-6)core.u=clamp01(core.u+dx/(crop.side*su));
    if(sv>1e-6)core.v=clamp01(core.v+dy/(crop.side*sv));
  }
  const startDrag=ev=>{ev.preventDefault();dragging=true;const p=evPos(ev);
    dragWhat=inCore(p)?'core':'crop';doff={x:p.x-crop.cx,y:p.y-crop.cy};
    if(dragWhat==='core')doff={x:p.x,y:p.y};};
  const moveDrag=ev=>{if(!dragging)return;ev.preventDefault();const p=evPos(ev);
    if(dragWhat==='core'){nudgeCore(p.x-doff.x,p.y-doff.y);doff={x:p.x,y:p.y};}
    else{crop.cx=p.x-doff.x;crop.cy=p.y-doff.y;clampCrop();}
    render();};
  const endDrag=()=>{dragging=false;};
  cropCanvas.addEventListener('mousedown',startDrag);
  window.addEventListener('mousemove',moveDrag);window.addEventListener('mouseup',endDrag);
  cropCanvas.addEventListener('touchstart',startDrag,{passive:false});
  cropCanvas.addEventListener('touchmove',moveDrag,{passive:false});
  cropCanvas.addEventListener('touchend',endDrag);
  // the outline is only a hint until the cursor says it is a handle
  cropCanvas.addEventListener('mousemove',ev=>{
    if(dragging)return;
    cropCanvas.style.cursor=inCore(evPos(ev))?'grab':'move';
  });
  // Dragging is coarse — a mouse move is at best a display pixel, which is
  // three or four source pixels. Arrows nudge one display pixel, Shift ten, so
  // the repeat can be landed on a motif exactly. They move whichever of the crop
  // or the core was last taken hold of.
  cropCanvas.addEventListener('keydown',ev=>{
    const step=ev.shiftKey?10:1;
    const d={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[ev.key];
    if(!d)return;
    ev.preventDefault();
    if(dragWhat==='core'&&corePts)nudgeCore(d[0]*step,d[1]*step);
    else{crop.cx+=d[0]*step;crop.cy+=d[1]*step;clampCrop();}
    render();
  });
  cropSizeIn.addEventListener('input',()=>{cropSizeVal.textContent=cropSizeIn.value+'%';
    crop.side=Math.min(disp.w,disp.h/aspect())*(+cropSizeIn.value/100);clampCrop();render();});
  $('resetCrop').addEventListener('click',()=>{resetCropBox();render();});
  $('autoTrim').addEventListener('click',autoTrim);
  function autoTrim(){
    const g=srcDisp.getContext('2d'),{w,h}=disp,d=g.getImageData(0,0,w,h).data;
    const at=(x,y)=>{const i=(y*w+x)*4;return[d[i],d[i+1],d[i+2]];};
    const cs=[at(2,2),at(w-3,2),at(2,h-3),at(w-3,h-3)];
    const bc=[0,1,2].map(c=>cs.reduce((s,v)=>s+v[c],0)/4),tol=32;
    const near=(x,y)=>{const p=at(x,y);return Math.abs(p[0]-bc[0])+Math.abs(p[1]-bc[1])+Math.abs(p[2]-bc[2])<tol*3;};
    const rowB=y=>{let n=0;for(let x=0;x<w;x+=2)if(near(x,y))n++;return n/(w/2)>0.85;};
    const colB=x=>{let n=0;for(let y=0;y<h;y+=2)if(near(x,y))n++;return n/(h/2)>0.85;};
    let t=0,b=h-1,l=0,r=w-1;
    while(t<b&&rowB(t))t++;while(b>t&&rowB(b))b--;while(l<r&&colB(l))l++;while(r>l&&colB(r))r--;
    const iw=r-l,ih=b-t;
    if(iw<24||ih<24){alert('No clear border found — position the crop by hand.');return;}
    crop.side=Math.min(iw,ih);crop.cx=l+iw/2;crop.cy=t+ih/2;clampCrop();
    cropSizeIn.value=Math.round(crop.side/Math.min(w,h)*100);cropSizeVal.textContent=cropSizeIn.value+'%';
    render();
  }

  // ---------- controls ----------
  // Signature picker: one chip per orbifold signature, thumbnails live-rendered
  // from the current crop.
  function buildSigGrid(){
    const grid=$('sigrid');
    const chip=(value,label,title,checked)=>{
      const l=document.createElement('label');l.className='sigchip';
      l.title=title;
      l.innerHTML=`<input type="radio" name="method" value="${value}"${checked?' checked':''} hidden>
        <canvas width="128" height="64"></canvas>
        <span class="sigcap"><b>${label}</b></span>`;
      grid.appendChild(l);
      sigThumbs[value]=l.querySelector('canvas');
    };
    // the lattice repeats lead: they are the plainest thing the app can do, and
    // "less kaleidoscope" is the standing note from the brief
    for(const l of LATTICE)chip(l.key,l.label,l.hint,l.key==='plain');
    // `o` (p1) is left out on purpose: it is the identity fold, so on a photo it
    // relies on the ramp conditioning cross-fading the two edges together, and on
    // an already-wrapping material it only softens what was exact. Both cases are
    // strictly better served by the min-cut "Plain" above it.
    for(const s of SIGNATURES){if(s.sig==='o')continue;chip(s.sig,s.label,`${s.sig} · ${s.iuc}`,false);}
  }
  const sigThumbs={};
  buildSigGrid();
  const materialThumbs={};
  document.querySelectorAll('#materialRow input[name=material]').forEach(inp=>{
    materialThumbs[inp.value]=inp.parentElement.querySelector('canvas');
  });
  [cmIn,dpiIn].forEach(el=>el.addEventListener('input',render));
  document.querySelectorAll('input[name=method]').forEach(el=>el.addEventListener('change',()=>{
    clampCrop();render();
  }));
  document.querySelectorAll('input[name=material]').forEach(el=>el.addEventListener('change',()=>{
    syncMaterial();clampCrop();render();
  }));
  genBtn.addEventListener('click',generate);
  // Only the material panel that has settings is shown. The photograph has none —
  // it is the source, unmodified.
  function syncMaterial(){
    const m=material();
    $('redrawSettings').hidden=m!=='redraw';
    $('cutoutSettings').hidden=m!=='cutouts';
    if(m!=='cutouts')$('materialHead').textContent='Made from';
    else buildMotifStrip();
  }
  const strengthWord=v=>v<=33?'subtle':v>=67?'strong':'medium';
  strengthIn.addEventListener('input',()=>{strengthVal.textContent=strengthWord(+strengthIn.value);});
  repsIn.addEventListener('input',()=>{repsVal.textContent=`${repsIn.value} × ${repsIn.value}`;drawHero();buildRulers();});
  seamsIn.addEventListener('change',drawHero);
  $('dlTilePng').addEventListener('click',()=>save('tile','image/png','png'));
  $('dlTileJpg').addEventListener('click',()=>save('tile','image/jpeg','jpg'));
  $('dlRepPng').addEventListener('click',()=>save('repeat','image/png','png'));
  $('dlRepJpg').addEventListener('click',()=>save('repeat','image/jpeg','jpg'));
  const sigOf=v=>SIGNATURES.find(s=>s.sig===v)||null;
  const curSig=()=>sigOf(repeatOf());
  // The crop box is one translational cell, so its shape follows the repeat: only
  // the hexagonal signatures want a √3-tall cell. Lattice repeats want a square.
  const aspect=()=>{const s=curSig();return s?s.aspect:1;};
  const repeatLabel=()=>{
    const l=LATTICE.find(x=>x.key===repeatOf());
    return l?l.label:((curSig()&&curSig().label)||'Repeat');
  };

  // ---------- master tile builders ----------
  // Sample the crop box (one translational cell) into a W×H image.
  function sampleCell(W,H){
    const s=crop.side, cellH=s*aspect();
    const sx=(crop.cx-s/2)/disp.scale, sy=(crop.cy-cellH/2)/disp.scale;
    work.width=W;work.height=H;
    const w=work.getContext('2d');w.imageSmoothingQuality='high';w.clearRect(0,0,W,H);
    w.drawImage(img,sx,sy,s/disp.scale,cellH/disp.scale,0,0,W,H);
    return w.getImageData(0,0,W,H);
  }
  const squareSource=N=>sampleCell(N,N);   // cut-out lifting (always square)

  // ---------- axis 1: the material, as a W×H sheet ----------
  // Every material answers the same question — "give me W×H of the stuff this
  // print is made of" — so every repeat below can consume any of them.
  // `forKey` is the repeat this sheet is destined for — it defaults to the
  // chosen one, but the 19 chip thumbnails each ask for a DIFFERENT repeat, and
  // cut-outs are laid out differently depending on the answer.
  function materialCanvas(W,H,forKey){
    const key=forKey||repeatOf();
    const c=document.createElement('canvas');c.width=W;c.height=H;
    const x=c.getContext('2d');x.imageSmoothingQuality='high';
    const m=material();
    if(m==='redraw'&&genTile){x.drawImage(genTile,0,0,W,H);return c;}
    if(m==='cutouts'){
      // Cut-outs are the one material whose parts are DISCRETE, so a fold can
      // slice one in half. Under a signature we lay them inside the core
      // instead, and let the symmetry replicate them whole. Lattice repeats have
      // no core, so they keep the toroidal sheet.
      const sig=isLattice(key)?null:sigOf(key);
      if(sig&&sig.sig!=='o')drawCutoutsInCore(x,W,H,sig);else drawCutouts(x,W,H);
      return c;
    }
    x.putImageData(sampleCell(W,H),0,0);      // the photograph, and the fallback
    return c;
  }
  // ---------- axis 2: the repeat ----------
  // One seamless tile. `cellW` is the width of ONE cell; the lattice repeats
  // return a tile of two cells, which is exactly what makes them periodic — and
  // it still bakes down to ONE file for the printer.
  function arrangeTile(key,cellW){
    if(isLattice(key)){
      const cell=seamlessCell(cellW);
      return key==='plain'?cell:twoUp(cell,key==='drop'?'x':'y');
    }
    const s=sigOf(key)||sigOf('o');
    const H=Math.round(cellW*s.aspect);
    const src=materialCanvas(cellW,H,key).getContext('2d').getImageData(0,0,cellW,H);
    const t=unfold(src.data,cellW,H,s.sig,cellW,core);
    const c=document.createElement('canvas');c.width=t.width;c.height=t.height;
    c.getContext('2d').putImageData(new ImageData(t.data,t.width,t.height),0,0);
    return c;
  }
  // A square cell that already wraps. Folding makes its own seamlessness; the
  // lattice repeats do not, so this is where the min-cut earns its keep.
  function seamlessCell(N){
    const c=document.createElement('canvas');c.width=c.height=N;
    const x=c.getContext('2d');x.imageSmoothingQuality='high';
    const m=material();
    if(m==='redraw'&&genTile){x.drawImage(genTile,0,0,N,N);return c;}   // healed on arrival
    if(m==='cutouts'){drawCutouts(x,N,N);return c;}                     // wraps toroidally
    // the photograph: nothing about it tiles, so cut the join along a seam that
    // follows the pattern. Sample wider than N because the cut eats the overlap.
    x.drawImage(makeSeamless(sampleSquare(Math.round(N/0.86))),0,0,N,N);
    return c;
  }
  // Half-drop / half-brick: two cells, the second rolled half a cell along the
  // shared edge. Still seamless, because the cell it is built from is.
  function twoUp(cell,axis){
    const N=cell.width,c=document.createElement('canvas'),h=N/2;
    if(axis==='x'){c.width=2*N;c.height=N;}else{c.width=N;c.height=2*N;}
    const x=c.getContext('2d');
    x.drawImage(cell,0,0);
    if(axis==='x'){x.drawImage(cell,N,h);x.drawImage(cell,N,h-N);}
    else{x.drawImage(cell,h,N);x.drawImage(cell,h-N,N);}
    return c;
  }

  // ---------- AI: generate a clean faithful print, then min-cut it seamless ----------
  // The server redraws the fabric flat/clean/faithful (no drape, no blur); here we
  // make it exactly tileable with a min-cut. The min-cut that corrupts photos is
  // invisible on this already-clean art.
  // NOTE: the model always gets a SQUARE from the centre of the crop, even when
  // a hexagon/triangle preview has made the crop box √3-tall. The preview needs
  // that taller cell to draw its rosettes undistorted; the generator would only
  // be distorted by a non-square input. Centre-framing keeps the two agreeing on
  // the subject, which is the part that matters.
  function sampleSquare(N){
    const s=crop.side, ss=s/disp.scale;
    const sx=(crop.cx-s/2)/disp.scale, sy=(crop.cy-s/2)/disp.scale;
    const c=document.createElement('canvas');c.width=N;c.height=N;
    const x=c.getContext('2d');x.imageSmoothingQuality='high';
    x.drawImage(img,sx,sy,ss,ss,0,0,N,N);
    return c;
  }
  const sqd=(d,i,j)=>{const a=d[i]-d[j],b=d[i+1]-d[j+1],c=d[i+2]-d[j+2];return a*a+b*b+c*c;};
  function seamV(err,n,o){
    const cost=new Float32Array(n*o),bk=new Int32Array(n*o);
    for(let x=0;x<o;x++)cost[x]=err[x];
    for(let y=1;y<n;y++)for(let x=0;x<o;x++){let b=cost[(y-1)*o+x],bx=x;
      if(x>0&&cost[(y-1)*o+x-1]<b){b=cost[(y-1)*o+x-1];bx=x-1;}
      if(x<o-1&&cost[(y-1)*o+x+1]<b){b=cost[(y-1)*o+x+1];bx=x+1;}
      cost[y*o+x]=err[y*o+x]+b;bk[y*o+x]=bx;}
    let bx=0,bc=1e30;for(let x=0;x<o;x++)if(cost[(n-1)*o+x]<bc){bc=cost[(n-1)*o+x];bx=x;}
    const s=new Int32Array(n);for(let y=n-1;y>=0;y--){s[y]=bx;bx=bk[y*o+bx];}return s;}
  function organic(G,w,h,o){
    const GW=w+o,GH=h+o;
    const eH=new Float32Array(GH*o);for(let y=0;y<GH;y++)for(let x=0;x<o;x++)eH[y*o+x]=sqd(G,(y*GW+x)*4,(y*GW+x+w)*4);
    const sH=seamV(eH,GH,o);const mid=new Uint8ClampedArray(w*GH*4);
    for(let y=0;y<GH;y++)for(let x=0;x<w;x++){const src=x<o?((x<sH[y])?(y*GW+x+w):(y*GW+x)):(y*GW+x);
      const s=src*4,di=(y*w+x)*4;mid[di]=G[s];mid[di+1]=G[s+1];mid[di+2]=G[s+2];mid[di+3]=255;}
    const eV=new Float32Array(w*o);for(let x=0;x<w;x++)for(let y=0;y<o;y++)eV[x*o+y]=sqd(mid,(y*w+x)*4,((y+h)*w+x)*4);
    const sV=seamV(eV,w,o);const T=new Uint8ClampedArray(w*h*4);
    for(let x=0;x<w;x++)for(let y=0;y<h;y++){const sy=y<o?((y<sV[x])?(y+h):y):y;
      const s=(sy*w+x)*4,di=(y*w+x)*4;T[di]=mid[s];T[di+1]=mid[s+1];T[di+2]=mid[s+2];T[di+3]=255;}
    return T;}
  function makeSeamless(im){
    const side=Math.min(im.width,im.height);
    const O=Math.max(24,Math.round(side*0.14)),W=side-O,GW=W+O;
    const gc=document.createElement('canvas');gc.width=GW;gc.height=GW;
    gc.getContext('2d').drawImage(im,(im.width-GW)/2,(im.height-GW)/2,GW,GW,0,0,GW,GW);
    const G=gc.getContext('2d').getImageData(0,0,GW,GW).data;
    const T=organic(G,W,W,O);
    const out=document.createElement('canvas');out.width=W;out.height=W;
    out.getContext('2d').putImageData(new ImageData(T,W,W),0,0);
    return out;
  }
  async function generate(){
    if(!img||generating)return;
    generating=true;genBtn.disabled=true;genStatus.className='genstatus';
    genStatus.textContent='Generating… about 30–60 seconds.';
    try{
      const dataUrl=sampleSquare(1024).toDataURL('image/png');
      // The model draws flat clean ART; the rhythm is the repeat axis's job now,
      // so no layout is evoked in the prompt. (buildPrompt still supports one —
      // see design/04-one-toolkit.md for why we stopped using it.)
      const res=await fetch('/generate',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({image:dataUrl.split(',')[1],mime:'image/png',layout:'allover',strength:+strengthIn.value})});
      const j=await res.json().catch(()=>({error:'server error'}));
      if(!res.ok||j.error)throw new Error(j.error||('HTTP '+res.status));
      const im=new Image();
      await new Promise((ok,no)=>{im.onload=ok;im.onerror=()=>no(new Error('bad image data'));im.src=`data:${j.mime||'image/png'};base64,${j.b64}`;});
      // keep the last few results so she can generate a handful and pick (generation
      // is stochastic — the same settings give different, equally valid prints)
      genList.push(makeSeamless(im));
      if(genList.length>6)genList.shift();
      selectResult(genList.length-1);
      buildResults();
      genBtn.textContent='Redraw again';
      genStatus.className='genstatus';genStatus.textContent='Pick your favourite, then choose a repeat on the right.';
    }catch(e){
      genStatus.className='genstatus err';
      genStatus.textContent='Could not generate: '+(e.message||e)+'. (Needs the online app — run the server or the deployed site.)';
    }finally{generating=false;genBtn.disabled=false;}
  }
  // pick-from-a-few: a strip of recent results; clicking one makes it the tile.
  function selectResult(i){
    if(i<0||i>=genList.length)return;
    genSel=i;genTile=genList[i];
    document.querySelector('input[name=material][value=redraw]').checked=true;
    syncMaterial();highlightResults();clampCrop();render();
  }
  function buildResults(){
    genResults.hidden=!genList.length;
    genResults.innerHTML='';
    genList.forEach((cv,i)=>{
      const b=document.createElement('button');b.type='button';b.className='genthumb';
      const t=document.createElement('canvas');t.width=t.height=52;
      t.getContext('2d').drawImage(cv,0,0,52,52);
      b.appendChild(t);
      b.addEventListener('click',()=>selectResult(i));
      genResults.appendChild(b);
    });
    highlightResults();
  }
  function highlightResults(){
    [...genResults.children].forEach((b,i)=>b.classList.toggle('sel',i===genSel));
  }
  // Live signature thumbnails from the current crop (debounced; the sampling is
  // tiny so all eight render in a few ms).
  let thumbKey='',thumbTimer=null;
  // the chips are drawn at their box size, so the view and the window are part
  // of what makes a thumbnail stale, not just the crop
  const thumbKeyNow=()=>[crop.cx,crop.cy,crop.side,aspect(),material(),genSel,
                         core.u,core.v,motifs.length,innerWidth,innerHeight].join('|');
  function ensureThumbs(now){
    if(!img)return;
    const key=thumbKeyNow();
    if(key===thumbKey&&!now)return;
    thumbKey=key;
    clearTimeout(thumbTimer);
    // debounced while dragging the crop; immediate when a panel has just been
    // revealed, so it is never briefly a grid of empty boxes
    if(now)drawThumbs();else thumbTimer=setTimeout(drawThumbs,120);
  }
  window.addEventListener('resize',()=>ensureThumbs());   // debounced, not immediate
  function drawThumbs(){
    if(!img)return;
    const savedW=work.width,savedH=work.height;
    // every repeat chip is drawn from the CURRENT material, so switching material
    // re-answers "what would each repeat do with this?" for all twenty at once
    for(const key in sigThumbs){
      const cv=sigThumbs[key];if(!cv||!cv.offsetParent)continue;
      thumbInto(cv,key);
    }
    for(const k in materialThumbs){
      const cv=materialThumbs[k];if(!cv||!cv.offsetParent)continue;
      materialThumbInto(cv,k);
    }
    work.width=savedW;work.height=savedH;
  }
  // The three material chips show the stuff itself, not a repeat of it.
  function materialThumbInto(cv,which){
    const box=cv.getBoundingClientRect();
    if(box.width<8||box.height<8)return;
    const dpr=Math.min(2,window.devicePixelRatio||1);
    const BW=Math.round(box.width*dpr),BH=Math.round(box.height*dpr);
    if(cv.width!==BW||cv.height!==BH){cv.width=BW;cv.height=BH;}
    const ctx=cv.getContext('2d');ctx.clearRect(0,0,BW,BH);
    ctx.imageSmoothingQuality='high';
    const S=96;
    if(which==='redraw'&&!genTile){       // nothing to show until she asks for one
      ctx.fillStyle='#f1efe8';ctx.fillRect(0,0,BW,BH);
      ctx.fillStyle='#6e685d';ctx.font=`${Math.round(BH*0.3)}px system-ui,sans-serif`;
      ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('—',BW/2,BH/2);
      return;
    }
    const tmp=document.createElement('canvas');tmp.width=tmp.height=S;
    const t=tmp.getContext('2d');
    if(which==='redraw')t.drawImage(genTile,0,0,S,S);
    else if(which==='cutouts')drawCutouts(t,S,S);
    else t.putImageData(sampleCell(S,S),0,0);
    const sc=Math.max(BW/S,BH/S);
    ctx.drawImage(tmp,(BW-S*sc)/2,(BH-S*sc)/2,S*sc,S*sc);
  }
  // One thumbnail: fold the crop through `sig`, then TILE the result across the
  // chip at the chip's own shape.
  //
  // This used to cover-fit a single square tile into a cell that is roughly
  // 2.4:1, which meant every chip showed the same horizontal slice of the same
  // crop — the very thing that distinguishes p1 from pm from pg (what happens
  // AT the join) was the part cropped away. Tiling puts at least one vertical
  // and one horizontal seam inside every chip, so the chips differ from each
  // other the way the printed cloth will.
  const THUMB_ACROSS=2;
  function thumbInto(cv,key){
    const box=cv.getBoundingClientRect();
    if(box.width<8||box.height<8)return;
    // draw at device resolution and at the cell's true aspect: no CSS scaling,
    // so nothing is squashed and the small captions stay crisp
    const dpr=Math.min(2,window.devicePixelRatio||1);
    const BW=Math.round(box.width*dpr),BH=Math.round(box.height*dpr);
    if(cv.width!==BW||cv.height!==BH){cv.width=BW;cv.height=BH;}
    const tmp=arrangeTile(key,96);        // the real pipeline, at thumbnail size
    const ctx=cv.getContext('2d');
    const w=BW/THUMB_ACROSS,h=w*(tmp.height/tmp.width);
    ctx.clearRect(0,0,BW,BH);
    ctx.imageSmoothingQuality='high';
    for(let y=0;y<BH;y+=h)for(let x=0;x<BW;x+=w)ctx.drawImage(tmp,x,y,w,h);
  }

  // ---------- motifs: lift shapes off the cloth, set them on a lattice ----------
  // Placement is a SET she chooses (straight, half-drop, brick, diamond, stripe),
  // not a dice roll: every instance sits on a lattice point, motifs are handed
  // out in order, and `loose` is the single dial that walks the set away from
  // exact — 0 is perfectly ordered, 100 is a tossed print. Shuffle only re-rolls
  // the loose part, so it does nothing at 0 (and is disabled there).
  const keyTol=$('keyTol'),keyTolVal=$('keyTolVal'),groundIn=$('ground'),motifStrip=$('motifStrip'),
        sizeS=$('sizeS'),sizeSVal=$('sizeSVal'),acrossS=$('acrossS'),acrossSVal=$('acrossSVal'),
        turnS=$('turnS'),turnSVal=$('turnSVal'),looseS=$('looseS'),looseSVal=$('looseSVal'),
        reroll=$('reroll');
  let motifs=[],motifKey='',placements=[],seed=7,groundTouched=false,extractTimer=null;
  const rng32=a=>()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);
    t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};
  const slayout=()=>document.querySelector('input[name=slayout]:checked').value;

  function extractMotifs(){
    // Extract at the source's true resolution (capped for memory) so exported
    // motifs are never upscaled more than the photo itself demands — but only
    // when cut-outs are actually the material. Otherwise this runs on every crop
    // nudge purely to keep a 60px chip current, so a cheap pass will do.
    const EX=material()==='cutouts'
      ? Math.max(256,Math.min(2048,Math.round(crop.side/disp.scale)||512))
      : 384;
    const id=squareSource(EX),d=id.data,N=EX;
    // ground colour = modal colour of the border ring (motifs sit ON the ground)
    const hist=new Map();
    const ring=Math.max(2,N>>6);
    for(let y=0;y<N;y++)for(let x=0;x<N;x++){
      if(x>=ring&&x<N-ring&&y>=ring&&y<N-ring)continue;
      const i=(y*N+x)*4,k=(d[i]>>4)<<8|(d[i+1]>>4)<<4|(d[i+2]>>4);
      hist.set(k,(hist.get(k)||0)+1);
    }
    let bk=0,bn=0;hist.forEach((n,k)=>{if(n>bn){bn=n;bk=k;}});
    // true ground = average of the actual pixels in the winning bucket (not the quantized bucket colour)
    let sr=0,sg=0,sb=0,sn=0;
    for(let y=0;y<N;y++)for(let x=0;x<N;x++){
      if(x>=ring&&x<N-ring&&y>=ring&&y<N-ring)continue;
      const i=(y*N+x)*4;
      if(((d[i]>>4)<<8|(d[i+1]>>4)<<4|(d[i+2]>>4))===bk){sr+=d[i];sg+=d[i+1];sb+=d[i+2];sn++;}
    }
    const bg=sn?[Math.round(sr/sn),Math.round(sg/sn),Math.round(sb/sn)]:[240,235,225];
    if(!groundTouched)groundIn.value='#'+bg.map(v=>v.toString(16).padStart(2,'0')).join('');
    // mask: how far each pixel sits from the ground colour
    const tol=+keyTol.value*3;
    const dist=i=>Math.abs(d[i]-bg[0])+Math.abs(d[i+1]-bg[1])+Math.abs(d[i+2]-bg[2]);
    const on=new Uint8Array(N*N);
    for(let p=0;p<N*N;p++)on[p]=dist(p*4)>tol?1:0;
    // connected components (4-way), largest first
    const label=new Int32Array(N*N),stack=new Int32Array(N*N);
    const comps=[];
    for(let p=0;p<N*N;p++){
      if(!on[p]||label[p])continue;
      const idc=comps.length+1;let sp=0,area=0;
      let x0=N,x1=0,y0=N,y1=0;
      stack[sp++]=p;label[p]=idc;
      while(sp){
        const q=stack[--sp],qx=q%N,qy=(q/N)|0;area++;
        if(qx<x0)x0=qx;if(qx>x1)x1=qx;if(qy<y0)y0=qy;if(qy>y1)y1=qy;
        if(qx>0&&on[q-1]&&!label[q-1]){label[q-1]=idc;stack[sp++]=q-1;}
        if(qx<N-1&&on[q+1]&&!label[q+1]){label[q+1]=idc;stack[sp++]=q+1;}
        if(qy>0&&on[q-N]&&!label[q-N]){label[q-N]=idc;stack[sp++]=q-N;}
        if(qy<N-1&&on[q+N]&&!label[q+N]){label[q+N]=idc;stack[sp++]=q+N;}
      }
      comps.push({id:idc,area,x0,x1,y0,y1});
    }
    comps.sort((a,b)=>b.area-a.area);
    // What survives has to be a MOTIF, not the garment. Dropping a photo of a
    // dress on a pale background keys out the whole dress as one blob — and a
    // print made of dress silhouettes is the "cheap" look. Three tests:
    // too small to print, too big to be a motif, and spanning the frame.
    const N2=N*N;
    const kept=comps.filter(c=>{
      const w=c.x1-c.x0+1,h=c.y1-c.y0+1;
      if(c.area<N2*0.004)return false;          // a speck; it can only be upscaled into mush
      if(c.area>N2*0.35)return false;           // that is the cloth itself, not a shape on it
      if(Math.max(w,h)<N*0.05)return false;
      // A shape that reaches right across the crop is not a shape ON the cloth —
      // it is the cloth, or the garment. This is the test that stops a photo of a
      // dress on a pale background from becoming a print made of dresses.
      if(w>N*0.85||h>N*0.85)return false;
      const spans=(c.x0<=1)+(c.y0<=1)+(c.x1>=N-2)+(c.y1>=N-2);
      return spans<3;
    }).slice(0,14);
    // cut each component into a sprite with a soft alpha edge
    const sm=t=>t<=0?0:t>=1?1:t*t*(3-2*t);
    motifs=kept.map(c=>{
      const w=c.x1-c.x0+1,h=c.y1-c.y0+1;
      // Holes: a flower with a ground-coloured centre keys out in the middle and
      // the sprite comes back as a ring. Flood the bbox from its border over
      // everything that is NOT this component — whatever the flood never reaches
      // is enclosed, so it belongs to the motif and stays opaque.
      const outside=new Uint8Array(w*h),st=new Int32Array(w*h);
      let sp=0;
      const push=q=>{if(!outside[q]&&label[(c.y0+((q/w)|0))*N+(c.x0+q%w)]!==c.id){outside[q]=1;st[sp++]=q;}};
      for(let x=0;x<w;x++){push(x);push((h-1)*w+x);}
      for(let y=0;y<h;y++){push(y*w);push(y*w+w-1);}
      while(sp){
        const q=st[--sp],qx=q%w,qy=(q/w)|0;
        if(qx>0)push(q-1);if(qx<w-1)push(q+1);
        if(qy>0)push(q-w);if(qy<h-1)push(q+w);
      }
      const cv=document.createElement('canvas');cv.width=w;cv.height=h;
      const out=cv.getContext('2d').createImageData(w,h),o=out.data;
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const q=y*w+x,p=(c.y0+y)*N+(c.x0+x),i=p*4,j=q*4;
        if(label[p]!==c.id&&outside[q]){o[j+3]=0;continue;}
        // A narrower ramp: the old one faded over the full tolerance, which put a
        // wide translucent skirt around every shape. Half a tolerance is still
        // anti-aliased but the shape has an edge again.
        const a=label[p]===c.id?Math.round(255*sm((dist(i)-tol*0.85)/(tol*0.35))):255;
        o[j+3]=a;
        if(a===0)continue;
        // Colour decontamination. An edge pixel is a blend of the motif and the
        // ground it was photographed on; composite it onto a NEW ground and the
        // old one shows as a halo. Solve the blend back out.
        const f=a/255;
        o[j]  =f>0.999?d[i]  :Math.max(0,Math.min(255,(d[i]  -(1-f)*bg[0])/f));
        o[j+1]=f>0.999?d[i+1]:Math.max(0,Math.min(255,(d[i+1]-(1-f)*bg[1])/f));
        o[j+2]=f>0.999?d[i+2]:Math.max(0,Math.min(255,(d[i+2]-(1-f)*bg[2])/f));
      }
      cv.getContext('2d').putImageData(out,0,0);
      return {cv,w,h,ex:N,on:true};
    });
    buildMotifStrip();
  }
  function buildMotifStrip(){
    motifStrip.innerHTML='';
    // the count rides on the block heading — the row above the set chips reads
    // "Set", because that is what those chips are
    const head=$('materialHead');
    if(head)head.textContent=material()==='cutouts'&&motifs.length
      ?`Made from · ${motifs.length} shape${motifs.length===1?'':'s'}`:'Made from';
    if(!motifs.length){motifStrip.innerHTML='<span class="none">No shapes found — crop tighter onto the cloth itself, raise lift, or set ground to your background colour.</span>';return;}
    motifs.forEach(m=>{
      const b=document.createElement('button');b.type='button';b.className='mchip';
      const t=document.createElement('canvas');
      // fill the chip whichever way round the shape is, up or down: a small
      // motif rendered at its own size was a speck in a box, and a row of
      // specks is not a picker
      const s=44/Math.max(m.w,m.h);
      t.width=Math.max(1,Math.round(m.w*s));t.height=Math.max(1,Math.round(m.h*s));
      t.getContext('2d').drawImage(m.cv,0,0,t.width,t.height);
      b.appendChild(t);
      b.addEventListener('click',()=>{m.on=!m.on;b.classList.toggle('off',!m.on);
        computePlacements();render();});
      motifStrip.appendChild(b);
    });
  }
  // The lattice. Every set is a cols×rows grid of cells with a known offset rule,
  // so the count, the spacing and which motif lands where are all decided, not
  // discovered. Offsets are half a pitch, which is why the staggered sets force
  // an even count — half of an odd number of cells does not wrap around the tile.
  function latticeCells(lay,n){
    let cols=n,rows=n;
    if(lay==='drop')cols+=cols&1;          // even columns: the vertical stagger wraps
    if(lay==='brick')rows+=rows&1;         // even rows: the horizontal stagger wraps
    if(lay==='stripe')rows=Math.max(2,Math.round(n*1.6));   // columns read as stripes
    const cw=1/cols,rh=1/rows,cells=[];
    for(let i=0;i<cols;i++)for(let j=0;j<rows;j++){
      const ox=lay==='brick'?(j&1)*0.5:0, oy=lay==='drop'?(i&1)*0.5:0;
      cells.push({i,j,x:(i+0.5+ox)*cw,y:(j+0.5+oy)*rh,k:lay==='stripe'?i:i+j});
      // diamond = the same grid plus its centres, the classic two-motif set
      if(lay==='diamond')cells.push({i,j,x:(i+1)*cw,y:(j+1)*rh,k:i+j+1});
    }
    return {cells,cw,rh};
  }
  // The set chips are drawn FROM latticeCells, so the little diagram can never
  // drift from the placement it stands for. Faded dots are the cells that take
  // the next motif in the strip.
  function drawSetDiagrams(){
    document.querySelectorAll('#slayoutRow input[name=slayout]').forEach(inp=>{
      const cv=inp.parentElement.querySelector('canvas');if(!cv)return;
      const g=cv.getContext('2d'),S=cv.width;
      const {cells,cw,rh}=latticeCells(inp.value,3);
      const rad=Math.min(cw,rh)*S*0.3;
      g.clearRect(0,0,S,cv.height);
      for(const c of cells){
        g.fillStyle=c.k&1?'rgba(51,81,126,.42)':'rgba(51,81,126,.92)';
        g.beginPath();g.arc(c.x*S,c.y*cv.height,rad,0,6.2832);g.fill();
      }
    });
  }
  function computePlacements(){
    placements=[];
    const act=motifs.filter(m=>m.on);
    if(!act.length)return;
    const r=rng32(seed),lay=slayout();
    const {cells,cw,rh}=latticeCells(lay,Math.max(2,+acrossS.value));
    const pitch=Math.min(cw,rh);
    const base=(+sizeS.value/100)*pitch;          // size is relative to the CELL
    const turn=+turnS.value*Math.PI/180,L=+looseS.value/100;
    for(const c of cells){
      // deterministic first: motif in order, turn alternating by cell parity
      const m=act[((c.k%act.length)+act.length)%act.length];
      let x=c.x,y=c.y,s=base,rot=turn*((c.i+c.j)&1?1:-1);
      if(L>0){                                     // then walk it off the lattice
        x+=(r()*2-1)*L*cw*0.45;
        y+=(r()*2-1)*L*rh*0.45;
        s*=1+(r()*2-1)*L*0.3;
        rot+=(r()*2-1)*L*Math.PI*0.35;
      }
      placements.push({m,x:(x%1+1)%1,y:(y%1+1)%1,s,r:rot});
    }
  }
  // Paint the composed cut-out sheet into any context at any size. Placements are
  // in unit coordinates and every instance is drawn in all nine wrapped copies,
  // so the sheet wraps toroidally whatever W and H are — which is what lets the
  // repeat axis then fold it, drop it or leave it plain.
  function drawCutouts(ctx,W,H){
    ctx.fillStyle=groundIn.value;ctx.fillRect(0,0,W,H);
    ctx.imageSmoothingQuality='high';
    const S=Math.min(W,H);
    // ONE scale for every shape, set so the LARGEST fills its cell per the size
    // dial. Each shape used to be scaled to fill its own cell, which normalised
    // them all to the same size — so the smallest was upscaled hardest (a 90px
    // shape blown to 500px is the "cheap, low-res" look) and the print lost the
    // size relationships the cloth actually has. A shared factor keeps a small
    // leaf small and never upscales anything more than the biggest motif.
    let maxDim=1;
    for(const p of placements)maxDim=Math.max(maxDim,Math.max(p.m.w,p.m.h));
    for(const p of placements){
      const sc=p.s*S/maxDim,w=p.m.w*sc,h=p.m.h*sc,rr=Math.hypot(w,h)/2;
      for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++){
        const cx=(p.x+dx)*W,cy=(p.y+dy)*H;
        if(cx+rr<0||cx-rr>W||cy+rr<0||cy-rr>H)continue;
        ctx.save();ctx.translate(cx,cy);ctx.rotate(p.r);
        ctx.drawImage(p.m.cv,-w/2,-h/2,w,h);ctx.restore();
      }
    }
  }
  // ---------- cut-outs INSIDE the core ----------
  // Folding the composed sheet slices whatever straddled the core's boundary, so
  // a fold of cut-outs came back as halved flowers meeting their own mirror
  // image. The fix is to place the sprites strictly INSIDE the core and let the
  // signature replicate them: every shape survives whole, and — because the core
  // then meets its edges in nothing but ground — the tile is exactly seamless
  // with no edge conditioning left to do.
  //
  // The sprite lattice still lives in the CELL, so "across" means the same thing
  // here as it does for a lattice repeat; the core just selects which of its
  // points have room. Cell coordinates throughout (x ∈ [0,1], y ∈ [0,aspect]);
  // one cell-x unit is W pixels, so a clearance in cell units is one in pixels
  // once multiplied by W.
  function corePlacements(sig){
    const act=motifs.filter(m=>m.on);
    if(!act.length)return {list:[],sc:0};
    const A=sig.aspect,poly=sig.domain;
    const r=rng32(seed),lay=slayout();
    const {cells,cw,rh}=latticeCells(lay,Math.max(2,+acrossS.value));
    const pitch=Math.min(cw,rh*A);
    const turn=+turnS.value*Math.PI/180,L=+looseS.value/100;
    let maxDim=1;for(const m of act)maxDim=Math.max(maxDim,Math.max(m.w,m.h));
    // one shared scale for every shape, exactly as the toroidal sheet does — a
    // per-shape scale normalises them all to one size and loses the size
    // relationships the cloth has
    const want=(+sizeS.value/100)*pitch/maxDim;
    const cand=[];
    for(const c of cells){
      const m=act[((c.k%act.length)+act.length)%act.length];
      let x=c.x,y=c.y*A,rot=turn*((c.i+c.j)&1?1:-1);
      if(L>0){
        x+=(r()*2-1)*L*cw*0.45;
        y+=(r()*2-1)*L*rh*A*0.45;
        rot+=(r()*2-1)*L*Math.PI*0.35;
      }
      const clear=domainClearance(poly,x,y);
      if(clear<=0)continue;
      // a rotated sprite is bounded by its own circumcircle, so the half-diagonal
      // is what has to clear the boundary whatever the turn
      cand.push({m,x,y,r:rot,fit:clear*0.94*2/Math.hypot(m.w,m.h)});
    }
    let sc=want,list=cand.filter(p=>p.fit>=want);
    if(!list.length&&cand.length){
      // nothing fits at the asked-for size: shrink to the roomiest candidate
      // rather than showing a bare ground
      sc=Math.max(...cand.map(p=>p.fit));
      list=cand.filter(p=>p.fit>=sc-1e-9);
    }
    if(!list.length){
      // a thin core (a p4m triangle at a coarse "across") can miss the lattice
      // entirely — fall back to the one point furthest from every edge, which is
      // the classic single-motif rosette anyway
      const [bx0,by0,bx1,by1]=sig.box;
      let best=null;
      for(let i=1;i<24;i++)for(let j=1;j<24;j++){
        const x=bx0+(bx1-bx0)*i/24,y=by0+(by1-by0)*j/24;
        const cl=domainClearance(poly,x,y);
        if(cl>0&&(!best||cl>best.cl))best={x,y,cl};
      }
      if(!best)return {list:[],sc:0};
      const m=act[0];
      sc=Math.min(want,best.cl*0.94*2/Math.hypot(m.w,m.h));
      list=[{m,x:best.x,y:best.y,r:0}];
    }
    return {list,sc};
  }
  function drawCutoutsInCore(ctx,W,H,sig){
    ctx.fillStyle=groundIn.value;ctx.fillRect(0,0,W,H);
    ctx.imageSmoothingQuality='high';
    const {list,sc}=corePlacements(sig);
    if(!list.length)return;
    // Where prepDomain will cut its window out of this sheet. A core point
    // (cx,cy) has to land at the same place the fold will look for it, so this
    // mirrors coreOrigin exactly — get it wrong and the shapes drift out of the
    // core the moment the core is dragged.
    const A=sig.aspect,[bx0,by0,bx1,by1]=sig.box;
    const dw=Math.max(2,Math.round((bx1-bx0)*W)),dh=Math.max(2,Math.round((by1-by0)/A*H));
    const [ox,oy]=coreOrigin(W,H,dw,dh,core);
    const kx=W,ky=H/A;
    for(const p of list){
      const w=p.m.w*sc*W,h=p.m.h*sc*W;
      ctx.save();
      ctx.translate(ox+(p.x-bx0)*kx,oy+(p.y-by0)*ky);
      ctx.rotate(p.r);
      ctx.drawImage(p.m.cv,-w/2,-h/2,w,h);
      ctx.restore();
    }
  }

  // re-extract only when the crop/lift actually changed; debounced so crop drags stay smooth
  function ensureMotifs(){
    const key=[crop.cx,crop.cy,crop.side,keyTol.value,material()==='cutouts'].join('|');
    if(key!==motifKey){
      motifKey=key;
      clearTimeout(extractTimer);
      extractTimer=setTimeout(()=>{extractMotifs();computePlacements();thumbKey='';render();},180);
    }
    if(!placements.length&&motifs.length)computePlacements();
  }
  keyTol.addEventListener('input',()=>{keyTolVal.textContent=keyTol.value;render();});
  const restage=()=>{computePlacements();render();};
  sizeS.addEventListener('input',()=>{sizeSVal.textContent=sizeS.value+'%';restage();});
  acrossS.addEventListener('input',()=>{acrossSVal.textContent=acrossS.value;restage();});
  turnS.addEventListener('input',()=>{
    turnSVal.textContent=+turnS.value?'±'+turnS.value+'°':'upright';restage();});
  looseS.addEventListener('input',()=>{
    const v=+looseS.value;
    looseSVal.textContent=v?(v<=33?'eased':v>=67?'tossed':'relaxed'):'exact';
    reroll.disabled=!v;                 // with nothing loose there is nothing to re-roll
    restage();});
  document.querySelectorAll('input[name=slayout]').forEach(el=>el.addEventListener('change',restage));
  reroll.addEventListener('click',()=>{seed=(Math.random()*1e9)|0;restage();});
  groundIn.addEventListener('input',()=>{groundTouched=true;render();});
  $('groundReset').addEventListener('click',()=>{groundTouched=false;motifKey='';render();});

  // ---------- render pipeline ----------
  function render(){
    if(!img){                          // welcome / empty state
      welcome.hidden=false;
      frame.hidden=boltbar.hidden=stages.hidden=true;
      controlPane.hidden=true;
      resultName.textContent='Waiting for an image';
      resultNote.textContent='';
      return;
    }
    controlPane.hidden=false;
    welcome.hidden=true;
    frame.hidden=boltbar.hidden=stages.hidden=false;
    drawCrop();
    ensureMotifs();          // also keeps the cut-outs chip honest before it is picked
    const tile=arrangeTile(repeatOf(),TILE);
    master.width=tile.width;master.height=tile.height;
    master.getContext('2d').drawImage(tile,0,0);
    resultName.textContent=repeatLabel();
    resultNote.textContent=noteFor();
    ensureThumbs();
    drawHero();drawStages();buildRulers();updateExport();
    ['dlTilePng','dlTileJpg','dlRepPng','dlRepJpg'].forEach(id=>$(id).disabled=false);
  }
  // One sentence naming both axes, because that is now what the result IS.
  function noteFor(){
    const m=material();
    if(m==='redraw'&&!genTile)
      return 'Press “Redraw this fabric” on the left. Until then this is your photograph.';
    // a bare ground is alarming without a reason for it
    if(m==='cutouts'&&!motifs.length)
      return 'No shapes lifted at this crop — drag the crop onto the cloth itself rather than the whole garment, or raise lift.';
    return MAT_NOTE[m]+' '+(ARR_NOTE[repeatOf()]||ARR_NOTE.fold);
  }
  function drawHero(){
    const R=+repsIn.value,a=master.height/master.width||1;
    const cw=Math.floor(900/R),ch=Math.round(cw*a),MW=cw*R,MH=ch*R;
    hero.width=MW;hero.height=MH;
    const ctx=hero.getContext('2d');ctx.imageSmoothingQuality='high';
    for(let j=0;j<R;j++)for(let i=0;i<R;i++)ctx.drawImage(master,i*cw,j*ch,cw,ch);
    if(seamsIn.checked){
      ctx.strokeStyle='rgba(51,81,126,.85)';ctx.lineWidth=Math.max(1,MW/900*1.4);
      ctx.setLineDash([6,5]);
      for(let k=1;k<R;k++){
        ctx.beginPath();ctx.moveTo(k*cw,0);ctx.lineTo(k*cw,MH);ctx.stroke();
        ctx.beginPath();ctx.moveTo(0,k*ch);ctx.lineTo(MW,k*ch);ctx.stroke();
      }
      ctx.setLineDash([]);
    }
  }
  // ---------- stage strip: the core → the tile you save ----------
  // The two things the centre does NOT already show: the core the repeat is
  // built from, and the single tile that is the export. (A lattice repeat has no
  // core, so that stage is hidden.)
  const coreTmp=document.createElement('canvas');
  const fitBox=(cw,ch,w,h)=>{const s=Math.min(cw/w,ch/h);const dw=w*s,dh=h*s;return{dw,dh,ox:(cw-dw)/2,oy:(ch-dh)/2};};
  function drawStages(){
    const showCore=!!img&&!isLattice(repeatOf());
    stageCoreFig.classList.toggle('hidden',!showCore);
    stageArrow1.classList.toggle('hidden',!showCore);
    if(showCore)drawCore(stageCore);
    drawTileStage(stageTile);
  }
  function drawTileStage(cv){
    const ctx=cv.getContext('2d');ctx.clearRect(0,0,cv.width,cv.height);
    ctx.imageSmoothingQuality='high';
    const f=fitBox(cv.width,cv.height,master.width,master.height);
    ctx.drawImage(master,f.ox,f.oy,f.dw,f.dh);
  }
  // Render just the core, clipped to its true polygon shape, so she sees the
  // exact bit of her photo the pattern is built from.
  function drawCore(cv){
    const ctx=cv.getContext('2d');ctx.clearRect(0,0,cv.width,cv.height);
    const sig=curSig();if(!sig)return;
    const W=180,H=Math.round(W*sig.aspect);
    // from the MATERIAL, not the photo — the core must be the core of whatever
    // is actually being folded
    const src=materialCanvas(W,H).getContext('2d').getImageData(0,0,W,H);
    const {D,dw,dh}=prepDomain(src.data,W,H,sig,core);
    const u=new Uint8ClampedArray(D.length);for(let i=0;i<D.length;i++)u[i]=D[i];
    coreTmp.width=dw;coreTmp.height=dh;
    coreTmp.getContext('2d').putImageData(new ImageData(u,dw,dh),0,0);
    const [bx0,by0,bx1,by1]=sig.box,bw=bx1-bx0,bh=by1-by0;
    const f=fitBox(cv.width,cv.height,dw,dh);
    const path=()=>{ctx.beginPath();sig.domain.forEach(([px,py],k)=>{
      const x=f.ox+(px-bx0)/bw*f.dw,y=f.oy+(py-by0)/bh*f.dh;
      k?ctx.lineTo(x,y):ctx.moveTo(x,y);});ctx.closePath();};
    ctx.save();path();ctx.clip();
    ctx.imageSmoothingQuality='high';ctx.drawImage(coreTmp,f.ox,f.oy,f.dw,f.dh);
    ctx.restore();
    path();ctx.strokeStyle='rgba(51,81,126,.45)';ctx.lineWidth=1;ctx.stroke();
  }
  function buildRulers(){
    const R=+repsIn.value,cm=parseFloat(cmIn.value)||0,a=master.height/master.width||1;
    const labels=per=>{let s='';for(let i=0;i<=R;i++)s+=`<span>${Math.round(i*per)}</span>`;return s;};
    rulerTop.innerHTML=labels(cm);rulerLeft.innerHTML=labels(cm*a);
  }
  function targetPx(){const cm=parseFloat(cmIn.value)||1,dpi=parseFloat(dpiIn.value)||300;return Math.round(cm/2.54*dpi);}
  function updateExport(){
    // the exported tile's own shape — a half-drop tile is two cells wide, so this
    // is not the crop's aspect
    const px=targetPx(),a=master.height/master.width||1,py=Math.round(px*a);
    const sp=material()==='redraw'&&genTile?genTile.width
            :(img?Math.round(crop.side/disp.scale):0);   // pixels available for this tile
    const size=a===1?`${cmIn.value}cm`:`${cmIn.value} × ${(cmIn.value*a).toFixed(1)}cm`;
    exportLine.textContent=`${px} × ${py} px  ·  ${size} @ ${dpiIn.value}dpi`;
    // the warning is its own line: glued to the spec it read as more numbers,
    // and it was the first thing to be truncated when space got tight
    const under=img&&px>sp*1.25;
    exportWarn.hidden=!under;
    if(under)exportWarn.textContent=`Photo has ${sp}px — lower the tile size or DPI for a crisp print.`;
  }
  // Build the export off-screen: one seamless tile at print resolution, or the
  // repeated preview (reps × reps of that tile — still seamless, just a bigger
  // unit). Restores the live view afterward.
  function buildExport(scope){
    const px=targetPx();
    // px is the width of the whole exported tile; a half-drop tile is two cells
    // across, so its cell is half that
    const cellW=repeatOf()==='drop'?Math.round(px/2):px;
    const tile=arrangeTile(repeatOf(),cellW);
    master.width=tile.width;master.height=tile.height;
    master.getContext('2d').drawImage(tile,0,0);
    const R=scope==='repeat'?+repsIn.value:1;
    const c=document.createElement('canvas');
    c.width=master.width*R;c.height=master.height*R;
    const ctx=c.getContext('2d');ctx.imageSmoothingEnabled=false;
    for(let j=0;j<R;j++)for(let i=0;i<R;i++)ctx.drawImage(master,i*master.width,j*master.height);
    render();
    return c;
  }
  // Save via a Blob (toDataURL silently fails on large images / iOS). On phones
  // that support it, hand the file to the share sheet so it can go to Photos or
  // Files; otherwise fall back to a download link.
  async function saveCanvas(c,scope,mime,ext){
    const name=`cuttingtable-${cmIn.value}cm-${scope}-${c.width}x${c.height}px.${ext}`;
    const blob=await new Promise(res=>c.toBlob(res,mime,mime==='image/jpeg'?0.95:undefined));
    if(!blob){alert('Could not build the image — try a smaller tile or DPI.');return;}
    const file=new File([blob],name,{type:mime});
    if(navigator.canShare&&navigator.canShare({files:[file]})){
      try{await navigator.share({files:[file]});return;}
      catch(e){if(e&&e.name==='AbortError')return;}   // user dismissed the sheet
    }
    const url=URL.createObjectURL(blob);
    const a=document.createElement('a');a.href=url;a.download=name;
    document.body.appendChild(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),4000);
  }
  function save(scope,mime,ext){if(!img)return;saveCanvas(buildExport(scope),scope,mime,ext);}

  // first paint: living demo cloth
  drawSetDiagrams();
  render();
})();
