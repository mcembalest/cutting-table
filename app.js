// Cutting Table UI. Classic script; index.html loads orbifold.js first,
// so the engine globals (SIGNATURES, unfold, …) are in scope.
//
// ONE PATH: photo → crop → redraw → core → repeat → file.
//
// It used to be two axes, MATERIAL × REPEAT, where material was one of the
// photograph / cut-outs / a model redraw. That made the app about choosing
// between three kinds of ink before you could choose anything else, and it made
// the redraw actively confusing: the left rail went on showing the crop box over
// the ORIGINAL photo while the result and all nineteen thumbnails came from the
// redrawn cloth. Two pictures on screen, one of them no longer in use, and
// nothing saying which was which.
//
// Now there is one material — the redraw — and the left rail is a single canvas
// doing one job at a time. Step 1 is a crop over the photograph, and it decides
// exactly one thing: what gets sent to the model. Step 2 is the core over the
// REDRAWN cloth, and it decides which part of that the repeat is built from. The
// outline is always on the image it belongs to.
//
// Cut-outs are gone from the UI on purpose; see TODO.md for where the code
// lives and what the better version has to do to earn its way back.
(function(){
  const $=id=>document.getElementById(id);
  const fileInput=$('file'),drop=$('drop'),dropLabel=$('dropLabel');
  const master=$('master'),srcDisp=$('srcDisp'),cropCanvas=$('crop'),coreCanvas=$('coreCanvas');
  const hero=$('hero'),awaitShot=$('awaitShot');
  const stageCore=$('stageCore'),stageTile=$('stageTile'),
        stageCoreFig=$('stageCoreFig'),stageArrow1=$('stageArrow1');
  const cmIn=$('cm'),dpiIn=$('dpi'),exportLine=$('exportLine'),exportWarn=$('exportWarn');
  const cropSizeIn=$('cropSize'),cropSizeVal=$('cropSizeVal');
  const repsIn=$('reps'),repsVal=$('repsVal'),seamsIn=$('seams');
  const rulerTop=$('rulerTop'),rulerLeft=$('rulerLeft');
  const welcome=$('welcome'),awaiting=$('awaiting'),welcomeBtn=$('welcomeBtn'),
        frame=$('frame'),boltbar=$('boltbar'),stages=$('stages');
  const clothBlock=$('clothBlock'),coreBlock=$('coreBlock');
  const resultName=$('resultName'),resultNote=$('resultNote'),controlPane=$('controlPane');
  const genBtn=$('genBtn'),genStatus=$('genStatus'),genResults=$('genResults');
  const photoThumb=$('photoThumb');
  const strengthIn=$('strength'),strengthVal=$('strengthVal');
  const TILE=512;                      // master working resolution
  const RAIL=298;                      // display width of both rail canvases
  const GEN_HINT='The model draws your fabric flat and clean. About 20 seconds.';
  let img=null,imgName='';
  let disp={w:0,h:0,scale:1};
  let crop={cx:0,cy:0,side:0};
  // Two versions of every redraw, because the two families of repeat need
  // different things (see `clothFor`): `raw` is exactly what the model drew,
  // `cut` is that art min-cut so it wraps under plain translation.
  let genTile=null,genRaw=null,generating=false;
  let genList=[],genSel=-1;            // recent redraws, for pick-from-a-few

  // THE CORE — the irreducible piece the repeat is built from. The redrawn cloth
  // is one translational cell; the core is the sub-region of it that the fold
  // actually draws, everything else being generated from it by mirrors and
  // turns. {u,v} is its position as a fraction of the slack, so 0.5,0.5 is
  // centred whatever the signature and the value survives switching between
  // them.
  let core={u:0.5,v:0.5};
  const clamp01=t=>t<0?0:t>1?1:t;
  // Which step the rail is showing. 'cloth' until a redraw exists, then 'core';
  // "Redraw again" goes back.
  let step='cloth';

  const repeatOf=()=>document.querySelector('input[name=method]:checked').value;
  // Three lattice repeats that impose no mirror and no turn — plus the 17
  // signatures. A lattice repeat has no core: it lays the whole cell down as it
  // is, so there is nothing to fold and nothing to place.
  const LATTICE=[
    {key:'plain',label:'Plain',     hint:'Straight repeat — the cloth laid down as it is'},
    {key:'drop', label:'Half-drop', hint:'Every other column drops half a step — the commonest repeat in textiles'},
    {key:'brick',label:'Brick',     hint:'Every other row shifts half a step'},
  ];
  const isLattice=k=>LATTICE.some(l=>l.key===k);
  const ARR_NOTE={
    plain:'Your redrawn cloth, repeated straight.',
    drop:'Your redrawn cloth, every other column dropped half a step.',
    brick:'Your redrawn cloth, every other row shifted half a step.',
    fold:'Folded from the core into one tile that repeats seamlessly.',
  };

  // ---------- file ----------
  // note: `drop` is a <label> wrapping the input, so a plain click already opens the picker
  ['dragover','dragenter'].forEach(e=>drop.addEventListener(e,ev=>{ev.preventDefault();drop.classList.add('over');}));
  ['dragleave','drop'].forEach(e=>drop.addEventListener(e,ev=>{ev.preventDefault();drop.classList.remove('over');}));
  drop.addEventListener('drop',ev=>{if(ev.dataTransfer.files[0])loadFile(ev.dataTransfer.files[0]);});
  fileInput.addEventListener('change',()=>{if(fileInput.files[0])loadFile(fileInput.files[0]);});
  welcomeBtn.addEventListener('click',()=>fileInput.click());
  ['dragover','dragenter'].forEach(e=>welcome.addEventListener(e,ev=>{ev.preventDefault();welcome.classList.add('dropping');}));
  ['dragleave','drop'].forEach(e=>welcome.addEventListener(e,ev=>{ev.preventDefault();welcome.classList.remove('dropping');}));
  welcome.addEventListener('drop',ev=>{if(ev.dataTransfer.files[0])loadFile(ev.dataTransfer.files[0]);});
  $('changePhoto').addEventListener('click',()=>fileInput.click());
  window.addEventListener('dragover',ev=>ev.preventDefault());
  window.addEventListener('drop',ev=>{
    if(ev.defaultPrevented)return;      // the drop box or the welcome panel took it
    ev.preventDefault();
    if(ev.dataTransfer&&ev.dataTransfer.files[0])loadFile(ev.dataTransfer.files[0]);
  });
  function loadFile(f){
    if(!/image\/(png|jpeg)/.test(f.type)){alert('Please choose a PNG or JPEG.');return;}
    dropLabel.textContent=f.name;imgName=f.name;
    const r=new FileReader();
    r.onload=()=>{const i=new Image();i.onload=()=>{img=i;setupCrop();};i.src=r.result;};
    r.readAsDataURL(f);
  }

  // ---------- step 1: the crop over the photograph ----------
  function setupCrop(){
    // fresh image → drop every previous redraw and go back to step 1
    genTile=null;genList=[];genSel=-1;
    genResults.innerHTML='';
    genBtn.textContent='Redraw this cloth';genStatus.className='genstatus';
    genStatus.textContent=GEN_HINT;
    disp.scale=Math.min(1,RAIL/img.width);
    disp.w=Math.round(img.width*disp.scale);
    disp.h=Math.round(img.height*disp.scale);
    srcDisp.width=disp.w;srcDisp.height=disp.h;
    srcDisp.getContext('2d').drawImage(img,0,0,disp.w,disp.h);
    cropCanvas.width=disp.w;cropCanvas.height=disp.h;
    resetCropBox();
    $('imgBlock').hidden=true;      // its job is done; step 1 takes the room
    setStep('cloth');
    render();
  }
  function resetCropBox(){
    const m=Math.min(disp.w,disp.h);
    cropSizeIn.value=82;cropSizeVal.textContent='82%';
    crop.side=m*0.82;crop.cx=disp.w/2;crop.cy=disp.h/2;clampCrop();
  }
  // The crop is SQUARE, always. It has exactly one job now — decide what square
  // goes to the model — so it no longer has to change shape with the signature
  // the way it did when the photograph itself was the material.
  function clampCrop(){
    crop.side=Math.max(24,Math.min(crop.side,disp.w,disp.h));
    const h=crop.side/2;
    crop.cx=Math.max(h,Math.min(crop.cx,disp.w-h));
    crop.cy=Math.max(h,Math.min(crop.cy,disp.h-h));
  }
  function drawCrop(){
    if(!img)return;
    const ctx=cropCanvas.getContext('2d');
    ctx.clearRect(0,0,disp.w,disp.h);ctx.drawImage(srcDisp,0,0);
    const s=crop.side,x=crop.cx-s/2,y=crop.cy-s/2;
    ctx.fillStyle='rgba(28,24,20,.52)';
    ctx.fillRect(0,0,disp.w,y);ctx.fillRect(0,y+s,disp.w,disp.h-(y+s));
    ctx.fillRect(0,y,x,s);ctx.fillRect(x+s,y,disp.w-(x+s),s);
    ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.strokeRect(x+1,y+1,s-2,s-2);
    ctx.strokeStyle='rgba(0,0,0,.35)';ctx.lineWidth=1;ctx.strokeRect(x+.5,y+.5,s-1,s-1);
  }
  const evPos=(cv,ev)=>{const r=cv.getBoundingClientRect();
    const px=(ev.touches?ev.touches[0].clientX:ev.clientX)-r.left;
    const py=(ev.touches?ev.touches[0].clientY:ev.clientY)-r.top;
    return {x:px*(cv.width/r.width),y:py*(cv.height/r.height)};};
  // Both rail canvases drag the same way, so they share one implementation:
  // mouse and touch, with move/up on the WINDOW so a fast drag that leaves the
  // canvas keeps tracking. `grab` decides whether a press starts a drag at all —
  // the core only moves when the press lands inside its outline.
  function draggable(cv,grab,move){
    let on=false,last={x:0,y:0};
    const start=ev=>{const p=evPos(cv,ev);if(!grab(p))return;
      ev.preventDefault();on=true;last=p;};
    const drag=ev=>{if(!on)return;ev.preventDefault();
      const p=evPos(cv,ev);move(p.x-last.x,p.y-last.y);last=p;render();};
    const end=()=>{on=false;};
    cv.addEventListener('mousedown',start);
    cv.addEventListener('touchstart',start,{passive:false});
    cv.addEventListener('touchmove',drag,{passive:false});
    cv.addEventListener('touchend',end);
    window.addEventListener('mousemove',drag);
    window.addEventListener('mouseup',end);
  }
  draggable(cropCanvas,()=>true,(dx,dy)=>{crop.cx+=dx;crop.cy+=dy;clampCrop();});
  // Dragging is coarse — a mouse move is at best a display pixel, which is three
  // or four source pixels. Arrows nudge one display pixel, Shift ten.
  cropCanvas.addEventListener('keydown',ev=>{
    const n=ev.shiftKey?10:1;      // NB: `step` is the rail's current step
    const d={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[ev.key];
    if(!d)return;
    ev.preventDefault();
    crop.cx+=d[0]*n;crop.cy+=d[1]*n;clampCrop();render();
  });
  cropSizeIn.addEventListener('input',()=>{cropSizeVal.textContent=cropSizeIn.value+'%';
    crop.side=Math.min(disp.w,disp.h)*(+cropSizeIn.value/100);clampCrop();render();});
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

  // ---------- step 2: the core over the REDRAWN cloth ----------
  // Slack available to the core, in cell-x units: how far its bounding box can
  // travel inside the cell before it runs off an edge. Zero on the axes where
  // the domain is already the full width or height (p2, p3, …), and then the
  // core simply does not move that way.
  function coreSlack(sig){
    const [bx0,by0,bx1,by1]=sig.box;
    return [Math.max(0,1-(bx1-bx0)),Math.max(0,sig.aspect-(by1-by0))];
  }
  let corePts=null;                    // last drawn outline, in core-canvas px
  // Draw the redrawn cloth with the core outlined on it. MUST agree with
  // prepDomain's extraction window, which is what `coreSlack` × core.{u,v}
  // reproduces.
  function drawCoreView(){
    if(!genTile)return;
    drawPhotoThumb();
    const A=curSig()?curSig().aspect:1;
    const W=RAIL,H=Math.round(RAIL*A);
    if(coreCanvas.width!==W||coreCanvas.height!==H){coreCanvas.width=W;coreCanvas.height=H;}
    const ctx=coreCanvas.getContext('2d');
    ctx.clearRect(0,0,W,H);ctx.imageSmoothingQuality='high';
    ctx.drawImage(genTile,0,0,W,H);
    corePts=null;
    const sig=curSig();
    if(isLattice(repeatOf())||!sig||sig.sig==='o')return;   // no core to place
    const [bx0,by0]=sig.box,[su,sv]=coreSlack(sig);
    const ou=su*core.u-bx0, ov=sv*core.v-by0;
    const pts=sig.domain.map(([u,v])=>[(u+ou)*W,((v+ov)/A)*H]);
    corePts=pts;
    const path=()=>{ctx.beginPath();pts.forEach(([x,y],k)=>k?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();};
    // dim everything the fold will never look at, so the core reads as the
    // subject of this canvas rather than as a box drawn over it
    ctx.save();
    ctx.beginPath();ctx.rect(0,0,W,H);
    pts.forEach(([x,y],k)=>k?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();
    ctx.fillStyle='rgba(28,24,20,.5)';ctx.fill('evenodd');
    ctx.restore();
    path();ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.stroke();
    path();ctx.strokeStyle='rgba(51,81,126,.85)';ctx.lineWidth=1;ctx.stroke();
  }
  // the crop that was actually sent, on the photograph it came from
  function drawPhotoThumb(){
    const cv=photoThumb.firstElementChild;if(!cv||!img)return;
    const S=52;cv.width=S;cv.height=S;
    const x=cv.getContext('2d');x.imageSmoothingQuality='high';
    x.clearRect(0,0,S,S);
    const sc=Math.min(S/disp.w,S/disp.h),dw=disp.w*sc,dh=disp.h*sc;
    const ox=(S-dw)/2,oy=(S-dh)/2;
    x.drawImage(srcDisp,ox,oy,dw,dh);
    const s=crop.side*sc;
    x.strokeStyle='rgba(255,255,255,.9)';x.lineWidth=1;
    x.strokeRect(ox+(crop.cx-crop.side/2)*sc,oy+(crop.cy-crop.side/2)*sc,s,s);
  }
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
  // RAIL px wide, so one px is 1/(RAIL·slack) of the trip.
  function nudgeCore(dx,dy){
    const sig=curSig();if(!sig)return;
    const [su,sv]=coreSlack(sig);
    if(su>1e-6)core.u=clamp01(core.u+dx/(RAIL*su));
    if(sv>1e-6)core.v=clamp01(core.v+dy/(RAIL*sv));
  }
  draggable(coreCanvas,inCore,nudgeCore);
  coreCanvas.addEventListener('mousemove',ev=>{
    coreCanvas.style.cursor=inCore(evPos(coreCanvas,ev))?'grab':'default';
  });
  coreCanvas.addEventListener('keydown',ev=>{
    const s=ev.shiftKey?10:1;
    const d={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[ev.key];
    if(!d||!corePts)return;
    ev.preventDefault();
    nudgeCore(d[0]*s,d[1]*s);render();
  });
  $('centreCore').addEventListener('click',()=>{core={u:0.5,v:0.5};render();});
  $('redrawAgain').addEventListener('click',()=>{setStep('cloth');render();});
  $('backToCore').addEventListener('click',()=>{setStep('core');render();});
  photoThumb.addEventListener('click',()=>{setStep('cloth');render();});

  // Which step the rail shows. Thumbnails are drawn at their box size, so a rail
  // that changes width would leave them stale — hence the forced redraw.
  function setStep(s){
    step=s;
    clothBlock.hidden=s!=='cloth';
    coreBlock.hidden=s!=='core';
    // going back to step 1 must not cost a redraw to undo
    $('backToCore').hidden=!(s==='cloth'&&genTile);
    ensureThumbs(true);
  }

  // ---------- controls ----------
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
    // `o` (p1) is left out on purpose: it is the identity fold, so it only
    // softens what the redraw already made wrap exactly. "Plain" above it is
    // strictly better.
    for(const s of SIGNATURES){if(s.sig==='o')continue;chip(s.sig,s.label,`${s.sig} · ${s.iuc}`,false);}
  }
  const sigThumbs={};
  buildSigGrid();
  // Once she has set a size herself, stop moving it under her.
  let sizeTouched=false;
  [cmIn,dpiIn].forEach(el=>el.addEventListener('input',()=>{sizeTouched=true;render();}));
  $('fitSize').addEventListener('click',()=>{fitPrintSize();render();});
  document.querySelectorAll('input[name=method]').forEach(el=>el.addEventListener('change',render));
  genBtn.addEventListener('click',generate);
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
  const aspect=()=>{const s=curSig();return s?s.aspect:1;};
  const repeatLabel=()=>{
    const l=LATTICE.find(x=>x.key===repeatOf());
    return l?l.label:((curSig()&&curSig().label)||'Repeat');
  };

  // ---------- the cloth, as a W×H sheet ----------
  // WHICH version of the redraw a repeat gets, and why it matters.
  //
  // The model knows nothing about tiling — it draws a flat square of cloth and
  // stops. Seamlessness is imposed here, and the two families of repeat need
  // opposite things:
  //
  //  - A LATTICE repeat (plain / half-drop / brick) lays the square down as it
  //    is, so the square itself has to wrap. That is what the min-cut buys, and
  //    it is the only thing that needs it.
  //  - A MIRROR-tier fold (*2222, *442, *333, *632) is bounded by mirror lines,
  //    so the fold map is continuous BY CONSTRUCTION and `prepDomain` conditions
  //    nothing at all. A wrapping source buys it exactly nothing, so the min-cut
  //    was pure cost there — its stitch, folded and repeated across the print.
  //  - A RAMP-tier fold identifies edges by translation, glide or rotation, and
  //    conditioning ramps them into agreement. The size of that correction is
  //    how far apart the identified edges START, and a cell that already wraps
  //    starts much closer — so here the min-cut genuinely earns its keep. Feed it
  //    raw art and the ramp has to spread a large correction over the whole
  //    domain, which is its own smear.
  //
  // Hence the split is by TIER, not by fold-vs-lattice.
  const clothFor=key=>{
    const s=sigOf(key);
    return ((s&&s.tier==='mirror')?genRaw:genTile)||genTile;
  };
  function clothCanvas(W,H,forKey){
    const key=forKey||repeatOf();
    const c=document.createElement('canvas');c.width=W;c.height=H;
    const x=c.getContext('2d');x.imageSmoothingQuality='high';
    const src=clothFor(key);
    if(!src)return c;
    if(H<=W){x.drawImage(src,0,0,W,H);return c;}
    // A NON-SQUARE cell — the six hexagonal signatures want one √3 times taller
    // than it is wide. Stretching the square redraw to fill it made every motif
    // 1.73× taller: a distortion of the artwork itself, not merely a resampling,
    // and a matching loss of vertical detail. Tile the square at its natural
    // scale instead. This has to use the min-cut version even where the tier
    // rule would prefer raw art, because only that one wraps — and a visible
    // join inside the cell would be far worse than the cut it avoids.
    const sq=genTile||src;
    for(let y=0;y<H;y+=W)x.drawImage(sq,0,y,W,W);
    return c;
  }
  // Pixels of real information behind one cell — which version of the redraw a
  // repeat actually ends up drawing from. Mirrors the two branches above.
  function srcPxFor(key){
    const s=sigOf(key);
    const src=(s&&s.aspect>1)?genTile:clothFor(key);
    return src?src.width:0;
  }
  // One seamless tile. `cellW` is the width of ONE cell; the lattice repeats
  // return a tile of two cells, which is exactly what makes them periodic — and
  // it still bakes down to ONE file for the printer.
  function arrangeTile(key,cellW){
    if(isLattice(key)){
      const cell=clothCanvas(cellW,cellW,key);   // the min-cut version: it wraps
      return key==='plain'?cell:twoUp(cell,key==='drop'?'x':'y');
    }
    const s=sigOf(key)||sigOf('o');
    const H=Math.round(cellW*s.aspect);
    const src=clothCanvas(cellW,H,key).getContext('2d').getImageData(0,0,cellW,H);
    const t=unfold(src.data,cellW,H,s.sig,cellW,core);
    const c=document.createElement('canvas');c.width=t.width;c.height=t.height;
    c.getContext('2d').putImageData(new ImageData(t.data,t.width,t.height),0,0);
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

  // ---------- the redraw: clean faithful art, then min-cut seamless ----------
  // The server redraws the fabric flat/clean/faithful (no drape, no blur); here
  // we make it exactly tileable with a min-cut. The min-cut that corrupts a
  // photograph — it cuts through drape and shadow and leaves vertical smears —
  // is invisible on this already-flat art, which is the whole reason the redraw
  // is the one path.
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
  // Quilt the overlap along the min-cost seam — but BLEND across a narrow band
  // instead of switching sources at one pixel. A hard switch is fine on the
  // synthetic textures quilting was invented for; on the model's art it is a
  // visible stitch, and folding then repeats that stitch across the whole print.
  //
  // The band must stay strictly inside the overlap: column 0 has to stay purely
  // the wrapped copy and column w−1 purely the original, because their adjacency
  // in the source is exactly what makes the tile wrap. Hence `clampSeam`.
  const smoothT=t=>t<=0?0:t>=1?1:t*t*(3-2*t);
  function organic(G,w,h,o){
    const GW=w+o,GH=h+o;
    const F=Math.max(1,Math.min((o>>1)-2,Math.round(o*0.18)));
    const clampSeam=s=>s<F+1?F+1:s>o-F-2?o-F-2:s;
    const eH=new Float32Array(GH*o);for(let y=0;y<GH;y++)for(let x=0;x<o;x++)eH[y*o+x]=sqd(G,(y*GW+x)*4,(y*GW+x+w)*4);
    const sH=seamV(eH,GH,o);const mid=new Uint8ClampedArray(w*GH*4);
    for(let y=0;y<GH;y++){
      const c=clampSeam(sH[y]);
      for(let x=0;x<w;x++){
        const di=(y*w+x)*4;mid[di+3]=255;
        if(x>=o){const s=(y*GW+x)*4;mid[di]=G[s];mid[di+1]=G[s+1];mid[di+2]=G[s+2];continue;}
        const t=smoothT((x-(c-F))/(2*F));
        const a=(y*GW+x+w)*4,b=(y*GW+x)*4;
        for(let k=0;k<3;k++)mid[di+k]=G[a+k]*(1-t)+G[b+k]*t;
      }
    }
    const eV=new Float32Array(w*o);for(let x=0;x<w;x++)for(let y=0;y<o;y++)eV[x*o+y]=sqd(mid,(y*w+x)*4,((y+h)*w+x)*4);
    const sV=seamV(eV,w,o);const T=new Uint8ClampedArray(w*h*4);
    for(let x=0;x<w;x++){
      const c=clampSeam(sV[x]);
      for(let y=0;y<h;y++){
        const di=(y*w+x)*4;T[di+3]=255;
        if(y>=o){const s=(y*w+x)*4;T[di]=mid[s];T[di+1]=mid[s+1];T[di+2]=mid[s+2];continue;}
        const t=smoothT((y-(c-F))/(2*F));
        const a=((y+h)*w+x)*4,b=(y*w+x)*4;
        for(let k=0;k<3;k++)T[di+k]=mid[a+k]*(1-t)+mid[b+k]*t;
      }
    }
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
    genStatus.textContent='Redrawing… about 20 seconds.';
    try{
      const dataUrl=sampleSquare(1024).toDataURL('image/png');
      // The model draws flat clean ART; the rhythm is the repeat's job, so no
      // layout is evoked in the prompt.
      const res=await fetch('/generate',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({image:dataUrl.split(',')[1],mime:'image/png',layout:'allover',strength:+strengthIn.value})});
      const j=await res.json().catch(()=>({error:'server error'}));
      if(!res.ok||j.error)throw new Error(j.error||('HTTP '+res.status));
      const im=new Image();
      await new Promise((ok,no)=>{im.onload=ok;im.onerror=()=>no(new Error('bad image data'));im.src=`data:${j.mime||'image/png'};base64,${j.b64}`;});
      // keep the last few results so she can redraw a handful and pick
      // (generation is stochastic — the same settings give different, equally
      // valid prints)
      const raw=document.createElement('canvas');
      raw.width=raw.height=Math.min(im.width,im.height);
      raw.getContext('2d').drawImage(im,(im.width-raw.width)/2,(im.height-raw.height)/2,
                                     raw.width,raw.height,0,0,raw.width,raw.height);
      genList.push({raw,cut:makeSeamless(im)});
      if(genList.length>6)genList.shift();
      const first=genList.length===1;
      selectResult(genList.length-1);
      // The first redraw sets an honest print size; after that she owns it. This
      // has to come AFTER selectResult, which is what puts the pixels in place
      // for maxCrispCm to measure.
      if(!sizeTouched&&first){fitPrintSize();render();}
      buildResults();
      genBtn.textContent='Redraw again';
      genStatus.className='genstatus';genStatus.textContent=GEN_HINT;
    }catch(e){
      genStatus.className='genstatus err';
      genStatus.textContent='Could not redraw: '+(e.message||e)+'. (Needs the online app — run the server or the deployed site.)';
    }finally{generating=false;genBtn.disabled=false;}
  }
  // pick-from-a-few: a strip of recent redraws; clicking one makes it the cloth.
  function selectResult(i){
    if(i<0||i>=genList.length)return;
    genSel=i;genTile=genList[i].cut;genRaw=genList[i].raw;
    highlightResults();setStep('core');render();
  }
  function buildResults(){
    genResults.innerHTML='';
    genList.forEach((cv,i)=>{
      const b=document.createElement('button');b.type='button';b.className='genthumb';
      const t=document.createElement('canvas');t.width=t.height=52;
      t.getContext('2d').drawImage(cv.raw,0,0,52,52);
      b.appendChild(t);
      b.title=`Redraw ${i+1}`;
      b.addEventListener('click',()=>selectResult(i));
      genResults.appendChild(b);
    });
    highlightResults();
  }
  function highlightResults(){
    [...genResults.children].forEach((b,i)=>b.classList.toggle('sel',i===genSel));
  }

  // ---------- thumbnails ----------
  let thumbKey='',thumbTimer=null;
  const thumbKeyNow=()=>[genSel,core.u,core.v,step,innerWidth,innerHeight].join('|');
  // The key is recorded ONLY once something was actually drawn. Otherwise the
  // first redraw left every chip blank: selectResult → setStep('core') forces a
  // draw while the repeat pane is still hidden, so every canvas has no
  // offsetParent and nothing is painted — but the key was already banked, so the
  // render() that unhides the pane a moment later saw "nothing changed" and
  // skipped it. The chips only appeared once something else invalidated the key.
  function ensureThumbs(now){
    if(!genTile)return;
    const key=thumbKeyNow();
    if(key===thumbKey&&!now)return;
    clearTimeout(thumbTimer);
    const run=()=>{if(drawThumbs())thumbKey=key;};
    if(now)run();else thumbTimer=setTimeout(run,120);
  }
  window.addEventListener('resize',()=>ensureThumbs());
  function drawThumbs(){
    if(!genTile)return false;
    let drew=false;
    for(const key in sigThumbs){
      const cv=sigThumbs[key];if(!cv||!cv.offsetParent)continue;
      thumbInto(cv,key);drew=true;
    }
    return drew;
  }
  // One thumbnail: arrange the cloth through `key`, then TILE the result across
  // the chip at the chip's own shape. Cover-fitting a single tile cropped away
  // the joins — the very thing that distinguishes many of the 17 from each other.
  const THUMB_ACROSS=2;
  function thumbInto(cv,key){
    const box=cv.getBoundingClientRect();
    if(box.width<8||box.height<8)return;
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

  // ---------- render pipeline ----------
  function render(){
    if(!img){                          // nothing loaded at all
      welcome.hidden=false;awaiting.hidden=true;
      frame.hidden=boltbar.hidden=stages.hidden=true;
      controlPane.hidden=true;
      resultName.textContent='Waiting for an image';
      resultNote.textContent='';
      return;
    }
    welcome.hidden=true;
    drawCrop();
    if(!genTile){                      // a photo, but nothing redrawn yet
      awaiting.hidden=false;
      frame.hidden=boltbar.hidden=stages.hidden=true;
      controlPane.hidden=true;
      resultName.textContent='Nothing redrawn yet';
      resultNote.textContent='Crop to a patch of the pattern on the left, then press “Redraw this cloth”.';
      drawAwaitShot();
      return;
    }
    awaiting.hidden=true;
    frame.hidden=boltbar.hidden=stages.hidden=false;
    controlPane.hidden=false;
    drawCoreView();
    const tile=arrangeTile(repeatOf(),TILE);
    master.width=tile.width;master.height=tile.height;
    master.getContext('2d').drawImage(tile,0,0);
    resultName.textContent=repeatLabel();
    resultNote.textContent=ARR_NOTE[repeatOf()]||ARR_NOTE.fold;
    // a lattice repeat has no core, so step 2 has nothing to place — say why
    // rather than showing an outline-less canvas with a hint about dragging
    $('coreHint').textContent=isLattice(repeatOf())
      ?'This repeat lays the whole cloth down as it is — there is no core to place. Choose a folded repeat to place one.'
      :'Everything is built from the outlined part. Drag it to choose.';
    ensureThumbs();
    drawHero();drawStages();buildRulers();updateExport();
    ['dlTilePng','dlTileJpg','dlRepPng','dlRepJpg'].forEach(id=>$(id).disabled=false);
  }
  // the waiting panel shows the crop itself, so it is obvious WHAT is about to
  // be redrawn
  function drawAwaitShot(){
    const S=150;
    awaitShot.width=S;awaitShot.height=S;
    const x=awaitShot.getContext('2d');x.imageSmoothingQuality='high';
    x.drawImage(sampleSquare(S),0,0);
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
  const coreTmp=document.createElement('canvas');
  const fitBox=(cw,ch,w,h)=>{const s=Math.min(cw/w,ch/h);const dw=w*s,dh=h*s;return{dw,dh,ox:(cw-dw)/2,oy:(ch-dh)/2};};
  function drawStages(){
    const showCore=!!genTile&&!isLattice(repeatOf());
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
  // Render just the core, clipped to its true polygon shape.
  function drawCore(cv){
    const ctx=cv.getContext('2d');ctx.clearRect(0,0,cv.width,cv.height);
    const sig=curSig();if(!sig)return;
    const W=180,H=Math.round(W*sig.aspect);
    const src=clothCanvas(W,H).getContext('2d').getImageData(0,0,W,H);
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
  // How wide ONE cell of the exported tile is. A half-drop tile is two cells
  // across, so it may be twice as wide before it starts enlarging.
  const cellsAcross=()=>repeatOf()==='drop'?2:1;
  // The largest tile this redraw prints without being enlarged, at the chosen
  // DPI. The model returns 1024px and the min-cut takes its overlap out of that,
  // so this is around 7cm at 300dpi — the default of 20cm could never be met,
  // which is why the app used to warn every single time it was opened.
  function maxCrispCm(){
    const sp=srcPxFor(repeatOf()),dpi=parseFloat(dpiIn.value)||300;
    return sp?sp*cellsAcross()/dpi*2.54:0;
  }
  function fitPrintSize(){
    const m=maxCrispCm();
    if(!m)return;
    // whole centimetres, and never below 1
    cmIn.value=Math.max(1,Math.floor(m));
  }
  function updateExport(){
    const px=targetPx(),a=master.height/master.width||1,py=Math.round(px*a);
    const sp=srcPxFor(repeatOf());
    const size=a===1?`${cmIn.value}cm`:`${cmIn.value} × ${(cmIn.value*a).toFixed(1)}cm`;
    exportLine.textContent=`${px} × ${py} px  ·  ${size} @ ${dpiIn.value}dpi`;
    const m=maxCrispCm();
    const under=px>sp*cellsAcross()*1.02;
    exportWarn.hidden=!under;
    // say the number she can act on, not just that something is wrong
    if(under)exportWarn.textContent=
      `The redraw has ${sp}px, so this is enlarged ${(px/(sp*cellsAcross())).toFixed(1)}×. `+
      `Crisp up to ${m.toFixed(1)}cm at ${dpiIn.value}dpi — press “Fit to detail”.`;
  }

  // ---------- settings dump ----------
  // Every value that decided the current image, in one object, so a saved file
  // can be matched back to what made it.
  //
  // `quality` is the block to read first when a print comes back soft. A tile
  // exported at 20cm × 300dpi is 2362px wide however few pixels the redraw
  // actually had: `undersample` is that ratio, and anything above ~1.25 is the
  // app enlarging rather than the cloth carrying the detail.
  function currentSettings(){
    const rep=repeatOf(),sig=curSig();
    const px=targetPx(),a=master.height/master.width||1;
    const srcPx=srcPxFor(rep);
    return {
      savedAt:new Date().toISOString(),
      source:{name:imgName||null,w:img?img.naturalWidth:0,h:img?img.naturalHeight:0},
      crop:{sizePct:+cropSizeIn.value,
            cx:+crop.cx.toFixed(2),cy:+crop.cy.toFixed(2),side:+crop.side.toFixed(2),
            sourcePx:img?Math.round(crop.side/disp.scale):0,
            dispScale:+disp.scale.toFixed(4)},
      redraw:{strength:+strengthIn.value,strengthWord:strengthWord(+strengthIn.value),
              have:!!genTile,picked:genSel,ofRecent:genList.length,
              tilePx:genTile?genTile.width:null},
      repeat:{key:rep,label:repeatLabel(),lattice:isLattice(rep),
              signature:sig?sig.sig:null,iuc:sig?sig.iuc:null,
              tier:sig?sig.tier:null,aspect:sig?+sig.aspect.toFixed(4):1},
      // null for a lattice repeat, which has no core
      core:isLattice(rep)?null:{u:+core.u.toFixed(4),v:+core.v.toFixed(4)},
      output:{cm:+cmIn.value,dpi:+dpiIn.value,
              tilePx:[px,Math.round(px*a)],
              // a half-drop tile is two cells across, so this is not tilePx
              cellPx:rep==='drop'?Math.round(px/2):px,
              masterPx:[master.width,master.height],
              reps:+repsIn.value,seams:seamsIn.checked},
      quality:{sourcePxForTile:srcPx,exportPx:px,
               cellsAcross:cellsAcross(),maxCrispCm:+maxCrispCm().toFixed(1),
               undersample:srcPx?+(px/(srcPx*cellsAcross())).toFixed(2):null,
               warning:exportWarn.hidden?null:exportWarn.textContent},
    };
  }
  $('copySettings').addEventListener('click',async()=>{
    const btn=$('copySettings'),txt=JSON.stringify(currentSettings(),null,2);
    let done=false;
    try{await navigator.clipboard.writeText(txt);done=true;}
    catch(e){
      // file:// and older Safari refuse the async clipboard; the textarea trick
      // still works there, and the console is the last resort so the numbers are
      // never simply lost
      const ta=document.createElement('textarea');ta.value=txt;
      ta.style.cssText='position:fixed;top:0;left:0;opacity:0';
      document.body.appendChild(ta);ta.select();
      try{done=document.execCommand('copy');}catch(_){}
      ta.remove();
    }
    if(!done)console.log(txt);
    btn.textContent=done?'Copied':'See console';
    setTimeout(()=>{btn.textContent='Copy settings';},1600);
  });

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
  // Save via a Blob (toDataURL silently fails on large images / iOS).
  //
  // These buttons ALWAYS download. They used to offer the file to
  // `navigator.share` first, on the theory that a phone would want it in Photos
  // or Files — but desktop Safari and Chrome advertise canShare for files too,
  // so the everyday case on the machine this is actually used on became a share
  // sheet full of contacts and AirDrop, with no download in it. Saving a file to
  // send to the printer is a download; do not put a chooser in front of it.
  async function saveCanvas(c,scope,mime,ext){
    const name=`cuttingtable-${cmIn.value}cm-${scope}-${c.width}x${c.height}px.${ext}`;
    const blob=await new Promise(res=>c.toBlob(res,mime,mime==='image/jpeg'?0.95:undefined));
    if(!blob){alert('Could not build the image — try a smaller tile or DPI.');return;}
    const url=URL.createObjectURL(blob);
    const a=document.createElement('a');a.href=url;a.download=name;
    document.body.appendChild(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),4000);
  }
  function save(scope,mime,ext){if(!genTile)return;saveCanvas(buildExport(scope),scope,mime,ext);}

  render();
})();
