// 全域變數
let globalZhDict = {};
let currentCards = [];
let playerCard = null;
let enemyCard = null;

// 3D 控制變數
let currentRotation = 0;
let isDragging = false;
let startX = 0;

// 【1. 核心資料與 GraphQL 預載入】
window.onload = initGame;

async function initGame() {
    const statusText = document.getElementById('system-status');
    const drawBtn = document.getElementById('draw-btn');
    statusText.innerText = "正在下載全國中文圖鑑...";

    const graphqlQuery = {
        query: `
        query getPokemonNames {
            pokemon_v2_pokemonspecies(where: {id: {_lte: 1025}}) {
                id
                pokemon_v2_pokemonspeciesnames(where: {language_id: {_in: [4, 12]}}) {
                    name
                }
            }
        }`
    };

    try {
        const response = await fetch('https://beta.pokeapi.co/graphql/v1beta', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(graphqlQuery)
        });
        
        const json = await response.json();
        const speciesList = json.data.pokemon_v2_pokemonspecies;

        // 寫入字典
        speciesList.forEach(species => {
            const names = species.pokemon_v2_pokemonspeciesnames;
            // 優先取陣列中第一個名稱，若無則顯示英文 id
            globalZhDict[species.id] = names.length > 0 ? names[0].name : `No.${species.id}`;
        });

        statusText.innerText = "圖鑑下載完成！請抽取卡牌。";
        drawBtn.disabled = false;
        drawBtn.onclick = drawCards;
    } catch (error) {
        console.error("GraphQL 請求失敗:", error);
        statusText.innerText = "連線失敗，請重新整理頁面。";
    }
}

// 【2. 抽取 5 張卡牌 (不重複屬性)】
async function drawCards() {
    const drawBtn = document.getElementById('draw-btn');
    const statusText = document.getElementById('system-status');
    const carousel = document.getElementById('carousel');
    
    drawBtn.disabled = true;
    statusText.innerText = "正在召喚寶可夢...";
    carousel.innerHTML = "";
    currentCards = [];
    
    let usedTypes = new Set();

    while (currentCards.length < 5) {
        const randomId = Math.floor(Math.random() * 1025) + 1;
        
        try {
            const res = await fetch(`https://pokeapi.co/api/v2/pokemon/${randomId}`);
            const data = await res.json();
            
            // 取得屬性陣列
            const types = data.types.map(t => t.type.name);
            
            // 檢查是否與已存在的屬性重複
            const isDuplicateType = types.some(type => usedTypes.has(type));
            
            if (!isDuplicateType) {
                // 將新屬性加入 Set
                types.forEach(type => usedTypes.add(type));
                
                // 計算數值: hp * 3, attack = attack
                const hpStat = data.stats.find(s => s.stat.name === 'hp').base_stat * 3;
                const atkStat = data.stats.find(s => s.stat.name === 'attack').base_stat;

                currentCards.push({
                    id: data.id,
                    enName: data.name.toUpperCase(),
                    zhName: globalZhDict[data.id] || data.name,
                    img: data.sprites.other['official-artwork'].front_default || data.sprites.front_default,
                    types: types,
                    hp: hpStat,
                    maxHp: hpStat,
                    atk: atkStat
                });
            }
        } catch (err) {
            console.error(`獲取寶可夢 ${randomId} 失敗`, err);
        }
    }

    renderCarousel();
    statusText.innerText = "左右滑動選擇出戰寶可夢！";
}

// 渲染 3D 旋轉舞台
function renderCarousel() {
    const carousel = document.getElementById('carousel');
    const angleStep = 360 / 5; // 5張牌，每張間隔 72 度

    currentCards.forEach((card, index) => {
        const cardDiv = document.createElement('div');
        cardDiv.className = 'card';
        // 使用 translateZ 將卡牌推向 3D 空間邊緣
        cardDiv.style.transform = `rotateY(${index * angleStep}deg) translateZ(300px)`;
        
        cardDiv.innerHTML = `
            <img src="${card.img}" draggable="false">
            <div class="card-title">${card.zhName}</div>
            <div class="card-subtitle">${card.enName}</div>
            <div class="card-types">${card.types.join(' / ')}</div>
            <div class="card-stats">
                <span>HP: ${card.hp}</span>
                <span>ATK: ${card.atk}</span>
            </div>
            <button class="select-btn" onclick="selectCard(${index})">選取</button>
        `;
        carousel.appendChild(cardDiv);
    });
}

// 跨裝置滑動監聽 (滑鼠 + 觸控)
const selectionScreen = document.getElementById('selection-screen');

function handleDragStart(e) {
    if (e.target.tagName === 'BUTTON') return;
    isDragging = true;
    startX = e.type === 'mousedown' ? e.clientX : e.touches[0].clientX;
    document.getElementById('carousel').style.transition = 'none'; // 拖曳時取消動畫延遲
}

function handleDragMove(e) {
    if (!isDragging) return;
    const x = e.type === 'mousemove' ? e.clientX : e.touches[0].clientX;
    const delta = x - startX;
    currentRotation += delta * 0.4; // 旋轉靈敏度
    startX = x;
    document.getElementById('carousel').style.transform = `rotateY(${currentRotation}deg)`;
}

function handleDragEnd() {
    isDragging = false;
}

// 滑鼠事件
selectionScreen.addEventListener('mousedown', handleDragStart);
window.addEventListener('mousemove', handleDragMove);
window.addEventListener('mouseup', handleDragEnd);

// 觸控事件
selectionScreen.addEventListener('touchstart', handleDragStart);
window.addEventListener('touchmove', handleDragMove);
window.addEventListener('touchend', handleDragEnd);

// 【3. 第二階段：準備戰鬥與文字紀錄】
async function selectCard(index) {
    playerCard = { ...currentCards[index] };
    
    document.getElementById('selection-screen').style.display = 'none';
    document.getElementById('system-status').innerText = "為對手抽取寶可夢中...";
    document.getElementById('draw-btn').style.display = 'none';
    
    // 幫對手隨機抽一隻
    const enemyId = Math.floor(Math.random() * 1025) + 1;
    const res = await fetch(`https://pokeapi.co/api/v2/pokemon/${enemyId}`);
    const data = await res.json();
    
    const hpStat = data.stats.find(s => s.stat.name === 'hp').base_stat * 3;
    const atkStat = data.stats.find(s => s.stat.name === 'attack').base_stat;

    enemyCard = {
        id: data.id,
        zhName: globalZhDict[data.id] || data.name,
        img: data.sprites.other['official-artwork'].front_default || data.sprites.front_default,
        types: data.types.map(t => t.type.name),
        hp: hpStat,
        maxHp: hpStat,
        atk: atkStat
    };

    // 顯示戰鬥畫面
    document.getElementById('battle-screen').style.display = 'block';
    document.getElementById('system-status').innerText = "戰鬥準備就緒！";
    
    updateBattleUI();
    
    document.getElementById('start-battle-btn').onclick = startBattle;
    document.getElementById('reset-btn').onclick = () => location.reload();
}

// 更新戰鬥卡牌介面
function updateBattleUI() {
    const createCardHTML = (card, label) => `
        <div class="card" style="transform: none; position: static; box-shadow: 0 5px 10px rgba(0,0,0,0.5);">
            <div style="font-weight:bold; color:#ef5350; margin-bottom:5px;">【${label}】</div>
            <img src="${card.img}">
            <div class="card-title">${card.zhName}</div>
            <div class="card-stats" style="margin-top: 15px;">
                <span style="color: ${card.hp <= 0 ? 'red' : 'green'}">HP: ${Math.max(0, card.hp)} / ${card.maxHp}</span>
                <span>ATK: ${card.atk}</span>
            </div>
        </div>
    `;

    document.getElementById('player-slot').innerHTML = createCardHTML(playerCard, "我方");
    document.getElementById('enemy-slot').innerHTML = createCardHTML(enemyCard, "敵方");
}

// 輔助函數：停頓製造打擊感
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// 寫入戰鬥日誌
function logMessage(msg) {
    const logBox = document.getElementById('battle-log');
    logBox.innerHTML += `<div class="log-entry">${msg}</div>`;
    logBox.scrollTop = logBox.scrollHeight; // 自動捲動到底部
}

// 回合制戰鬥邏輯
async function startBattle() {
    const startBtn = document.getElementById('start-battle-btn');
    startBtn.style.display = 'none';
    
    const logBox = document.getElementById('battle-log');
    logBox.innerHTML = ""; 
    logMessage(`戰鬥開始！我方 <b>${playerCard.zhName}</b> 對決 敵方 <b>${enemyCard.zhName}</b>！`);
    
    await sleep(1000);

    let round = 1;
    
    // 直到一方 HP 歸零
    while (playerCard.hp > 0 && enemyCard.hp > 0) {
        logMessage(`--- 第 ${round} 回合 ---`);
        await sleep(500);

        // 玩家攻擊 (加入 0.8 ~ 1.2 的亂數浮動)
        let playerDmg = Math.floor(playerCard.atk * (0.8 + Math.random() * 0.4));
        enemyCard.hp -= playerDmg;
        logMessage(`🟢 <b>${playerCard.zhName}</b> 發起攻擊，造成 <span class="dmg-text">${playerDmg}</span> 點傷害！`);
        updateBattleUI();
        await sleep(800);

        if (enemyCard.hp <= 0) {
            logMessage(`💥 敵方 <b>${enemyCard.zhName}</b> 倒下了！`);
            break;
        }

        // 敵方攻擊
        let enemyDmg = Math.floor(enemyCard.atk * (0.8 + Math.random() * 0.4));
        playerCard.hp -= enemyDmg;
        logMessage(`🔴 敵方 <b>${enemyCard.zhName}</b> 反擊，造成 <span class="dmg-text">${enemyDmg}</span> 點傷害！`);
        updateBattleUI();
        await sleep(800);

        if (playerCard.hp <= 0) {
            logMessage(`💥 我方 <b>${playerCard.zhName}</b> 倒下了！`);
            break;
        }

        round++;
    }

    // 判定勝負與解鎖按鈕
    await sleep(500);
    if (playerCard.hp > 0) {
        logMessage(`🏆 <b>戰鬥結束！你獲得了勝利！</b>`);
    } else {
        logMessage(`💀 <b>戰鬥結束！你輸了...</b>`);
    }

    document.getElementById('reset-btn').style.display = 'inline-block';
}