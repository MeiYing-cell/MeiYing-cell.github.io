import { shore, beachRoute, track, places, clamp, slab, pool, lagoon, PI } from './land.js';

function seaSound() {
  const ctx = new AudioContext();
  const waves = ctx.createGain(),
    volume = ctx.createGain();
  const sample = ctx.createBuffer(2, ctx.sampleRate * 8, ctx.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const stream = sample.getChannelData(channel);
    for (let i = 0; i < stream.length; i++) stream[i] = Math.random() * 2 - 1;
  }
  const source = ctx.createBufferSource();
  source.buffer = sample;
  source.loop = true;
  function noise(freq, level) {
    const band = ctx.createBiquadFilter(),
      gain = ctx.createGain();
    band.type = 'lowpass';
    band.frequency.value = freq;
    gain.gain.value = level;
    source.connect(band).connect(gain);
    return gain;
  }
  noise(320, 0.51).connect(volume);
  noise(1960, 0.36).connect(waves);
  waves.connect(volume);
  volume.gain.value = 0;
  volume.connect(ctx.destination);
  source.start();
  return {
    ctx,
    update(player, enabled, t) {
      const d = Math.max(0, player.z - shore(player.x));
      volume.gain.setTargetAtTime(enabled ? 0.12 + 0.55 * Math.exp(-d * 0.085) : 0, ctx.currentTime, 0.24);
      waves.gain.setTargetAtTime(
        0.29 + 0.7 * (0.5 + 0.5 * Math.sin(0.92 * t + 0.84 * Math.sin(player.x * 0.26))) ** 2,
        ctx.currentTime,
        0.5
      );
    },
  };
}
function chart(canvas, player) {
  const ctx = canvas.getContext('2d');
  const X = (x) => (x + 61) * 6.47,
    Y = (z) => (z + 121) * 2.88;
  ctx.fillStyle = '#376270';
  ctx.fillRect(0, 0, 1020, 504);
  ctx.beginPath();
  ctx.moveTo(-60, 504);
  for (let x = -72; x < 109; x += 0.25) ctx.lineTo(X(x), Y(shore(x)));
  ctx.lineTo(1090, 504);
  ctx.fillStyle = '#77846a';
  ctx.fill();
  ctx.lineWidth = 44;
  ctx.strokeStyle = '#e2c598';
  ctx.stroke();
  ctx.lineWidth = 27;
  ctx.strokeStyle = '#77846a';
  ctx.beginPath();
  for (let x = -72; x < 109; x += 0.25) ctx.lineTo(X(x), Y(shore(x) + 6));
  ctx.stroke();
  ctx.strokeStyle = '#ffffff33';
  ctx.lineWidth = 2;
  for (let i = 1; i <= 6; i++) {
    ctx.beginPath();
    for (let x = -72; x < 109; x += 0.25) ctx.lineTo(X(x), Y(shore(x) - 7 * i));
    ctx.stroke();
  }
  ctx.fillStyle = '#283e38';
  ctx.fillRect(X(-16), Y(27), 207, 66);
  ctx.fillStyle = '#a89a7c';
  ctx.fillRect(X(-15), Y(32), 193, 22);
  ctx.fillStyle = '#668995';
  ctx.fillRect(X(-14.4), Y(27), 78, 12);
  for (const [x, z] of [lagoon, pool]) {
    ctx.beginPath();
    ctx.ellipse(X(x), Y(z), 20, 7, -0.1, 0, 2 * PI);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.moveTo(X(0), Y(32));
  for (let z = 27; z >= 3; z -= 0.25) ctx.lineTo(X(track(z)), Y(z));
  for (let x = 1; x <= slab[0]; x += 0.5) ctx.lineTo(X(x), Y(beachRoute(x)));
  ctx.setLineDash([7, 7]);
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#fff8d9';
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 30px sans-serif';
  // Offset labels from the path so the current heading never covers a stop.
  const offsets = [
    [-59, 0],
    [-39, -44],
    [0, -51],
    [0, -53],
    [58, -38],
    [64, 5],
    [-68, 2],
    [1, 12],
  ];
  places.forEach(([, , x, z], i) => {
    const cx = X(x) + offsets[i][0],
      cy = Y(z) + offsets[i][1];
    ctx.beginPath();
    ctx.moveTo(X(x), Y(z));
    ctx.lineTo(cx, cy);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#fff3de';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, 25, 0, 2 * PI);
    ctx.fillStyle = '#fcf3dd';
    ctx.fill();
    ctx.fillStyle = '#213631';
    ctx.fillText(String(i + 1), cx, cy + 1);
  });
  ctx.save();
  ctx.translate(X(player.x), Y(player.z));
  ctx.rotate(player.heading);
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'white';
  ctx.fillStyle = '#d96332';
  ctx.beginPath();
  ctx.moveTo(0, -28);
  ctx.lineTo(-14, 10);
  ctx.lineTo(0, 4);
  ctx.lineTo(14, 10);
  ctx.closePath();
  ctx.stroke();
  ctx.fill();
  ctx.restore();
}
function controlList(list, touch, canLock, tr) {
  function row(label, input) {
    const term = document.createElement('dt');
    const detail = document.createElement('dd');
    term.textContent = label;
    if (Array.isArray(input)) {
      for (const key of input) {
        const cap = document.createElement('kbd');
        cap.textContent = key;
        detail.append(cap);
      }
    } else detail.textContent = input;
    list.append(term, detail);
  }
  if (touch) {
    row(tr('移动', 'Move'), tr('左侧摇杆', 'Left joystick'));
    row(tr('转动视角', 'Look around'), tr('拖动画面', 'Drag the scene'));
    row(tr('前往其他地点', 'Travel'), tr('轻点地图', 'Tap the map'));
    row(tr('坐下看海', 'Sit by the sea'), tr('轻点平岩上的提示', 'Tap Sit at Sunset rock'));
    row(tr('隐藏或恢复界面', 'Toggle controls'), tr('轻点画面', 'Tap the scene'));
    return;
  }
  row(tr('移动', 'Move'), ['W', 'A', 'S', 'D']);
  row(tr('快走', 'Walk faster'), ['Shift']);
  if (canLock) {
    row(tr('鼠标自由转向', 'Mouse look'), tr('单击画面', 'Click the scene'));
    row(tr('释放鼠标', 'Release mouse'), ['Esc']);
  } else row(tr('转动视角', 'Look around'), tr('按住左键拖动', 'Click and drag'));
  row(tr('低头 / 抬头', 'Look down / up'), ['Q', 'E']);
  row(tr('打开地图', 'Open map'), ['M']);
  row(tr('在平岩坐下 / 起身', 'Sit at Sunset rock'), ['F']);
  row(tr('隐藏或恢复界面', 'Toggle controls'), ['H']);
  row(tr('展开或收起指南', 'Toggle guide'), ['?']);
}
export function guide({ player, keys, stick, visit, canvas, small, tr, en }) {
  const $ = (id) => document.getElementById(id),
    panel = $('chart'),
    help = $('help'),
    controlsPanel = $('controls'),
    pad = $('pad');
  $('series').textContent = tr('理想生活', 'Ideal Life');
  $('map').querySelector('span').textContent = tr('地图', 'Map');
  panel.querySelector('h2').textContent = tr('海岸地图', 'Coastal map');
  const canLock = typeof canvas.requestPointerLock === 'function';
  const locked = () => document.pointerLockElement === canvas;
  const helpTitle = tr('操作指南', 'Controls');
  $('controlsTitle').textContent = helpTitle;
  help.querySelector('span').textContent = tr('操作', 'Controls');
  title(help, helpTitle);
  title($('closeHelp'), tr('关闭操作指南', 'Close controls'));
  controlList(controlsPanel.querySelector('dl'), small, canLock, tr);
  function showControls(open) {
    if (open) {
      scenery(false);
      dismiss();
    } else if (controlsPanel.contains(document.activeElement)) help.focus({ preventScroll: true });
    controlsPanel.hidden = !open;
    if (open) controlsPanel.scrollTop = 0;
    help.setAttribute('aria-expanded', String(open));
  }
  help.onclick = () => showControls(controlsPanel.hidden);
  $('closeHelp').onclick = () => showControls(false);
  const drag = tr('拖动转向', 'Drag to look');
  const mouse = canLock ? tr('点击画面用鼠标转向', 'Click to look around') : drag;
  const controls = small
    ? tr('左手移动 · 拖动画面转向', 'Joystick to move · Drag to look')
    : mouse + tr(' · WASD 移动 · M 地图 · ? 操作', ' · WASD to move · M for map · ? for controls');
  const unlock = tr('Esc 释放鼠标', 'Esc to release the mouse');
  panel.querySelector('small').textContent =
    tr(
      '点选地点直接前往。橙色箭头标记你的位置和朝向。',
      'Pick a stop to go there. The orange arrow shows your position and direction.'
    ) +
    '  ' +
    controls +
    (small
      ? tr('。轻点画面隐藏或恢复界面。', ' · Tap the scene to toggle the controls.')
      : (canLock ? ' · ' + unlock : '') + tr(' · H 隐藏或恢复界面', ' · H to toggle the controls'));
  const hint = $('hint');
  if (small) hint.style.whiteSpace = 'normal';
  let hintTimer;
  function dismiss() {
    hint.classList.add('fade');
  }
  function showHint(text, duration = 4000) {
    if (!controlsPanel.hidden) return;
    clearTimeout(hintTimer);
    hint.textContent = text;
    hint.classList.remove('fade');
    hintTimer = setTimeout(dismiss, duration);
  }
  showHint(controls, 8000);
  function title(el, label) {
    el.title = el.ariaLabel = label;
  }
  title(canvas, small ? controls : canLock ? mouse + ' · ' + unlock : drag);
  title(document.querySelector('.back'), tr('返回理想生活图集', 'Return to Ideal Life'));
  title($('map'), tr('海岸地图', 'Coastal map'));
  title($('close'), tr('关闭地图', 'Close map'));
  title($('sound'), tr('海浪声', 'Wave sounds'));
  let audio,
    sound = false,
    timer;
  $('sound').onclick = async () => {
    try {
      audio ??= seaSound();
      await audio.ctx.resume();
      clearTimeout(timer);
      sound = !sound;
      $('sound').setAttribute('aria-pressed', String(sound));
      if (!sound) {
        audio.update(player, false, 0);
        timer = setTimeout(() => audio.ctx.suspend(), 900);
      }
    } catch {
      $('sound').hidden = true;
    }
  };
  if (!document.fullscreenEnabled) $('full').hidden = true;
  function fullLabel() {
    title($('full'), document.fullscreenElement ? tr('退出全屏', 'Exit fullscreen') : tr('全屏', 'Fullscreen'));
  }
  fullLabel();
  document.addEventListener('fullscreenchange', fullLabel);
  $('full').onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      $('full').hidden = true;
    }
  };
  const buttons = places.map((entry, i) => {
    const b = document.createElement('button');
    const num = document.createElement('b');
    num.textContent = '0' + (i + 1);
    b.append(num, entry[en ? 1 : 0]);
    b.onclick = () => {
      visit(i);
      panel.close();
      canvas.focus();
    };
    $('stops').append(b);
    return b;
  });
  function scenery(only) {
    if (only) {
      showControls(false);
      release();
      dismiss();
      canvas.focus();
    }
    document.body.classList.toggle('scenery', only);
  }
  const toggleScenery = () => scenery(!document.body.classList.contains('scenery'));
  function openMap() {
    showControls(false);
    scenery(false);
    if (panel.open) {
      panel.close();
      return;
    }
    clear();
    dismiss();
    chart($('plan').querySelector('canvas'), player);
    buttons.forEach((b, i) =>
      b.setAttribute('aria-current', String(places[i][en ? 1 : 0] === $('place').textContent))
    );
    panel.showModal();
  }
  $('map').onclick = openMap;
  $('close').onclick = () => panel.close();
  panel.onclick = (e) => {
    const r = panel.getBoundingClientRect();
    if (
      e.target === panel &&
      (e.clientX < r.left || e.clientY < r.top || e.clientX > r.right || e.clientY > r.bottom)
    )
      panel.close();
  };
  panel.onclose = () => canvas.focus();
  let looking, walking;
  function release() {
    stick.x = stick.y = 0;
    walking = null;
    pad.firstElementChild.style.transform = '';
  }
  function clear() {
    keys.clear();
    release();
    looking = null;
    if (locked()) document.exitPointerLock();
  }
  document.addEventListener('coast-failure', clear);
  window.addEventListener('blur', clear);
  window.addEventListener('pagehide', () => {
    clear();
    audio?.ctx.suspend();
  });
  document.addEventListener('visibilitychange', () => {
    clear();
    if (sound) {
      if (document.hidden) audio.ctx.suspend();
      else audio.ctx.resume();
    }
  });
  window.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.code === 'KeyM' && !e.repeat) {
      openMap();
      return;
    }
    if (panel.open) return;
    if (e.code === 'Slash' || e.key === '?' || e.key === '？') {
      e.preventDefault();
      if (!e.repeat) showControls(controlsPanel.hidden);
      return;
    }
    if (e.code === 'KeyH' && !e.repeat) {
      toggleScenery();
      return;
    }
    if (e.code === 'Escape') {
      showControls(false);
      scenery(false);
    }
    if (locked() && (e.code === 'Escape' || e.code === 'Tab')) clear();
    if (e.code === 'KeyF' && !e.repeat && !$('sit').hidden) {
      $('sit').click();
      return;
    }
    if (/^(Key[WASDQE]|ShiftLeft|ShiftRight|Arrow(Up|Down|Left|Right))$/.test(e.code)) {
      e.preventDefault();
      keys.add(e.code);
      if (!locked()) dismiss();
    }
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  function turn(dx, dy) {
    const rate = 2.15 / Math.min(750, innerHeight, innerWidth);
    player.heading += dx * rate;
    player.pitch = clamp(player.pitch - dy * rate, -1.15, 1.21);
  }
  function lockFailed() {
    if (!locked() && !panel.open)
      showHint(tr('未能锁定鼠标，按住左键拖动转向', 'Mouse capture unavailable. Drag to look.'));
  }
  document.addEventListener('pointerlockerror', lockFailed);
  document.addEventListener('pointerlockchange', () => {
    looking = null;
    if (locked()) {
      if (panel.open || document.hidden || !$('loading').hidden) {
        document.exitPointerLock();
        return;
      }
      canvas.focus();
      showHint(unlock + tr(' · M 地图 · ? 操作', ' · M for map · ? for controls'));
    } else {
      keys.clear();
      scenery(false);
      if (!panel.open) showHint(mouse, 2500);
    }
  });
  // Locked mouse coordinates stay fixed. Only relative motion changes the view.
  document.addEventListener('mousemove', (e) => {
    if (locked() && !panel.open) turn(e.movementX, e.movementY);
  });
  canvas.onpointerdown = (e) => {
    if (locked() || looking || e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    looking = { id: e.pointerId, x: e.clientX, y: e.clientY, travel: 0 };
    dismiss();
  };
  canvas.onpointermove = (e) => {
    if (locked() || looking?.id !== e.pointerId) return;
    const dx = e.clientX - looking.x,
      dy = e.clientY - looking.y;
    looking.travel += Math.hypot(dx, dy);
    turn(dx, dy);
    looking.x = e.clientX;
    looking.y = e.clientY;
  };
  canvas.onpointerup = async (e) => {
    if (e.pointerId !== looking?.id || looking.travel >= 4 || walking != null) return;
    if (e.pointerType !== 'mouse') return controlsPanel.hidden ? toggleScenery() : showControls(false);
    if (!canLock) return showHint(drag);
    try {
      await canvas.requestPointerLock();
    } catch {
      lockFailed();
    }
  };
  canvas.onlostpointercapture = (e) => {
    if (e.pointerId === looking?.id) looking = null;
  };
  function moveStick(e) {
    if (e.pointerId !== walking) return;
    const rect = pad.getBoundingClientRect();
    const dx = e.clientX - rect.x - rect.width / 2,
      dy = e.clientY - rect.y - rect.height / 2;
    const unit = Math.max(35, Math.hypot(dx, dy));
    stick.x = dx / unit;
    stick.y = dy / unit;
    pad.firstElementChild.style.transform = 'translate(' + stick.x * 34 + 'px,' + stick.y * 34 + 'px)';
  }
  pad.onpointerdown = (e) => {
    if (walking != null) return;
    pad.setPointerCapture(e.pointerId);
    walking = e.pointerId;
    moveStick(e);
    dismiss();
  };
  pad.onpointermove = moveStick;
  pad.onlostpointercapture = release;
  let lastAudio = 0;
  return function update(seated, time, canSit) {
    if (sound && time - lastAudio > 0.12) {
      audio.update(player, true, time);
      lastAudio = time;
    }
    const sit = $('sit');
    if (canSit) {
      dismiss();
      const action = seated ? tr('起身', 'Stand up') : tr('坐下看海', 'Sit by the sea');
      const label = locked() ? 'F · ' + action : action;
      if (sit.textContent !== label) sit.textContent = label;
    }
    sit.hidden = !canSit;
  };
}
