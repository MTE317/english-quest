import { magicStoneCatalog,magicStoneCapacity,nextMagicStoneCapacityLevel,MAGIC_STONE_SLOTS } from '../magic-stone-catalog.js';
import { autoLoadoutControls } from '../ui/auto-loadout-controls.js?v=auto-loadout-1';
import { recommendAutoLoadout } from '../auto-loadout.js?v=auto-loadout-1';
import { previewRecommendedLoadout,commitRecommendedLoadout } from '../recommendation-transaction.js?v=auto-loadout-1';
import { equippedMagicStones } from '../magic-stone-state.js';
import { fixedGearView } from '../ui/fixed-equipment-bridge.js?v=ally-grades-1';
import { fixedGearDetails, fixedDisplayName, fixedHandsLabel } from '../ui/fixed-gear-card.js?v=equipment-names-magic-1';
import { fixedEquipmentRun } from '../fixed-equipment-acquisition.js';
import { fixedPicker, fixedStorageView, confirmStoneOperation, magicStoneView } from '../ui/new-equipment-view.js?v=equipment-names-magic-1';
import { showBlockedSave } from '../ui/save-access.js?v=final-step7-1';
import { journeyTargetStar } from '../destination-star.js';
import { safeStorage } from '../storage.js?v=step9-debug-cleanup-1';
import { weaponHands } from '../dual-wield.js?v=dual-wield-1';
import { equippedProficiency } from '../f2.js';
import { learningView } from '../ui/skill-learning-view.js?v=perf-step8-1';
import { learningState } from '../skill-learning.js?v=perf-step8-1';
import { openSkillDetails } from '../ui/skill-details.js?v=perf-step8-1';
import { loadoutView } from '../ui/skill-loadout-view.js?v=perf-step8-1';
import { openRecommendedEquipmentDialog } from '../ui/recommended-equipment-dialog.js?v=equipment-names-magic-1';
import { jobSpecialtyView } from '../ui/job-specialties-view.js?v=material-detail-1';
import { definitionWeight, equipmentWeight, usesEquipmentWeight, weightLabel } from '../equipment-weight.js?v=gear12-1';
import { recoverTownParty } from '../town-recovery.js?v=perf-step8-1';
import { equipmentEffectContent, equipmentPicker } from '../ui/equipment-picker.js?v=equipment-ui2-1';
import { equipmentEffectRows } from '../equipment-picker-model.js?v=equipment-ui2-1';
import { gearRarity, gearRarityLabel } from '../equipment-scaling.js?v=rarity-release-1';
import { DEX_COMBAT, activeHealingGeneration, memberCombatGeneration, playerStatKeys } from '../combat-rulebook.js?v=mnd-healing-1';
import { setStoredGearProtection } from '../storage-list.js?v=equipment-ui2-1';
import { storageView } from '../ui/storage-view.js?v=equipment-ui2-1';
import { sectionTabs } from '../ui/section-tabs.js?v=step9-debug-cleanup-1';
// パーティーの画面：キャラメイク・スキル・能力値・装備8枠
import { loadGameData } from '../gamedata.js?v=fixed-release-1';
import { GameSession } from '../save.js?v=step9-debug-cleanup-1';
import { createNewGame, defaultPartySpecs, normalizeSessionGame } from '../game-state.js?v=fixed-release-1';
import {
  computeStats, equipmentAttackPreview, SLOTS, SLOT_LABEL, STAT_LABEL, equipFromStorage, equipRecommended, unequip, gearDef,
  aptitudeGrade, xpToNext, levelCap,
} from '../character.js?v=perf-step8-1';
import {
  availableJobs, effectiveSkill, skillWeaponBlock,
} from '../growth.js?v=perf-step8-1';
import { elementResistancePanel } from '../ui/element-resistance.js?v=ally-symbols-2';
import { statusSusceptibilityPanel } from '../ui/status-susceptibility.js?v=ally-symbols-2';
import { el, render, stars } from '../dom.js?v=step9-debug-cleanup-1';
import { skillSummary } from '../skill-effects.js?v=skill-copy-2';

import { skillLoadoutKind, equippedSkillIds, isSkillEquipped } from '../ui/skill-presentation.js?v=perf-step8-1';

import { setSceneMusic } from '../battle-music.js?v=final-bgm-1';

import { installGameShell } from '../ui/game-shell.js?v=step9-debug-cleanup-1';
import { uiIcon } from '../ui/pixel-icons.js?v=step9-debug-cleanup-1';
import { armorIcon, equipmentIcon } from '../ui/equipment-icons.js?v=material-detail-1';
import { portraitIcon, portraitLabel, PORTRAIT_GROUPS } from '../ui/portrait.js?v=step9-debug-cleanup-1';
import { skillRefreshJobGrades } from '../skill-refresh.js';

const view = document.getElementById('view');
setSceneMusic('facility');
const session = new GameSession({storage:safeStorage()});
installGameShell('party', session);
session.installAutoSave(window);
let data;
const learningStates = new Map();
const storageSelection = {};
const equipmentSelection = new Map();
let requestedRecommendationStar;
let requestedRecommendationMode = 'equipment';
const partyNavigation = document.getElementById('party-navigation');
let partyTab = new URLSearchParams(location.search).get('tab') === 'storage' ? 'storage' : 'members';

function updateParty(fn) {
  const update = session.game?.equipmentWeightGeneration === 1 && !session.inDungeon ? 'transactTown' : 'update';
  session[update](game => {
    fn(game);
    recoverTownParty(data, game, session.run);
  });
}

function renderPartyTabs() {
  partyNavigation.hidden = false;
  view.setAttribute('role', 'tabpanel');
  view.setAttribute('aria-labelledby', `party-tab-${partyTab}`);
  render(partyNavigation, sectionTabs({ id: 'party-tab', label: 'パーティーのメニュー',
    tabs: [['members', '仲間'], ['storage', '所持品']], active: partyTab, panelId: 'view',
    onSelect: id => {
      const { scrollX, scrollY } = window;
      if (id === 'storage') showStorage(); else showParty();
      window.scrollTo({ left: scrollX, top: scrollY, behavior: 'instant' });
      document.getElementById(`party-tab-${id}`)?.focus({ preventScroll: true });
    } }));
  const url = new URL(location.href);
  url.searchParams.set('tab', partyTab);
  history.replaceState(null, '', url);
}

function showStorage() {
  partyTab = 'storage';
  renderPartyTabs();
  render(view, el('h2', { class: 'chapter-title' }, '所持品'), (fixedEquipmentRun(session.game) ? fixedStorageView(data,session.game,storageSelection,session.inDungeon||session.readOnly?null:(uid,locked)=>{session.transactTown(g=>setStoredGearProtection(g,uid,locked));showStorage();}) : storageView(data, session.game, storageSelection, {
    onProtect: session.inDungeon || session.readOnly ? null : (uid,locked) => {
      try {
        session.transactTown(game=>setStoredGearProtection(game,uid,locked));
        showStorage();
        view.querySelector('[data-gear-protection]')?.focus({preventScroll:true});
      } catch(error) { alert(error.message); }
    },
  })));
}

const pct = (x) => `${Math.round(x * 1000) / 10}%`;
const jobName = (id) => data.jobsById.get(id)?.name ?? id;

// ---------------- キャラメイク（仮） ----------------
function showCreate() {
  partyNavigation.hidden = true;
  view.removeAttribute('role');
  view.removeAttribute('aria-labelledby');
  const baseJobs = availableJobs(data, {});
  const specs = defaultPartySpecs(data);
  const roster = el('div', { class: 'recruit-roster', role: 'group', 'aria-label': '編集する仲間' });
  const editor = el('div', { class: 'recruit-editor panel', id: 'recruit-editor' });
  const members = specs.map((spec, i) => {
    const face = el('span', { class: 'recruit-icon', 'aria-hidden': 'true' });
    const name = el('strong');
    const job = el('small');
    const button = el('button', { type: 'button', 'aria-controls': editor.id, onclick: () => edit(i) }, face, name, job);
    roster.append(button);
    return { button, face, name, job };
  });
  function refresh(i) {
    const spec = specs[i];
    render(members[i].face, portraitIcon(spec.icon, { small: true }));
    members[i].name.textContent = spec.name.trim() || `${i + 1}人目`;
    members[i].job.textContent = jobName(spec.job);
  }
  function edit(i) {
    const spec = specs[i];
    const currentJob = () => baseJobs.find((j) => j.id === spec.job);
    members.forEach(({ button }, n) => button.setAttribute('aria-pressed', String(n === i)));
    const jobNote = el('div', { class: 'job-note' });
    const describe = () => { const j = currentJob(); render(jobNote, el('p',{},[j.role, j.weakness].filter(Boolean).join(' ／ ')), jobSpecialtyView(data,j)); };
    const selectedLabel = el('p', { class: 'portrait-selected-label', 'aria-live': 'polite' }, `見た目：${portraitLabel(spec.icon)}`);
    const appearanceIds = new Set(data.icons.map(({ id }) => id));
    const choices = [];
    const picker = el('div', { class: 'portrait-picker', role: 'group', 'aria-label': '仲間の見た目' },
      PORTRAIT_GROUPS.map((group) => el('fieldset', { class: 'portrait-group' },
        el('legend', {}, group.label),
        el('div', { class: 'portrait-grid' }, group.portraits.filter(({ id }) => appearanceIds.has(id)).map(({ id, label }) => {
          const button = el('button', {
            type: 'button', class: 'portrait-option', 'aria-label': `${group.label}：${label}`,
            'aria-pressed': String(spec.icon === id),
            onclick: () => {
              spec.icon = id;
              refresh(i);
              choices.forEach((choice) => choice.button.setAttribute('aria-pressed', String(choice.id === id)));
              selectedLabel.textContent = `見た目：${label}`;
            },
          }, portraitIcon(id, { small: true }), el('span', { class: 'portrait-option-label' }, label));
          choices.push({ id, button });
          return button;
        })))));
    render(editor,
      el('h3', {}, `${i + 1}人目の冒険者`),
      el('div', { class: 'recruit-fields' },
        el('label', {}, '名前', el('input', { class: 'select', type: 'text', maxlength: '8', value: spec.name,
          oninput: (e) => { spec.name = e.target.value; refresh(i); } })),
        el('label', {}, 'ジョブ', el('select', { class: 'select',
          onchange: (e) => { spec.job = e.target.value; refresh(i); describe(); } },
          baseJobs.map((j) => el('option', { value: j.id, selected: j.id === spec.job }, j.name))))),
      jobNote, selectedLabel, picker);
    describe();
  }
  specs.forEach((_, i) => refresh(i));
  edit(0);
  render(view,
    el('section', { class: 'recruit-screen' },
      el('h2', { class: 'chapter-title' }, `${specs.length}人のパーティーを作る`),
      el('p', { class: 'muted' }, '仲間を選ぶと、名前・ジョブ・見た目を変更できます。この編成のまま出発もできます。'),
      el('p', { class: 'small muted' }, `全員が★1の武器と胴装備を身につけて出発します。片手武器の仲間には銅の盾も支給します。技能は未修得です。各自のAP ${data.basicJobRules?.starting_ap ?? 30}で技能を覚え、支度金 ${data.balance.new_game?.gold ?? 0} G は道具や鍛冶などに使えます。`),
      roster, editor,
      el('button', { class: 'primary', onclick: () => {
        if ((session.hasSave || session.loadStatus === 'broken') &&
            !confirm('いまのセーブを上書きして、はじめから始めます。よろしいですか？（学習記録は消えません）')) return;
        const firstParty = !session.game?.party;
        const party = specs.map((m, i) => ({ ...m, name: m.name.trim() || `${i + 1}人目` }));
        if (!session.startNew(createNewGame(data, party))) { alert(session.loadError ?? 'セーブを確認できません。別の画面を閉じ、再読み込みしてください。'); return; }
        learningStates.clear();
        if (firstParty) return window.location.replace('index.html');
        showParty();
      } }, `この${specs.length}人で冒険をはじめる`),
      session.game?.party ? el('button', { class: 'ghost', onclick: showParty }, 'やめる') : null));
  window.scrollTo(0, 0);
}

function showParty() {
  partyTab = 'members';
  renderPartyTabs();
  showSkills(0);
}

// ---------------- 1人の詳しい画面 ----------------
function gearLabel(gear, member) {
  const def = gearDef(data, gear);
  if (fixedEquipmentRun(session.game)) return fixedDisplayName(def.name) + ' +' + gear.quality + '（★' + def.star + (fixedHandsLabel(def) ? '・' + fixedHandsLabel(def) : '') + '・重量' + def.fixedTraits.weight + '）';
  const apt = usesEquipmentWeight(member) ? null : aptitudeGrade(data, member.job, def);
  const enh = gear.enh ? `+${gear.enh}` : '';
  return `${def.name}${enh}（★${def.star}${apt ? `・適正${apt}` : usesEquipmentWeight(member) ? `・重量${definitionWeight(data,def)}` : ''}）`;
}

const slotIcons = { weapon: '⚔', offhand: '†', accessory1: '✦', accessory2: '✧' };

function memberAp(member) {
  return el('b', { class: 'member-ap', 'aria-live': 'polite' }, `所持AP　${member.ap}`);
}

function memberBanner(member, { ap } = {}) {
  return el('div', { class: 'equipment-banner' },
    el('div', {}, el('strong', {}, member.name),
      el('span', { class: 'muted small' }, jobName(member.job)),
      el('span', { class: 'member-level small' }, `Lv ${member.lv}`)),
    ap ?? memberAp(member));
}

/** パーティーの並び順で仲間を切り替える。 */
function memberSwitcher(index, select = showMember) {
  return el('div', { class: 'party-member-switch', role: 'group', 'aria-label': '確認する仲間' },
    session.game.party.map((member, i) => el('button', {
      type: 'button', 'aria-pressed': String(i === index),
      'aria-label': `${i + 1}人目・${member.name}・${jobName(member.job)}`,
      onclick: () => {
        const { scrollX, scrollY } = window;
        select(i);
        window.scrollTo({ left: scrollX, top: scrollY, behavior: 'instant' });
        view.querySelector('.party-member-switch [aria-pressed="true"]')?.focus({ preventScroll: true });
      },
    }, portraitIcon(member.icon, { small: true }), el('span', {}, member.name))));
}

function switchMemberTab(index, tab) {
  const { scrollX, scrollY } = window;
  showMember(index, tab, null, { scroll: false });
  window.scrollTo({ left: scrollX, top: scrollY, behavior: 'instant' });
  view.querySelector('.member-main-tabs [aria-pressed="true"]')?.focus({ preventScroll: true });
}

function switchSkillTab(show, selector = '.member-skill-tabs [aria-pressed="true"]') {
  const { scrollX, scrollY } = window;
  show();
  window.scrollTo({ left: scrollX, top: scrollY, behavior: 'instant' });
  view.querySelector(selector)?.focus({ preventScroll: true });
}

function memberNavigation(index, active, switchMember, {
  skillMode = 'learn', ap, onSkillLearn = () => showSkills(index), onSkillSet = () => showLoadout(index),
} = {}) {
  return [
    memberSwitcher(index, switchMember ?? (next => showMember(next, active))),
    memberBanner(session.game.party[index], { ap }),
    el('div', { class: 'member-main-tabs', role: 'group', 'aria-label': 'キャラクターのメニュー' },
      [['skills', 'スキル'], ['equipment', '装備'], ['abilities', '能力']].map(([id, title]) =>
        el('button', { type: 'button', 'aria-pressed': String(active === id),
          onclick: () => { if (active !== id) switchMemberTab(index, id); } }, title))),
    active === 'skills' ? el('div', { class: 'member-skill-tabs', role: 'group', 'aria-label': 'スキルのメニュー' },
      el('button', { type: 'button', 'aria-pressed': String(skillMode === 'learn'),
        onclick: () => { if (skillMode !== 'learn') switchSkillTab(onSkillLearn); } }, '習得・強化'),
      el('button', { type: 'button', 'aria-pressed': String(skillMode === 'set'),
        onclick: () => { if (skillMode !== 'set') switchSkillTab(onSkillSet); } }, 'セット')) : null,
  ];
}

function jobAptitudeChart(job, generation, member) {
  const stats = playerStatKeys(generation, Boolean(activeHealingGeneration(data)));
  const jobGrades = skillRefreshJobGrades(data, member) ?? { ...(generation === DEX_COMBAT ? data.combatRulebook.jobGrades.get(job?.id) : job?.grades),
    mnd: data.combatRulebook?.healing?.jobGrades.get(job?.id) };
  const grades = data.balance.player.grade_points;
  const max = Math.max(1, ...Object.values(grades).filter(Number.isFinite));
  const svgNode = (tag, attrs = {}, ...children) => {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
    node.append(...children);
    return node;
  };
  const point = (index, radius) => {
    const angle = -Math.PI / 2 + index * Math.PI * 2 / stats.length;
    return [180 + Math.cos(angle) * radius, 180 + Math.sin(angle) * radius];
  };
  const polygon = radius => stats.map((_, i) => point(i, radius).join(',')).join(' ');
  const labels = stats.map(key => `${STAT_LABEL[key]} ${jobGrades?.[key] ?? '―'}`);
  const chart = svgNode('svg', {
    viewBox: '0 0 360 360', class: 'job-aptitude-chart', role: 'img',
    'aria-label': `${job?.name ?? ''}の能力成長：${labels.join('、')}`,
  }, svgNode('title', {}, `${job?.name ?? ''}の能力成長`));
  for (let ring = 1; ring <= 5; ring++) chart.append(svgNode('polygon', {
    points: polygon(110 * ring / 5), class: 'aptitude-radar-grid',
  }));
  const values = stats.map((key, i) => {
    const value = grades[jobGrades?.[key]];
    return point(i, 110 * (Number.isFinite(value) ? Math.max(0, Math.min(1, value / max)) : 0));
  });
  stats.forEach((_, i) => {
    const [x, y] = point(i, 110);
    chart.append(svgNode('line', { x1: 180, y1: 180, x2: x, y2: y, class: 'aptitude-radar-axis' }));
  });
  chart.append(svgNode('polygon', { points: values.map(p => p.join(',')).join(' '), class: 'aptitude-radar-value' }));
  stats.forEach((_, i) => {
    const [x, y] = values[i];
    const [lx, ly] = point(i, 146);
    chart.append(svgNode('circle', { cx: x, cy: y, r: 3, class: 'aptitude-radar-dot' }),
      svgNode('text', { x: lx, y: ly, 'text-anchor': 'middle', 'dominant-baseline': 'middle', class: 'aptitude-radar-label' }, labels[i]));
  });
  return el('figure', { class: 'job-aptitude-figure' }, chart);
}

function showMember(index, tab = 'skills', selectedSlot = null, { scroll = true, abilityMode = 'stats' } = {}) {
  if (tab === 'skills') return showSkills(index);
  const scrollY = window.scrollY;
  const m = session.game.party[index];
  const equipmentPanel = el('section', { class: 'equipment-picker', id: 'equipment-picker', hidden: true });
  const slotButtons = new Map();
  const sharedWeapon = !m.equip.offhand && m.equip.weapon &&
    weaponHands(data, gearDef(data, m.equip.weapon), m.equipmentRulesGeneration) === 2;
  // 両手持ちのサブ枠は表示だけ共有し、変更・解除は武器枠で行う。
  const equipmentSlot = slot => slot === 'offhand' && sharedWeapon ? 'weapon' : slot;
  function selectSlot(slot) {
    selectedSlot = slot;
    for (const [id, button] of slotButtons) button.setAttribute('aria-pressed', String(id === slot));
    equipmentPanel.hidden = false;
    const source = equipmentSlot(slot);
    showSlot(index, source, equipmentPanel, () => showMember(index, 'equipment', source, { scroll: false }));
  }
  const st = computeStats(data, m);
  const cap = levelCap(data);
  const generation = memberCombatGeneration(data, m);
  const attack = equipmentAttackPreview(data, m, st);
  const baseRows = [
    ['HP', `${m.hp} / ${st.hp}`], ['MP', `${m.mp} / ${st.mp}`],
    ...playerStatKeys(generation, Boolean(activeHealingGeneration(data))).filter(k => k !== 'hp' && k !== 'mp').map(k => [STAT_LABEL[k], st[k]]),
  ];
  const combatRows = [
    ...(generation === DEX_COMBAT ? attackPreviewLabels.map(([key, label]) => [label, Math.round(attack[key])]).filter(([label, value]) => label !== 'サブ攻撃力' || value > 0)
      : [['攻撃力（武器）', st.offhandAttack ? `${st.attack} ＋ ${st.offhandAttack}` : st.attack]]),
    ['クリティカル率', pct(st.crit)], ['回避率', pct(st.evasion)], ['状態異常の耐性', pct(st.statusResist)],
  ];
  function abilityPanel() {
    const modes = [['stats', '能力値'], ['status', '状態異常'], ['elements', '属性相性']];
    const body = el('div', { id: 'member-ability-body', class: 'member-ability-body' });
    const buttons = new Map();
    const statGrid = (title, rows) => el('section', { class: 'ability-stat-section' },
      el('h3', {}, title),
      el('dl', { class: 'ability-stat-grid' }, rows.map(([key, value]) =>
        el('div', { class: 'ability-stat-cell' }, el('dt', {}, key), el('dd', {}, String(value))))));
    function effectPanel() {
      const groups = SLOTS.flatMap(slot => {
        const gear = m.equip[slot];
        if (!gear) return [];
        if (fixedEquipmentRun(session.game)) {
          return [el('div', { class: 'ability-effect-group' }, el('h4', {}, SLOT_LABEL[slot]),
            fixedGearDetails(data, fixedGearView(data, gear)))];
        }
        const rows = equipmentEffectRows(data, m, gear);
        if (!rows.length) return [];
        return [el('div', { class: 'ability-effect-group' },
          el('h4', {}, SLOT_LABEL[slot], '：', gearDef(data, gear).name),
          el('ul', {}, rows.map(row => el('li', {}, equipmentEffectContent(data, row)))))];
      });
      return el('section', { class: 'panel ability-effects' },
        el('h3', {}, fixedEquipmentRun(session.game)?'装備の固定効果':'エンチャント・付与効果'),
        groups.length ? groups : el('p', { class: 'small muted' }, '付与効果なし'));
    }
    function selectMode(mode) {
      abilityMode = mode;
      for (const [id, button] of buttons) button.setAttribute('aria-pressed', String(id === mode));
      if (mode === 'status') return render(body, statusSusceptibilityPanel(data, session.game, index));
      if (mode === 'elements') return render(body, elementResistancePanel(data, session.game, index));
      render(body,
        el('p', { class: 'muted small ability-next-level' }, m.lv < cap ? `次のレベルまで ${Math.max(0, xpToNext(data, m.lv) - m.xp)}` : '最大レベル'),
        statGrid('基礎能力', baseRows),
        statGrid('戦闘能力', combatRows),
        effectPanel(),
        el('details', { class: 'panel aptitude-toggle' },
          el('summary', {}, usesEquipmentWeight(m) ? '能力成長' : '能力適性'),
          jobAptitudeChart(data.jobsById.get(m.job), generation, m)),
        shieldSkillStatus(m, true));
    }
    const nav = el('div', { class: 'member-ability-tabs', role: 'group', 'aria-label': '能力のメニュー' },
      modes.map(([id, title]) => {
        const button = el('button', { type: 'button', 'aria-controls': body.id,
          onclick: () => { if (abilityMode !== id) selectMode(id); } }, title);
        buttons.set(id, button);
        return button;
      }));
    selectMode(modes.some(([id]) => id === abilityMode) ? abilityMode : 'stats');
    return [nav, body];
  }
  const recommendationError = el('p',{class:'error small',role:'status'});
  const weighted = usesEquipmentWeight(m);
  const weight = tab === 'equipment' && weighted ? equipmentWeight(data, m) : null;
  const skillStatuses = member => ['actions', 'passives', 'ultimate']
    .flatMap(kind => equippedSkillIds(member, kind)).map(id => data.skills.get(id)).filter(Boolean)
    .map(skill => ({ skill, reason: skillWeaponBlock(data, member, skill) }));
  const skillAvailability = tab === 'equipment' && weighted ? skillStatuses(m) : [];
  const blockedJobSkills = skillAvailability.filter(({ skill, reason }) =>
    reason && skill.job === m.job && skill.kind !== 'passive');
  const offWeapon = skillAvailability.filter(({ skill, reason }) =>
    !reason && skill.job === m.job && skill.kind !== 'passive' && equippedProficiency(data, m, skill) < 1);
  const lastTargetStar = journeyTargetStar(data, session.game, session.run?.dungeonId);
  const targetStar = requestedRecommendationStar === undefined ? lastTargetStar : requestedRecommendationStar;
  function recommendEquipment(prioritizeJobSkills = false, source) {
    recommendationError.textContent = '';
    const focusAfter = () => view.querySelector('[data-recommend-equipment]');
    try {
      if(m.equipmentSchema==='fixed-equipment-v1') {
        // All preview operations are pure and use the latest saved lock choices.
        const beforeGame=session.game, before=structuredClone(beforeGame.party[index]);
        const mode=requestedRecommendationMode;
        const result=recommendAutoLoadout(data,beforeGame,before,{mode,targetStar,prioritizeJobSkills});
        const equipment=Object.fromEntries(SLOTS.map(slot=>[slot,result.equip[slot]?.uid??null]));
        const stoneUids=Array.from({length:MAGIC_STONE_SLOTS},(_,i)=>result.stones.find(stone=>stone.ownerMemberId===before.id&&stone.slotIndex===i)?.uid??null);
        const gearChanged=SLOTS.some(slot=>equipment[slot] !== (before.equip[slot]?.uid??null));
        const previousStones=equippedMagicStones(beforeGame,before.id);
        const stonesChanged=stoneUids.some((uid,i)=>uid !== (previousStones.find(stone=>stone.slotIndex===i)?.uid??null));
        if(!gearChanged&&!stonesChanged) {
          recommendationError.textContent='条件に合う改善候補がないため、現在の装備・魔石を維持します。';
          return;
        }
        const preview=previewRecommendedLoadout(data,beforeGame,{memberId:before.id,equipment,stoneUids,mode});
        const candidate=preview.draft.party[index];
        const priorReasons=new Map(skillStatuses(structuredClone(before)).map(({skill,reason})=>[skill.id,reason]));
        const statuses=skillStatuses(structuredClone(candidate));
        const changedSkills=statuses.filter(({skill,reason})=>priorReasons.has(skill.id)&&Boolean(priorReasons.get(skill.id))!==Boolean(reason));
        const skillChecks=statuses.map(({skill,reason})=>({name:skill.name,before:priorReasons.get(skill.id)||'使用可能',after:reason||'使用可能'}));
        const enabled=changedSkills.filter(({reason})=>!reason).map(({skill})=>skill.name);
        const blocked=changedSkills.filter(({reason})=>reason).map(({skill,reason})=>skill.name+'（'+reason+'）');
        openRecommendedEquipmentDialog({data,game:beforeGame,afterGame:preview.draft,before,after:candidate,enabled,blocked,source,focusAfter,targetStar,mode,skillChecks,
          onApply:()=>commitRecommendedLoadout(session,data,preview),
          onApplied:()=>showMember(index,'equipment',null,{scroll:false})});
        return;
      }
      const before = structuredClone(m);
      if (weighted) {
        const after = structuredClone(session.game);
        const candidate = after.party[index];
        equipRecommended(data, after, candidate, { prioritizeJobSkills, targetStar });
        const changes = SLOTS.filter(slot => candidate.equip[slot]?.uid !== m.equip[slot]?.uid);
        const priorReasons = new Map(skillAvailability.map(({ skill, reason }) => [skill.id, reason]));
        const changedSkills = skillStatuses(candidate).filter(({ skill, reason }) =>
          priorReasons.has(skill.id) && Boolean(priorReasons.get(skill.id)) !== Boolean(reason));
        const enabled = changedSkills.filter(({ reason }) => !reason).map(({ skill }) => skill.name);
        const restoresJobSkill = changedSkills.some(({ skill, reason }) =>
          !reason && blockedJobSkills.some(blocked => blocked.skill.id === skill.id));
        const improvesWeapon = prioritizeJobSkills && offWeapon.some(({skill}) =>
          !skillWeaponBlock(data, candidate, skill) && equippedProficiency(data, candidate, skill) === 1);
        if (!changes.length || (prioritizeJobSkills && !restoresJobSkill && !improvesWeapon)) {
          recommendationError.textContent = prioritizeJobSkills
            ? '所持品・重量上限・固定枠の条件内で、現職の技能に合う装備候補が見つかりません。'
            : '現在の構成から変更はありません。';
          return;
        }
        const blocked = changedSkills.filter(({ reason }) => reason).map(({ skill, reason }) => `${skill.name}（${reason}）`);
        openRecommendedEquipmentDialog({ data, game:session.game, before, after: candidate, enabled, blocked, source, focusAfter, targetStar,
          onApply: () => {
            updateParty(game => {
              game.party[index] = candidate;
              game.storage.gear = after.storage.gear;
            });
            return session.game.party[index];
          }, onApplied: () => showMember(index, 'equipment', null, { scroll: false }) });
      } else {
        // 旧セーブの即時適用は従来どおり。確定した能力値で結果を表示する。
        updateParty(game => {
          const member = game.party[index];
          delete member.equipmentLocks;
          equipRecommended(data, game, member);
        });
        showMember(index, 'equipment', null, { scroll: false });
        openRecommendedEquipmentDialog({ data, before, after: session.game.party[index], source, focusAfter });
      }
    } catch(e) { recommendationError.textContent = e.message; }
  }
  render(view,
    memberNavigation(index, tab, tab === 'equipment' ? undefined : next =>
      showMember(next, tab, null, { abilityMode })),
    tab === 'equipment' ? [
    el('div', { class: 'member-gear-tools' },
      weight ? el('span', { class: weight.ok ? 'small' : 'equipment-warning' },
        `装備重量：${weightLabel(weight)}`) : el('h2', {}, '装備'),
      el('button', { type: 'button', disabled: session.inDungeon || session.readOnly,
        'aria-haspopup': 'dialog', 'data-recommend-equipment': 'true',
        onclick: event => recommendEquipment(false, event.currentTarget) }, 'おまかせ装備')),
    weighted ? el('label', { class: 'small' }, 'おまかせ装備の対象★ ',
      el('select', { class: 'select', 'aria-label': 'おまかせ装備の対象★', disabled: session.inDungeon || session.readOnly,
        onchange: event => {
          requestedRecommendationStar = event.target.value === '' ? null : Number(event.target.value);
          showMember(index, 'equipment', null, { scroll: false });
          view.querySelector('select[aria-label="おまかせ装備の対象★"]')?.focus({preventScroll:true});
        } },
        el('option', { value: '', selected: targetStar == null }, 'Lvから推定'),
        Array.from({length:12},(_,i)=>el('option',{value:String(i+1), selected:targetStar===i+1},
          '★'+(i+1)+(lastTargetStar===i+1?'（前回の行先）':''))))) : null,
    fixedEquipmentRun(session.game)?el('div',{class:'small muted','aria-label':'魔石容量'},
      '使用容量 '+equippedMagicStones(session.game,m.id).reduce((n,stone)=>n+(magicStoneCatalog.item(stone.itemId)?.cost??0),0)+' / '+magicStoneCapacity(m.lv),
      nextMagicStoneCapacityLevel(m.lv)!==null?' ／ 次の容量増加：Lv'+nextMagicStoneCapacityLevel(m.lv):''):null,
    fixedEquipmentRun(session.game)?autoLoadoutControls({data,session,memberId:m.id,mode:requestedRecommendationMode,
      disabled:session.inDungeon||session.readOnly,onMode:mode=>{requestedRecommendationMode=mode;},
      onError:message=>{recommendationError.textContent=message;}}):null,
    blockedJobSkills.length ? el('p', { class: 'equipment-warning small' },
      `現在の装備で使えない現職の技能：${blockedJobSkills.map(({ skill, reason }) => `${skill.name}（${reason}）`).join('、')}`) : null,
    offWeapon.length ? el('p', { class: 'small' },
      `得意武器以外で威力90%の現職の技能：${offWeapon.map(({ skill }) => skill.name).join('、')}`) : null,
    blockedJobSkills.length || offWeapon.length ? el('button', { type: 'button', disabled: session.inDungeon || session.readOnly,
      'aria-haspopup': 'dialog', onclick: event => recommendEquipment(true, event.currentTarget) }, '現職のスキルを優先して装備') : null,
    recommendationError,
    el('ul', { class: 'equipment-slots' },
      SLOTS.map((slot) => {
        const source = equipmentSlot(slot);
        const gear = m.equip[source];
        const def = gear ? gearDef(data, gear) : null;
        const rarity = gear && !fixedEquipmentRun(session.game) ? gearRarity(gear) : null;
        const rarityName = gear ? (fixedEquipmentRun(session.game)?'品質 +'+gear.quality:gearRarityLabel(data, rarity)) : null;
        const name = source !== slot ? `【両手持ち】${gearLabel(gear, m)}` : gear ? gearLabel(gear, m) : '未装備';
        const icon = equipmentIcon(def, data) ?? armorIcon(slot);
        const button = el('button', { type: 'button',
          'data-rarity': rarity, title: rarityName,
          'aria-label': gear ? `${SLOT_LABEL[slot]}、${name}、${rarityName}` : null,
          'aria-pressed': 'false', 'aria-controls': equipmentPanel.id, onclick: () => selectSlot(slot) },
          el('span', { class: 'equipment-slot-label' },
            icon ?? el('span', { 'aria-hidden': 'true' }, slotIcons[slot]),
            SLOT_LABEL[slot]),
          el('span', { class: 'equipment-slot-name' }, name));
        slotButtons.set(slot, button);
        return el('li', {}, button);
      })),
    equipmentPanel,
    fixedEquipmentRun(session.game)?el('a',{class:'btn',href:'index.html?facility=workshop'},'工房で魔石を装着・制作'):null,
    shieldSkillStatus(m),
    ] : abilityPanel());
  if (tab === 'equipment' && selectedSlot) selectSlot(selectedSlot);
  window.scrollTo(0, scroll ? 0 : scrollY);
}

function shieldSkillStatus(member, passiveOnly = false) {
  const ids = passiveOnly ? member.loadout?.passives ?? [] : [...(member.loadout?.actions ?? []), ...(member.loadout?.passives ?? [])];
  const skills = ids.map(id => data.skills.get(id)).filter(s => s?.effect?.offhand_types || s?.effect?.shield_bonus);
  if (!skills.length) return null;
  return el('section', {class:'panel shield-skill-status'},
    el('h3', {}, passiveOnly ? '盾パッシブの効果' : '盾とセット中のスキル'),
    skills.map(base => {
      const skill = effectiveSkill(data,member,base), reason = skillWeaponBlock(data,member,skill);
      return el('p', {class:'small'}, `${skill.name}：${reason ? 'セット済み・効果無効（'+reason+'）' : '有効'} ／ ${skillSummary(data,skill)}`);
    }));
}

function skillDetailsButton(member, skill) {
  if (!skill || !data.jobsById.has(skill.job)) return null;
  return el('button', { type: 'button', class: 'skill-details-open', 'aria-haspopup': 'dialog',
    onclick: event => openSkillDetails(data, member, skill, event.currentTarget) }, '詳細');
}

// ---------------- スキル装備・取り外し ----------------
function showLoadout(index, kind = 'actions', selected, browsing = false, states = new Map(), returnToLearn = null) {
  const key = session.game.party[index].id + ':' + kind;
  const state = states.get(key) ?? { kind, filters: {}, selected };
  states.set(key, state);
  state.learned = browsing;
  state.outgoing = null;
  const train = skill => {
    const y = window.scrollY;
    showSkills(index, skill, () => {
      showLoadout(index, kind, state.selected, state.learned, states, returnToLearn);
      window.scrollTo(0, y);
    });
  };
  const switchKind = next => switchSkillTab(
    () => showLoadout(index, next, null, state.learned, states, returnToLearn),
    '.skill-loadout-tabs [aria-selected="true"]');
  render(view,
    memberNavigation(index, 'skills', next => showLoadout(next, kind, null, state.learned, states), {
      skillMode: 'set',
      onSkillLearn: () => showSkills(index),
    }),
    returnToLearn ? el('button', { class: 'ghost sl-back', onclick: returnToLearn }, '‹ 習得・強化に戻る') : null,
    loadoutView(data, session, index, state, { detailsButton: skillDetailsButton, jobName, switchKind, onTrain: train }));
}

// ---------------- スキル習得・強化 ----------------
function showSkills(index, focus, returnToSet) {
  const member = session.game.party[index];
  const ap = memberAp(member);
  const state = focus ? learningState(member, focus) : learningStates.get(member.id) ?? learningState(member);
  if (!focus) learningStates.set(member.id, state);
  const openSet = skill => {
    if (returnToSet && focus?.id === skill.id) return returnToSet();
    const y = window.scrollY;
    const back = () => {
      showSkills(index);
      window.scrollTo(0, y);
    };
    showLoadout(index, skillLoadoutKind(skill), skill.id, !isSkillEquipped(session.game.party[index], skill), new Map(), back);
    const row = view.querySelector('.ls-row.selected');
    row?.scrollIntoView({ block: 'nearest' });
    if (window.matchMedia('(max-width: 759px)').matches) row?.querySelector('.ls-pick')?.click();
  };
  render(view,
    memberNavigation(index, 'skills', next => showSkills(next), {
      ap, onSkillSet: () => showLoadout(index, state.kind, state.selected),
    }),
    returnToSet ? el('button', { class: 'ghost sl-back', onclick: returnToSet }, '‹ セットに戻る') : null,
    learningView(data, session, index, state, { detailsButton: skillDetailsButton, jobName, ap, openSet }),

  );
  if (!focus) {
    // 縦画面でも仲間切替と候補が一緒に見える位置から始める。
    const roster = view.querySelector('.party-member-switch');
    const top = window.matchMedia('(max-width: 759px)').matches ? roster.offsetTop - 60 : 0;
    window.scrollTo(0, top);
  }
}

// ---------------- 枠を選んで付けかえる ----------------
const attackPreviewLabels = [['normal', '攻撃力'], ['subNormal', 'サブ攻撃力'], ['weaponBase', '武技力'],
  ['spell', '魔力'], ['heal', '回復力']];
function showSlot(index, slot, container, refresh) {
  const member = session.game.party[index];
  const key = `${member.id}:${slot}`;
  if (!equipmentSelection.has(key)) equipmentSelection.set(key, {});
  if(fixedEquipmentRun(session.game)){
    const operate=(uid)=>slot==='weapon'?confirmStoneOperation(session,data,'swapWeapon',{memberId:member.id,weaponUid:uid},uid===null?'主武器を外しますか？':'主武器を変更しますか？',refresh):(()=>{try{updateParty(g=>uid===null?unequip(data,g,g.party[index],slot):equipFromStorage(data,g,g.party[index],slot,uid));refresh();}catch(e){alert(e.message);}})();
    render(container,fixedPicker({data,game:session.game,member,slot,state:equipmentSelection.get(key),readOnly:session.inDungeon||session.readOnly,onEquip:operate,onUnequip:()=>operate(null)}));return;
  }
  render(container, equipmentPicker({ data, game: session.game, member, slot, state: equipmentSelection.get(key),
    readOnly: session.inDungeon || session.readOnly,
    onEquip: uid => {
      if (session.inDungeon) throw new Error('ダンジョンの中では装備を変えられません。');
      if (session.readOnly) throw new Error('読み取り専用のセーブでは装備を変えられません。');
      updateParty(game => equipFromStorage(data, game, game.party[index], slot, uid));
      refresh();
    },
    onUnequip: () => {
      if (session.inDungeon) throw new Error('ダンジョンの中では装備を変えられません。');
      if (session.readOnly) throw new Error('読み取り専用のセーブでは装備を変えられません。');
      updateParty(game => unequip(data, game, game.party[index], slot));
      refresh();
    },
  }));
}

(async () => {
  try {
    if (showBlockedSave(view, session)) return;
    data = await loadGameData({fixedEquipmentPublicRelease:true});
    if (session.game?.party && !session.readOnly) { normalizeSessionGame(data, session); session.save(); }
    if (session.hasSave && session.game?.party) {
      if (partyTab === 'storage') showStorage(); else showParty();
    }
    else showCreate();
  } catch (e) {
    render(view, el('p', { class: 'error' }, `読み込みに失敗：${e.message}`), session.loadStatus === 'unsupported' ? el('a', {class:'btn', href:'save.html'}, 'セーブ管理へ') : null);
    console.error(e);
  }
})();




