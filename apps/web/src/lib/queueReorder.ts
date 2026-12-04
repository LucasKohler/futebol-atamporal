/**
 * match-registration-ui (Reordenar fila): transforma a ordem desejada na sequência de movimentos que a API aplica
 * um por vez (POST waitlist/move, cada um com a versão nova). Posições são 1-based.
 */
export function reorderMoves(current: string[], target: string[]): { playerProfileId: string; targetPosition: number }[] {
  if (current.length !== target.length || current.some((id) => !target.includes(id))) throw new Error("A fila mudou: recarregue antes de salvar.");
  const work = [...current];
  const moves: { playerProfileId: string; targetPosition: number }[] = [];
  target.forEach((id, i) => {
    if (work[i] === id) return;
    const from = work.indexOf(id);
    work.splice(from, 1);
    work.splice(i, 0, id);
    moves.push({ playerProfileId: id, targetPosition: i + 1 });
  });
  return moves;
}

/** Move um item uma posição para cima (-1) ou para baixo (+1); fora dos limites, devolve a mesma ordem. */
export function moveItem<T>(list: T[], index: number, delta: -1 | 1): T[] {
  const to = index + delta;
  if (to < 0 || to >= list.length) return list;
  const next = [...list];
  [next[index], next[to]] = [next[to], next[index]];
  return next;
}
