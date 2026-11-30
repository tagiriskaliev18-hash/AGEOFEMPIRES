/* ============================================================================
 * AGE OF EMPIRES III: REMASTERED DEMO — AoE3:DE HUD & Modal Controller
 * Resource ledger, Home City Deck modal, Age-Up Politicians, Selection
 * Inspector, Command Card, Tooltips, Notifications & Victory Ledger.
 * ============================================================================ */
window.AOE3 = window.AOE3 || {};

(function (NS) {
  'use strict';

  class HUDController {
    constructor(app) {
      this.app = app;
      this.lastCmdSignature = '';
      this.idleCycleIdx = 0;
      this.hcOpen = false;
      this.ageModalOpen = false;
      this.helpOpen = false;

      this._cacheElements();
      this._bindStaticButtons();
    }

    _cacheElements() {
      const $ = (id) => document.getElementById(id);
      this.el = {
        titleScreen: $('title-screen'),
        hudRoot: $('hud-root'),
        // Top-left Home City & Age
        hcBtn: $('hc-flag-btn'),
        hcCityName: $('hc-city-name'),
        hcBadge: $('hc-shipment-badge'),
        hcTransit: $('hc-transit-badge'),
        hcXpBar: $('hc-xp-fill'),
        hcXpText: $('hc-xp-text'),
        ageRoman: $('age-roman'),
        ageName: $('age-name'),
        ageProgressWrap: $('age-progress-wrap'),
        ageProgressFill: $('age-progress-fill'),
        // Top-right controls
        clock: $('match-clock'),
        speedBtn: $('btn-speed'),
        pauseBtn: $('btn-pause'),
        soundBtn: $('btn-sound'),
        helpBtn: $('btn-help'),
        menuBtn: $('btn-menu'),
        // Resources
        resFood: $('res-food'),
        resWood: $('res-wood'),
        resCoin: $('res-coin'),
        resPop: $('res-pop'),
        idleBtn: $('btn-idle-settler'),
        idleCount: $('idle-count'),
        expBtn: $('btn-select-explorer'),
        // Selection & Commands
        selTitle: $('sel-title'),
        selSubtitle: $('sel-subtitle'),
        selBody: $('sel-body'),
        cmdGrid: $('cmd-grid'),
        // Tooltip & Notifications
        tooltip: $('hud-tooltip'),
        notifFeed: $('notif-feed'),
        // Modals
        hcModal: $('hc-modal'),
        hcModalTitle: $('hc-modal-title'),
        hcModalSub: $('hc-modal-sub'),
        hcDeckBody: $('hc-deck-body'),
        ageModal: $('age-modal'),
        ageModalTitle: $('age-modal-title'),
        ageModalBody: $('age-modal-body'),
        helpModal: $('help-modal'),
        endModal: $('end-modal'),
        endTitle: $('end-title'),
        endSubtitle: $('end-subtitle'),
        endStats: $('end-stats'),
      };
    }

    _bindStaticButtons() {
      const el = this.el;
      el.hcBtn.addEventListener('click', () => this.toggleHomeCity());
      const camL = document.getElementById('btn-cam-left');
      const camR = document.getElementById('btn-cam-right');
      if (camL) camL.addEventListener('click', () => {
        if (this.app.renderer) this.app.renderer.rotateCamera(Math.PI / 6);
        NS.sound.play('click');
      });
      if (camR) camR.addEventListener('click', () => {
        if (this.app.renderer) this.app.renderer.rotateCamera(-Math.PI / 6);
        NS.sound.play('click');
      });
      el.speedBtn.addEventListener('click', () => {
        const eng = this.app.engine;
        if (!eng) return;
        const speeds = [1.0, 1.5, 2.0];
        const next = speeds[(speeds.indexOf(eng.speed) + 1) % speeds.length];
        eng.speed = next;
        el.speedBtn.textContent = `${next}×`;
        NS.sound.play('click');
      });
      el.pauseBtn.addEventListener('click', () => {
        const eng = this.app.engine;
        if (!eng) return;
        eng.paused = !eng.paused;
        el.pauseBtn.textContent = eng.paused ? '▶' : '❚❚';
        el.pauseBtn.classList.toggle('active', eng.paused);
        NS.sound.play('click');
      });
      el.soundBtn.addEventListener('click', () => {
        NS.sound.setEnabled(!NS.sound.enabled);
        el.soundBtn.textContent = NS.sound.enabled ? '🔊' : '🔇';
        if (NS.sound.enabled) NS.sound.play('click');
      });
      el.helpBtn.addEventListener('click', () => this.toggleHelp());
      el.menuBtn.addEventListener('click', () => this.showTitleScreen());
      el.idleBtn.addEventListener('click', () => this.selectNextIdleSettler());
      el.expBtn.addEventListener('click', () => this.selectExplorer());

      document.querySelectorAll('[data-close-modal]').forEach((btn) => {
        btn.addEventListener('click', () => this.closeAllModals());
      });

      const restartBtn = document.getElementById('btn-restart-match');
      if (restartBtn) {
        restartBtn.addEventListener('click', () => {
          this.closeAllModals();
          this.app.startMatch(this.app.lastMatchOpts);
        });
      }
      const backMenuBtn = document.getElementById('btn-end-menu');
      if (backMenuBtn) {
        backMenuBtn.addEventListener('click', () => {
          this.closeAllModals();
          this.showTitleScreen();
        });
      }
    }

    // -------------------------------------------------------------------------
    // Title / Skirmish Setup Screen
    // -------------------------------------------------------------------------
    initTitleScreen(onStart) {
      let chosenCiv = 'british';
      let chosenDiff = 'medium';

      const civContainer = document.getElementById('civ-picker');
      const renderCivCards = () => {
        civContainer.innerHTML = '';
        Object.values(NS.CIVS).forEach((civ) => {
          const card = document.createElement('button');
          card.type = 'button';
          card.className = 'civ-card' + (civ.id === chosenCiv ? ' selected' : '');
          card.innerHTML = `
            <div class="civ-card-head">
              <span class="civ-swatch" style="background:${civ.color};border-color:${civ.accent}"></span>
              <div>
                <div class="civ-name">${civ.name}</div>
                <div class="civ-meta">Метрополия: ${civ.homeCity} · ${civ.leader}</div>
              </div>
            </div>
            <p class="civ-desc">${civ.desc}</p>
          `;
          card.addEventListener('click', () => {
            chosenCiv = civ.id;
            NS.sound.init();
            NS.sound.play('click');
            renderCivCards();
          });
          civContainer.appendChild(card);
        });
      };
      renderCivCards();

      const diffBtns = document.querySelectorAll('[data-diff]');
      diffBtns.forEach((b) => {
        b.addEventListener('click', () => {
          chosenDiff = b.dataset.diff;
          diffBtns.forEach((x) => x.classList.toggle('selected', x === b));
          NS.sound.init();
          NS.sound.play('click');
        });
      });

      document.getElementById('btn-start-game').addEventListener('click', () => {
        NS.sound.init();
        NS.sound.play('age_up', 0.65);
        this.el.titleScreen.classList.add('hidden');
        this.el.hudRoot.classList.remove('hidden');
        const enemyPool = Object.keys(NS.CIVS).filter((k) => k !== chosenCiv);
        const aiCiv = enemyPool[Math.floor(Math.random() * enemyPool.length)];
        onStart({ playerCiv: chosenCiv, aiCiv, difficulty: chosenDiff });
      });
    }

    showTitleScreen() {
      if (this.app.engine) this.app.engine.paused = true;
      this.closeAllModals();
      this.el.titleScreen.classList.remove('hidden');
      this.el.hudRoot.classList.add('hidden');
    }

    // -------------------------------------------------------------------------
    // Per-Frame HUD Refresh
    // -------------------------------------------------------------------------
    update() {
      const eng = this.app.engine;
      if (!eng) return;
      const p0 = eng.players[0];
      const el = this.el;

      // Clock
      const mins = Math.floor(eng.time / 60);
      const secs = Math.floor(eng.time % 60);
      el.clock.textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

      // Resources
      el.resFood.textContent = Math.floor(p0.res.food);
      el.resWood.textContent = Math.floor(p0.res.wood);
      el.resCoin.textContent = Math.floor(p0.res.coin);
      el.resPop.textContent = `${p0.popUsed}/${p0.popCap}`;
      el.resPop.parentElement.classList.toggle('pop-full', p0.popUsed >= p0.popCap);

      // Idle Settlers
      const idleSettlers = eng.units.filter((u) => u.owner === 0 && u.type === 'settler' && u.state === 'idle');
      el.idleCount.textContent = idleSettlers.length;
      el.idleBtn.classList.toggle('has-idle', idleSettlers.length > 0);

      // Home City Flag & XP bar
      el.hcCityName.textContent = p0.civ.homeCity;
      el.hcBtn.style.setProperty('--civ-color', p0.civ.color);
      el.hcBtn.style.setProperty('--civ-accent', p0.civ.accent);
      const xpPct = Math.min(100, (p0.xp / Math.max(1, p0.xpNext)) * 100);
      el.hcXpBar.style.width = `${xpPct.toFixed(1)}%`;
      el.hcXpText.textContent = `${Math.floor(p0.xp)} / ${p0.xpNext} XP`;
      if (p0.shipmentsAvailable > 0) {
        el.hcBadge.textContent = p0.shipmentsAvailable;
        el.hcBadge.classList.remove('hidden');
        el.hcBtn.classList.add('ready');
      } else {
        el.hcBadge.classList.add('hidden');
        el.hcBtn.classList.remove('ready');
      }
      if (p0.shipmentQueue.length > 0) {
        el.hcTransit.textContent = `⛵ ${Math.ceil(p0.shipmentQueue[0].timer)}с`;
        el.hcTransit.classList.remove('hidden');
      } else {
        el.hcTransit.classList.add('hidden');
      }

      // Age Crest
      const ageObj = NS.AGES[p0.age - 1];
      el.ageRoman.textContent = ageObj.roman;
      el.ageName.textContent = ageObj.name;
      if (p0.ageUp) {
        el.ageProgressWrap.classList.remove('hidden');
        const pct = Math.min(100, (p0.ageUp.progress / p0.ageUp.duration) * 100);
        el.ageProgressFill.style.width = `${pct.toFixed(1)}%`;
      } else {
        el.ageProgressWrap.classList.add('hidden');
      }

      // Notifications
      this._renderNotifications(eng.notifications);

      // Selection & Command Card (rebuild only when signature changes or dynamically update numbers)
      this._updateSelectionAndCommands();

      // Keep Home City modal fresh if open
      if (this.hcOpen) this._renderHomeCityDeck();
    }

    _renderNotifications(notifs) {
      const feed = this.el.notifFeed;
      const sig = notifs.map((n) => n.id).join(',');
      if (feed.dataset.sig === sig) return;
      feed.dataset.sig = sig;
      feed.innerHTML = notifs
        .map((n) => `<div class="notif-item notif-${n.kind}">${n.text}</div>`)
        .join('');
    }

    // -------------------------------------------------------------------------
    // Selection Inspector & Dynamic 4x3 Command Card
    // -------------------------------------------------------------------------
    _updateSelectionAndCommands() {
      const eng = this.app.engine;
      const selUnits = eng.units.filter((u) => u.selected);
      const selBlds = eng.buildings.filter((b) => b.selected);
      const p0 = eng.players[0];

      // Build lightweight signature to avoid thrashing DOM buttons at 60 FPS
      const qState = selBlds.length === 1 ? selBlds[0].trainQueue.map((q) => q.id).join('+') : '';
      const expDown = eng.units.some((u) => u.owner === 0 && u.type === 'explorer' && u.incapacitated) ? '1' : '0';
      const sig = [
        selUnits.map((u) => u.id + ':' + (u.incapacitated ? 1 : 0) + ':' + u.stance).join(','),
        selBlds.map((b) => b.id + ':' + (b.built ? 1 : 0) + ':' + b.tradeMode).join(','),
        p0.age,
        p0.ageUp ? 1 : 0,
        qState,
        expDown,
        Array.from(p0.upgrades).join(','),
        Math.floor(p0.res.food / 20),
        Math.floor(p0.res.wood / 20),
        Math.floor(p0.res.coin / 20),
        Math.ceil(p0.minutemenCd > 0 ? 1 : 0),
        selUnits[0]?.type === 'explorer' ? Math.ceil(selUnits[0].crackshotTimer) : 0,
      ].join('|');

      // Live HP / Queue progress text update even when signature matches
      if (sig === this.lastCmdSignature) {
        this._updateDynamicBars(selUnits, selBlds);
        return;
      }
      this.lastCmdSignature = sig;

      const el = this.el;
      el.cmdGrid.innerHTML = '';

      if (selUnits.length === 0 && selBlds.length === 0) {
        el.selTitle.textContent = p0.civ.name;
        el.selSubtitle.textContent = `Эпоха ${NS.AGES[p0.age - 1].roman} · ${p0.civ.homeCity}`;
        el.selBody.innerHTML = `
          <div class="sel-hint">
            ЛКМ — выбрать юнит или здание · Рамка — выбрать отряд · ПКМ — идти, добывать или атаковать.<br/>
            Нажмите <b>H</b> для Поставок из Метрополии · <b>Точка (.)</b> — свободный поселенец.
          </div>
        `;
        return;
      }

      if (selUnits.length === 1) {
        const u = selUnits[0];
        const def = NS.UNITS[u.type];
        const ownerName = u.owner === 0 ? p0.civ.shortName : u.owner === -1 ? 'Страж сокровища' : eng.players[1].civ.shortName;
        el.selTitle.textContent = `${def.icon} ${def.name}`;
        el.selSubtitle.textContent = `${def.role} · ${ownerName}`;
        const bonusStr = Object.entries(def.bonuses || {})
          .map(([k, v]) => `${this._tagLabel(k)} ×${v}`)
          .join(', ');
        el.selBody.innerHTML = `
          <div class="stat-hp-wrap">
            <div class="stat-hp-bar"><div id="dyn-hp-fill" style="width:${(u.hp / u.maxHp) * 100}%"></div></div>
            <span id="dyn-hp-text">${Math.ceil(u.hp)} / ${u.maxHp} ОЗ</span>
          </div>
          <div class="stat-row">
            <span>⚔ Атака: <b>${Math.round(eng.getUnitAttack(u.type, u.owner, !!def.meleeOnly))}</b></span>
            <span>🎯 Дальность: <b>${def.range}</b></span>
            <span>⚡ Скорость: <b>${def.speed}</b></span>
          </div>
          ${bonusStr ? `<div class="stat-bonus">Бонусы: ${bonusStr}</div>` : ''}
          ${u.incapacitated ? `<div class="stat-warn">Ранен! Подведите союзника для спасения или выкупите в Ратуше.</div>` : ''}
        `;

        if (u.owner === 0 && !u.incapacitated) {
          this._buildUnitCommands(selUnits);
        }
      } else if (selUnits.length > 1) {
        el.selTitle.textContent = `Отряд (${selUnits.length})`;
        el.selSubtitle.textContent = 'Нажмите на портрет для выбора юнита';
        const cards = selUnits
          .slice(0, 18)
          .map((u) => {
            const def = NS.UNITS[u.type];
            const pct = Math.max(0, Math.min(100, (u.hp / u.maxHp) * 100));
            return `<button class="mini-unit-card" data-focus-unit="${u.id}" title="${def.name}">
              <span>${def.icon}</span>
              <div class="mini-hp"><i style="width:${pct}%"></i></div>
            </button>`;
          })
          .join('');
        el.selBody.innerHTML = `<div class="mini-unit-grid">${cards}</div>`;
        el.selBody.querySelectorAll('[data-focus-unit]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const target = eng.units.find((x) => x.id === btn.dataset.focusUnit);
            if (target) this.app.selectSingleEntity(target);
          });
        });
        if (selUnits.some((u) => u.owner === 0)) {
          this._buildUnitCommands(selUnits.filter((u) => u.owner === 0));
        }
      } else if (selBlds.length >= 1) {
        const b = selBlds[0];
        const def = NS.BUILDINGS[b.type];
        const bName = b.type === 'house' && b.owner >= 0 && eng.players[b.owner].civ.bonuses.manorSettler ? def.britishName : def.name;
        el.selTitle.textContent = `${def.icon} ${bName}`;
        el.selSubtitle.textContent = b.built ? (b.owner === 0 ? p0.civ.shortName : eng.players[1].civ.shortName) : `Строительство: ${Math.round(b.buildProgress * 100)}%`;

        let queueHtml = '';
        if (b.owner === 0 && b.trainQueue.length > 0) {
          const cur = b.trainQueue[0];
          const pct = Math.min(100, (cur.progress / Math.max(0.1, cur.duration)) * 100);
          const slots = b.trainQueue
            .map((q, idx) => {
              const icon = q.kind === 'unit' ? NS.UNITS[q.id].icon : NS.UPGRADES[q.id].icon;
              return `<button class="queue-slot" data-cancel-q="${idx}" title="Нажмите, чтобы отменить">${icon}</button>`;
            })
            .join('');
          queueHtml = `
            <div class="queue-wrap">
              <div class="queue-bar"><div id="dyn-q-fill" style="width:${pct}%"></div></div>
              <div class="queue-slots">${slots}</div>
            </div>
          `;
        }

        el.selBody.innerHTML = `
          <div class="stat-hp-wrap">
            <div class="stat-hp-bar"><div id="dyn-hp-fill" style="width:${(b.hp / b.maxHp) * 100}%"></div></div>
            <span id="dyn-hp-text">${Math.ceil(b.hp)} / ${b.maxHp} ОЗ</span>
          </div>
          <div class="stat-desc">${def.desc}</div>
          ${queueHtml}
        `;
        el.selBody.querySelectorAll('[data-cancel-q]').forEach((btn) => {
          btn.addEventListener('click', () => {
            eng.cancelQueueItem(b, Number(btn.dataset.cancelQ));
            this.lastCmdSignature = '';
          });
        });

        if (b.owner === 0 && b.built) {
          this._buildBuildingCommands(b);
        }
      }
    }

    _updateDynamicBars(selUnits, selBlds) {
      const hpFill = document.getElementById('dyn-hp-fill');
      const hpText = document.getElementById('dyn-hp-text');
      const target = selUnits.length === 1 ? selUnits[0] : selBlds.length === 1 ? selBlds[0] : null;
      if (target && hpFill && hpText) {
        hpFill.style.width = `${Math.max(0, (target.hp / target.maxHp) * 100)}%`;
        hpText.textContent = `${Math.ceil(target.hp)} / ${target.maxHp} ОЗ`;
      }
      const qFill = document.getElementById('dyn-q-fill');
      if (selBlds.length === 1 && selBlds[0].trainQueue.length > 0 && qFill) {
        const cur = selBlds[0].trainQueue[0];
        qFill.style.width = `${Math.min(100, (cur.progress / Math.max(0.1, cur.duration)) * 100)}%`;
      }
    }

    _buildUnitCommands(units) {
      const eng = this.app.engine;
      const p0 = eng.players[0];
      const hasSettler = units.some((u) => u.type === 'settler');
      const hasExplorer = units.some((u) => u.type === 'explorer');
      const hasMilitary = units.some((u) => u.type !== 'settler');

      if (hasSettler) {
        const buildOrder = ['house', 'mill', 'market', 'trading_post', 'barracks', 'stable', 'foundry', 'outpost'];
        for (const bType of buildOrder) {
          const def = NS.BUILDINGS[bType];
          const cost = eng.getBuildingCost(bType, 0);
          const locked = p0.age < def.age;
          const canPay = eng.canAfford(0, cost);
          const label = bType === 'house' && p0.civ.bonuses.manorSettler ? def.britishName : def.name;
          this._addCmdBtn({
            icon: def.icon,
            label,
            hotkey: def.hotkey,
            cost,
            disabled: locked || !canPay,
            lockedAge: locked ? def.age : null,
            tooltip: `<b>${label}</b><br/>${def.desc}<br/>${this._formatCost(cost)}${locked ? `<br/><span class="tt-lock">Доступно в Эпохе ${def.age}</span>` : ''}`,
            onClick: () => this.app.enterBuildMode(bType),
          });
        }
      }

      if (hasExplorer && !hasSettler) {
        const exp = units.find((u) => u.type === 'explorer');
        const cd = Math.ceil(exp.crackshotTimer);
        this._addCmdBtn({
          icon: '🎯',
          label: cd > 0 ? `Выстрел (${cd}с)` : 'Меткий выстрел',
          hotkey: 'C',
          disabled: cd > 0,
          highlight: cd === 0,
          tooltip: `<b>Меткий выстрел (C)</b><br/>Наносит 145 урона цели или стражу сокровища с дальней дистанции.`,
          onClick: () => this.app.triggerCrackshotMode(),
        });
        for (const bType of ['trading_post', 'town_center']) {
          const def = NS.BUILDINGS[bType];
          const cost = eng.getBuildingCost(bType, 0);
          this._addCmdBtn({
            icon: def.icon,
            label: def.name,
            hotkey: def.hotkey,
            cost,
            disabled: !eng.canAfford(0, cost),
            tooltip: `<b>${def.name}</b><br/>${def.desc}<br/>${this._formatCost(cost)}`,
            onClick: () => this.app.enterBuildMode(bType),
          });
        }
      }

      if (hasMilitary) {
        this._addCmdBtn({
          icon: '⚔',
          label: 'Атака-марш',
          hotkey: 'A',
          tooltip: '<b>Атака в движении (A + ЛКМ)</b><br/>Войска идут к точке и атакуют всех врагов по пути.',
          onClick: () => this.app.enterAttackMoveMode(),
        });
        const isHold = units[0].stance === 'hold';
        this._addCmdBtn({
          icon: isHold ? '🛡' : '🚩',
          label: isHold ? 'Стойка: Держать' : 'Стойка: Атака',
          hotkey: 'G',
          tooltip: '<b>Переключить боевую стойку</b><br/>Агрессивная преследует врагов; Держать позицию — стреляет с места.',
          onClick: () => {
            const next = isHold ? 'aggressive' : 'hold';
            units.forEach((u) => (u.stance = next));
            this.lastCmdSignature = '';
            NS.sound.play('click');
          },
        });
      }

      this._addCmdBtn({
        icon: '✋',
        label: 'Стоп',
        hotkey: 'S',
        tooltip: '<b>Остановить отряд (S)</b>',
        onClick: () => { eng.orderStop(units); NS.sound.play('click'); },
      });
    }

    _buildBuildingCommands(b) {
      const eng = this.app.engine;
      const def = NS.BUILDINGS[b.type];
      const p0 = eng.players[0];

      // Trainable units
      if (def.trains) {
        for (const uType of def.trains) {
          const uDef = NS.UNITS[uType];
          const locked = p0.age < uDef.age;
          const canPay = eng.canAfford(0, uDef.cost) && p0.popUsed + (uDef.pop || 0) <= p0.popCap;
          this._addCmdBtn({
            icon: uDef.icon,
            label: uDef.name,
            hotkey: uDef.hotkey,
            cost: uDef.cost,
            disabled: locked || !canPay,
            lockedAge: locked ? uDef.age : null,
            tooltip: `<b>${uDef.name}</b> (${uDef.role})<br/>${uDef.desc}<br/>${this._formatCost(uDef.cost)} · Насел.: ${uDef.pop}`,
            onClick: () => { eng.queueUnit(b, uType); this.lastCmdSignature = ''; },
          });
        }
      }

      // Town Center special actions: Advance Age, Minutemen, Ransom Explorer
      if (b.type === 'town_center') {
        if (p0.age < 3) {
          const nextAge = NS.AGES[p0.age];
          const canPay = eng.canAfford(0, nextAge.cost);
          this._addCmdBtn({
            icon: '👑',
            label: p0.ageUp ? 'Переход...' : `Эпоха ${nextAge.roman}`,
            hotkey: 'A',
            cost: nextAge.cost,
            highlight: canPay && !p0.ageUp,
            disabled: !canPay || !!p0.ageUp,
            tooltip: `<b>Перейти в: ${nextAge.name}</b><br/>Выберите политика-покровителя и откройте новые войска и карты!<br/>${this._formatCost(nextAge.cost)}`,
            onClick: () => this.openAgeModal(),
          });
        }

        const mmCd = Math.ceil(p0.minutemenCd);
        this._addCmdBtn({
          icon: '🔔',
          label: mmCd > 0 ? `Ополчение (${mmCd}с)` : 'Ополчение (6)',
          hotkey: 'M',
          cost: NS.MINUTEMEN_COST,
          disabled: mmCd > 0 || !eng.canAfford(0, NS.MINUTEMEN_COST),
          tooltip: `<b>Призвать колониальное ополчение (6 бойцов)</b><br/>Срочная оборона Ратуши. ${this._formatCost(NS.MINUTEMEN_COST)}`,
          onClick: () => { eng.callMinutemen(0); this.lastCmdSignature = ''; },
        });

        const expDown = eng.units.find((u) => u.owner === 0 && u.type === 'explorer' && u.incapacitated);
        if (expDown) {
          this._addCmdBtn({
            icon: '🧭',
            label: 'Выкупить героя',
            hotkey: 'R',
            cost: { coin: NS.EXPLORER_RANSOM_COST },
            highlight: true,
            disabled: p0.res.coin < NS.EXPLORER_RANSOM_COST,
            tooltip: `<b>Выкупить Исследователя</b><br/>Мгновенно возвращает героя к Ратуше за ${NS.EXPLORER_RANSOM_COST} монет.`,
            onClick: () => { eng.ransomExplorer(0); this.lastCmdSignature = ''; },
          });
        }
      }

      // Market trading buttons
      if (def.isMarket) {
        const trades = [
          { act: 'sell_food', icon: '🌾→🪙', label: 'Продать Еду', tt: 'Продать 100 Еды за 80 Монет' },
          { act: 'buy_food', icon: '🪙→🌾', label: 'Купить Еду', tt: 'Купить 100 Еды за 115 Монет' },
          { act: 'sell_wood', icon: '🪵→🪙', label: 'Продать Лес', tt: 'Продать 100 Дерева за 82 Монет' },
          { act: 'buy_wood', icon: '🪙→🪵', label: 'Купить Лес', tt: 'Купить 100 Дерева за 120 Монет' },
        ];
        for (const tr of trades) {
          this._addCmdBtn({
            icon: tr.icon,
            label: tr.label,
            tooltip: `<b>Рыночный обмен</b><br/>${tr.tt}`,
            onClick: () => { eng.marketTrade(0, tr.act); this.lastCmdSignature = ''; },
          });
        }
      }

      // Building Upgrades
      if (def.upgrades) {
        for (const upgId of def.upgrades) {
          if (p0.upgrades.has(upgId)) continue;
          const upg = NS.UPGRADES[upgId];
          const locked = p0.age < upg.age;
          const queued = b.trainQueue.some((q) => q.kind === 'upgrade' && q.id === upgId);
          this._addCmdBtn({
            icon: upg.icon,
            label: queued ? 'Изучается...' : upg.name,
            cost: upg.cost,
            disabled: locked || queued || !eng.canAfford(0, upg.cost),
            lockedAge: locked ? upg.age : null,
            tooltip: `<b>${upg.name}</b><br/>${upg.desc}<br/>${this._formatCost(upg.cost)}`,
            onClick: () => { eng.queueUpgrade(b, upgId); this.lastCmdSignature = ''; },
          });
        }
      }

      // Trading Post delivery mode switch
      if (def.isTradingPost) {
        const modes = [
          { id: 'xp', icon: '★', label: 'Поставка: XP' },
          { id: 'food', icon: '🌾', label: 'Поставка: Еда' },
          { id: 'wood', icon: '🪵', label: 'Поставка: Лес' },
          { id: 'coin', icon: '🪙', label: 'Поставка: Монеты' },
        ];
        for (const m of modes) {
          this._addCmdBtn({
            icon: m.icon,
            label: m.label,
            highlight: (b.tradeMode || 'xp') === m.id,
            tooltip: `<b>Переключить ресурс Фактории</b><br/>При каждом проезде дилижанса привозит выбранный ресурс.`,
            onClick: () => { b.tradeMode = m.id; NS.sound.play('click'); this.lastCmdSignature = ''; },
          });
        }
      }
    }

    _addCmdBtn(cfg) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cmd-btn' + (cfg.disabled ? ' disabled' : '') + (cfg.highlight ? ' highlight' : '');
      const costMini = cfg.cost ? this._formatCostCompact(cfg.cost) : '';
      btn.innerHTML = `
        ${cfg.hotkey ? `<span class="cmd-hk">${cfg.hotkey}</span>` : ''}
        ${cfg.lockedAge ? `<span class="cmd-lock">Эп.${cfg.lockedAge}</span>` : ''}
        <span class="cmd-icon">${cfg.icon}</span>
        <span class="cmd-label">${cfg.label}</span>
        ${costMini ? `<span class="cmd-cost">${costMini}</span>` : ''}
      `;
      btn.addEventListener('click', () => {
        if (!cfg.disabled && cfg.onClick) cfg.onClick();
        else NS.sound.play('error');
      });
      btn.addEventListener('mouseenter', (e) => this._showTooltip(cfg.tooltip, e));
      btn.addEventListener('mousemove', (e) => this._moveTooltip(e));
      btn.addEventListener('mouseleave', () => this._hideTooltip());
      this.el.cmdGrid.appendChild(btn);
    }

    _showTooltip(html, e) {
      if (!html) return;
      this.el.tooltip.innerHTML = html;
      this.el.tooltip.classList.remove('hidden');
      this._moveTooltip(e);
    }

    _moveTooltip(e) {
      const tt = this.el.tooltip;
      const w = tt.offsetWidth || 240;
      const h = tt.offsetHeight || 80;
      const x = Math.min(window.innerWidth - w - 12, Math.max(12, e.clientX - w * 0.5));
      const y = Math.max(12, e.clientY - h - 18);
      tt.style.left = `${x}px`;
      tt.style.top = `${y}px`;
    }

    _hideTooltip() {
      this.el.tooltip.classList.add('hidden');
    }

    // -------------------------------------------------------------------------
    // Home City Deck Modal (Signature AoE3!)
    // -------------------------------------------------------------------------
    toggleHomeCity() {
      if (this.hcOpen) {
        this.closeAllModals();
        return;
      }
      this.closeAllModals();
      this.hcOpen = true;
      this.el.hcModal.classList.remove('hidden');
      NS.sound.play('click');
      this._renderHomeCityDeck();
    }

    _renderHomeCityDeck() {
      const eng = this.app.engine;
      if (!eng) return;
      const p0 = eng.players[0];
      this.el.hcModalTitle.textContent = `Метрополия: ${p0.civ.homeCity} (${p0.civ.name})`;
      this.el.hcModalSub.innerHTML = `Доступно поставок: <b class="gold-num">${p0.shipmentsAvailable}</b> · Опыт: ${Math.floor(p0.xp)} / ${p0.xpNext} XP`;

      const sig = `${p0.age}|${p0.shipmentsAvailable}|${Array.from(p0.sentCards).join(',')}`;
      if (this.el.hcDeckBody.dataset.sig === sig) return;
      this.el.hcDeckBody.dataset.sig = sig;

      this.el.hcDeckBody.innerHTML = '';
      for (let age = 1; age <= 3; age++) {
        const row = document.createElement('div');
        row.className = 'hc-age-row';
        const ageTitle = NS.AGES[age - 1];
        row.innerHTML = `<div class="hc-age-label">Эпоха ${ageTitle.roman}<small>${ageTitle.name}</small></div><div class="hc-cards-row"></div>`;
        const holder = row.querySelector('.hc-cards-row');

        NS.HOME_CITY_CARDS.filter((c) => c.age === age).forEach((card) => {
          const sent = p0.sentCards.has(card.id);
          const locked = p0.age < card.age;
          const canSend = !sent && !locked && p0.shipmentsAvailable > 0;

          const el = document.createElement('button');
          el.type = 'button';
          el.className = 'hc-card' + (sent ? ' sent' : '') + (locked ? ' locked' : '') + (canSend ? ' ready' : '');
          el.innerHTML = `
            <div class="hc-card-top">
              <span class="hc-card-cat">${card.category}</span>
              <span class="hc-card-badge">${card.badge}</span>
            </div>
            <div class="hc-card-icon">${card.icon}</div>
            <div class="hc-card-name">${card.name}</div>
            <div class="hc-card-desc">${card.desc}</div>
            <div class="hc-card-status">${sent ? '✓ Отправлено' : locked ? `Эпоха ${card.age}` : canSend ? 'ОТПРАВИТЬ' : 'Нужен опыт (XP)'}</div>
          `;
          el.addEventListener('click', () => {
            if (canSend) {
              eng.sendHomeCityCard(0, card.id);
              this.closeAllModals();
            } else {
              NS.sound.play('error');
            }
          });
          holder.appendChild(el);
        });
        this.el.hcDeckBody.appendChild(row);
      }
    }

    // -------------------------------------------------------------------------
    // Age-Up Politician Modal
    // -------------------------------------------------------------------------
    openAgeModal() {
      const eng = this.app.engine;
      const p0 = eng.players[0];
      if (p0.age >= 3 || p0.ageUp) return;
      const nextAge = NS.AGES[p0.age];
      if (!eng.canAfford(0, nextAge.cost)) {
        NS.sound.play('error');
        eng.notify('Недостаточно ресурсов для перехода в следующую Эпоху!', 'warn');
        return;
      }
      this.closeAllModals();
      this.ageModalOpen = true;
      this.el.ageModal.classList.remove('hidden');
      this.el.ageModalTitle.textContent = `Переход в Эпоху ${nextAge.roman}: ${nextAge.name}`;
      this.el.ageModalBody.innerHTML = '';

      nextAge.politicians.forEach((pol) => {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'pol-card';
        card.innerHTML = `
          <div class="pol-icon">${pol.icon}</div>
          <div class="pol-name">${pol.name}</div>
          <div class="pol-reward">${pol.title}</div>
          <div class="pol-cta">Выбрать политика (${this._formatCostCompact(nextAge.cost)})</div>
        `;
        card.addEventListener('click', () => {
          eng.startAgeUp(0, pol.id);
          this.closeAllModals();
          this.lastCmdSignature = '';
        });
        this.el.ageModalBody.appendChild(card);
      });
    }

    toggleHelp() {
      if (this.helpOpen) { this.closeAllModals(); return; }
      this.closeAllModals();
      this.helpOpen = true;
      this.el.helpModal.classList.remove('hidden');
    }

    showGameOver(winner) {
      this.closeAllModals();
      const eng = this.app.engine;
      const p0 = eng.players[0];
      const mins = Math.floor(eng.time / 60);
      const secs = Math.floor(eng.time % 60);

      this.el.endTitle.textContent = winner === 0 ? 'ПОБЕДА ИМПЕРИИ!' : 'ПОРАЖЕНИЕ';
      this.el.endTitle.className = 'modal-title ' + (winner === 0 ? 'victory-title' : 'defeat-title');
      this.el.endSubtitle.textContent =
        winner === 0
          ? `${p0.civ.name} сокрушила колонию противника (${eng.players[1].civ.name})!`
          : `Ваша Ратуша пала под натиском врага (${eng.players[1].civ.name}).`;

      const st = p0.stats;
      this.el.endStats.innerHTML = `
        <div class="stat-tile"><span>Время матча</span><b>${mins}м ${secs}с</b></div>
        <div class="stat-tile"><span>Достигнутая эпоха</span><b>Эпоха ${NS.AGES[p0.age - 1].roman}</b></div>
        <div class="stat-tile"><span>Добыто ресурсов</span><b>${Math.round(st.foodGathered + st.woodGathered + st.coinGathered)}</b></div>
        <div class="stat-tile"><span>Обучено войск</span><b>${st.unitsTrained}</b></div>
        <div class="stat-tile"><span>Повержено врагов</span><b>${st.enemiesKilled}</b></div>
        <div class="stat-tile"><span>Поставок Метрополии</span><b>${st.shipmentsSent}</b></div>
        <div class="stat-tile"><span>Найдено сокровищ</span><b>${st.treasuresClaimed}</b></div>
        <div class="stat-tile"><span>Построено зданий</span><b>${st.buildingsBuilt}</b></div>
      `;
      this.el.endModal.classList.remove('hidden');
    }

    closeAllModals() {
      this.hcOpen = false;
      this.ageModalOpen = false;
      this.helpOpen = false;
      this.el.hcModal.classList.add('hidden');
      this.el.ageModal.classList.add('hidden');
      this.el.helpModal.classList.add('hidden');
      this.el.endModal.classList.add('hidden');
      this._hideTooltip();
    }

    // -------------------------------------------------------------------------
    // Utility Helpers
    // -------------------------------------------------------------------------
    selectNextIdleSettler() {
      const eng = this.app.engine;
      if (!eng) return;
      const idle = eng.units.filter((u) => u.owner === 0 && u.type === 'settler' && u.state === 'idle');
      if (idle.length === 0) { NS.sound.play('error'); return; }
      const u = idle[this.idleCycleIdx % idle.length];
      this.idleCycleIdx++;
      this.app.selectSingleEntity(u);
      this.app.renderer.centerOn(u.x, u.y);
      NS.sound.play('click');
    }

    selectExplorer() {
      const eng = this.app.engine;
      if (!eng) return;
      const exp = eng.units.find((u) => u.owner === 0 && u.type === 'explorer');
      if (!exp) return;
      this.app.selectSingleEntity(exp);
      this.app.renderer.centerOn(exp.x, exp.y);
      NS.sound.play('click');
    }

    _formatCost(cost) {
      if (!cost) return '';
      const parts = [];
      if (cost.food) parts.push(`🌾 ${cost.food}`);
      if (cost.wood) parts.push(`🪵 ${cost.wood}`);
      if (cost.coin) parts.push(`🪙 ${cost.coin}`);
      return parts.join(' · ');
    }

    _formatCostCompact(cost) {
      if (!cost) return '';
      const parts = [];
      if (cost.food) parts.push(`🌾${cost.food}`);
      if (cost.wood) parts.push(`🪵${cost.wood}`);
      if (cost.coin) parts.push(`🪙${cost.coin}`);
      return parts.join(' ');
    }

    _tagLabel(tag) {
      const map = {
        cavalry: 'Кавалерия',
        heavy_infantry: 'Тяж. пехота',
        light_infantry: 'Стрелки',
        infantry: 'Пехота',
        artillery: 'Артиллерия',
        building: 'Здания',
        villager: 'Поселенцы',
        guardian: 'Стражи',
      };
      return map[tag] || tag;
    }
  }

  NS.HUDController = HUDController;
})(window.AOE3);
