const ROWS = 5;
const COLS = 9;
const CELL = () => document.querySelector(".cell")?.getBoundingClientRect().width || 80;

const PLANTS = {
  sunflower: { name: "向日葵", cost: 50, hp: 120, sunEvery: 7000 },
  peashooter: { name: "豌豆射手", cost: 100, hp: 150, shootEvery: 1450 },
};

const state = {
  sun: 150,
  selectedPlant: "sunflower",
  running: false,
  over: false,
  startedAt: 0,
  lastTick: 0,
  lastSkySun: 0,
  nextZombieAt: 6000,
  spawned: 0,
  totalZombies: 18,
  plants: [],
  zombies: [],
  peas: [],
  suns: [],
};

const lawn = document.getElementById("lawn");
const skyLayer = document.getElementById("skyLayer");
const sunCount = document.getElementById("sunCount");
const waveStatus = document.getElementById("waveStatus");
const gameClock = document.getElementById("gameClock");
const messageLine = document.getElementById("messageLine");
const startButton = document.getElementById("startButton");
const resetButton = document.getElementById("resetButton");
const seedButtons = [...document.querySelectorAll(".seed")];

let rafId = 0;
let idSeq = 1;

function init() {
  lawn.innerHTML = "";
  for (let row = 0; row < ROWS; row += 1) {
    for (let col = 0; col < COLS; col += 1) {
      const cell = document.createElement("button");
      cell.className = "cell";
      cell.type = "button";
      cell.dataset.row = row;
      cell.dataset.col = col;
      cell.setAttribute("aria-label", `${row + 1} 行 ${col + 1} 列`);
      cell.addEventListener("click", () => plantAt(row, col));
      lawn.appendChild(cell);
    }
  }

  seedButtons.forEach((button) => {
    button.addEventListener("click", () => selectPlant(button.dataset.plant));
  });
  startButton.addEventListener("click", startGame);
  resetButton.addEventListener("click", resetGame);
  updateHud();
  render();
}

function selectPlant(type) {
  state.selectedPlant = type;
  seedButtons.forEach((button) => button.classList.toggle("selected", button.dataset.plant === type));
  say(`已选择${PLANTS[type].name}。`);
}

function startGame() {
  if (state.running || state.over) return;
  state.running = true;
  state.startedAt = performance.now();
  state.lastTick = state.startedAt;
  state.lastSkySun = state.startedAt;
  state.nextZombieAt = 6000;
  say("僵尸正在靠近，开始防守。");
  rafId = requestAnimationFrame(tick);
}

function resetGame() {
  cancelAnimationFrame(rafId);
  Object.assign(state, {
    sun: 150,
    selectedPlant: "sunflower",
    running: false,
    over: false,
    startedAt: 0,
    lastTick: 0,
    lastSkySun: 0,
    nextZombieAt: 6000,
    spawned: 0,
    plants: [],
    zombies: [],
    peas: [],
    suns: [],
  });
  selectPlant("sunflower");
  say("已重开，选择植物后点击草坪格子种植。");
  updateHud();
  render();
}

function plantAt(row, col) {
  if (state.over) return;
  const plantType = state.selectedPlant;
  const data = PLANTS[plantType];
  if (state.plants.some((plant) => plant.row === row && plant.col === col)) {
    say("这个格子已经有植物了。");
    return;
  }
  if (state.sun < data.cost) {
    say(`阳光不足，${data.name}需要 ${data.cost} 点阳光。`);
    return;
  }

  state.sun -= data.cost;
  state.plants.push({
    id: idSeq++,
    type: plantType,
    row,
    col,
    hp: data.hp,
    maxHp: data.hp,
    lastShot: 0,
    lastSun: performance.now(),
  });
  say(`种下${data.name}。`);
  updateHud();
  render();
}

function tick(now) {
  if (!state.running || state.over) return;
  const dt = Math.min(40, now - state.lastTick);
  state.lastTick = now;
  const elapsed = now - state.startedAt;

  spawnZombies(elapsed);
  updatePlants(now);
  updateZombies(dt, now);
  updatePeas(dt);
  updateSuns(dt);
  cleanup();
  checkEnd();
  updateHud(now);
  render();

  if (state.running && !state.over) {
    rafId = requestAnimationFrame(tick);
  }
}

function spawnZombies(elapsed) {
  if (state.spawned >= state.totalZombies || elapsed < state.nextZombieAt) return;
  const row = Math.floor(Math.random() * ROWS);
  const strength = 1 + Math.floor(state.spawned / 6) * 0.22;
  state.zombies.push({
    id: idSeq++,
    row,
    x: COLS * CELL() + CELL() * 0.48,
    hp: 180 * strength,
    maxHp: 180 * strength,
    speed: (0.1 + Math.random() * 0.035 + state.spawned * 0.003) / 1000,
    damageEvery: 760,
    lastDamage: 0,
    targetPlantId: null,
  });
  state.spawned += 1;
  const interval = Math.max(1100, 3300 - state.spawned * 95);
  state.nextZombieAt = elapsed + interval;
}

function updatePlants(now) {
  for (const plant of state.plants) {
    if (plant.type === "sunflower" && now - plant.lastSun >= PLANTS.sunflower.sunEvery) {
      plant.lastSun = now;
      addSun(cellCenterX(plant.col), cellCenterY(plant.row) - CELL() * 0.22, false);
    }

    if (plant.type === "peashooter" && now - plant.lastShot >= PLANTS.peashooter.shootEvery) {
      const hasTarget = state.zombies.some((zombie) => zombie.row === plant.row && zombie.x > cellCenterX(plant.col));
      if (hasTarget) {
        plant.lastShot = now;
        state.peas.push({
          id: idSeq++,
          row: plant.row,
          x: cellCenterX(plant.col) + CELL() * 0.23,
          y: cellCenterY(plant.row) - CELL() * 0.08,
          damage: 32,
          speed: 230 / 1000,
        });
      }
    }
  }

  if (now - state.lastSkySun > 9500) {
    state.lastSkySun = now;
    addSun(Math.random() * (COLS - 1) * CELL() + CELL() * 0.5, -20, true);
  }
}

function updateZombies(dt, now) {
  for (const zombie of state.zombies) {
    const plant = findPlantInFront(zombie);
    zombie.targetPlantId = plant?.id || null;
    if (plant) {
      if (now - zombie.lastDamage >= zombie.damageEvery) {
        zombie.lastDamage = now;
        plant.hp -= 24;
        plant.hurt = now;
      }
    } else {
      zombie.x -= zombie.speed * dt * CELL();
    }
  }
}

function updatePeas(dt) {
  for (const pea of state.peas) {
    pea.x += pea.speed * dt;
    const target = state.zombies
      .filter((zombie) => zombie.row === pea.row && zombie.x > pea.x - CELL() * 0.15)
      .sort((a, b) => a.x - b.x)[0];

    if (target && Math.abs(target.x - pea.x) < CELL() * 0.24) {
      target.hp -= pea.damage;
      pea.hit = true;
    }
  }
}

function updateSuns(dt) {
  for (const sun of state.suns) {
    if (sun.falling) {
      sun.y = Math.min(sun.targetY, sun.y + dt * 0.045);
      if (sun.y >= sun.targetY) sun.falling = false;
    }
    sun.life -= dt;
  }
}

function cleanup() {
  state.plants = state.plants.filter((plant) => plant.hp > 0);
  state.zombies = state.zombies.filter((zombie) => zombie.hp > 0);
  state.peas = state.peas.filter((pea) => !pea.hit && pea.x < COLS * CELL() + 80);
  state.suns = state.suns.filter((sun) => sun.life > 0);
}

function checkEnd() {
  if (state.zombies.some((zombie) => zombie.x < -CELL() * 0.08)) {
    state.over = true;
    state.running = false;
    say("失败：僵尸闯进了房子。点击重开再试一次。");
    return;
  }

  if (state.spawned >= state.totalZombies && state.zombies.length === 0) {
    state.over = true;
    state.running = false;
    say("胜利：所有僵尸都被清理了。");
  }
}

function findPlantInFront(zombie) {
  return state.plants.find((plant) => {
    if (plant.row !== zombie.row) return false;
    const plantX = cellCenterX(plant.col);
    return zombie.x > plantX - CELL() * 0.34 && zombie.x < plantX + CELL() * 0.46;
  });
}

function addSun(x, y, falling) {
  const targetY = falling ? (Math.floor(Math.random() * ROWS) + 0.55) * CELL() : y;
  const sun = { id: idSeq++, x, y, targetY, falling, life: 9000 };
  state.suns.push(sun);
}

function collectSun(id) {
  const sun = state.suns.find((item) => item.id === id);
  if (!sun) return;
  state.sun += 25;
  sun.life = 0;
  say("收集了 25 点阳光。");
  updateHud();
  render();
}

function render() {
  document.querySelectorAll(".plant,.zombie,.pea,.sun").forEach((node) => node.remove());

  for (const plant of state.plants) {
    const el = document.createElement("div");
    el.className = `plant ${plant.type}`;
    if (plant.hurt && performance.now() - plant.hurt < 180) el.classList.add("damage");
    el.style.left = `${cellCenterX(plant.col)}px`;
    el.style.top = `${cellCenterY(plant.row)}px`;
    lawn.appendChild(el);
  }

  for (const pea of state.peas) {
    const el = document.createElement("div");
    el.className = "pea";
    el.style.left = `${pea.x}px`;
    el.style.top = `${pea.y}px`;
    lawn.appendChild(el);
  }

  for (const zombie of state.zombies) {
    const el = document.createElement("div");
    el.className = `zombie ${zombie.targetPlantId ? "attack" : ""}`;
    el.style.left = `${zombie.x}px`;
    el.style.top = `${cellCenterY(zombie.row)}px`;
    const hp = document.createElement("div");
    hp.className = "healthbar";
    hp.innerHTML = `<span style="width:${Math.max(0, (zombie.hp / zombie.maxHp) * 100)}%"></span>`;
    el.appendChild(hp);
    lawn.appendChild(el);
  }

  for (const sun of state.suns) {
    const el = document.createElement("button");
    el.className = "sun";
    el.type = "button";
    el.style.left = `${sun.x}px`;
    el.style.top = `${sun.y}px`;
    el.addEventListener("click", () => collectSun(sun.id));
    lawn.appendChild(el);
  }
}

function updateHud(now = performance.now()) {
  sunCount.textContent = state.sun;
  seedButtons.forEach((button) => {
    button.classList.toggle("disabled", state.sun < PLANTS[button.dataset.plant].cost);
  });
  const wave = Math.min(state.spawned + 1, state.totalZombies);
  waveStatus.textContent = state.over
    ? state.zombies.length ? "防线失守" : "关卡胜利"
    : state.running
      ? `僵尸 ${state.spawned}/${state.totalZombies}`
      : `第 ${wave} 波准备中`;

  const seconds = state.startedAt ? Math.floor((now - state.startedAt) / 1000) : 0;
  gameClock.textContent = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

function say(text) {
  messageLine.textContent = text;
}

function cellCenterX(col) {
  return col * CELL() + CELL() / 2;
}

function cellCenterY(row) {
  return row * CELL() + CELL() / 2;
}

init();
