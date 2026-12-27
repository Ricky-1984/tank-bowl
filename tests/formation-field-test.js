// Formazione immersiva: schema sul campo, linea di scrimmage a
// tutta larghezza, gettoni cliccabili che aprono la modale ruolo.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const tactics = readFileSync(new URL('../src/ui/pages/tactics.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../assets/css/management.css', import.meta.url), 'utf8');

// Posizioni attacco: 2 WR a sinistra, 5 OL al centro sulla linea,
// TE + WR a destra, QB dietro la linea, RB dietro il QB.
const pos = (key) => {
  const match = tactics.match(new RegExp(`'${key}': \\[([\\d.]+), ([\\d.]+)\\]`));
  assert.ok(match, `posizione ${key} presente`);
  return [Number(match[1]), Number(match[2])];
};
const wr = [pos('WR-0'), pos('WR-1'), pos('WR-2')];
const ol = [0, 1, 2, 3, 4].map((i) => pos(`OL-${i}`));
const te = pos('TE-0'); const qb = pos('QB-0'); const rb = pos('RB-0');
assert.ok(wr[0][0] < wr[1][0] && wr[1][0] < ol[0][0], '2 WR sul lato sinistro');
assert.ok(ol.every(([, y]) => y === 30), '5 OL sulla linea di scrimmage');
assert.ok(ol[4][0] < te[0] && te[0] < wr[2][0], 'TE e WR sul lato destro');
assert.equal(te[1], 30, 'TE sulla linea');
assert.ok(qb[1] > 30 && rb[1] > qb[1], 'QB dietro la linea, RB dietro il QB');
assert.equal(qb[0], 50); assert.equal(rb[0], 50);

// Difesa e speciali coerenti: 11 difensori, DL sulla linea.
for (const key of ['DL-0', 'DL-1', 'DL-2', 'DL-3']) assert.equal(pos(key)[1], 30);
for (const key of ['LB-0', 'LB-1', 'LB-2', 'CB-0', 'CB-1', 'S-0', 'S-1',
  'LS-0', 'K-0', 'P-0', 'KR-0', 'PR-0']) pos(key);
assert.ok(pos('LB-1')[1] > 30 && pos('S-0')[1] > pos('LB-1')[1],
  'LB dietro la linea, safety profonde');

// Campo, linea e gettoni accessibili con modale esistente.
assert.match(tactics, /formation-field/);
assert.match(tactics, /formation-los/);
assert.match(tactics, /aria-haspopup', 'dialog'/);
assert.match(tactics, /openDialog\(entry\)/);
assert.match(tactics, /entries\.sort\(\(a, b\) => a\.y - b\.y/);
assert.match(css, /\.formation-field \{[^}]*position: relative;/s);
assert.match(css, /\.formation-los \{[^}]*left: 0; right: 0; top: 30%;/s);
assert.match(css, /\.formation-player-button \{[^}]*position: absolute;/s);
assert.match(css, /@media \(max-width: 640px\) \{[^}]*\.formation-field/s);
assert.doesNotMatch(tactics, /formation-grid|formation-card/);

// Identità: token come mini-maglia casa col numero, patch capitano,
// colori kit risolti; click/modale e aria invariati, arte decorativa
// che non intercetta il tocco e non allunga il gettone.
assert.match(tactics, /formationKitArt/);
assert.match(tactics, /kitSvg\(team, 'home', \{[\s\S]*number: playerNumber\(player\)/);
assert.match(tactics, /formation-token-kit[\s\S]*width:22px;height:22px/);
assert.match(tactics, /formation-captain-patch/);
assert.match(tactics, /isCaptain\(team, player\)/);
assert.match(tactics, /resolvedKitColors\(team, 'home'\)/);
assert.match(tactics, /ensureTeamIdentity\(team\)/);
assert.match(tactics, /roleBadge\.textContent = `\$\{label\} ·/);
assert.match(tactics, /pointer-events:none/);

// Contrasto token: testo scelto sul fondo effettivo (colore
// principale chiaro/bianco -> testo scuro), badge ruolo bianco sul
// suo fondo scuro. Niente bianco fisso sul token.
assert.match(tactics, /readableOn\(tokenColor, \['#ffffff', '#101820'\]\)/);
assert.match(tactics, /--team-text'/);
assert.match(css, /\.formation-player-button \{[^}]*color: var\(--team-text, #fff\);/s);
assert.match(css, /\.formation-token-role \{[^}]*color: #fff;/s);

console.log('OK formazione immersiva: schema campo attacco/difesa/speciali, gettoni modale, mini-maglia identità');
