/* leaderboard.js
   Fancy leaderboard with persistence, multipliers, animated DOM updates.
*/

const LB_KEY = 'chaos_leaderboard_v2';

// structure:
// leaderboard = {
//   "Ronaldo": { score: 123, captures: 2, multiplier: 1, multiplierExpiry: 0 },
//   ...
// }

let leaderboard = JSON.parse(localStorage.getItem(LB_KEY) || '{}');

// ensure players exist
function ensurePlayer(name){
  if(!leaderboard[name]) leaderboard[name] = { score: 0, captures: 0, multiplier: 1, multiplierExpiry: 0 };
}
['Ronaldo','Messi','Mbappé','Einstein','PewDiePie'].forEach(ensurePlayer);

function saveLB(){ localStorage.setItem(LB_KEY, JSON.stringify(leaderboard)); }

// UI update with sorting + animations + crown + flash
function updateLeaderboardUI(){
  const list = document.getElementById('leaderboard-list');
  if(!list) return;
  list.innerHTML = '';

  // update multipliers (expire)
  const now = Date.now();
  for(const name in leaderboard){
    if(leaderboard[name].multiplierExpiry && leaderboard[name].multiplierExpiry < now){
      leaderboard[name].multiplier = 1;
      leaderboard[name].multiplierExpiry = 0;
    }
  }

  // create sorted array
  const sorted = Object.entries(leaderboard).sort((a,b)=>b[1].score - a[1].score);

  let leaderName = sorted.length ? sorted[0][0] : null;

  sorted.forEach(([name,data], idx) => {
    const li = document.createElement('li');
    if(idx===0) li.classList.add('leader');

    const left = document.createElement('div');
    left.innerHTML = `<strong>${name}</strong><div style="font-size:11px;opacity:0.7">captures:${data.captures} ×${data.multiplier}</div>`;

    const right = document.createElement('div');
    right.innerHTML = `<span style="font-weight:800">${Math.round(data.score)}</span>`;

    li.appendChild(left); li.appendChild(right);
    list.appendChild(li);

    // small entrance animation
    li.style.transform = 'translateY(6px)'; li.style.opacity = '0';
    requestAnimationFrame(()=>{ li.style.transition = 'all 400ms cubic-bezier(.2,.9,.3,1)'; li.style.transform = 'none'; li.style.opacity = '1'; });
  });

  // save
  saveLB();
}

// addScore: supports multipliers
function addScore(player, basePoints, reason){
  ensurePlayer(player);
  const mult = leaderboard[player].multiplier || 1;
  const points = basePoints * mult;
  leaderboard[player].score += points;

  // flash UI row
  flashPlayerRow(player);

  // optional small popup text
  showFloatingText(player, `+${Math.round(points)}${mult>1? ' (x'+mult+')':''}`, '#ffd86b');

  saveLB();
  updateLeaderboardUI();
}

// increments captures (goal rooftop) and award points
function addCapture(player, points=50){
  ensurePlayer(player);
  leaderboard[player].captures = (leaderboard[player].captures || 0) + 1;
  addScore(player, points, 'capture');
  // leader-change confetti handled in game code by comparing leader before/after
}

// set multipliers for donations / powerups
function setMultiplier(player, multiplier=2, durationMs=10000){
  ensurePlayer(player);
  leaderboard[player].multiplier = multiplier;
  leaderboard[player].multiplierExpiry = Date.now() + durationMs;
  updateLeaderboardUI();
  // show a small floating label
  showFloatingText(player, `Multiplier x${multiplier} (${durationMs/1000}s)`, '#7fffd4');
}

// small helper: find DOM row and flash
function flashPlayerRow(player){
  const items = document.querySelectorAll('#leaderboard-list li');
  items.forEach(li=>{
    if(li.innerText && li.innerText.includes(player)){
      li.style.boxShadow = '0 12px 30px rgba(255,215,0,0.18)';
      li.style.transform = 'scale(1.03)';
      setTimeout(()=>{ li.style.boxShadow=''; li.style.transform=''; }, 700);
    }
  });
}

// floating text overlay (mapped to player's current position on screen by name -> game supplies coords)
/* showFloatingText expects game to populate window.playerPositions[name] = {x,y} in page coords */
function showFloatingText(playerName, text, color='#fff'){
  const pos = (window.playerPositions && window.playerPositions[playerName]) || {x:120,y:120};
  const el = document.createElement('div');
  el.style.position = 'absolute';
  el.style.left = (pos.x)+'px';
  el.style.top = (pos.y)+'px';
  el.style.transform = 'translate(-50%, -120%)';
  el.style.pointerEvents = 'none';
  el.style.padding = '6px 10px';
  el.style.borderRadius = '8px';
  el.style.background = 'rgba(0,0,0,0.6)';
  el.style.color = color;
  el.style.fontWeight = '800';
  el.style.zIndex = 120;
  el.innerText = text;
  document.body.appendChild(el);
  setTimeout(()=> el.style.transition='all 800ms ease', 10);
  setTimeout(()=>{ el.style.opacity = 0; el.style.transform += ' translateY(-10px)'; }, 700);
  setTimeout(()=> el.remove(), 1600);
}

// init UI on load
window.addEventListener('load', updateLeaderboardUI);

// expose functions to global so game.js can call
window.chaosLB = {
  addScore, addCapture, setMultiplier, updateLeaderboardUI, leaderboard
};
