// Cutting Table UI. Classic script; index.html loads orbifold.js first,
// so the engine globals (SIGNATURES, unfold, …) are in scope.
(function(){
  const $=id=>document.getElementById(id);
  const fileInput=$('file'),drop=$('drop'),dropLabel=$('dropLabel');
  const master=$('master'),work=$('work'),srcDisp=$('srcDisp'),cropCanvas=$('crop');
  const hero=$('hero');
  const stagePiece=$('stagePiece'),stageTile=$('stageTile'),
        stagePieceFig=$('stagePieceFig'),stageArrow1=$('stageArrow1');
  const cmIn=$('cm'),dpiIn=$('dpi'),exportLine=$('exportLine'),exportWarn=$('exportWarn');
  const cropSizeIn=$('cropSize'),cropSizeVal=$('cropSizeVal');
  const repsIn=$('reps'),repsVal=$('repsVal'),seamsIn=$('seams');
  const rulerTop=$('rulerTop'),rulerLeft=$('rulerLeft');
  const bolt=$('bolt'),welcome=$('welcome'),welcomeBtn=$('welcomeBtn'),
        frame=$('frame'),boltbar=$('boltbar'),stages=$('stages');
  const resultName=$('resultName'),resultNote=$('resultNote'),
        controlPane=$('controlPane'),modeTabs=$('modeTabs');
  // One plain sentence for whatever the centre is currently showing. The
  // preview note is the load-bearing one: the layout preview is a stand-in for
  // the RHYTHM, and without saying so it reads as "this is what I will get".
  const RESULT_NOTE={
    gen:'Redrawn clean and flat, then made to repeat seamlessly. Save it below.',
    preview:'The rhythm only, built from your crop. Generating redraws your fabric on it — the result will not look like this.',
    scatter:'Shapes lifted off your cloth, set on a fresh ground. Repeats seamlessly.',
    sym:'Your crop folded into one tile that repeats seamlessly, keeping the fabric\'s own texture.',
  };
  const modeButtons=[...document.querySelectorAll('[data-control-view]')];
  const TILE=512;                      // master working resolution
  let img=null;
  let disp={w:0,h:0,scale:1};
  let crop={cx:0,cy:0,side:0};
  const genBtn=$('genBtn'),genStatus=$('genStatus'),genBlock=$('genBlock');
  const strengthField=$('strengthField'),strengthIn=$('strength'),strengthVal=$('strengthVal'),genResults=$('genResults');
  const GEN_HINT='Takes about 30–60 seconds. Generate a few and pick your favourite.';
  let genTile=null,useGen=false,generating=false;   // AI-generated seamless tile
  let genList=[],genSel=-1;                          // recent results, for pick-from-a-few
  let controlView='generate',lastSym='o';            // only one method panel is visible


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
    // fresh image → drop any previous AI result
    useGen=false;genTile=null;genList=[];genSel=-1;genBlock.classList.remove('active');
    genResults.hidden=true;genResults.innerHTML='';
    genBtn.textContent='Generate clean pattern';genStatus.className='genstatus';
    genStatus.textContent=GEN_HINT;
    const maxW=298;
    disp.scale=Math.min(1,maxW/img.width);
    disp.w=Math.round(img.width*disp.scale);
    disp.h=Math.round(img.height*disp.scale);
    srcDisp.width=disp.w;srcDisp.height=disp.h;
    srcDisp.getContext('2d').drawImage(img,0,0,disp.w,disp.h);
    cropCanvas.width=disp.w;cropCanvas.height=disp.h;
    resetCropBox();
    ['cropWrap','controlPane','modeTabs','sizeBlock'].forEach(id=>$(id).hidden=false);
    $('imgBlock').hidden=true;      // its job is done; the crop takes the room
    setControlView(controlView,false);
    render();
  }
  function resetCropBox(){
    const m=Math.min(disp.w,disp.h/aspect());
    cropSizeIn.value=82;cropSizeVal.textContent='82%';
    crop.side=m*0.82;crop.cx=disp.w/2;crop.cy=disp.h/2;clampCrop();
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
  // Show the fundamental domain — the part of the crop the symmetry actually
  // uses; the rest of the cell is generated from it by mirrors/turns.
  function drawDomainOverlay(ctx,x,y,w,h){
    if(useGen)return;                 // AI mode has no fundamental domain
    const sig=curSig();
    if(!sig||sig.sig==='o')return;
    const [bx0,by0,bx1,by1]=sig.box;
    const ou=(1-(bx1-bx0))/2-bx0, ov=(sig.aspect-(by1-by0))/2-by0;  // domain sits centred in the crop
    const pts=sig.domain.map(([u,v])=>[x+(u+ou)*w,y+((v+ov)/sig.aspect)*h]);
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
  const evPos=ev=>{const r=cropCanvas.getBoundingClientRect();
    const px=(ev.touches?ev.touches[0].clientX:ev.clientX)-r.left;
    const py=(ev.touches?ev.touches[0].clientY:ev.clientY)-r.top;
    return {x:px*(cropCanvas.width/r.width),y:py*(cropCanvas.height/r.height)};};
  const startDrag=ev=>{ev.preventDefault();dragging=true;const p=evPos(ev);doff={x:p.x-crop.cx,y:p.y-crop.cy};};
  const moveDrag=ev=>{if(!dragging)return;ev.preventDefault();const p=evPos(ev);crop.cx=p.x-doff.x;crop.cy=p.y-doff.y;clampCrop();render();};
  const endDrag=()=>{dragging=false;};
  cropCanvas.addEventListener('mousedown',startDrag);
  window.addEventListener('mousemove',moveDrag);window.addEventListener('mouseup',endDrag);
  cropCanvas.addEventListener('touchstart',startDrag,{passive:false});
  cropCanvas.addEventListener('touchmove',moveDrag,{passive:false});
  cropCanvas.addEventListener('touchend',endDrag);
  // Dragging is coarse — a mouse move is at best a display pixel, which is
  // three or four source pixels. Arrows nudge one display pixel, Shift ten, so
  // the repeat can be landed on a motif exactly.
  cropCanvas.addEventListener('keydown',ev=>{
    const step=ev.shiftKey?10:1;
    const d={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[ev.key];
    if(!d)return;
    ev.preventDefault();
    crop.cx+=d[0]*step;crop.cy+=d[1]*step;clampCrop();render();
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
    for(const s of SIGNATURES){
      const l=document.createElement('label');l.className='sigchip';
      l.title=`${s.sig} · ${s.iuc}`;   // the mathematics, for whoever hovers
      l.innerHTML=`<input type="radio" name="method" value="${s.sig}"${s.sig==='o'?' checked':''} hidden>
        <canvas width="128" height="64"></canvas>
        <span class="sigcap"><b>${s.label}</b></span>`;
      grid.appendChild(l);
      sigThumbs[s.sig]=l.querySelector('canvas');
    }
  }
  const sigThumbs={};
  buildSigGrid();
  // the four Generate layouts preview through their stand-in signatures
  const layoutThumbs={};
  document.querySelectorAll('#layoutRow input[name=layout]').forEach(inp=>{
    layoutThumbs[inp.value]=inp.parentElement.querySelector('canvas');
  });
  [cmIn,dpiIn].forEach(el=>el.addEventListener('input',render));
  document.querySelectorAll('input[name=method]').forEach(el=>el.addEventListener('change',()=>{
    if(el.value!=='scatter'){lastSym=el.value;setControlView('symmetry',false);}
    else setControlView('scatter',false);
    useGen=false;genBlock.classList.remove('active');highlightResults();clampCrop();render();
  }));
  genBtn.addEventListener('click',generate);
  // Layout = symmetry EVOKED in the prompt (never pixel-forced). All-over has no
  // structure to dial, so the strength slider only shows for the others.
  const layoutOf=()=>document.querySelector('input[name=layout]:checked').value;
  const strengthWord=v=>v<=33?'subtle':v>=67?'strong':'medium';
  // Instant signal before a 30–60s generation: each layout previews as the
  // orbifold signature closest to the rhythm the prompt asks for. It is a
  // stand-in for the rhythm, NOT what the model returns (the model draws by
  // hand and never folds pixels) — but it answers "is this the structure I
  // want?" in milliseconds, from her own crop.
  const LAYOUT_SIG={allover:'o',damask:'**',hexagon:'632',triangle:'333'};
  const LAYOUT_NAME={allover:'All-over',damask:'Damask',hexagon:'Hexagon rosette',triangle:'Triangle'};
  const genSig=()=>LAYOUT_SIG[layoutOf()]||'o';
  const previewing=()=>controlView==='generate'&&!useGen;
  function syncLayout(){strengthField.hidden=layoutOf()==='allover';}
  document.querySelectorAll('input[name=layout]').forEach(el=>el.addEventListener('change',()=>{
    syncLayout();clampCrop();render();
  }));
  strengthIn.addEventListener('input',()=>{strengthVal.textContent=strengthWord(+strengthIn.value);});
  syncLayout();
  repsIn.addEventListener('input',()=>{repsVal.textContent=`${repsIn.value} × ${repsIn.value}`;drawHero();buildRulers();});
  seamsIn.addEventListener('change',drawHero);
  $('dlTilePng').addEventListener('click',()=>save('tile','image/png','png'));
  $('dlTileJpg').addEventListener('click',()=>save('tile','image/jpeg','jpg'));
  $('dlRepPng').addEventListener('click',()=>save('repeat','image/png','png'));
  $('dlRepJpg').addEventListener('click',()=>save('repeat','image/jpeg','jpg'));
  const method=()=>document.querySelector('input[name=method]:checked').value;
  const sigOf=v=>SIGNATURES.find(s=>s.sig===v)||null;
  // What the centre is actually showing: the picked method, or — while the
  // Generate panel is open with no result chosen — the layout's preview rhythm.
  const effSig=()=>previewing()?genSig():method();
  const isScatter=()=>effSig()==='scatter';
  const curSig=()=>sigOf(effSig());
  const aspect=()=>{if(useGen)return 1;const s=curSig();return s?s.aspect:1;};
  function setControlView(view,activate=true){
    controlView=view;
    modeButtons.forEach(btn=>{
      const on=btn.dataset.controlView===view;
      btn.classList.toggle('active',on);btn.setAttribute('aria-selected',on?'true':'false');
    });
    if(img){
      genBlock.hidden=view!=='generate';
      $('methodBlock').hidden=view!=='symmetry';
      $('scatterBlock').hidden=view!=='scatter';
      ensureThumbs(true);          // the chips just changed size or appeared
    }
    if(!activate||!img)return;
    if(view==='symmetry'){
      const pick=document.querySelector(`input[name=method][value="${lastSym}"]`);
      if(pick)pick.checked=true;
      useGen=false;genBlock.classList.remove('active');highlightResults();clampCrop();render();
    }else if(view==='scatter'){
      $('scatterMethod').checked=true;
      useGen=false;genBlock.classList.remove('active');highlightResults();clampCrop();render();
    }else if(genTile&&genSel>=0){
      selectResult(genSel);
    }else{
      clampCrop();render();      // the layout preview may want a √3-tall cell
    }
  }
  modeButtons.forEach(btn=>btn.addEventListener('click',()=>setControlView(btn.dataset.controlView)));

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
  const squareSource=N=>sampleCell(N,N);   // scatter + AI paths (always square)
  // Unfold the crop through the chosen orbifold signature into one repeat tile.
  function symTile(W){
    const a=aspect(),H=Math.round(W*a);
    const src=sampleCell(W,H);
    const t=unfold(src.data,W,H,effSig(),W);
    master.width=t.width;master.height=t.height;
    master.getContext('2d').putImageData(new ImageData(t.data,t.width,t.height),0,0);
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
      const res=await fetch('/generate',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({image:dataUrl.split(',')[1],mime:'image/png',layout:layoutOf(),strength:+strengthIn.value})});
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
      genBtn.textContent='Generate another';
      genStatus.className='genstatus';genStatus.textContent='Pick your favourite below, then set size and save. Choose a symmetry to switch back.';
    }catch(e){
      genStatus.className='genstatus err';
      genStatus.textContent='Could not generate: '+(e.message||e)+'. (Needs the online app — run the server or the deployed site.)';
    }finally{generating=false;genBtn.disabled=false;}
  }
  // pick-from-a-few: a strip of recent results; clicking one makes it the tile.
  function selectResult(i){
    if(i<0||i>=genList.length)return;
    genSel=i;genTile=genList[i];useGen=true;genBlock.classList.add('active');
    setControlView('generate',false);
    highlightResults();render();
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
    [...genResults.children].forEach((b,i)=>b.classList.toggle('sel',i===genSel&&useGen));
  }
  // Live signature thumbnails from the current crop (debounced; the sampling is
  // tiny so all eight render in a few ms).
  let thumbKey='',thumbTimer=null;
  // the chips are drawn at their box size, so the view and the window are part
  // of what makes a thumbnail stale, not just the crop
  const thumbKeyNow=()=>[crop.cx,crop.cy,crop.side,aspect(),controlView,innerWidth,innerHeight].join('|');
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
    for(const s of SIGNATURES){
      const cv=sigThumbs[s.sig];if(!cv||!cv.offsetParent)continue;   // skip the hidden panel
      thumbInto(cv,s.sig,s.aspect);
    }
    for(const k in LAYOUT_SIG){
      const cv=layoutThumbs[k];if(!cv||!cv.offsetParent)continue;
      thumbInto(cv,sigOf(LAYOUT_SIG[k]).sig,sigOf(LAYOUT_SIG[k]).aspect);
    }
    work.width=savedW;work.height=savedH;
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
  function thumbInto(cv,sig,asp){
    const box=cv.getBoundingClientRect();
    if(box.width<8||box.height<8)return;
    // draw at device resolution and at the cell's true aspect: no CSS scaling,
    // so nothing is squashed and the small captions stay crisp
    const dpr=Math.min(2,window.devicePixelRatio||1);
    const BW=Math.round(box.width*dpr),BH=Math.round(box.height*dpr);
    if(cv.width!==BW||cv.height!==BH){cv.width=BW;cv.height=BH;}
    const SW=96,SH=Math.round(96*asp);
    const src=sampleCell(SW,SH);          // stretched for other-aspect sigs; fine at thumb size
    const t=unfold(src.data,SW,SH,sig,96);
    const tmp=document.createElement('canvas');tmp.width=t.width;tmp.height=t.height;
    tmp.getContext('2d').putImageData(new ImageData(t.data,t.width,t.height),0,0);
    const ctx=cv.getContext('2d');
    const w=BW/THUMB_ACROSS,h=w*(t.height/t.width);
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
    // extract at the source's true resolution (capped for memory) so exported
    // motifs are never upscaled more than the photo itself demands
    const EX=Math.max(256,Math.min(2048,Math.round(crop.side/disp.scale)||512));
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
    const kept=comps.filter(c=>c.area>N*N*0.002).slice(0,14);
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
        o[j]=d[i];o[j+1]=d[i+1];o[j+2]=d[i+2];
        o[j+3]=label[p]===c.id?Math.round(255*sm((dist(i)-tol*0.7)/(tol*0.7))):255;
      }
      cv.getContext('2d').putImageData(out,0,0);
      return {cv,w,h,on:true};
    });
    buildMotifStrip();
  }
  function buildMotifStrip(){
    motifStrip.innerHTML='';
    const ml=$('motifLabel');
    if(!motifs.length){motifStrip.innerHTML='<span class="none">No shapes found — raise lift, or set ground to your background colour.</span>';if(ml)ml.textContent='Motifs';return;}
    if(ml)ml.textContent=`Motifs · ${motifs.length}`;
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
  function renderScatter(N){
    master.width=N;master.height=N;
    const ctx=master.getContext('2d');
    ctx.fillStyle=groundIn.value;ctx.fillRect(0,0,N,N);
    ctx.imageSmoothingQuality='high';
    for(const p of placements){
      const sc=p.s*N/Math.max(p.m.w,p.m.h),w=p.m.w*sc,h=p.m.h*sc,rr=Math.hypot(w,h)/2;
      for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++){
        const cx=(p.x+dx)*N,cy=(p.y+dy)*N;
        if(cx+rr<0||cx-rr>N||cy+rr<0||cy-rr>N)continue;
        ctx.save();ctx.translate(cx,cy);ctx.rotate(p.r);
        ctx.drawImage(p.m.cv,-w/2,-h/2,w,h);ctx.restore();
      }
    }
  }
  // re-extract only when the crop/lift actually changed; debounced so crop drags stay smooth
  function ensureScatter(){
    const key=[crop.cx,crop.cy,crop.side,keyTol.value].join('|');
    if(key!==motifKey){
      motifKey=key;
      clearTimeout(extractTimer);
      extractTimer=setTimeout(()=>{extractMotifs();computePlacements();render();},180);
      if(!motifs.length)return;           // first pass: wait for the extract
    }
    if(!placements.length)computePlacements();
    renderScatter(TILE);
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
    $('scatterBlock').hidden=controlView!=='scatter'||useGen||method()!=='scatter';
    if(useGen&&genTile){
      master.width=genTile.width;master.height=genTile.height;
      master.getContext('2d').drawImage(genTile,0,0);
    }else if(isScatter())ensureScatter();
    else symTile(TILE);
    if(useGen){resultName.textContent='Generated clean pattern';resultNote.textContent=RESULT_NOTE.gen;}
    else if(previewing()){resultName.textContent=LAYOUT_NAME[layoutOf()]+' rhythm';resultNote.textContent=RESULT_NOTE.preview;}
    else if(isScatter()){resultName.textContent='Motif set';resultNote.textContent=RESULT_NOTE.scatter;}
    else{resultName.textContent=(curSig()&&curSig().label)||'Pattern preview';resultNote.textContent=RESULT_NOTE.sym;}
    ensureThumbs();
    drawHero();drawStages();buildRulers();updateExport();
    ['dlTilePng','dlTileJpg','dlRepPng','dlRepJpg'].forEach(id=>$(id).disabled=false);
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
  // ---------- stage strip: the piece → the tile you save ----------
  // The two things the centre does NOT already show: the irreducible piece the
  // repeat is built from, and the single tile that is the export. (Scatter and
  // the AI result have no fundamental domain, so the piece stage is hidden.)
  const pieceTmp=document.createElement('canvas');
  const fitBox=(cw,ch,w,h)=>{const s=Math.min(cw/w,ch/h);const dw=w*s,dh=h*s;return{dw,dh,ox:(cw-dw)/2,oy:(ch-dh)/2};};
  function drawStages(){
    const showPiece=!!img&&!isScatter()&&!useGen;
    stagePieceFig.classList.toggle('hidden',!showPiece);
    stageArrow1.classList.toggle('hidden',!showPiece);
    if(showPiece)drawPiece(stagePiece);
    drawTileStage(stageTile);
  }
  function drawTileStage(cv){
    const ctx=cv.getContext('2d');ctx.clearRect(0,0,cv.width,cv.height);
    ctx.imageSmoothingQuality='high';
    const f=fitBox(cv.width,cv.height,master.width,master.height);
    ctx.drawImage(master,f.ox,f.oy,f.dw,f.dh);
  }
  // Render just the fundamental domain, clipped to its true polygon shape, so
  // she sees the exact bit of her photo the pattern is built from.
  function drawPiece(cv){
    const ctx=cv.getContext('2d');ctx.clearRect(0,0,cv.width,cv.height);
    const sig=curSig();if(!sig)return;
    const W=180,H=Math.round(W*sig.aspect);
    const src=sampleCell(W,H);
    const {D,dw,dh}=prepDomain(src.data,W,H,sig);
    const u=new Uint8ClampedArray(D.length);for(let i=0;i<D.length;i++)u[i]=D[i];
    pieceTmp.width=dw;pieceTmp.height=dh;
    pieceTmp.getContext('2d').putImageData(new ImageData(u,dw,dh),0,0);
    const [bx0,by0,bx1,by1]=sig.box,bw=bx1-bx0,bh=by1-by0;
    const f=fitBox(cv.width,cv.height,dw,dh);
    const path=()=>{ctx.beginPath();sig.domain.forEach(([px,py],k)=>{
      const x=f.ox+(px-bx0)/bw*f.dw,y=f.oy+(py-by0)/bh*f.dh;
      k?ctx.lineTo(x,y):ctx.moveTo(x,y);});ctx.closePath();};
    ctx.save();path();ctx.clip();
    ctx.imageSmoothingQuality='high';ctx.drawImage(pieceTmp,f.ox,f.oy,f.dw,f.dh);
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
    const px=targetPx(),a=useGen?1:aspect(),py=Math.round(px*a);
    const sp=useGen?(genTile?genTile.width:0):(img?Math.round(crop.side/disp.scale):0);   // pixels available for this tile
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
    if(useGen&&genTile){master.width=px;master.height=px;const c=master.getContext('2d');c.imageSmoothingQuality='high';c.drawImage(genTile,0,0,px,px);}
    else if(isScatter())renderScatter(px);else symTile(px);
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
