import { equippedProficiency } from '../f2.js';
import { skillUpgradeView } from '../ui/skill-upgrade.js?v=all-skill-stats-1';
import { openSkillDetails } from '../ui/skill-details.js?v=all-skill-stats-1';
import { ultimateSlotLimit } from '../ultimate-slots.js?v=ultimate-rarity-2';
import { openRecommendedEquipmentDialog } from '../ui/recommended-equipment-dialog.js?v=ultimate-rarity-2';
import { jobSpecialtyView } from '../ui/job-specialties-view.js?v=affix-transfer-1';
import { definitionWeight, equipmentWeight, usesEquipmentWeight, weightLabel } from '../equipment-weight.js';
import { recoverTownParty } from '../town-recovery.js?v=ultimate-rarity-2';
import { equipmentEffectContent, equipmentPicker } from '../ui/equipment-picker.js?v=affix-transfer-1';
import { equipmentEffectRows } from '../equipment-picker-model.js?v=ultimate-rarity-2';
import { gearRarity, gearRarityLabel } from '../equipment-scaling.js?v=rarity-release-1';
import { DEX_COMBAT, activeHealingGeneration, memberCombatGeneration, playerStatKeys } from '../combat-rulebook.js?v=mnd-healing-1';
import { setStoredGearProtection } from '../storage-list.js?v=ultimate-rarity-2';
import { storageView } from '../ui/storage-view.js?v=affix-transfer-1';
import { sectionTabs } from '../ui/section-tabs.js?v=facility-tabs-1';
import { availableAp } from '../ap.js?v=skill-growth-2';
// パーティーの画面：キャラメイク・6人の一覧・能力値・装備8枠
import { loadGameData } from '../gamedata.js?v=ultimate-rarity-2';
import { GameSession } from '../save.js?v=save-v5-2';
import { createNewGame, defaultPartySpecs, normalizeSessionGame } from '../game-state.js?v=ultimate-rarity-2';
import {
  computeStats, equipmentAttackPreview, SLOTS, SLOT_LABEL, STAT_LABEL, equipFromStorage, equipRecommended, unequip, gearDef,
  aptitudeGrade, xpToNext, levelCap, gainXp, makeGear,
} from '../character.js?v=ultimate-rarity-2';
import {
  availableJobs, jobPaths, isLearned, learnBlock, learnAndEquipSkill, equipBlock, equipSkill, unequipSkill, capacity, usedCapacity,
  commonApCost, commonBlock, isCommonRetired, learnCommon, visibleCommonPassives, isJobMastered,
  skillMaxLevel, learnedSkillLevel, effectiveSkill, upgradeSkillBlock, upgradeSkill, skillWeaponBlock,
} from '../growth.js?v=ultimate-rarity-2';
import { skillMp } from '../battle.js?v=enemy-affinities-1';
import { elementResistancePanel } from '../ui/element-resistance.js?v=ultimate-rarity-2';
import { statusSusceptibilityPanel } from '../ui/status-susceptibility.js?v=ultimate-rarity-2';
import { el, render, stars } from '../dom.js?v=skill-growth-2';
import { describeSkillForUI, healingSkillReference } from '../skill-effects.js?v=skill-preview-1';
import { describeCommonSkillForUI, commonLootNoteForUI } from '../skill-ui-copy.js?v=ordinary-rarity-ap-1';
import { SKILL_CATEGORIES, skillCategory, skillLoadoutKind, equippedSkillIds, isSkillEquipped, skillCostLabel, skillWeaponText, prerequisiteText } from '../ui/skill-presentation.js?v=ultimate-rarity-2';

import { setSceneMusic } from '../battle-music.js?v=total-test-1';

import { installGameShell } from '../ui/game-shell.js?v=study-journal-1';
import { uiIcon } from '../ui/pixel-icons.js?v=skill-growth-2';
import { armorIcon, equipmentIcon } from '../ui/equipment-icons.js?v=affix-transfer-1';
import { portraitIcon, portraitLabel, PORTRAIT_GROUPS } from '../ui/portrait.js?v=skill-growth-2';
import { skillIcon as renderSkillIcon } from '../ui/skill-icons.js?v=ultimate-rarity-2';
import { skillRefreshJobGrades } from '../skill-refresh.js';

const view = document.getElementById('view');
setSceneMusic('facility');
const session = new GameSession();
installGameShell('party', session);
session.installAutoSave(window);
let data;
const skillCategoryOpen = new Map();
const storageSelection = {};
const equipmentSelection = new Map();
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
  render(view, el('h2', { class: 'chapter-title' }, '所持品'), storageView(data, session.game, storageSelection, {
    onProtect: session.inDungeon || session.readOnly ? null : (uid,locked) => {
      try {
        session.transactTown(game=>setStoredGearProtection(game,uid,locked));
        showStorage();
        view.querySelector('[data-gear-protection]')?.focus({preventScroll:true});
      } catch(error) { alert(error.message); }
    },
  }));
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
      session.loadStatus === 'retired' ? el('p', { class: 'panel small' }, '保存形式を更新しました。ゲームは新しく開始し、学習記録・学習日誌・設定は引き継ぎます。古いゲーム画面は閉じてください。') : null,
      roster, editor,
      el('button', { class: 'primary', onclick: () => {
        if ((session.hasSave || session.loadStatus === 'broken' || session.loadStatus === 'retired') &&
            !confirm('いまのセーブを上書きして、はじめから始めます。よろしいですか？（学習記録は消えません）')) return;
        const firstParty = !session.game?.party;
        const party = specs.map((m, i) => ({ ...m, name: m.name.trim() || `${i + 1}人目` }));
        if (!session.startNew(createNewGame(data, party))) { alert(session.loadError ?? 'セーブを確認できません。別の画面を閉じ、再読み込みしてください。'); return; }
        if (firstParty) return window.location.replace('index.html');
        showParty();
      } }, `この${specs.length}人で冒険をはじめる`),
      session.game?.party ? el('button', { class: 'ghost', onclick: showParty }, 'やめる') : null));
  window.scrollTo(0, 0);
}

// ---------------- 仲間の一覧 ----------------
function bar(cur, max, cls) {
  return el('div', { class: `meter ${cls}` }, el('span', { style: `width:${Math.max(0, Math.min(100, (cur / max) * 100))}%` }));
}

function showParty() {
  partyTab = 'members';
  renderPartyTabs();
  const g = session.game;
  render(view,
    session.inDungeon ? el('div', { class: 'panel small error' }, 'ダンジョンの中では装備を変えられません。') : null,
    el('div', { class: 'muted small' }, `お金 ${g.gold}・所持品の装備 ${g.storage.gear.length}個`),
    el('h2', { class: 'chapter-title' }, `冒険中の仲間（${g.party.length}人）`),
    el('p', { class: 'muted small' }, '仲間を選ぶと、装備・能力・スキルを確認できます。'),
    el('ul', { class: 'choice-list party-roster' },
      g.party.map((m, i) => {
        const st = computeStats(data, m);
        return el('li', {},
          el('button', { class: 'roster-card', onclick: () => showMember(i) },
            memberBanner(m, { compact: true }),
            el('div', { class: 'roster-resources' },
              el('div', {}, el('span', {}, `HP　${m.hp} / ${st.hp}`), bar(m.hp, st.hp, 'hp')),
              el('div', {}, el('span', {}, `MP　${m.mp} / ${st.mp}`), bar(m.mp, st.mp, 'mp')))));
      })),
    new URLSearchParams(location.search).has('debug') ? debugTools() : null,
  );
  window.scrollTo(0, 0);
}

// ---------------- 1人の詳しい画面 ----------------
function gearLabel(gear, member) {
  const def = gearDef(data, gear);
  const apt = usesEquipmentWeight(member) ? null : aptitudeGrade(data, member.job, def);
  const enh = gear.enh ? `+${gear.enh}` : '';
  return `${def.name}${enh}（★${def.star}${apt ? `・適正${apt}` : usesEquipmentWeight(member) ? `・重量${definitionWeight(data,def)}` : ''}）`;
}

const slotIcons = { weapon: '⚔', offhand: '†', accessory1: '✦', accessory2: '✧' };

function memberBanner(member, { compact = false } = {}) {
  return el('div', { class: `equipment-banner${compact ? ' equipment-banner-compact' : ''}` },
    el('span', { class: 'equipment-portrait', 'aria-hidden': 'true' }, portraitIcon(member.icon, { small: compact })),
    el('div', {}, el('strong', {}, member.name),
      el('span', { class: 'muted small' }, jobName(member.job)),
      el('span', { class: 'member-level small' }, `Lv ${member.lv}`)));
}

/** 詳細画面からも、一覧と同じ並びのまま全員を選べる。 */
function memberSwitcher(index, select = showMember) {
  return el('div', { class: 'party-member-switch', role: 'group', 'aria-label': '確認する仲間' },
    session.game.party.map((member, i) => el('button', {
      type: 'button', 'aria-pressed': String(i === index),
      'aria-label': `${i + 1}人目・${member.name}・${jobName(member.job)}`,
      onclick: () => {
        select(i);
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
  skillMode = 'learn', onSkillLearn = () => showSkills(index), onSkillSet = () => showLoadout(index),
} = {}) {
  return [
    el('button', { class: 'ghost', onclick: showParty }, '← パーティーの一覧へ'),
    memberSwitcher(index, switchMember ?? (next => showMember(next, active))),
    memberBanner(session.game.party[index]),
    el('div', { class: 'member-main-tabs', role: 'group', 'aria-label': 'キャラクターのメニュー' },
      [['skills', 'スキル'], ['equipment', '装備'], ['abilities', '能力']].map(([id, title]) =>
        el('button', { type: 'button', 'aria-pressed': String(active === id),
          onclick: () => { if (active !== id) switchMemberTab(index, id); } }, title))),
    active === 'skills' ? el('div', { class: 'member-skill-tabs', role: 'group', 'aria-label': 'スキルのメニュー' },
      el('button', { type: 'button', 'aria-pressed': String(skillMode === 'learn'),
        onclick: () => { if (skillMode !== 'learn') switchSkillTab(onSkillLearn); } }, '習得'),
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
  function selectSlot(slot) {
    selectedSlot = slot;
    for (const [id, button] of slotButtons) button.setAttribute('aria-pressed', String(id === slot));
    equipmentPanel.hidden = false;
    showSlot(index, slot, equipmentPanel, () => showMember(index, 'equipment', slot, { scroll: false }));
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
        const rows = equipmentEffectRows(data, m, gear);
        if (!rows.length) return [];
        return [el('div', { class: 'ability-effect-group' },
          el('h4', {}, SLOT_LABEL[slot], '：', gearDef(data, gear).name),
          el('ul', {}, rows.map(row => el('li', {}, equipmentEffectContent(data, row)))))];
      });
      return el('section', { class: 'panel ability-effects' },
        el('h3', {}, 'エンチャント・付与効果'),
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
  const skillStatuses = member => ['actions', 'passives', 'ultimate']
    .flatMap(kind => equippedSkillIds(member, kind)).map(id => data.skills.get(id)).filter(Boolean)
    .map(skill => ({ skill, reason: skillWeaponBlock(data, member, skill) }));
  const skillAvailability = tab === 'equipment' && weighted ? skillStatuses(m) : [];
  const blockedJobSkills = skillAvailability.filter(({ skill, reason }) =>
    reason && skill.job === m.job && skill.kind !== 'passive');
  const offWeapon = skillAvailability.filter(({ skill, reason }) =>
    !reason && skill.job === m.job && skill.kind !== 'passive' && equippedProficiency(data, m, skill) < 1);
  function recommendEquipment(prioritizeJobSkills = false, source) {
    recommendationError.textContent = '';
    const focusAfter = () => view.querySelector('[data-recommend-equipment]');
    try {
      const before = structuredClone(m);
      if (weighted) {
        const after = structuredClone(session.game);
        const candidate = after.party[index];
        equipRecommended(data, after, candidate, { prioritizeJobSkills });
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
        openRecommendedEquipmentDialog({ data, before, after: candidate, enabled, blocked, source, focusAfter,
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
    el('button', { type: 'button', class: 'primary', disabled: session.inDungeon || session.readOnly,
      'aria-haspopup': 'dialog', 'data-recommend-equipment': 'true',
      onclick: event => recommendEquipment(false, event.currentTarget) }, 'おまかせ装備'),
    blockedJobSkills.length ? el('p', { class: 'equipment-warning small' },
      `現在の装備で使えない現職の技能：${blockedJobSkills.map(({ skill, reason }) => `${skill.name}（${reason}）`).join('、')}`) : null,
    offWeapon.length ? el('p', { class: 'small' },
      `得意武器以外で威力90%の現職の技能：${offWeapon.map(({ skill }) => skill.name).join('、')}`) : null,
    blockedJobSkills.length || offWeapon.length ? el('button', { type: 'button', disabled: session.inDungeon || session.readOnly,
      'aria-haspopup': 'dialog', onclick: event => recommendEquipment(true, event.currentTarget) }, '現職のスキルを優先して装備') : null,
    recommendationError,
    el('h2', {}, '装備'),
    weighted ? el('p',{class:equipmentWeight(data,m).ok?'small':'equipment-warning'},
      `装備重量：${weightLabel(equipmentWeight(data,m))}`) : null,
    el('ul', { class: 'equipment-slots' },
      SLOTS.map((slot) => {
        const gear = m.equip[slot];
        const def = gear ? gearDef(data, gear) : null;
        const rarity = gear ? gearRarity(gear) : null;
        const rarityName = gear ? gearRarityLabel(data, rarity) : null;
        const name = gear ? gearLabel(gear, m) : '未装備';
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
    shieldSkillStatus(m),
    ] : abilityPanel());
  if (tab === 'equipment' && selectedSlot) selectSlot(selectedSlot);
  window.scrollTo(0, scroll ? 0 : scrollY);
}

function skillIcon(skill, member) {
  return renderSkillIcon(data, skill, member);
}

function shieldSkillStatus(member, passiveOnly = false) {
  const ids = passiveOnly ? member.loadout?.passives ?? [] : [...(member.loadout?.actions ?? []), ...(member.loadout?.passives ?? [])];
  const skills = ids.map(id => data.skills.get(id)).filter(s => s?.effect?.offhand_types || s?.effect?.shield_bonus);
  if (!skills.length) return null;
  return el('section', {class:'panel shield-skill-status'},
    el('h3', {}, passiveOnly ? '盾パッシブの効果' : '盾とセット中のスキル'),
    skills.map(base => {
      const skill = effectiveSkill(data,member,base), reason = skillWeaponBlock(data,member,skill);
      return el('p', {class:'small'}, `${skill.name}：${reason ? 'セット済み・効果無効（'+reason+'）' : '有効'} ／ ${describeSkillForUI(data,skill)}`);
    }));
}

function skillDetailsButton(member, skill) {
  if (!skill || !data.jobsById.has(skill.job)) return null;
  return el('button', { type: 'button', class: 'skill-details-open', 'aria-haspopup': 'dialog',
    onclick: event => openSkillDetails(data, member, skill, event.currentTarget) }, '詳細');
}

// ---------------- スキル装備・取り外し ----------------
// ショップと同じ「一覧グリッド + 選択したスキルの詳細」構成で管理する。
function showLoadout(index, kind = 'actions', message = '', skillId = '', position = null) {
  const member = session.game.party[index];
  const cap = capacity(data, member);
  const used = usedCapacity(data, member);
  const isPassiveKind = kind === 'passives';
  const isUltimateKind = kind === 'ultimate';
  const equippedIds = equippedSkillIds(member, kind);
  const skills = [...data.skills.values()]
    .filter(skill => skillLoadoutKind(skill) === kind && isLearned(member, skill))
    .sort((a, b) => Number(equippedIds.includes(b.id)) - Number(equippedIds.includes(a.id))
      || Number(a.job !== member.job) - Number(b.job !== member.job)
      || a.job.localeCompare(b.job) || a.path.localeCompare(b.path) || a.stage - b.stage);
  let selected = skills.find(skill => skill.id === skillId) ?? skills[0];

  function refreshLoadout(update, selectedId) {
    const { scrollX, scrollY } = window;
    const position = { scrollX, scrollY, gridTop: grid.scrollTop };
    let message;
    try {
      message = update();
    } catch (error) {
      message = error.message;
    }
    showLoadout(index, kind, message, selectedId, position);
  }

  function changeSkill(skill, equipped) {
    refreshLoadout(() => {
      let message = '';
      updateParty(game => {
        const target = game.party[index];
        if (equipped) {
          const sub = target.equip.offhand;
          if (unequipSkill(data, game, target, skill.id)) message = `${data.equipment.get(sub.id).name}を所持品に戻しました（二刀流の条件を満たさなくなったため）。`;
        }
        else equipSkill(data, target, skill.id);
      });
      return message;
    }, skill.id);
  }

  function clearLoadout() {
    refreshLoadout(() => session.transactTown(game => {
      const target = game.party[index];
      let message = '';
      for (const skillId of equippedIds) {
        const sub = target.equip.offhand;
        if (unequipSkill(data, game, target, skillId)) {
          message = `${data.equipment.get(sub.id).name}を所持品に戻しました（二刀流の条件を満たさなくなったため）。`;
        }
      }
      return message;
    }), selected?.id);
  }

  const detail = el('section', { class: 'shop-detail skill-shop-detail', 'aria-label': 'スキル詳細' });
  const grid = el('div', { class: 'shop-grid skill-shop-grid', role: 'group', 'aria-label': '習得済みスキル一覧', tabindex: '0' });
  const nodes = new Map();

  function selectSkill(base) {
    const skill = effectiveSkill(data, member, base);
    selected = base;
    for (const [id, node] of nodes) node.setAttribute('aria-pressed', String(id === skill.id));
    const equipped = equippedIds.includes(skill.id);
    const blocked = !equipped ? equipBlock(data, member, skill) : '';
    const weaponReason = skillWeaponBlock(data, member, skill);
    const level = learnedSkillLevel(member, base);
    render(detail,
      el('header', {}, skillIcon(skill, member),
        el('div', {}, el('h2', {}, `${skill.name}${skillMaxLevel(skill)>1?` Lv${level}`:""}`),
          equipped ? el('span', { class: 'skill-shop-equipped' }, '装着中') : null)),
      el('p', { class: 'skill-shop-effect' }, describeSkillForUI(data, skill, level)),
      healingSkillReference(data, skill) ? el('p', { class: 'small muted' }, healingSkillReference(data, skill)) : null,
      el('p', { class: 'shop-description' }, [jobName(skill.job), skillCategory(skill), skillCostLabel(skill)].join(' ／ ')),
      el('dl', { class: 'shop-facts' },
        el('div', {}, el('dt', {}, '装備枠'), el('dd', {}, skill.isFinal ? '奥義 1枠' : String(skill.cost))),
        el('div', {}, el('dt', {}, '装備条件'), el('dd', {}, skillWeaponText(data, skill))),
        !isPassiveKind ? el('div', {}, el('dt', {}, '消費MP'), el('dd', {}, String(skillMp(data, member, skill)))) : null,
        el('div', {}, el('dt', {}, '発動Lv'), el('dd', {}, skillMaxLevel(skill)>1?`Lv${level}（習得済みの最高Lv）`:"修得済み"))),
      skill.isFinal ? el('p', { class: 'small muted' }, `ゲージ満タンで使用できます。転職後も装備でき、奥義は最大${ultimateSlotLimit(data)}つまで装備できます。`) : null,
      weaponReason ? el('p', { class: 'small muted' }, `現在の装備では使用・発動できません：${weaponReason}`) : null,
      blocked ? el('p', { class: 'small muted' }, blocked) : null,
      el('div', { class: 'shop-actions' },
        skillDetailsButton(member, base),
        el('button', { type: 'button', class: equipped ? 'ghost' : 'primary', disabled: session.inDungeon || !!blocked,
          onclick: () => changeSkill(base, equipped) }, equipped ? '取り外す' : '装着する')));
  }

  render(grid, skills.map(skill => {
    const equipped = equippedIds.includes(skill.id);
    const level = learnedSkillLevel(member, skill);
    const button = el('button', {
      type: 'button', class: 'shop-slot skill-shop-slot', 'data-item': skill.id, 'aria-pressed': 'false',
      'aria-label': `${skill.name}${skillMaxLevel(skill)>1?` Lv${level}`:""}、${skillCostLabel(skill)}${equipped ? '、装着中' : ''}`,
      onclick: () => selectSkill(skill),
    }, skillIcon(skill, member), el('span', { class: 'shop-slot-name' }, skill.name),
    el('span', { class: 'shop-slot-count', 'aria-hidden': 'true' }, `${skillMaxLevel(skill)>1?`Lv${level}・`:""}${skillCostLabel(skill)}${equipped ? ' ・ 装着中' : ''}`));
    nodes.set(skill.id, button);
    return button;
  }));

  const tabs = [
    ['actions', `アクティブ（${used.actions}/${cap.actions}）`],
    ['passives', `パッシブ（${used.passives}/${cap.passives}）`],
    ['ultimate', `奥義（${equippedSkillIds(member, 'ultimate').length}/${ultimateSlotLimit(data)}）`],
  ];
  render(view,
    memberNavigation(index, 'skills', next => showLoadout(next, kind), {
      skillMode: 'set', onSkillLearn: () => showSkills(index, selected?.job, selected?.id),
    }),
    el('h2', {}, 'スキルセット'),
    el('p', { class: 'muted small' }, '習得済みスキルを選び、詳細を確認して装着・取り外しできます。転職前に覚えた技能と奥義も持ち出せます。'),
    message ? el('p', { class: 'error', role: 'status' }, message) : null,
    el('div', { class: 'skill-loadout-tabs', role: 'tablist', 'aria-label': 'スキルの種類' }, tabs.map(([key, label]) =>
      el('button', { class: `skill-loadout-tab${kind === key ? ' active' : ''}`, role: 'tab', 'aria-selected': String(kind === key),
        onclick: () => {
          if (kind !== key) switchSkillTab(() => showLoadout(index, key), '.skill-loadout-tabs [aria-selected="true"]');
        } }, label))),
    el('button', { type: 'button', class: 'ghost',
      disabled: session.inDungeon || !equippedIds.length,
      onclick: clearLoadout }, 'このタブのスキルをすべて外す'),
    skills.length ? el('div', { class: 'shop-layout skill-shop-layout skill-loadout-layout' }, detail, grid)
      : el('section', { class: 'shop-detail skill-shop-empty' },
        el('p', { class: 'muted' }, isUltimateKind ? '習得済みの奥義はありません。習得条件は上の「習得」で確認できます。' : '習得済みのスキルはありません。'),
        el('p', { class: 'small muted' }, '上の「習得」からスキルを覚えられます。')));
  if (selected) selectSkill(selected);
  if (position) {
    grid.scrollTop = position.gridTop;
    window.scrollTo({ left: position.scrollX, top: position.scrollY, behavior: 'instant' });
  } else {
    window.scrollTo(0, 0);
  }
}

// ---------------- スキルツリー ----------------
function showSkills(index, jobId, skillId, message = '') {
  const member = session.game.party[index];
  const jobs = [member.job, ...(member.visitedJobs ?? []).filter((id) => id !== member.job && data.jobsById.has(id))];
  const job = jobs.includes(jobId) ? jobId : member.job;
  const jobBranches = jobPaths(data, job, member);
  const jobSkills = [...jobBranches.values()].flat();
  const basic = jobSkills.every(skill=>skill.effect.master);
  let paths = basic ? SKILL_CATEGORIES.map(name => [name, []]) : [...jobBranches.entries()];
  if (basic) for (const skill of jobSkills) {
    paths.find(([name]) => name === skillCategory(skill))[1].push(skill);
  }
  if (basic) paths = paths.filter(([, skills]) => skills.length);

  const skills = paths.flatMap(([, branch]) => branch);
  let selected = skills.find((skill) => skill.id === skillId) ?? skills[0];
  const detail = el('section', { class: 'shop-detail skill-shop-detail skill-learning-detail', 'aria-label': '選んだスキル' });
  const nodes = new Map();

  function updateSkill(fn) {
    try {
      let result;
      updateParty((game) => { result = fn(game.party[index]); });
      showSkills(index, job, selected.id, typeof result === 'string' ? result : '');
    } catch (error) {
      showSkills(index, job, selected.id, error.message);
    }
  }

  // 習得・強化の操作を詳細カード右下の小さなフッターに集約する。
  function learningFooter({ skill, ap, costLabel = '習得', label = '覚える', reason = '', status, onAction }) {
    const blocked = session.inDungeon ? '遠征中は習得・強化できません。' : reason;
    const state = status || (blocked ? (session.inDungeon ? '遠征中' : /^AP/.test(blocked) ? 'AP不足' : '条件未達') : '');
    return [
      !status && blocked ? el('p', { class: 'small muted skill-learning-note' }, blocked) : null,
      el('div', { class: 'skill-learning-footer' },
        ap != null ? el('span', { class: 'small muted skill-learning-cost' }, `${costLabel} AP ${ap}`) : null,
        el('div', { class: 'skill-learning-actions' },
          skillDetailsButton(member, skill),
          state ? el('span', { class: `skill-learning-state${status ? ' learned' : ''}` }, state)
            : el('button', { type: 'button', class: 'primary skill-learning-action',
              'aria-label': `${label}（AP ${ap}）`, onclick: onAction }, label))),
    ];
  }

  function selectSkill(skill) {
    selected = skill;
    for (const [id, node] of nodes) node.setAttribute('aria-pressed', String(id === skill.id));
    const learned = isLearned(member, skill);
    const learnReason = learnBlock(data, member, skill);
    const upgradeReason = upgradeSkillBlock(data, member, skill);
    const level = learnedSkillLevel(member, skill);
    const next = skill.effect.levels?.[level - 1];
    const effective = effectiveSkill(data, member, skill);
    const prerequisite = prerequisiteText(data, member, skill);
    const equipment = skillWeaponText(data, effective);
    const healingReference = healingSkillReference(data, effective);
    const mp = skill.kind === 'passive' ? null : skillMp(data, member, skill);
    const meta = [skill.kind === 'passive' ? 'パッシブ' : skill.isFinal && mp === 0 ? null : `MP ${mp}`,
      skillCostLabel(skill), skill.isFinal ? 'ゲージ満タンで使用' : null].filter(Boolean);
    const hasLevels = learned && skillMaxLevel(skill) > 1;
    render(detail,
      el('header', { class: 'skill-learning-detail-header' }, skillIcon(skill, member),
        el('h2', {}, `${skill.name}${hasLevels ? ` Lv${level}` : ''}`),
        el('div', { class: 'skill-learning-meta' }, meta.map(value => el('span', {}, value)))),
      el('p', { class: 'skill-shop-effect' }, describeSkillForUI(data, effective, level)),
      healingReference ? el('p', { class: 'small muted skill-learning-note' }, healingReference) : null,
      prerequisite !== 'なし' ? el('p', { class: 'small muted skill-learning-note' }, `前提：${prerequisite}`) : null,
      equipment !== '条件なし' ? el('p', { class: 'small muted skill-learning-note' }, `装備条件：${equipment}`) : null,
      hasLevels ? el('section', { class: 'skill-learning-upgrade' },
        el('p', { class: 'small muted' }, `習得Lv ${level}/${skillMaxLevel(skill)}（習得済みの最高Lvで発動）`),
        next ? skillUpgradeView(data, member, skill)
          : el('p', { class: 'small muted' }, '最大Lvです。')) : null,
      !learned ? learningFooter({ skill, ap: skill.apToLearn, reason: learnReason,
        onAction: () => updateSkill((m) => learnAndEquipSkill(data, m, skill.id)) })
        : next ? learningFooter({ skill, ap: next.ap, costLabel: '強化', label: `Lv${level + 1}へ強化`, reason: upgradeReason,
          onAction: () => updateSkill((m) => upgradeSkill(data, m, skill.id)) })
          : learningFooter({ skill, status: '習得済み' }));
  }

  const commonNodes = visibleCommonPassives(data, member);

  function selectCommon(node) {
    selected = { id: `common:${node.id}`, kind: 'common' };
    for (const [id, button] of nodes) button.setAttribute('aria-pressed', String(id === selected.id));
    const learned = (member.common ?? []).includes(node.id);
    const reason = commonBlock(data, member, node);
    const retired = isCommonRetired(node);
    const lootNote = commonLootNoteForUI(node);
    render(detail,
      el('header', { class: 'skill-learning-detail-header' }, skillIcon({ kind: 'passive' }, member), el('h2', {}, node.name),
        el('div', { class: 'skill-learning-meta' }, el('span', {}, '共通パッシブ'),
          retired ? null : el('span', {}, `必要Lv ${node.level}`))),
      el('p', { class: 'skill-shop-effect' }, describeCommonSkillForUI(node)),
      lootNote ? el('p', { class: 'small muted skill-learning-note' }, lootNote) : null,
      retired ? null : el('p', { class: 'small muted skill-learning-note' }, '習得後は装着不要。どのジョブでも効果の条件を満たせば発動します。'),
      retired ? learningFooter({ status: '習得記録あり・習得受付終了' })
        : learned ? learningFooter({ status: '習得済み' })
          : learningFooter({ ap: commonApCost(node), reason,
            onAction: () => updateSkill(target => learnCommon(data, target, node.id)) }));
  }

  const commonKey = `${index}:common`;
  const commonPassives = el('details', {
    class: 'skill-category common-passives',
    open: skillCategoryOpen.get(commonKey) ?? false,
    ontoggle: event => skillCategoryOpen.set(commonKey, event.currentTarget.open),
  },
    el('summary', {}, `共通パッシブ`),
    el('ol', { class: 'shop-grid skill-learning-grid' }, commonNodes.map(node => {
      const learned = (member.common ?? []).includes(node.id);
      const retired = isCommonRetired(node);
      const available = !learned && !commonBlock(data, member, node);
      const state = retired ? '習得済・効果なし' : learned ? '習得済' : available ? '習得可' : '未習得';
      const id = `common:${node.id}`;
      const button = el('button', {
        type: 'button', class: 'shop-slot skill-shop-slot', 'aria-pressed': 'false',
        'aria-label': `${node.name}、共通パッシブ、${state}`,
        onclick: () => selectCommon(node),
      }, skillIcon({ kind: 'passive' }, member),
      el('span', { class: 'shop-slot-name' }, node.name),
      el('span', { class: 'shop-slot-count' }, retired ? '受付終了' : `Lv${node.level}・AP ${commonApCost(node)}`),
      el('span', { class: 'skill-node-state' }, state));
      nodes.set(id, button);
      return el('li', {}, button);
    })));

  render(view,
    memberNavigation(index, 'skills', next => showSkills(next), {
      onSkillSet: () => showLoadout(index, selected?.kind === 'common' ? 'passives' : skillLoadoutKind(selected ?? {}),
        '', selected?.kind === 'common' ? '' : selected?.id),
    }),
    el('div', { class: 'skill-learning-heading' },
      el('h2', {}, 'スキル習得・強化'),
      el('span', { class: 'skill-learning-ap' }, `残りAP ${availableAp(data, member)}`)),
    detail,
    message ? el('p', { class: 'panel small', role: 'status' }, message) : null,
    jobs.length > 1 ? el('label', { class: 'small' }, 'ジョブ',
      el('select', { class: 'select', onchange: (event) => showSkills(index, event.target.value) },
        jobs.map((id) => el('option', { value: id, selected: id === job }, jobName(id))))) : null,
    (paths.length || commonNodes.length) ? el('div', { class: 'skill-learning-layout' },
      el('div', { class: basic ? 'skill-tree skill-independent skill-learning-catalog' : 'skill-tree skill-learning-catalog' },
      el('div', { class: 'skill-tree-root' }, jobName(job), isJobMastered(data, member, job) ? '・極めた！' : ''),
      el('div', { class: 'skill-branches', style: `--branches:${paths.length}` },
        paths.map(([path, branch]) => el('details', {
          class: 'skill-category',
          open: skillCategoryOpen.get(`${index}:${job}:${path}`) ?? false,
          ontoggle: event => skillCategoryOpen.set(`${index}:${job}:${path}`, event.currentTarget.open),
        },
          el('summary', {}, path),
          el('ol', { class: 'shop-grid skill-learning-grid' }, branch.map((skill, i) => {
            const learned = isLearned(member, skill);
            const equipped = isSkillEquipped(member, skill);
            const available = !learned && !learnBlock(data, member, skill);
            const node = el('button', { type: 'button', class: 'shop-slot skill-shop-slot', 'aria-pressed': 'false',
              'aria-label': `${skill.name}、${equipped ? '装着中' : learned ? '習得済' : available ? '習得可' : '未習得'}、${skillCostLabel(skill)}`,
              onclick: () => selectSkill(skill) },
              skillIcon(skill, member),
              el('span', { class: 'shop-slot-name' }, skill.name),
              el('span', { class: 'shop-slot-count' }, `${learned && skillMaxLevel(skill)>1 ? `Lv${learnedSkillLevel(member, skill)}・` : ''}${skillCostLabel(skill)}`),
              el('span', { class: `skill-node-state${equipped ? ' equipped' : ''}` },
                equipped ? '装着中' : learned ? '習得済' : available ? '習得可' : '未習得'));
            nodes.set(skill.id, node);
            const linked = !basic && i > 0 && branch[i - 1].stage === skill.stage - 1;
            return el('li', { class: linked ? 'linked' : '' }, node);
          }))))),
      commonPassives)) : el('p', { class: 'muted' }, 'このジョブのスキルはありません。'),
  );
  const commonSelection = commonNodes.find(node => `common:${node.id}` === skillId);
  if (commonSelection) selectCommon(commonSelection);
  else if (selected) selectSkill(selected);
  else if (commonNodes[0]) selectCommon(commonNodes[0]);
  if (!jobId) window.scrollTo(0, 0);
}

// ---------------- 枠を選んで付けかえる ----------------
const attackPreviewLabels = [['normal', '攻撃力'], ['subNormal', 'サブ攻撃力'], ['weaponBase', '武技力'],
  ['spell', '魔力'], ['heal', '回復力']];
function showSlot(index, slot, container, refresh) {
  const member = session.game.party[index];
  const key = `${member.id}:${slot}`;
  if (!equipmentSelection.has(key)) equipmentSelection.set(key, {});
  render(container, equipmentPicker({ data, game: session.game, member, slot, state: equipmentSelection.get(key),
    readOnly: session.inDungeon,
    onEquip: uid => {
      if (session.inDungeon) throw new Error('ダンジョンの中では装備を変えられません。');
      updateParty(game => equipFromStorage(data, game, game.party[index], slot, uid));
      refresh();
    },
    onUnequip: () => {
      if (session.inDungeon) throw new Error('ダンジョンの中では装備を変えられません。');
      updateParty(game => unequip(data, game, game.party[index], slot));
      refresh();
    },
  }));
}

// ---------------- 動作確認用 ----------------
function debugTools() {
  if (session.inDungeon) return null;
  return el('details', { class: 'panel' },
    el('summary', {}, '動作確認用'),
    el('p', { class: 'muted small' }, 'ここのボタンは動作確認のためだけのものです（本番のゲームにはありません）。'),
    el('button', {
      onclick: () => {
        updateParty((game) => {
          // ★1・★2 の装備を1つずつ所持品へ
          for (const def of data.equipment.values()) if (def.star >= 1 && def.star <= 2 && !def.starterIssued) game.storage.gear.push(makeGear(game, def.id));
        });
        showParty();
      },
    }, '所持品に★1〜★2の装備を1つずつ入れる'),
    el('button', {
      onclick: () => { updateParty((game) => { for (const m of game.party) gainXp(data, m, 100); }); showParty(); },
    }, '全員に経験値+100'),
  );
}

(async () => {
  try {
    data = await loadGameData();
    if (session.game?.party && !session.readOnly) { normalizeSessionGame(data, session); session.save(); }
    if (session.hasSave && session.game?.party) {
      if (partyTab === 'storage') showStorage(); else showParty();
    }
    else showCreate();
  } catch (e) {
    render(view, el('p', { class: 'error' }, `読み込みに失敗：${e.message}`));
    console.error(e);
  }
})();




