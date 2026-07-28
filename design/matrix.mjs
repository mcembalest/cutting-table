// Build the material × arrangement matrix with the REAL engine, to test whether
// Generate / Symmetry / Motifs are three tools or two axes. Writes design/proof5/.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const REPO = '/Users/maxcembalest/Desktop/repos/cutting-table';
const OUT = path.join(REPO, 'design', 'proof5');
fs.mkdirSync(OUT, { recursive: true });
const b64 = f => 'data:image/png;base64,' + fs.readFileSync(path.join(REPO, 'test_images', f)).toString('base64');
const ORBIFOLD = fs.readFileSync(path.join(REPO, 'orbifold.js'), 'utf8');

const html = `<!doctype html><meta charset="utf-8">
<style>
 body{margin:0;background:#e7e4dc;font:14px system-ui,-apple-system,sans-serif;color:#1f1c18;padding:26px}
 h1{font:400 26px/1.2 "Iowan Old Style",Palatino,Georgia,serif;margin:0 0 4px}
 .sub{color:#615b51;margin:0 0 22px;max-width:96ch;line-height:1.55}
 table{border-collapse:separate;border-spacing:10px}
 th{font-size:13px;font-weight:650;color:#615b51;text-align:left;vertical-align:bottom;padding-bottom:2px}
 th.row{width:118px;vertical-align:middle;text-align:left;line-height:1.35}
 th.row em{display:block;font-style:normal;font-weight:400;font-size:12px;color:#6e685d;margin-top:3px}
 figure{margin:0;position:relative;width:172px}
 canvas{display:block;width:172px;height:172px;border-radius:7px;background:#f1efe8;border:1px solid #d7d2c7}
 figcaption{position:absolute;left:0;right:0;bottom:0;font-size:11.5px;font-weight:650;
   padding:4px 6px 5px;border-radius:0 0 6px 6px}
 .have figcaption{background:#33517e;color:#fff}
 .gap figcaption{background:#935f1d;color:#fff}
 .gap canvas{border:1px dashed #935f1d}
</style>
<h1>One toolkit, not three: material × arrangement</h1>
<p class="sub">Every cell below is a real tile from the real engine, repeated 2×2. Blue = reachable in the app today.
Amber = the same two dials, in a combination the three-tab UI has no way to express.</p>
<div id="grid"></div>
<script>${ORBIFOLD}</script>
<script>
const PHOTO='${b64('red_floral.png')}', ART='${b64('flower.png')}';
const load=src=>new Promise(r=>{const i=new Image();i.onload=()=>r(i);i.src=src;});

// ---- min-cut, lifted verbatim from app.js -------------------------------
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
function healSeam(cv){                       // cv: square canvas -> smaller seamless canvas
  const side=cv.width,O=Math.max(24,Math.round(side*0.14)),W=side-O,GW=W+O;
  const gc=document.createElement('canvas');gc.width=GW;gc.height=GW;
  gc.getContext('2d').drawImage(cv,(side-GW)/2,(side-GW)/2,GW,GW,0,0,GW,GW);
  const T=organic(gc.getContext('2d').getImageData(0,0,GW,GW).data,W,W,O);
  const out=document.createElement('canvas');out.width=out.height=W;
  out.getContext('2d').putImageData(new ImageData(T,W,W),0,0);
  return out;}

// ---- cut-outs, lifted from app.js extractMotifs --------------------------
function lift(cv,tolPc){
  const N=cv.width,d=cv.getContext('2d').getImageData(0,0,N,N).data;
  const hist=new Map(),ring=Math.max(2,N>>6);
  const edge=(x,y)=>!(x>=ring&&x<N-ring&&y>=ring&&y<N-ring);
  for(let y=0;y<N;y++)for(let x=0;x<N;x++){if(!edge(x,y))continue;
    const i=(y*N+x)*4;const k=(d[i]>>4)<<8|(d[i+1]>>4)<<4|(d[i+2]>>4);hist.set(k,(hist.get(k)||0)+1);}
  let bk=0,bn=0;hist.forEach((n,k)=>{if(n>bn){bn=n;bk=k;}});
  let sr=0,sg=0,sb=0,sn=0;
  for(let y=0;y<N;y++)for(let x=0;x<N;x++){if(!edge(x,y))continue;const i=(y*N+x)*4;
    if(((d[i]>>4)<<8|(d[i+1]>>4)<<4|(d[i+2]>>4))===bk){sr+=d[i];sg+=d[i+1];sb+=d[i+2];sn++;}}
  const bg=sn?[Math.round(sr/sn),Math.round(sg/sn),Math.round(sb/sn)]:[240,235,225];
  const tol=tolPc*3,dist=i=>Math.abs(d[i]-bg[0])+Math.abs(d[i+1]-bg[1])+Math.abs(d[i+2]-bg[2]);
  const on=new Uint8Array(N*N);for(let p=0;p<N*N;p++)on[p]=dist(p*4)>tol?1:0;
  const label=new Int32Array(N*N),stack=new Int32Array(N*N),comps=[];
  for(let p=0;p<N*N;p++){
    if(!on[p]||label[p])continue;
    const id=comps.length+1;let sp=0,area=0,x0=N,x1=0,y0=N,y1=0;
    stack[sp++]=p;label[p]=id;
    while(sp){const q=stack[--sp],qx=q%N,qy=(q/N)|0;area++;
      if(qx<x0)x0=qx;if(qx>x1)x1=qx;if(qy<y0)y0=qy;if(qy>y1)y1=qy;
      if(qx>0&&on[q-1]&&!label[q-1]){label[q-1]=id;stack[sp++]=q-1;}
      if(qx<N-1&&on[q+1]&&!label[q+1]){label[q+1]=id;stack[sp++]=q+1;}
      if(qy>0&&on[q-N]&&!label[q-N]){label[q-N]=id;stack[sp++]=q-N;}
      if(qy<N-1&&on[q+N]&&!label[q+N]){label[q+N]=id;stack[sp++]=q+N;}}
    comps.push({id,area,x0,x1,y0,y1});}
  comps.sort((a,b)=>b.area-a.area);
  const sm=t=>t<=0?0:t>=1?1:t*t*(3-2*t);
  const sprites=comps.filter(c=>c.area>N*N*0.002).slice(0,10).map(c=>{
    const w=c.x1-c.x0+1,h=c.y1-c.y0+1;
    const outside=new Uint8Array(w*h),st=new Int32Array(w*h);let sp=0;
    const push=q=>{if(!outside[q]&&label[(c.y0+((q/w)|0))*N+(c.x0+q%w)]!==c.id){outside[q]=1;st[sp++]=q;}};
    for(let x=0;x<w;x++){push(x);push((h-1)*w+x);}
    for(let y=0;y<h;y++){push(y*w);push(y*w+w-1);}
    while(sp){const q=st[--sp],qx=q%w,qy=(q/w)|0;
      if(qx>0)push(q-1);if(qx<w-1)push(q+1);if(qy>0)push(q-w);if(qy<h-1)push(q+w);}
    const s=document.createElement('canvas');s.width=w;s.height=h;
    const im=s.getContext('2d').createImageData(w,h),o=im.data;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const q=y*w+x,p=(c.y0+y)*N+(c.x0+x),i=p*4,j=q*4;
      if(label[p]!==c.id&&outside[q]){o[j+3]=0;continue;}
      o[j]=d[i];o[j+1]=d[i+1];o[j+2]=d[i+2];
      o[j+3]=label[p]===c.id?Math.round(255*sm((dist(i)-tol*0.7)/(tol*0.7))):255;}
    s.getContext('2d').putImageData(im,0,0);
    return {cv:s,w,h};});
  return {sprites,ground:'#'+bg.map(v=>v.toString(16).padStart(2,'0')).join('')};
}
// compose sprites on a straight lattice into a W×H cell, wrapping toroidally
function composeCutouts(lifted,W,H,across){
  const cv=document.createElement('canvas');cv.width=W;cv.height=H;
  const ctx=cv.getContext('2d');ctx.fillStyle=lifted.ground;ctx.fillRect(0,0,W,H);
  ctx.imageSmoothingQuality='high';
  const rows=Math.max(1,Math.round(across*H/W)),cw=1/across,rh=1/rows;
  const act=lifted.sprites;if(!act.length)return cv;
  for(let i=0;i<across;i++)for(let j=0;j<rows;j++){
    const m=act[(i+j)%act.length];
    const sc=0.9*Math.min(cw*W,rh*H)/Math.max(m.w,m.h),w=m.w*sc,h=m.h*sc;
    for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++){
      const x=((i+0.5)*cw+dx)*W,y=((j+0.5)*rh+dy)*H;
      if(x+w<0||x-w>W||y+h<0||y-h>H)continue;
      ctx.drawImage(m.cv,x-w/2,y-h/2,w,h);}}
  return cv;
}
// ---- the matrix ----------------------------------------------------------
const sigOf=s=>SIGNATURES.find(x=>x.sig===s);
// a W×H cell cut from the centre of an image
function cell(img,W,H,frac,dy){
  const side=Math.min(img.width,img.height)*(frac||0.72);
  const sw=side,sh=side*(H/W);
  const cv=document.createElement('canvas');cv.width=W;cv.height=H;
  const c=cv.getContext('2d');c.imageSmoothingQuality='high';
  c.drawImage(img,(img.width-sw)/2,(img.height-sh)/2+(dy||0)*img.height,sw,sh,0,0,W,H);
  return cv;
}
function foldOf(sourceFor,sig){                 // sourceFor(W,H) -> canvas
  const s=sigOf(sig),W=512,H=Math.round(512*s.aspect);
  const src=sourceFor(W,H).getContext('2d').getImageData(0,0,W,H);
  const t=unfold(src.data,W,H,sig,W);
  const cv=document.createElement('canvas');cv.width=t.width;cv.height=t.height;
  cv.getContext('2d').putImageData(new ImageData(t.data,t.width,t.height),0,0);
  return cv;
}
// Half-drop: two columns, the second rolled down half a cell. Periodic after two
// columns, so it bakes down to one 2W×H tile — still one file for the printer.
function halfDrop(T){
  const W=T.width,H=T.height;
  const cv=document.createElement('canvas');cv.width=2*W;cv.height=H;
  const c=cv.getContext('2d');
  c.drawImage(T,0,0);
  c.drawImage(T,W,H/2);c.drawImage(T,W,H/2-H);
  return cv;
}
function tileInto(dest,tile,across){
  dest.width=dest.height=640;
  const ctx=dest.getContext('2d');ctx.imageSmoothingQuality='high';
  const w=640/across,h=w*(tile.height/tile.width);
  for(let y=0;y<640;y+=h)for(let x=0;x<640;x+=w)ctx.drawImage(tile,x,y,w,h);
}

(async()=>{
  const photo=await load(PHOTO), art=await load(ART);
  // crop to actual cloth, the way she would — not a whole garment on a model
  const lifted=lift(cell(photo,512,512,0.34,0.06),42);

  const MATERIALS=[
    {name:'The photograph',note:'her crop, as it is',src:(W,H)=>cell(photo,W,H,0.34,0.06)},
    {name:'Cut-outs',note:'shapes lifted onto a flat ground',src:(W,H)=>composeCutouts(lifted,W,H,3)},
    {name:'A clean redraw',note:'stand-in: a flat-lit print crop',src:(W,H)=>cell(art,W,H,0.3,0.1)},
  ];
  const ARR=[
    {name:'Plain, seam healed',sig:null},
    {name:'Half-drop',sig:null,drop:true},
    {name:'Book match',sig:'**'},
    {name:'Quarter-turn',sig:'442'},
    {name:'Hex rosette',sig:'632'},
  ];
  // which cells the three-tab UI can actually reach today
  const TODAY={'0,2':'Symmetry','0,3':'Symmetry','0,4':'Symmetry',
               '1,0':'Motifs','1,1':'Motifs (sprites only)','2,0':'Generate'};

  let h='<table><tr><th></th>'+ARR.map(a=>'<th>'+a.name+'</th>').join('')+'</tr>';
  MATERIALS.forEach((m,r)=>{
    h+='<tr><th class="row">'+m.name+'<em>'+m.note+'</em></th>';
    ARR.forEach((a,c)=>{
      const have=TODAY[r+','+c];
      h+='<td><figure class="'+(have?'have':'gap')+'"><canvas id="c'+r+c+'"></canvas>'+
         '<figcaption>'+(have||'not reachable today')+'</figcaption></figure></td>';
    });
    h+='</tr>';
  });
  document.getElementById('grid').innerHTML=h+'</table>';

  MATERIALS.forEach((m,r)=>ARR.forEach((a,c)=>{
    const dest=document.getElementById('c'+r+c);
    const tile=a.sig?foldOf(m.src,a.sig):healSeam(m.src(512,512));
    tileInto(dest,tile,2);
  }));
  document.title='ready';
})();
</script>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2 });
page.on('pageerror', e => console.log('PAGE ERROR:', e.message));
await page.setContent(html);
await page.waitForFunction(() => document.title === 'ready', { timeout: 30000 });
await page.waitForTimeout(400);
await page.locator('body').screenshot({ path: path.join(OUT, 'matrix.png') });
await browser.close();
console.log('wrote', path.join(OUT, 'matrix.png'));
