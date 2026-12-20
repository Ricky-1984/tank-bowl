// Infortuni nel box score: squadra (logo/colori), link scheda.
// Esegui: node tests/match-injuries-test.js
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const match = readFileSync(new URL('../src/ui/pages/match.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../assets/css/match.css', import.meta.url), 'utf8');

// Niente più elenco testuale senza squadra.
assert.doesNotMatch(match, /Infortuni in partita: \$\{/);
assert.match(match, /renderMatchInjuries\(home, away, fixture\.injuries\)/);
assert.match(match, /renderMatchInjuries\(home, away, result\.injuries\)/);
// Badge squadra con logo e colori, nome linkato alla scheda.
assert.match(match, /teamBadge\(team\)/);
assert.match(match, /match-injury-team/);
assert.match(match, /#\/giocatore\/\$\{encodeURIComponent\(injury\.playerId/);
assert.match(match, /Scheda di \$\{injury\.name\}/);
// Vecchi salvataggi senza teamId: risoluzione dalle rose.
assert.match(match, /candidate\.roster\?\.some/);
assert.match(css, /\.match-injury-row/);
assert.match(css, /border-bottom: 3px solid var\(--team-accent/);
assert.match(css, /\.match-injury-player \{[^}]*min-height: 44px/);
console.log('OK infortuni box score con squadra, colori e link scheda');
