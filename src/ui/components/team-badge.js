// Badge squadra riusabile: logo, nome, colori.
export function teamBadge(team) {
  const span = document.createElement('span');
  span.className = 'team-badge';
  span.style.setProperty('--team-color', team.color);
  span.style.setProperty('--team-accent', team.accent);
  span.innerHTML = `<span aria-hidden="true">${team.logo}</span> <strong></strong>`;
  span.querySelector('strong').textContent = `${team.city} ${team.name}`.trim();
  return span;
}

export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
