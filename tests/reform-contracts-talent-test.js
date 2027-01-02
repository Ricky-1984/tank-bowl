// Riforma contratti+talento 2026-12-30: durate indicizzate,
// anticipo dentro stipendio, estensione dalla scadenza,
// transizione legacy/dead money/potenziale e talento scarso.
import assert from 'node:assert/strict';
import { createCareer } from '../src/state/game-state.js';
import {
  capSummary, contractCapHit, contractTermLimit, guaranteedPctFor,
  scarcityPremiumFactor,
} from '../src/engine/finances.js';
import {
  ensureMarket, generateDraftClass, proposeRenewal,
  renewalAcceptanceChance, renewalDemand, signFreeAgent,
} from '../src/engine/market.js';

const fresh = createCareer({ seed: 'riforma-contratti' });
assert.deepEqual([1,2,3,4,5,6].map((y) =>
  fresh.teams[0].roster.filter((p) => p.contract.yearsLeft === y).length),
[7,8,9,10,10,9], 'scadenze iniziali distribuite');
assert.equal(contractTermLimit({ age: 25, overall: 90 }), 6);
assert.equal(contractTermLimit({ age: 28, overall: 85 }), 5);
assert.equal(contractTermLimit({ age: 31, overall: 90 }), 3);
assert.equal(contractTermLimit({ age: 34, overall: 90 }), 2);
assert.equal(guaranteedPctFor({ overall: 85 }, 5), 0.55);
assert.equal(guaranteedPctFor({ overall: 80 }, 5), 0.45);
assert.equal(guaranteedPctFor({ overall: 85 }, 2), 0.35);
assert.ok(scarcityPremiumFactor({ role: 'WR', overall: 90 }) > 1.39);
assert.ok(scarcityPremiumFactor({ role: 'QB', overall: 90 }) < 1.21);

// Free agency lunga: schedule +1,25%, niente bonus sopra cap.
fresh.phase = 'offseason-free-agency';
const fa = { ...fresh.teams[0].roster[0], id: 'fa-riforma', name: 'Stella Riforma',
  role: 'WR', age: 25, overall: 88, potential: 90, morale: 70,
  contract: { salary: 0, yearsLeft: 0, type: 'veteran' } };
fresh.freeAgents = [fa];
fresh.teams[0].roster = fresh.teams[0].roster.slice(0, 52);
const signed = signFreeAgent(fresh, fresh.teams[0].id, fa.id, 6);
assert.equal(signed.ok, true);
assert.equal(fa.contract.yearsLeft, 6);
assert.equal(fa.contract.bonusProration.length, 0);
assert.equal(contractCapHit(fa, fresh.season), fa.contract.salary);
assert.ok(fa.contract.salarySchedule[1].salary > fa.contract.salarySchedule[0].salary);

// Estensione: stipendio corrente invariato, parte alla scadenza.
const team = fresh.teams[1];
const core = [...team.roster].sort((a,b)=>b.overall-a.overall)[0];
core.overall = 86; core.age = 26; core.morale = 90;
core.contract = { salary: 3, baseSalary: 3, yearsLeft: 2, type: 'veteran',
  guaranteedPct: 0.4, bonusProration: [],
  salarySchedule: [{season:fresh.season,salary:3},{season:fresh.season+1,salary:3.06}] };
const demand = renewalDemand(core, fresh, 4);
assert.ok(renewalAcceptanceChance(core, { salary: demand, years: 4, state: fresh }) >= 0.65);
let ext = null;
for (let i=0;i<8 && !ext?.accepted;i++) {
  delete core.renewalRetryDate; delete core.renewalRejectedWeek;
  // Estensione max 6 anni totali inclusi i 2 rimasti: chiedere 5
  // anni viene limitato a 4 (riequilibrio 2027-01-02).
  ext = proposeRenewal(fresh, team.id, core.id, { salary: demand * 1.25, years: 5 });
}
assert.equal(ext.accepted, true);
assert.equal(core.contract.salary, 3, 'stipendio corrente invariato');
assert.equal(ext.extensionStartSeason, fresh.season + 2);
assert.equal(ext.years, 4, 'estensione limitata a 6 anni totali');
assert.equal(core.contract.yearsLeft, 6);

// Transizione salvataggio esistente idempotente.
const old = createCareer({ seed: 'riforma-transizione' });
old.season = 2035; old.phase = 'offseason-free-agency';
delete old.economy.reformStartSeason; delete old.economy.reformTransitionVersion;
delete old.economy.reformExistingCareer; delete old.economy.scarcityPhaseStart;
const user = old.teams[0];
const legacy = user.roster[0];
legacy.age = 31; legacy.overall = 84; legacy.potential = 96;
legacy.contract = { salary: 5, baseSalary: 5, yearsLeft: 2, type: 'veteran',
  guaranteedPct: 0.4,
  bonusProration: [{season:2035,amount:1},{season:2036,amount:1},{season:2037,amount:0.5}] };
user.finance.deadMoney = [{ season: 2035, amount: 9, cashDue: 3,
  playerId: null, playerName: 'Ex', kind: 'buyout' }];
ensureMarket(old);
assert.equal(legacy.contract.salary, 6, 'quota bonus dentro durata assorbita');
assert.deepEqual(legacy.contract.bonusProration, [{season:2037,amount:0.5}],
  'void oltre scadenza resta');
assert.equal(legacy.potential, 84, 'potenziale compresso, overall intatto');
assert.deepEqual(user.finance.deadMoney.map((e)=>e.amount), [3,3,3]);
assert.equal(old.market.reformExtensionWindow.maxPerTeam, 6);
const deadTotal = user.finance.deadMoney.reduce((a,e)=>a+e.amount,0);
ensureMarket(old);
assert.equal(user.finance.deadMoney.reduce((a,e)=>a+e.amount,0), deadTotal,
  'transizione idempotente');
assert.ok(old.inbox.some((m)=>m.title.includes('Riforma contratti e talento')));

// Draft scarso su 20 classi.
let pot90=0,pot85=0;
for (let i=0;i<20;i++) {
  const c = generateDraftClass({ seed:`riforma-draft-${i}`, teams: Array.from({length:32},()=>({roster:[]})) }, 2030+i);
  pot90 += c.filter((p)=>p.potential>=90).length;
  pot85 += c.filter((p)=>p.potential>=85).length;
  assert.ok(c.every((p)=>p.overall<=88 && p.potential<=97));
}
assert.ok(pot90/20 >= 5 && pot90/20 <= 12, `pot90/classe ${pot90/20}`);
assert.ok(pot85/20 >= 22 && pot85/20 <= 36, `pot85/classe ${pot85/20}`);
console.log('reform-contracts-talent-test: PASS');
