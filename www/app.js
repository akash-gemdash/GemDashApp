// --- GLOBAL STATE AND DEFINITIONS ---

// Global Match State (Made global for ability handlers)
let specialUses; 
let mysticShieldCooldown;
let mysticShieldActive;
let matchInterval;
window.matchEnemy = null;
window.matchPlayers = [];

// Game state (persisted)
let state = {
    ec: 500,
    diamonds: 0,
    wins: 0,
    matchesPlayed: 0,
    bandages: 15,
    medkits: 1,
    chests: 0,
    selectedSlots: [null, null, null],
    owned: {
        // Initial 3 owned characters
        'knight': { level: 1, fragments: 0 },
        'archer': { level: 1, fragments: 0 },
        'medic':  { level: 1, fragments: 0 }
    },
    lastDailyClaim: null,
};

// Character Data (The full 30 character roster)
const CHARACTERS = [
    { id:'knight', name:'Knight', type:'Melee', atk:18, def:16, spd:8, color:['#6ec6ff','#ffb86b'], special:'Neon Slash' },
    { id:'archer', name:'Archer', type:'Ranged', atk:20, def:8, spd:12, color:['#9ad4ff','#ff8ff6'], special:'Overload Volley' },
    { id:'medic', name:'Medic', type:'Support', atk:8, def:12, spd:14, color:['#ffd166','#b6ffb2'], special:'Nano Heal' },
    // ... (Placeholder for 27 more unique characters)
    { id:'rogue', name:'Rogue-Bot', type:'Stealth', atk:14, def:10, spd:16, color:['#c6ffb2','#7cf7c4'], special:'Phase Cloak' },
    { id:'tank', name:'Titan-Core', type:'Tank', atk:12, def:24, spd:6, color:['#ff9a9a','#ff7a7a'], special:'Shockwave' },
    { id:'wizard', name:'Wizard', type:'Ranged', atk:24, def:6, spd:10, color:['#b600ff','#00d4ff'], special:'Fireball' },
    // NOTE: In a real app, you would define the remaining 24 characters here!
];


// --- UTILITY FUNCTIONS ---
const id = (el) => document.getElementById(el);
const openScreen = (screenId) => {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    id(screenId).classList.add('active');
    // Call specific render functions when opening screens
    if (screenId === 'barracksScreen') renderBarracksRoster();
    if (screenId === 'treasureHallScreen') renderTreasureHall();
    if (screenId === 'leaguesScreen') renderLeaguesScreen();
    if (screenId === 'matchScreen') startMatchSimulation();
};

const addLog = (msg) => {
    const log = id('matchLog');
    if (!log) return;
    log.innerHTML = `[${new Date().toLocaleTimeString()}]: ${msg}<br>` + log.innerHTML;
    log.scrollTop = 0;
};

// --- SAVE/LOAD ---
const saveState = () => localStorage.setItem('gemDashState', JSON.stringify(state));
const loadState = () => {
    const saved = localStorage.getItem('gemDashState');
    if (saved) {
        // Merge saved data, keeping new keys if necessary
        Object.assign(state, JSON.parse(saved));
        // Ensure starting characters are always owned
        if (!state.owned['knight']) state.owned['knight'] = { level: 1, fragments: 0 };
    }
};

// --- UI UPDATES ---
const updateUI = () => {
    id('diamondCount').innerHTML = `<i class="fas fa-gem" style="color: var(--safe);"></i> ${state.diamonds}`;
    id('ecCount').innerHTML = `<i class="fas fa-bolt" style="color: var(--accent);"></i> ${state.ec}`;
    saveState();
};


// --- MATCH SIMULATION CORE ---

function startMatchSimulation() {
    // 1. INITIALIZE & RESET MATCH STATE
    if(matchInterval) clearInterval(matchInterval); // Clear old interval

    // Reset ability uses and cooldowns (Made global earlier)
    specialUses = 1;
    mysticShieldCooldown = 0;
    mysticShieldActive = 0;
    
    id('specialMoveBtn').innerText = 'GEM BLITZ (1/GAME)';
    id('specialMoveBtn').disabled = false;
    id('abilityMystic').innerText = 'MYSTIC SHIELD';
    id('abilityMystic').disabled = false;

    // 2. PLAYER & ENEMY SETUP
    const players = state.selectedSlots
        .filter(slot => slot !== null)
        .map(slot => ({ ...slot, hp: 100, cds: 0 })); // Reset HP for match

    // Dynamic AI Scaling (Level based on Diamonds)
    const totalDiamonds = state.diamonds;
    let aiLevel = Math.max(1, Math.floor(totalDiamonds / 5) + 1); 
    aiLevel = Math.min(aiLevel, 99); 
    const isGauntlet = (aiLevel === 78);
    
    let baseHP = 60 + aiLevel * 4;
    let baseATK = 8 + aiLevel * 1.2;
    let speedFactor = 1.0 + aiLevel * 0.005;

    if (isGauntlet) {
        baseHP *= 2.5;
        baseATK *= 1.8;
        addLog('--- WARNING: GUARDIAN GAUNTLET ACTIVE! ---');
    }

    const enemy = { 
        name: isGauntlet ? 'GUARDIAN' : 'AI-Lvl' + aiLevel,
        x: 220, y: 60, 
        hp: Math.round(baseHP), atk: Math.round(baseATK), 
        speed: speedFactor, maxHp: Math.round(baseHP),
        cds: 0 // Cooldown
    };

    // Make units globally accessible for ability handlers
    window.matchEnemy = enemy;
    window.matchPlayers = players; 
    let timeLeft = 60;


    // 3. RENDER FUNCTION (Called every tick)
    const renderUnits = () => {
        const unitsContainer = id('matchUnits');
        unitsContainer.innerHTML = '';

        [...players, enemy].forEach(p => {
            if (p.hp > 0) {
                const e = document.createElement('div');
                e.className = `unit ${p.name.includes('AI') ? 'enemy' : ''}`;
                e.setAttribute('data-char', p.id || 'enemy');
                e.style.transform = `translate(${p.x}px, ${p.y}px)`;
                
                const currentHP = Math.max(0, Math.round(p.hp));
                const maxHP = p.maxHp || 100;
                const hpPercent = Math.max(6, Math.min(100, (currentHP / maxHP) * 100));

                e.innerHTML = `
                    <div class="hpbar" style="width:${hpPercent}%"></div>
                `;
                unitsContainer.appendChild(e);
            }
        });
    };

    // 4. THE MATCH INTERVAL (Game Loop)
    matchInterval = setInterval(() => {
        timeLeft -= 1;
        
        // --- GOLDEN RUSH CHECK ---
        const isGoldenRush = timeLeft <= 15 && timeLeft > 0;
        let damageMultiplier = isGoldenRush ? 1.5 : 1.0;
        
        // Update timer display
        id('matchTimer').innerText = `${timeLeft}`;
        if (isGoldenRush) id('matchTimer').style.color = 'var(--gold)';
        else id('matchTimer').style.color = '#333';
        id('goldenRush').innerText = isGoldenRush ? 'Active' : 'No';

        // --- PLAYER ACTIONS (Attack nearest) ---
        players.forEach(p => { 
            if (p.hp > 0) {
                p.cds = Math.max(0, p.cds - 1);

                if (p.cds <= 0) {
                    const dist = Math.hypot(p.x - enemy.x, p.y - enemy.y);
                    if (dist < 160 && enemy.hp > 0) { 
                        const dmg = Math.max(4, Math.round((p.atk + (p.level * 2)) * (0.7 + Math.random() * 0.6) * damageMultiplier)); 
                        enemy.hp -= dmg; 
                        addLog(`${p.name} hit ${enemy.name} -${dmg}`);
                        p.cds = 5; // Attack cooldown
                    }
                }
            }
        });

        // --- ENEMY ACTIONS (Attack random player) ---
        if (enemy.hp > 0) {
            enemy.cds = Math.max(0, enemy.cds - enemy.speed * 0.9);
            if (enemy.cds <= 0) {
                const livePlayers = players.filter(p => p.hp > 0);
                if (livePlayers.length > 0) {
                    const target = livePlayers[Math.floor(Math.random() * livePlayers.length)];
                    
                    let dmg = Math.max(3, Math.round(enemy.atk * (0.7 + Math.random() * 0.6) * damageMultiplier));
                    
                    // Mystic Shield Reduction
                    if (mysticShieldActive > 0) {
                        dmg = Math.round(dmg * 0.5); 
                        addLog(`🛡️ Shield Blocked Damage!`);
                    }

                    target.hp -= dmg;
                    addLog(`${enemy.name} hit ${target.name} -${dmg}`);
                    enemy.cds = 10; // Enemy attack cooldown
                }
            }
        }
        
        // --- TICK DOWN ABILITY BUFFS/COOLDOWNS ---
        if (mysticShieldCooldown > 0) mysticShieldCooldown -= 1;
        if (mysticShieldActive > 0) mysticShieldActive -= 1;

        // Update ability button states
        if (mysticShieldCooldown > 0) {
            id('abilityMystic').innerText = `CD: ${Math.ceil(mysticShieldCooldown)}`;
            id('abilityMystic').disabled = true;
        } else {
            id('abilityMystic').innerText = 'MYSTIC SHIELD';
            id('abilityMystic').disabled = false;
        }
        if (specialUses <= 0) id('specialMoveBtn').disabled = true;

        // 5. CHECK FOR END OF MATCH
        const allPlayersDead = players.every(p => p.hp <= 0);
        if (allPlayersDead || enemy.hp <= 0 || timeLeft <= 0) {
            endMatch(players, enemy, { timeLeft: timeLeft });
            return;
        }

        renderUnits();
    }, 900);
}


function endMatch(players, enemy, data) {
    if (matchInterval) clearInterval(matchInterval);
    
    let winner = 'timeout';
    if (enemy.hp <= 0) winner = 'player';
    if (players.every(p => p.hp <= 0)) winner = 'enemy';

    state.matchesPlayed += 1;

    if (winner === 'player') {
        state.diamonds += 10;
        state.ec += 50;
        state.chests += 1;
        state.wins += 1;
        addLog('VICTORY! +10 Diamonds, +50 EC, +1 Chest!');
    } else {
        addLog('DEFEAT. Try again!');
    }

    // Reset for next match: Heal players and ensure slots are filled
    players.forEach((p, i) => {
        state.selectedSlots[i] = p.hp > 0 
            ? { ...p, hp: 100 } // Heal survivors
            : null;              // Remove dead
    });
    autoFillSlots();

    updateUI();
    // Go back to the lobby
    setTimeout(() => openScreen('lobbyScreen'), 3000); 
}

// --- ABILITY HANDLERS (Uses global variables) ---

id('specialMoveBtn').addEventListener('click', () => {
    if (specialUses > 0 && window.matchEnemy && window.matchEnemy.hp > 0) {
        const blitzDmg = 150; 
        window.matchEnemy.hp -= blitzDmg;
        specialUses = 0; 
        addLog(`✨ GEM BLITZ! Hit ${window.matchEnemy.name} for ${blitzDmg} DMG!`);
        id('specialMoveBtn').innerText = '0/GAME';
        id('specialMoveBtn').disabled = true;
    }
});

id('abilityMystic').addEventListener('click', () => {
    if (mysticShieldCooldown <= 0) {
        mysticShieldActive = 5; // 5 ticks active
        mysticShieldCooldown = 15; // 15 ticks cooldown
        addLog('🛡️ MYSTIC SHIELD ACTIVATED! (50% DEF for 5 ticks)');
    }
});


// --- LOBBY/BARRACKS/SHOP LOGIC ---

function autoFillSlots(){
    const ownedChars = CHARACTERS.filter(c => state.owned[c.id] && state.owned[c.id].level > 0);
    
    for(let i=0;i<3;i++){
        if(!state.selectedSlots[i] || state.selectedSlots[i].hp <= 0) {
            const charToFill = ownedChars[i % ownedChars.length];
            if (charToFill) {
                // Ensure HP is reset to 100 when filling
                state.selectedSlots[i] = {...charToFill, hp:100, level: state.owned[charToFill.id].level};
            }
        }
    }
}

function renderBarracksRoster() {
    // ... (Your barracks rendering logic using CHARACTERS and state.owned) ...
}
function renderTreasureHall() {
    // ... (Your shop rendering logic) ...
}
function renderLeaguesScreen() {
    // ... (Your leagues rendering logic) ...
}

// --- INITIALIZATION ---
window.onload = () => {
    loadState();
    autoFillSlots();
    updateUI();
    // Wire up all screen buttons to the openScreen function
    document.querySelectorAll('[id^="btn"]').forEach(btn => {
        const targetId = btn.id.replace('btn', '').toLowerCase() + 'Screen';
        btn.addEventListener('click', () => openScreen(targetId));
    });

    // Wire up close buttons
    id('barracksScreen').querySelector('.close-x').addEventListener('click', () => openScreen('lobbyScreen'));
    id('treasureHallScreen').querySelector('.close-x').addEventListener('click', () => openScreen('lobbyScreen'));
    id('leaguesScreen').querySelector('.close-x').addEventListener('click', () => openScreen('lobbyScreen'));
};