(function(){
var c=document.getElementById('pulse');if(!c||!c.getContext)return;
var x=c.getContext('2d'),vc=document.createElement('canvas'),vx=vc.getContext('2d');
var W,H,R,cx,cy,veins=[],maxD=1,dpr=Math.min(window.devicePixelRatio||1,1.5);
var still=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
var raf=0,lowBatt=false,SPEED=170,bpm=4,target=4,beats=[],nextBeat=1.2,last=0,phase=0,running=true;
function rnd(s){return function(){s=(s*16807)%2147483647;return(s-1)/2147483646}}
function grow(r,px,py,ang,len,d0,depth,list){
  var pts=[[px,py]],a=ang,step=12,n=Math.max(4,len/step|0),d=d0;
  for(var i=0;i<n;i++){
    a+=(r()-.5)*.8;if(r()<.09)a+=(r()-.5)*1.5;a+=(ang-a)*.06;px+=Math.cos(a)*step;py+=Math.sin(a)*step;d+=step;pts.push([px,py]);
    if(depth<2&&i>3&&r()<(depth?0.035:0.06)){grow(r,px,py,a+(r()<.5?-1:1)*(.7+r()*.6),len*(.35+r()*.3)*(1-i/n),d,depth+1,list)}
  }
  list.push({p:pts,d0:d0,len:d-d0,w:depth?0.6:1.1,depth:depth});
}
function build(){
  W=innerWidth;H=innerHeight;cx=W/2;cy=H*0.42;R=Math.hypot(W,H)*0.62;
  [c,vc].forEach(function(k){k.width=W*dpr;k.height=H*dpr});c.style.width=W+'px';c.style.height=H+'px';
  var r=rnd(20261216),n=W<700?8:12;veins=[];
  for(var i=0;i<n;i++){grow(r,cx,cy,i/n*Math.PI*2+r()*.3,R*(.7+r()*.3),0,0,veins)}
  maxD=0;veins.forEach(function(v){maxD=Math.max(maxD,v.d0+v.len)});
  vx.setTransform(dpr,0,0,dpr,0,0);vx.clearRect(0,0,W,H);vx.lineCap='round';vx.lineJoin='round';
  veins.forEach(function(v){
    vx.beginPath();vx.moveTo(v.p[0][0],v.p[0][1]);for(var i=1;i<v.p.length;i++)vx.lineTo(v.p[i][0],v.p[i][1]);
    vx.strokeStyle='rgba(111,168,255,'+(v.depth?0.035:0.06)+')';vx.lineWidth=v.w;vx.stroke();
  });
  // static veins become the canvas's CSS background: drawn once, not every frame
  c.style.backgroundImage='url('+vc.toDataURL()+')';c.style.backgroundSize='100% 100%';
}
// the core glow is painted once and reused every frame
var glow=document.createElement('canvas');glow.width=glow.height=256;
(function(){var g2=glow.getContext('2d'),gg=g2.createRadialGradient(128,128,0,128,128,128);
gg.addColorStop(0,'rgba(111,168,255,0.26)');gg.addColorStop(1,'rgba(47,107,255,0)');g2.fillStyle=gg;g2.fillRect(0,0,256,256)})();
function heart(t){ // lub-dub envelope, t seconds since beat
  var a=Math.exp(-Math.pow((t-0.25)/0.22,2)),b=0.55*Math.exp(-Math.pow((t-0.95)/0.25,2));return a+b;
}
function draw(now){
  if(!running)return;raf=requestAnimationFrame(draw);
  if(now-last<33)return;var dt=Math.min(.1,(now-(last||now))/1000);last=now;var s=now/1000;
  bpm+=(target-bpm)*Math.min(1,dt*1.5);
  if(s>=nextBeat){beats.push(s);if(beats.length>4)beats.shift();nextBeat=s+60/bpm}
  x.setTransform(dpr,0,0,dpr,0,0);x.clearRect(0,0,W,H);
  var lb=beats[beats.length-1]||0,h=heart(s-lb);
  // core glow
  var gr=150+25*h;x.globalAlpha=Math.min(1,(0.07+0.09*h)/0.26);x.drawImage(glow,cx-gr,cy-gr,gr*2,gr*2);x.globalAlpha=1;
  x.lineCap='round';
  for(var b=0;b<beats.length;b++){
    var tb=s-beats[b],front=SPEED*tb;if(front>maxD+120)continue;
    // ring
    var rr=front*0.9,ra=Math.max(0,0.05*(1-rr/(R*0.9)));
    if(ra>0){x.strokeStyle='rgba(111,168,255,'+ra+')';x.lineWidth=1;x.beginPath();x.arc(cx,cy,rr,0,7);x.stroke()}
    // light rushing through veins
    for(var i=0;i<veins.length;i++){
      var v=veins[i],sp=front-v.d0;if(sp<0||sp>v.len+70)continue;
      var fade=Math.max(0,1-(v.d0+Math.min(sp,v.len))/maxD),head=Math.min(sp,v.len),tail=Math.max(0,sp-70);
      var i0=Math.floor(tail/12),i1=Math.min(v.p.length-1,Math.ceil(head/12));if(i1<=i0)continue;
      x.beginPath();x.moveTo(v.p[i0][0],v.p[i0][1]);for(var k=i0+1;k<=i1;k++)x.lineTo(v.p[k][0],v.p[k][1]);
      x.strokeStyle='rgba(150,195,255,'+(0.3*fade*(v.depth?0.6:1))+')';x.lineWidth=v.w+0.9;x.stroke();
      var hp=v.p[i1];x.fillStyle='rgba(200,225,255,'+(0.45*fade)+')';x.beginPath();x.arc(hp[0],hp[1],v.depth?1.2:1.8,0,7);x.fill();
    }
  }
}
build();var rt;addEventListener('resize',function(){clearTimeout(rt);rt=setTimeout(function(){build();if(still)stat()},150)});
function start(){cancelAnimationFrame(raf);running=true;last=0;raf=requestAnimationFrame(draw)}
function stat(){x.setTransform(dpr,0,0,dpr,0,0);x.clearRect(0,0,W,H)}
var nc=navigator.connection;if(nc&&nc.saveData)still=true;
if(still){stat();return}
// low battery and not charging: settle to the still veins
if(navigator.getBattery)navigator.getBattery().then(function(b){function chk(){lowBatt=b.level<0.2&&!b.charging;if(lowBatt){running=false;stat()}else if(!running&&!document.hidden){start()}}b.addEventListener('levelchange',chk);b.addEventListener('chargingchange',chk);chk()}).catch(function(){});
// the heart quickens a little when someone is about to start
document.querySelectorAll('.btn').forEach(function(el){
  el.addEventListener('mouseenter',function(){target=8});el.addEventListener('mouseleave',function(){target=4});
  el.addEventListener('focus',function(){target=8});el.addEventListener('blur',function(){target=4});
});
// a tap anywhere sends one extra beat
addEventListener('pointerdown',function(){var s=performance.now()/1000;if(s-(beats[beats.length-1]||0)>.35){beats.push(s);if(beats.length>4)beats.shift();nextBeat=s+60/bpm}});
document.addEventListener('visibilitychange',function(){if(document.hidden){running=false}else if(!lowBatt){start()}});
start();
})();
