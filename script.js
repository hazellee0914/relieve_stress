/* 스트레스 터뜨리기 - 게임 로직
  풍선 생성/이동, 터뜨리기, 점수, 배속, 소리를 담당합니다.
    */
const game = document.getElementById('game');
const stage = document.getElementById('stage');
const fx = document.getElementById('fx');
const scoreVal = document.getElementById('scoreVal');
const timeVal = document.getElementById('timeVal');
const timeStat = document.getElementById('timeStat');
const barFill = document.getElementById('barFill');
const comboEl = document.getElementById('comboEl');
const speedBadge = document.getElementById('speedBadge');
const speedToast = document.getElementById('speedToast');
const startOverlay = document.getElementById('startOverlay');
const endOverlay = document.getElementById('endOverlay');
const muteBtn = document.getElementById('muteBtn');

const NORMAL = [
  '야근',
  '잔소리',
  '월급 스침',
  '회의',
  '알람',
  '카드값',
  '월요일',
  '상사 눈치',
  '단톡방',
  '지옥철',
  '회식',
  '보고서',
  '마감',
  '잔액 부족',
  '구독료',
  '관리비',
  '빨래 산',
  '설거지',
  '층간소음',
  '미세먼지',
  '졸음',
  '숙취',
  '다이어트',
  '운동 가기',
  '야식 참기',
  '택배 지연',
  '눈치게임',
  '출근길',
  '전세 걱정',
  '할 일 산더미',
];
const BIG = [
  '야근 확정',
  '월요일 아침',
  '카드값 폭탄',
  '대출 이자',
  '상사 잔소리',
  '마감 임박',
  '전세 만기',
  '회의 또 회의',
  '주말 출근',
  '월급날 전야',
];
const GOLD = [
  '칼퇴!',
  '보너스',
  '월급날',
  '연차 승인',
  '칭찬받음',
  '꿀잠',
  '맛집 성공',
  '반차!',
];
const COLORS = [
  ['#ff8a8e', '#ff5a5f'],
  ['#ffb84d', '#ff8a3d'],
  ['#5ec8d8', '#2a9db8'],
  ['#b79bff', '#7c5cd6'],
  ['#ff9ecb', '#f2609e'],
  ['#7ed491', '#3da85c'],
  ['#6ea8ff', '#3d6fe0'],
  ['#ffd166', '#f0a832'],
];
const HANPURI = [
  '어쩌라고, 그래서 어쩌라고. 오늘은 여기까지만 버티자.',
  '맥이 빠지는 날엔, 잠깐 앉아서 숨부터 고르자.',
  '힘에 부쳐 손 내밀어도 되는 날이야. 혼자 다 짊어지지 마.',
  '오늘 하루 버틴 것만으로 이미 잘한 거야.',
  '서러운 마음은 터뜨리고, 내일은 조금 가볍게 가자.',
  '우리란 말에 맥이 빠졌다면, 오늘은 나부터 챙기자.',
  '성낼 기운마저 빠진 날엔, 맛있는 거 하나 먹고 자자.',
];

let state = 'idle'; /* idle | playing | ended */
const balloons = [];
let score = 0,
  popped = 0,
  combo = 0,
  maxCombo = 0,
  comboTimer = 0;
let remaining = 30,
  elapsed = 0,
  spawnIn = 0,
  lastTickSec = 30;
let rafId = null,
  lastTs = 0,
  muted = false;
/* 배속 단계: 시작 ×1.1 → 10초 ×1.5 → 20초 ×2.1 → 마지막 5초 ×2.7 폭주 */
const STAGES = [
  { at: 0, mult: 1.1 },
  { at: 10, mult: 1.5 },
  { at: 20, mult: 2.1 },
  { at: 25, mult: 2.7 },
];
let speedStage = 0,
  currentMult = 1.1,
  targetMult = 1.1,
  swayT = 0;
let audioCtx = null,
  noiseBuf = null;
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* a~b 사이 무작위 숫자 */
function rand(a, b) {
  return a + Math.random() * (b - a);
}
/* 배열에서 하나 무작위로 뽑기 */
function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

/* ---------- 소리 ---------- */
/* 소리 재생 준비 (브라우저 정책상 첫 터치 뒤에 켜짐) */
function ensureAudio() {
  if (audioCtx) {
    if (audioCtx.state === 'suspended') audioCtx.resume();
    return;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  audioCtx = new AC();
  const len = audioCtx.sampleRate * 0.15;
  noiseBuf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
}
/* 단순한 음 하나 재생 (주파수 from→to로 미끄러짐) */
function tone(freqFrom, freqTo, dur, vol, type, delay) {
  if (!audioCtx || muted) return;
  const t = audioCtx.currentTime + (delay || 0);
  const o = audioCtx.createOscillator(),
    g = audioCtx.createGain();
  o.type = type || 'sine';
  o.frequency.setValueAtTime(freqFrom, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(freqTo, 1), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g);
  g.connect(audioCtx.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}
/* 풍선 터지는 소리 (콤보가 오를수록 음이 높아짐) */
function popSound(golden, big) {
  if (!audioCtx || muted) return;
  const t = audioCtx.currentTime;
  const src = audioCtx.createBufferSource();
  src.buffer = noiseBuf;
  const f = audioCtx.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = golden
    ? 2400
    : big
      ? 900
      : 1500 + Math.min(combo, 20) * 45;
  f.Q.value = 0.9;
  const g = audioCtx.createGain();
  g.gain.setValueAtTime(0.5, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
  src.connect(f);
  f.connect(g);
  g.connect(audioCtx.destination);
  src.start(t);
  tone(big ? 320 : 520 + Math.min(combo, 20) * 18, 130, 0.11, 0.22, 'sine');
  if (golden) {
    tone(880, 880, 0.12, 0.16, 'triangle', 0.03);
    tone(1318, 1318, 0.18, 0.16, 'triangle', 0.11);
  }
}
/* 큰 풍선 첫 타격 소리 */
function thudSound() {
  tone(190, 90, 0.12, 0.25, 'sine');
}
/* 마지막 5초 카운트 소리 */
function tickSound() {
  tone(980, 980, 0.06, 0.08, 'square');
}
/* 게임 종료 차임 */
function endSound() {
  tone(523, 523, 0.16, 0.16, 'triangle', 0);
  tone(659, 659, 0.16, 0.16, 'triangle', 0.13);
  tone(784, 784, 0.3, 0.18, 'triangle', 0.26);
}
muteBtn.addEventListener('click', function () {
  muted = !muted;
  muteBtn.textContent = muted ? '소리 끔' : '소리 켬';
  muteBtn.setAttribute('aria-pressed', muted ? 'true' : 'false');
  if (!muted) ensureAudio();
});

/* ---------- 풍선 ---------- */
/* 풍선 하나 만들기: 종류(일반/큰/황금), 단어, 크기, 속도 결정 */
function spawnBalloon() {
  const roll = Math.random();
  let type = 'normal';
  if (roll < 0.08) type = 'golden';
  else if (roll < 0.08 + (elapsed > 8 ? 0.2 : 0.12)) type = 'big';

  const word =
    type === 'golden' ? pick(GOLD) : type === 'big' ? pick(BIG) : pick(NORMAL);
  const W = game.clientWidth,
    H = game.clientHeight;
  let size, speed;
  if (type === 'big') {
    size = rand(118, 134);
    speed = rand(76, 100);
  } else if (type === 'golden') {
    size = rand(74, 86);
    speed = rand(166, 200);
  } else {
    size = word.length >= 5 ? rand(96, 110) : rand(84, 100);
    speed = rand(110, 148);
  }
  const h = size * 1.16;
  const x = rand(6, Math.max(12, W - size - 6));

  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'balloon' + (type === 'golden' ? ' golden' : '');
  el.tabIndex = -1;
  el.setAttribute('aria-label', word + ' 풍선 터뜨리기');
  el.style.width = size + 'px';
  el.style.height = h + 'px';
  const c = pick(COLORS);
  el.style.setProperty('--c1', c[0]);
  el.style.setProperty('--c2', c[1]);
  const fontSize = type === 'big' ? 21 : word.length >= 5 ? 17 : 20;
  el.innerHTML =
    '<span class="body">' +
    '<span class="word" style="font-size:' +
    fontSize +
    'px">' +
    word +
    '</span>' +
    '<svg class="crack" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">' +
    '<path d="M50 4 L42 30 L58 44 L44 66 L54 96 M42 30 L20 40 M58 44 L80 38 M44 66 L24 76" ' +
    'fill="none" stroke="rgba(255,255,255,.95)" stroke-width="2.4" stroke-linejoin="round"/></svg>' +
    '<span class="knot"></span>' +
    '</span>' +
    '<svg class="string" width="22" height="48" viewBox="0 0 22 48" aria-hidden="true">' +
    '<path d="M11 0 Q3 12 11 24 Q19 36 11 48" fill="none" stroke="rgba(90,100,140,.8)" stroke-width="1.6"/></svg>';

  const b = {
    el: el,
    type: type,
    word: word,
    size: size,
    h: h,
    baseX: x,
    x: x,
    y: H + 60,
    speed: speed,
    amp: rand(8, 22),
    freq: rand(1.1, 2.0),
    phase: rand(0, Math.PI * 2),
    hp: type === 'big' ? 2 : 1,
    color: type === 'golden' ? '#ffb020' : c[1],
    color2: type === 'golden' ? '#ffe27a' : c[0],
  };
  b.lastPointer = 0;
  el.addEventListener('pointerdown', function (e) {
    e.preventDefault();
    e.stopPropagation();
    b.lastPointer = Date.now();
    hitBalloon(b);
  });
  /* 키보드 Enter/Space 등 click만 오는 경우도 터뜨리기 (터치 직후 click은 중복 방지) */
  el.addEventListener('click', function () {
    if (Date.now() - b.lastPointer < 500) return;
    hitBalloon(b);
  });
  stage.appendChild(el);
  balloons.push(b);
  place(b, 0);
}
/* 풍선 위치/기울기 갱신 (좌우로 살랑살랑) */
function place(b, t) {
  b.x = b.baseX + Math.sin(t * b.freq + b.phase) * b.amp;
  const rot = Math.sin(t * b.freq + b.phase) * 4;
  b.el.style.transform =
    'translate3d(' +
    b.x.toFixed(1) +
    'px,' +
    b.y.toFixed(1) +
    'px,0) rotate(' +
    rot.toFixed(2) +
    'deg)';
}
/* 풍선 제거 */
function removeBalloon(b) {
  let i = balloons.indexOf(b);
  if (i >= 0) balloons.splice(i, 1);
  if (b.el.parentNode) b.el.parentNode.removeChild(b.el);
}

/* ---------- 터뜨리기 ---------- */
/* 터질 때 조각과 링 효과 */
function burst(cx, cy, color, color2, big) {
  const n = reduced ? 6 : big ? 20 : 14;
  for (let i = 0; i < n; i++) {
    const p = document.createElement('span');
    const isShard = i % 3 === 0;
    p.className = isShard ? 'shard' : 'particle';
    let s = isShard ? rand(5, 9) : rand(4, 9);
    p.style.width = s + 'px';
    p.style.height = (isShard ? s * 0.45 : s) + 'px';
    p.style.background = i % 2 ? color : color2;
    p.style.left = cx + 'px';
    p.style.top = cy + 'px';
    fx.appendChild(p);
    const ang = (i / n) * Math.PI * 2 + rand(-0.3, 0.3);
    const dist = rand(46, big ? 118 : 92);
    const dx = Math.cos(ang) * dist,
      dy = Math.sin(ang) * dist + 34;
    const anim = p.animate(
      [
        { transform: 'translate(-50%,-50%) rotate(0deg) scale(1)', opacity: 1 },
        {
          transform:
            'translate(calc(-50% + ' +
            dx.toFixed(0) +
            'px), calc(-50% + ' +
            dy.toFixed(0) +
            'px)) rotate(' +
            rand(-260, 260).toFixed(0) +
            'deg) scale(.35)',
          opacity: 0,
        },
      ],
      { duration: rand(420, 640), easing: 'cubic-bezier(.15,.8,.4,1)' },
    );
    anim.onfinish = function () {
      if (p.parentNode) p.parentNode.removeChild(p);
    };
  }
  const ring = document.createElement('span');
  ring.className = 'ring';
  const rs = big ? 90 : 66;
  ring.style.width = rs + 'px';
  ring.style.height = rs + 'px';
  ring.style.left = cx + 'px';
  ring.style.top = cy + 'px';
  ring.style.borderColor = color2;
  fx.appendChild(ring);
  const ra = ring.animate(
    [
      { transform: 'translate(-50%,-50%) scale(.35)', opacity: 0.95 },
      { transform: 'translate(-50%,-50%) scale(1.5)', opacity: 0 },
    ],
    { duration: 340, easing: 'ease-out' },
  );
  ra.onfinish = function () {
    if (ring.parentNode) ring.parentNode.removeChild(ring);
  };
}
/* +10 같은 점수 글자 띄우기 */
function floatText(cx, cy, text, gold) {
  const el = document.createElement('span');
  el.className = 'float-score' + (gold ? ' gold' : '');
  el.textContent = text;
  el.style.left = cx + 'px';
  el.style.top = cy + 'px';
  fx.appendChild(el);
  const a = el.animate(
    [
      { transform: 'translate(-50%,-50%) scale(.8)', opacity: 0 },
      {
        transform: 'translate(-50%,-90%) scale(1.12)',
        opacity: 1,
        offset: 0.25,
      },
      { transform: 'translate(-50%,-190%) scale(1)', opacity: 0 },
    ],
    { duration: 780, easing: 'ease-out' },
  );
  a.onfinish = function () {
    if (el.parentNode) el.parentNode.removeChild(el);
  };
}

/* 풍선을 눌렀을 때: 점수, 콤보, 황금 보너스 처리 */
function hitBalloon(b) {
  if (state !== 'playing' || balloons.indexOf(b) === -1) return;
  ensureAudio();
  const cx = b.x + b.size / 2,
    cy = b.y + b.h / 2;
  b.hp -= 1;
  if (b.hp > 0) {
    b.el.classList.add('cracked', 'shake');
    setTimeout(function () {
      b.el.classList.remove('shake');
    }, 240);
    thudSound();
    if (navigator.vibrate) navigator.vibrate(8);
    floatText(cx, cy - b.h / 2, '한 번 더!', false);
    return;
  }
  combo += 1;
  comboTimer = 1.25;
  if (combo > maxCombo) maxCombo = combo;
  const base = b.type === 'golden' ? 30 : b.type === 'big' ? 25 : 10;
  const bonus = combo >= 5 ? Math.floor(combo / 5) * 5 : 0;
  const gained = base + bonus;
  score += gained;
  popped += 1;
  scoreVal.textContent = score;
  burst(cx, cy, b.color, b.color2, b.type !== 'normal');
  floatText(cx, cy, '+' + gained, b.type === 'golden');
  if (b.type === 'golden') {
    remaining = Math.min(remaining + 1, 34);
    floatText(cx, cy + 34, '+1초', true);
  }
  popSound(b.type === 'golden', b.type === 'big');
  if (navigator.vibrate)
    navigator.vibrate(b.type === 'golden' ? [12, 30, 12] : 12);
  updateCombo(true);
  removeBalloon(b);
}

/* 콤보 표시 켜기/끄기 */
function updateCombo(bump) {
  if (combo >= 3) {
    comboEl.textContent = combo + ' 콤보!';
    comboEl.classList.add('show');
    if (bump) {
      comboEl.classList.add('bump');
      setTimeout(function () {
        comboEl.classList.remove('bump');
      }, 130);
    }
  } else {
    comboEl.classList.remove('show');
  }
}

/* 배속 단계가 오를 때 '속도 UP' 표시 */
function showSpeedToast(stageIdx) {
  speedToast.textContent =
    stageIdx >= STAGES.length - 1
      ? '속도 UP! ×2.7 폭주'
      : '속도 UP! ×' + STAGES[stageIdx].mult.toFixed(1);
  speedToast.classList.remove('show');
  void speedToast.offsetWidth;
  speedToast.classList.add('show');
  tone(659, 659, 0.1, 0.14, 'triangle', 0);
  tone(988, 988, 0.16, 0.16, 'triangle', 0.09);
  if (navigator.vibrate) navigator.vibrate(18);
}

/* 빈 곳 터치 물결 */
stage.addEventListener('pointerdown', function (e) {
  if (state !== 'playing') return;
  const rect = game.getBoundingClientRect();
  const r = document.createElement('span');
  r.className = 'ripple';
  r.style.left = e.clientX - rect.left + 'px';
  r.style.top = e.clientY - rect.top + 'px';
  fx.appendChild(r);
  const a = r.animate(
    [
      { transform: 'translate(-50%,-50%) scale(.5)', opacity: 0.9 },
      { transform: 'translate(-50%,-50%) scale(3.2)', opacity: 0 },
    ],
    { duration: 380, easing: 'ease-out' },
  );
  a.onfinish = function () {
    if (r.parentNode) r.parentNode.removeChild(r);
  };
});
game.addEventListener('contextmenu', function (e) {
  e.preventDefault();
});

/* ---------- 게임 흐름 ---------- */
/* 점수/시간/막대 화면 갱신 */
function updateHud() {
  const sec = Math.max(0, Math.ceil(remaining));
  timeVal.textContent = sec;
  barFill.style.width =
    Math.min(100, Math.max(0, (remaining / 30) * 100)) + '%';
  timeStat.classList.toggle(
    'urgent',
    state === 'playing' && remaining <= 5.05 && remaining > 0,
  );
}
/* 게임 시작: 상태 초기화 후 첫 풍선 3개 띄우기 */
function startGame() {
  ensureAudio();
  balloons.slice().forEach(removeBalloon);
  fx.innerHTML = '';
  score = 0;
  popped = 0;
  combo = 0;
  maxCombo = 0;
  comboTimer = 0;
  remaining = 30;
  elapsed = 0;
  spawnIn = 0.55;
  lastTickSec = 30;
  speedStage = 0;
  currentMult = 1.1;
  targetMult = 1.1;
  swayT = 0;
  speedBadge.textContent = '속도 ×1.1';
  speedBadge.classList.remove('hot');
  barFill.classList.remove('hot');
  speedToast.classList.remove('show');
  scoreVal.textContent = '0';
  updateCombo(false);
  updateHud();
  startOverlay.hidden = true;
  endOverlay.hidden = true;
  state = 'playing';
  spawnBalloon();
  spawnBalloon();
  spawnBalloon();
  /* 처음 풍선들은 화면 중간쯤에서 시작 */
  balloons.forEach(function (b, i) {
    b.y = game.clientHeight - 190 - i * 150;
  });
  lastTs = performance.now();
  if (rafId) cancelAnimationFrame(rafId);
  rafId = requestAnimationFrame(loop);
}
/* 게임 종료: 남은 풍선 전부 터뜨리고 결과 카드 표시 */
function endGame() {
  state = 'ended';
  remaining = 0;
  updateHud();
  comboEl.classList.remove('show');
  /* 남은 풍선도 시원하게 전부 터뜨리기 */
  balloons.slice().forEach(function (b) {
    burst(b.x + b.size / 2, b.y + b.h / 2, b.color, b.color2, false);
    removeBalloon(b);
  });
  endSound();
  if (navigator.vibrate) navigator.vibrate([20, 40, 20]);
  const grade =
    score >= 650
      ? '한풀이 달인'
      : score >= 480
        ? '풍선 사냥꾼'
        : score >= 320
          ? '톡톡 전문가'
          : score >= 160
            ? '스트레스 반쯤 날림'
            : '숨 고르기 완료';
  document.getElementById('gradeEl').textContent = grade;
  document.getElementById('finalScore').textContent = score;
  document.getElementById('statPopped').textContent = popped + '개';
  document.getElementById('statCombo').textContent = maxCombo;
  document.getElementById('hanpuriLine').textContent = pick(HANPURI);
  setTimeout(function () {
    endOverlay.hidden = false;
    document.getElementById('retryBtn').focus({ preventScroll: true });
  }, 650);
}
/* 매 프레임 실행: 시간, 배속, 풍선 이동, 새 풍선 등장 */
function loop(ts) {
  if (state !== 'playing') return;
  const dt = Math.min((ts - lastTs) / 1000, 0.05);
  lastTs = ts;
  elapsed += dt;
  remaining -= dt;

  let stageIdx = 0;
  for (let s = 0; s < STAGES.length; s++)
    if (elapsed >= STAGES[s].at) stageIdx = s;
  if (stageIdx !== speedStage) {
    speedStage = stageIdx;
    targetMult = STAGES[stageIdx].mult;
    speedBadge.textContent = '속도 ×' + targetMult.toFixed(1);
    speedBadge.classList.toggle('hot', speedStage >= 2);
    barFill.classList.toggle('hot', speedStage >= 2);
    if (stageIdx > 0) showSpeedToast(stageIdx);
  }
  currentMult += (targetMult - currentMult) * Math.min(1, dt * 5);
  swayT += dt * (0.75 + 0.5 * currentMult);

  const sec = Math.ceil(remaining);
  if (sec !== lastTickSec) {
    lastTickSec = sec;
    if (sec <= 5 && sec >= 1) tickSound();
  }
  if (remaining <= 0) {
    endGame();
    return;
  }

  if (combo > 0) {
    comboTimer -= dt;
    if (comboTimer <= 0) {
      combo = 0;
      updateCombo(false);
    }
  }

  spawnIn -= dt;
  if (spawnIn <= 0) {
    if (balloons.length < 16) spawnBalloon();
    spawnIn = rand(0.85, 1.05) / Math.pow(currentMult, 0.82);
  }

  for (let i = balloons.length - 1; i >= 0; i--) {
    const b = balloons[i];
    b.y -= b.speed * currentMult * dt;
    place(b, swayT);
    if (b.y + b.h < -70) {
      removeBalloon(b);
      if (combo > 0) {
        combo = 0;
        updateCombo(false);
      }
    }
  }
  updateHud();
  rafId = requestAnimationFrame(loop);
}

document.getElementById('startBtn').addEventListener('click', startGame);
document.getElementById('retryBtn').addEventListener('click', startGame);
updateHud();
