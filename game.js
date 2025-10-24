/* game.js
   All-in-one Infinite Metro Chaos Edition
   - Uses gameCanvas for rendering
   - Uses chaosLB functions for leaderboard & persistence
   - Provides window.playerPositions for leaderboard floating labels
*/

/* ----------------------------------------------------
   Setup canvas & common helpers
   ---------------------------------------------------- */
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
function resize(){ canvas.width = innerWidth; canvas.height = innerHeight; }
resize(); window.addEventListener('resize', resize);

const W = () => canvas.width;
const H = () => canvas.height;
const rnd = (a,b) => a + Math.random()*(b-a);
const clamp = (v,a,b) => Math.max(a, Math.min(b,v));

/* global mapping for leaderboard floating labels */
window.playerPositions = {};

/* ----------------------------------------------------
   Assets - placeholders
   ----------------------------------------------------
   Put your real assets in /assets/ and replace URLs below.
*/
const ASSETS = {
  sounds: {
    metro: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3',
    fireworks: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-3.mp3',
    meteor: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-2.mp3',
    dash: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-4.mp3',
    shock: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-5.mp3',
    warp: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-6.mp3',
    collect: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-7.mp3'
  },
  horseSprite: null // set to 'assets/horses/horse-spritesheet.png' if available
};

/* preload audio */
const SND = {};
for(const k in ASSETS.sounds){
  const a = new Audio(ASSETS.sounds[k]);
  a.volume = 0.12;
  if(k === 'metro') a.loop = true;
  SND[k] = a;
}
SND.metro.play().catch(()=>{}); // may be blocked until user gesture
window.addEventListener('pointerdown', ()=>{ Object.values(SND).forEach(s=>s.play && s.play().catch(()=>{})); }, {once:true});

/* ----------------------------------------------------
   World: skyscrapers + trains + goal rooftops
   ---------------------------------------------------- */
const skyscrapers = [];
const SK_COLS = Math.min(14, Math.floor(W()/120));
for(let i=0;i<SK_COLS;i++){
  const left = 40 + i * (W()-120)/(SK_COLS-1);
  const height = Math.floor(rnd(220,520));
  skyscrapers.push({left, height, width:110});
}
// pick a couple of goal rooftops
const goalIndices = [ Math.floor(rnd(0, skyscrapers.length)), Math.floor(rnd(0, skyscrapers.length)) ];
const isGoal = (sk) => goalIndices.includes(skyscrapers.indexOf(sk));

/* trains layer - infinite scrolling objects */
const trains = [];
function spawnTrain(y, speed, color){
  trains.push({x: -200 - Math.random()*400, y, w: 600 + Math.random()*400, speed, color});
}
spawnTrain(H()-140, 6, '#d0d0ff'); // fast train (light-speed feel)
spawnTrain(H()-180, 3.5, '#ffc0c0'); // metro
spawnTrain(H()-220, 1.8, '#c0ffc0'); // slow commuter

/* ----------------------------------------------------
   Entities: players, horses, ghosts, demons, dogs, balls
   ---------------------------------------------------- */
const players = []; // 5 players, including PewDiePie
const playerConfigs = [
  {id:'Ronaldo', color:'#ffea69', x:120, controls:{left:'ArrowLeft', right:'ArrowRight', up:null, jump:' ', super:'z'}},
  {id:'Messi', color:'#9fffe0', x:260, controls:{left:'a', right:'d', up:'w', jump:'f', super:'x'}},
  {id:'Mbappé', color:'#ff9a9a', x:400, controls:{left:'j', right:'l', up:'i', jump:'o', super:'c'}},
  {id:'Einstein', color:'#ffffff', x:540, controls:{left:'t', right:'g', up:'f', jump:'r', super:'v'}},
  {id:'PewDiePie', color:'#ff8bff', x:680, controls:{left:'', right:'', up:'', jump:'', super:''}}
];
playerConfigs.forEach(cfg => {
  players.push({
    id: cfg.id, x: cfg.x, y: H()*0.6, vx:0, vy:0, speed:3.2, jump:12,
    color: cfg.color, keys: cfg.controls, onGround:false, goals:0, lastGoal:0,
    superCooldown:0, superActive:false
  });
});

/* horses - sprite frames hook */
const horses = [];
for(let i=0;i<8;i++){
  horses.push({x: rnd(40, W()-100), y: rnd(80, 260), dx: rnd(0.8, 2.6), frame:0, tick: rnd(0,100), lastFire:0});
}

/* ghosts, demons, dogs */
const ghosts = []; for(let i=0;i<10;i++) ghosts.push({x:rnd(20,W()-40), y:rnd(80,H()-120), dx:rnd(-1.2,1.2), dy:rnd(-0.8,0.8)});
const demons = []; for(let i=0;i<3;i++) demons.push({x:rnd(50,W()-80), y:rnd(80,260), dx:rnd(-1.8,1.8)});
const dogs = [{name:'Bonk Dog', x: rnd(20,120), y:120, dx:1.2},{name:'Snoop Dog', x: rnd(180,320), y:120, dx:0.9}];

/* balls & bananas */
const balls = []; for(let i=0;i<8;i++) balls.push({x:rnd(60,W()-80), y:rnd(140,420), dx:rnd(-1.5,1.5), dy:rnd(-0.6,1.2), gravity:0.28});
const fallingBananas = [];

/* banana trees, computers, church, pew */
const bananaTrees = []; const computers = [];
skyscrapers.forEach((sk,i)=>{
  if(Math.random()>0.45) bananaTrees.push({skIndex:i, x: sk.left - 40 + rnd(10,80)});
  if(Math.random()>0.6) computers.push({skIndex:i, x: sk.left - 40 + rnd(10,80), collected:false});
});
const church = {x: skyscrapers[Math.floor(rnd(0,skyscrapers.length))].left, y:40};
const pew = {x: skyscrapers[Math.floor(rnd(0,skyscrapers.length))].left + 30, y:48};

/* keyboard state */
const keys = {};
window.addEventListener('keydown', e=> keys[e.key] = true);
window.addEventListener('keyup', e=> keys[e.key] = false);

/* helper for mapping page coords for leaderboard floating text */
function setPlayerPositionsForLB(){
  players.forEach(p=>{
    window.playerPositions[p.id] = { x: p.x, y: p.y - 10 };
  });
}

/* ----------------------------------------------------
   Particles system (fireworks & confetti + floating)
   ---------------------------------------------------- */
const particles = []; // {x,y,vx,vy,life,color,size,type}

function spawnFirework(x,y,count=32){
  for(let i=0;i<count;i++){
    const hue = Math.floor(rnd(0,360));
    particles.push({x,y,vx: Math.cos(i/count*Math.PI*2)*(1+rnd(0,4)), vy: Math.sin(i/count*Math.PI*2)*(1+rnd(0,4)),
      life: 60 + Math.random()*40, size: 4 + Math.random()*6, color: `hsl(${hue},90%,60%)`});
  }
  SND.fireworks.currentTime = 0; SND.fireworks.play().catch(()=>{});
}

function spawnConfetti(x,y,count=24){
  for(let i=0;i<count;i++){
    particles.push({x,y,vx:rnd(-3,3),vy:rnd(2,6),life:80 + rnd(0,40),size:6 + rnd(0,8), color:`hsl(${rnd(0,360)},80%,55%)`, conf:true});
  }
}

/* ----------------------------------------------------
   Leaderboard tie-ins (fancier)
   ---------------------------------------------------- */
const LB = window.chaosLB; // from leaderboard.js
let lastLeader = null;

function awardCapture(player){
  // award points, update LB, animate confetti
  LB.addCapture(player, 100);
  spawnFirework(playerPositionsFor(player).x, playerPositionsFor(player).y - 20, 50);
  spawnConfetti(playerPositionsFor(player).x, playerPositionsFor(player).y - 10, 40);

  // donation multiplier example for capturing the goal
  LB.setMultiplier(player, 2, 10000); // x2 for 10s
  // detect leader change
  const sorted = Object.entries(LB.leaderboard).sort((a,b)=>b[1].score - a[1].score);
  const newLeader = (sorted[0] && sorted[0][0]) || null;
  if(newLeader !== lastLeader){
    spawnConfetti(W()/2, H()/3, 80);
    lastLeader = newLeader;
  }
}

/* helper to get approximate page coords for a player's label (for confetti/popups) */
function playerPositionsFor(playerName){
  const p = players.find(pp => pp.id === playerName);
  if(!p) return {x:100, y:100};
  return {x: p.x, y: H() - p.y};
}

/* ----------------------------------------------------
   Super moves implementations (Z/X/C/V mapping)
   ---------------------------------------------------- */
const SUPER_COOLDOWN = 8500;
const SUPER_DURATION = 1200;

function canUseSuper(p){ return (!p.superCooldown) || (Date.now() - p.superCooldown > SUPER_COOLDOWN); }
function setSuperUsed(p){ p.superCooldown = Date.now(); }

// Ronaldo meteor
function superRonaldo(p){
  setSuperUsed(p);
  const meteor = {x:p.x, y:p.y+300, vx:6, vy:-5, life:200};
  // animate meteor in game loop (store in extras)
  extras.meteors.push(meteor);
  SND.meteor.currentTime = 0; SND.meteor.play().catch(()=>{});
}

// Messi dash
function superMessi(p){
  setSuperUsed(p);
  SND.dash.currentTime = 0; SND.dash.play().catch(()=>{});
  const original = {horses: horses.map(h=>h.dx), demons: demons.map(d=>d.dx)};
  // slow motion
  horses.forEach(h => h.dx *= 0.5);
  demons.forEach(d => d.dx *= 0.5);
  // quick forward movement
  let ticks = 0;
  const dashInterval = setInterval(()=>{ ticks++; p.x += 18; // trail
    for(let i=0;i<6;i++){
      particles.push({x:p.x - i*6, y:p.y + rnd(-6,6), vx: rnd(-1,1), vy: rnd(-1,1), life: 40, size: 5, color: `hsl(${rnd(0,360)},90%,60%)`});
    }
    if(ticks>8){ clearInterval(dashInterval); horses.forEach((h,idx)=>h.dx = original.horses[idx]); demons.forEach((d,idx)=>d.dx = original.demons[idx]); }
  }, 30);
}

// Mbappé shockwave
function superMbappe(p){
  setSuperUsed(p);
  SND.shock.currentTime = 0; SND.shock.play().catch(()=>{});
  // quick dash + apply radial force
  for(let i=0;i<6;i++){ p.x += 12; // push
    balls.forEach(b => {
      const dx = b.x - p.x, dy = b.y - p.y;
      const dist = Math.hypot(dx,dy);
      if(dist < 180){ const f = (180-dist)/180; b.dx += (dx/dist)*6*f; b.dy += (dy/dist)*3*f; }
    });
  }
  // ring effect spawn
  particles.push({x:p.x, y:p.y, vx:0, vy:0, life:20, size:80, color:'#8ef', ring:true});
}

// Einstein warp (time bubble)
function superEinstein(p){
  setSuperUsed(p);
  SND.warp.currentTime = 0; SND.warp.play().catch(()=>{});
  // slow actors dramatically for a period
  const sav = {horses: horses.map(h=>h.dx), demons: demons.map(d=>d.dx), balls: balls.map(b=> ({dx:b.dx, dy:b.dy}))};
  horses.forEach(h => h.dx *= 0.2);
  demons.forEach(d => d.dx *= 0.2);
  balls.forEach(b => { b.dx *= 0.4; b.dy *= 0.4; });
  particles.push({x:p.x, y:p.y, life: 80, size: 140, color: '#cfefff', bubble:true});
  setTimeout(()=>{
    horses.forEach((h,idx)=>h.dx = sav.horses[idx]);
    demons.forEach((d,idx)=>d.dx = sav.demons[idx]);
    balls.forEach((b,idx)=>{ b.dx = sav.balls[idx].dx; b.dy = sav.balls[idx].dy; });
  }, 1600);
}

/* map super key to function */
function handleSuperKey(player, key){
  if(key === player.keys.super && canUseSuper(player)){
    if(player.id === 'Ronaldo') superRonaldo(player);
    if(player.id === 'Messi') superMessi(player);
    if(player.id === 'Mbappé') superMbappe(player);
    if(player.id === 'Einstein') superEinstein(player);
    // award a small LB bonus for using super: encourage play
    LB.addScore(player.id, 10);
  }
}

/* extras store for things animated in loop */
const extras = { meteors: [] };

/* ----------------------------------------------------
   Interaction handlers (church, pew, computers)
   ---------------------------------------------------- */
function clickChurch(){
  // donate: random amount, set multiplier for last active player (approx)
  const donate = Math.floor(rnd(8, 80));
  // choose nearest player to church as donor
  let nearest = players[0], minD=Infinity;
  players.forEach(p => { const d = Math.hypot(p.x - church.x, p.y - church.y); if(d<minD){ minD=d; nearest=p; }});
  // award money + multiplier
  LB.addScore(nearest.id, donate);
  LB.setMultiplier(nearest.id, Math.random() > 0.6 ? 3 : 2, 12000);
  spawnConfetti(nearest.x, H()-nearest.y+40, 36);
  // sound
  SND.collect.currentTime = 0; SND.collect.play().catch(()=>{});
}

/* click pewdiepie for bonus */
function clickPew(){
  const who = players[Math.floor(rnd(0, players.length-1))];
  const bonus = 30 + Math.floor(rnd(10,90));
  LB.addScore(who.id, bonus);
  spawnConfetti(who.x, H()-who.y+40, 36);
  SND.fireworks.currentTime = 0; SND.fireworks.play().catch(()=>{});
}

/* computers clickable - small bonuses */
function clickComputer(idx){
  const c = computers[idx];
  if(c.collected) return;
  c.collected = true;
  const who = players[Math.floor(rnd(0,players.length))];
  LB.addScore(who.id, 12 + Math.floor(rnd(0,24)));
  spawnConfetti(c.x, H()-skyscrapers[c.skIndex].height - 40, 18);
  SND.collect.currentTime = 0; SND.collect.play().catch(()=>{});
}

/* set up a simple clickable overlay to allow clicks on assets */
window.addEventListener('pointerdown', (ev) => {
  const x = ev.clientX, y = ev.clientY;
  // church region
  const chRect = {left: church.x, right: church.x + 140, top: H()-church.y-110, bottom: H()-church.y};
  if(x >= chRect.left && x <= chRect.right && y >= chRect.top && y <= chRect.bottom){ clickChurch(); return; }
  // pew detect
  const pewRect = {left: pew.x, right: pew.x+78, top: H()-pew.y-78, bottom: H()-pew.y};
  if(x >= pewRect.left && x <= pewRect.right && y >= pewRect.top && y <= pewRect.bottom){ clickPew(); return; }
  // computers
  computers.forEach((c,idx) => {
    const cx = c.x, cy = H()-skyscrapers[c.skIndex].height - 12;
    if(Math.abs(x - cx) < 30 && Math.abs(y - cy) < 28){ clickComputer(idx); }
  });
});

/* ----------------------------------------------------
   Draw helpers (simple shapes & buildings)
   ---------------------------------------------------- */
function drawBackground(){
  // gradient sky already from CSS; draw parallax distant layer
  ctx.clearRect(0,0,W(),H());
  // ground band
  ctx.fillStyle = '#0d1222';
  ctx.fillRect(0, H()-120, W(), 120);
  // draw trains (parallax)
  trains.forEach(tr => {
    ctx.fillStyle = tr.color;
    ctx.fillRect(tr.x, tr.y, tr.w, 40);
    // windows
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    for(let i=0;i<8;i++) ctx.fillRect(tr.x + 20 + i*60, tr.y + 8, 28, 16);
  });
  // draw skyscrapers
  skyscrapers.forEach((sk,i)=>{
    ctx.fillStyle = i%2 ? '#1f1f2a' : '#262632';
    ctx.fillRect(sk.left - 55, H() - sk.height, sk.width, sk.height);
    // rooftop
    ctx.fillStyle = isGoal(sk) ? '#ffd24d' : '#2a2a2a';
    ctx.fillRect(sk.left - 55, H() - sk.height - 18, sk.width, 18);
  });

  // banana trees, computers, church & pew icons drawn as simple shapes
  bananaTrees.forEach(bt => {
    ctx.fillStyle = '#66bb33'; ctx.fillRect(bt.x, H() - skyscrapers[bt.skIndex].height + 6, 8, 30);
    ctx.fillStyle = '#aaff66'; ctx.fillRect(bt.x-6, H() - skyscrapers[bt.skIndex].height + 30, 20, 10);
  });
  computers.forEach(c => {
    ctx.fillStyle = c.collected ? '#666' : '#cfcfcf'; ctx.fillRect(c.x-18, H() - skyscrapers[c.skIndex].height + 8, 36, 22);
  });
  // church + pew
  ctx.fillStyle = '#fff'; ctx.fillRect(church.x, H()-church.y - 110, 140, 110);
  ctx.fillStyle = '#df9'; ctx.fillRect(pew.x, H()-pew.y - 78, 78, 78);
}

/* ----------------------------------------------------
   Main loop: update physics, draw entities, spawn particles
   ---------------------------------------------------- */
let last = performance.now();
function loop(now){
  const dt = Math.min(40, now - last); last = now;

  // update trains positions (speed)
  trains.forEach(tr => {
    tr.x += tr.speed * (dt/16);
    if(tr.x > W() + 200) tr.x = - (tr.w + rnd(100,500));
  });

  // update players physics & inputs
  players.forEach(p => {
    // map keys to movement
    const k = p.keys;
    let mv = 0;
    if(k.left && keys[k.left]) mv = -p.speed;
    if(k.right && keys[k.right]) mv = p.speed;
    p.vx = mv;
    // jumping
    if((k.jump && keys[k.jump]) || (k.up && keys[k.up])){ if(p.onGround){ p.vy = p.jump; p.onGround = false; } }
    // gravity
    p.vy -= 0.8 * (dt/16);
    p.x += p.vx * (dt/16);
    p.y += p.vy * (dt/16);

    // rooftop detection (landing)
    p.onGround = false;
    const footX = p.x;
    const sk = skyscrapers.find(sk => footX >= sk.left - 55 && footX <= sk.left - 55 + sk.width);
    if(sk){
      const roofTop = sk.height + 74;
      if(p.y <= roofTop && p.vy <= 0){
        p.y = roofTop; p.vy = 0; p.onGround = true;
        // goal detection
        if(isGoal(sk)){
          if(!p.lastGoal || (Date.now() - p.lastGoal) > 1600){
            p.lastGoal = Date.now(); p.goals = (p.goals||0) + 1;
            // award via LB
            LB.addCapture(p.id, 120);
            spawnFirework(p.x, H()-p.y - 20, 50); spawnConfetti(p.x, H()-p.y - 20, 40);
            // award local money
            // (LB.addScore invoked inside addCapture)
          }
        }
      }
    }

    // bounds & respawn if fell
    p.x = clamp(p.x, 6, W() - 40);
    if(p.y < -200){
      p.x = rnd(80, W()-80);
      p.y = rnd(380, 520);
      p.vy = 0;
      LB.addScore(p.id, -6); // small fall penalty
    }
  });

  // horses update
  horses.forEach(h => {
    h.x += h.dx * (dt/16);
    if(h.x > W() + 80) h.x = -120;
    h.tick += dt/16;
    h.frame = Math.floor(h.tick % 8);
    // if horse lands on goal rooftop -> fireworks (throttled)
    const hx = h.x + 44;
    const sk = skyscrapers.find(sk => hx >= sk.left - 55 && hx <= sk.left - 55 + sk.width);
    if(sk && isGoal(sk)){
      if(!h.lastFire || (Date.now() - h.lastFire) > 2500){
        spawnFirework(hx, H() - h.y - 12, 26); spawnConfetti(hx, H() - h.y - 12, 18);
        LB.addScore('Horse', 12); h.lastFire = Date.now();
      }
    }
  });

  // ghosts, demons, dogs, balls
  ghosts.forEach(g => { g.x += g.dx*(dt/16); g.y += g.dy*(dt/16); if(g.x<6||g.x>W()-60) g.dx *= -1; if(g.y<80||g.y>H()-120) g.dy *= -1; });
  demons.forEach(d => { d.x += d.dx*(dt/16); if(d.x < 6 || d.x > W()-60) d.dx *= -1; });
  dogs.forEach(d => { d.x += d.dx*(dt/16); if(d.x < 6 || d.x > W()-140) d.dx *= -1; });
  balls.forEach(b => {
    b.x += b.dx*(dt/16); b.y += b.dy*(dt/16); b.dy -= b.gravity*(dt/16);
    if(b.y < 34){ b.y = 34; b.dy *= -0.55; b.dx *= 0.98; }
    if(b.x < 6){ b.x = 6; b.dx *= -0.85; }
    if(b.x > W()-36){ b.x = W()-36; b.dx *= -0.85; }
  });

  // falling bananas
  for(let i=fallingBananas.length-1;i>=0;i--){
    const B = fallingBananas[i];
    B.vy -= 0.06*(dt/16); B.x += B.vx*(dt/16); B.y += B.vy*(dt/16); B.life -= (dt/16);
    if(B.y < 40){ B.el && B.el.remove(); fallingBananas.splice(i,1); LB.addScore('Banana', 3); }
    else {
      // player collision
      players.forEach(p => {
        if(Math.hypot((B.x+10)-(p.x+16), (B.y+6)-(p.y+16)) < 36){
          B.el && B.el.remove(); fallingBananas.splice(i,1); LB.addScore(p.id, 6); bananas += 1;
        }
      });
    }
  }

  // extras: meteors
  for(let i=extras.meteors.length-1;i>=0;i--){
    const m = extras.meteors[i];
    m.x += m.vx*(dt/16); m.y += m.vy*(dt/16); m.vy += 0.28*(dt/16);
    // push objects near meteor
    balls.forEach(b => {
      const dx = b.x - m.x, dy = b.y - m.y; const dist = Math.hypot(dx,dy);
      if(dist < 160){ b.dx += (dx/dist)*6*(dt/16); b.dy += (dy/dist)*2*(dt/16); }
    });
    if(m.y < 120){ // explode
      spawnFirework(m.x, 120, 26); spawnConfetti(m.x, 120, 20); extras.meteors.splice(i,1);
    }
  }

  // particles update
  for(let i=particles.length-1;i>=0;i--){
    const p = particles[i];
    p.x += p.vx*(dt/16); p.y += p.vy*(dt/16); p.vy -= 0.06*(dt/16);
    p.life -= (dt/16);
    if(p.life <= 0) particles.splice(i,1);
  }

  // clear & draw
  drawBackground();
  // draw trains
  trains.forEach(tr => { ctx.fillStyle = tr.color; ctx.fillRect(tr.x, tr.y, tr.w, 40); ctx.fillStyle='rgba(255,255,255,0.12)'; for(let i=0;i<8;i++) ctx.fillRect(tr.x + 20 + i*60, tr.y + 8, 28, 16); });

  // draw balls
  balls.forEach(b => { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(b.x, H()-b.y, 14, 0, Math.PI*2); ctx.fill(); });

  // draw horses (sprite hook: body drawn as gradient rectangle if no sprite)
  horses.forEach(h => {
    ctx.save();
    const sx = 1 + 0.06 * Math.sin(h.tick*0.36), sy = 1 - 0.04 * Math.cos(h.tick*0.36);
    const hx = h.x, hy = H()-h.y;
    ctx.translate(hx, hy);
    ctx.scale(sx, sy);
    // body
    ctx.fillStyle = 'linear-gradient'; // not used; use simple rect & gradient hack
    const g = ctx.createLinearGradient(-44, -22, 44, 22);
    g.addColorStop(0, '#ff4d4d'); g.addColorStop(0.25, '#ff914d'); g.addColorStop(0.5, '#ffd24d'); g.addColorStop(0.75, '#7bff7b'); g.addColorStop(1, '#8e7bff');
    ctx.fillStyle = g;
    ctx.fillRect(-44, -22, 88, 44);
    ctx.restore();
  });

  // draw ghosts/demons/dogs
  ghosts.forEach(g => { ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.beginPath(); ctx.arc(g.x, H()-g.y, 20, 0, Math.PI*2); ctx.fill(); });
  demons.forEach(d => { ctx.fillStyle = '#ff6b6b'; ctx.fillRect(d.x-22, H()-d.y-22, 44, 44); });
  dogs.forEach(d => { ctx.fillStyle = '#b66a3a'; ctx.fillRect(d.x-32, H()-d.y-20, 64, 40); ctx.fillStyle = '#000'; ctx.fillText(d.name, d.x-20, H()-d.y+30); });

  // draw players
  players.forEach(p => {
    // player circle
    ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, H()-p.y, 28, 0, Math.PI*2); ctx.fill();
    // name label
    ctx.fillStyle = '#000'; ctx.font = '12px Inter'; ctx.textAlign = 'center'; ctx.fillText(p.id, p.x, H()-p.y+42);
    // small cooldown indicator
    const cd = p.superCooldown ? Math.max(0, Math.ceil((SUPER_COOLDOWN - (Date.now()-p.superCooldown))/1000)) : 0;
    ctx.fillStyle = cd>0 ? 'rgba(255,50,50,0.9)' : 'rgba(120,240,120,0.9)';
    ctx.fillRect(p.x-20, H()-p.y-40, cd>0 ? 40 * (1 - cd/(SUPER_COOLDOWN/1000)) : 40, 6);
  });

  // draw particles
  particles.forEach(pt => { ctx.fillStyle = pt.color; if(pt.conf) ctx.fillRect(pt.x - pt.size/2, H()-pt.y - pt.size/2, pt.size, pt.size*1.4); else ctx.beginPath(), ctx.arc(pt.x, H()-pt.y, pt.size, 0, Math.PI*2), ctx.fill(); });

  // draw extras (meteors)
  extras.meteors.forEach(m => { ctx.fillStyle = 'orange'; ctx.beginPath(); ctx.arc(m.x, H()-m.y, 24, 0, Math.PI*2); ctx.fill(); });

  // update playerPositions for leaderboard floating text
  players.forEach(p => { window.playerPositions[p.id] = { x: p.x, y: H()-p.y - 10 }; });

  // update HUD values every frame
  document.getElementById('score').innerText = Math.round(Object.values(LB.leaderboard).reduce((s,[k,v]) => s + (v.score || 0), 0) || 0) || 0;
  // fallback: also show summed points if LB not used
  document.getElementById('money').innerText = Math.max(0, Math.floor(Object.values(LB.leaderboard).reduce((s,[k,v]) => s + (v.score || 0), 0) / 10)) || 0;
  // bananas not tracked centrally here

  last = now;
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

/* ----------------------------------------------------
   keyboard mapping for super triggers
   ---------------------------------------------------- */
window.addEventListener('keydown', (e) => {
  const key = e.key.toLowerCase();
  players.forEach(p => {
    // super triggers
    if(p.keys.super && key === p.keys.super){
      if(p.id === 'Ronaldo') superRonaldo(p);
      if(p.id === 'Messi') superMessi(p);
      if(p.id === 'Mbappé') superMbappe(p);
      if(p.id === 'Einstein') superEinstein(p);
      // small score for using super
      LB.addScore(p.id, 8);
    }
  });

  // movement keys handled in primary loop via keys[] mapping
});

/* ----------------------------------------------------
   Minor scheduled activities: banana drops etc.
   ---------------------------------------------------- */
setInterval(()=>{ // banana drop
  if(bananaTrees.length && Math.random() > 0.36){
    const t = bananaTrees[Math.floor(rnd(0, bananaTrees.length))];
    // spawn banana element (DOM) for visual realism
    const el = document.createElement('div'); el.className = 'banana'; el.style.left = (t.x) + 'px'; el.style.bottom = (H()-skyscrapers[t.skIndex].height - 40) + 'px'; document.body.appendChild(el);
    fallingBananas.push({el, x: t.x, y: H() - skyscrapers[t.skIndex].height - 40, vx: rnd(-1,1), vy: rnd(-1.6,-0.6), life:200});
  }
}, 1400);

/* periodic computer spawn (clear collected over time) */
setInterval(()=>{ computers.forEach(c => { if(c.collected && Math.random() > 0.9) c.collected = false; }); }, 60000);

/* convenience: expose some functions for console testing */
window.spawnFirework = spawnFirework;
window.spawnConfetti = spawnConfetti;
window.LB = LB;

console.log('Infinite Metro Chaos — loaded. Have fun!');
// End of game.js
