/**
 * match-registration-ui (Reordenar fila): transforma a ordem desejada na sequência mínima de movimentos que a API
 * aplica um por vez (POST waitlist/move, cada um com a versão nova). Posições são 1-based.
 *
 * A API não tem reordenação em lote: cada movimento é um POST e pode falhar pela metade. Para reduzir os POSTs,
 * mantemos o maior subconjunto que já está na ordem relativa certa (LCS) e movemos só o restante. Os itens de cada
 * vão entre os mantidos entram de trás para frente no início do vão, que é o que a API (remover e inserir) reproduz.
 */
export function reorderMoves(current: string[], target: string[]): { playerProfileId: string; targetPosition: number }[] {
  if (current.length !== target.length || current.some((id) => !target.includes(id))) throw new Error("A fila mudou: recarregue antes de salvar.");
  if (target.every((id, i) => id === current[i])) return [];

  const keep = longestCommonSubsequence(current, target);
  const kept = target.filter((id) => keep.has(id));
  const work = [...current];
  const moves: { playerProfileId: string; targetPosition: number }[] = [];
  let cursor = 0;
  for (let gap = 0; gap <= kept.length; gap++) {
    const end = gap === kept.length ? target.length : target.indexOf(kept[gap]);
    const pending: string[] = [];
    for (; cursor < end; cursor++) {
      if (!keep.has(target[cursor])) pending.push(target[cursor]);
    }
    // Do fim para o começo, inserir no início do vão preserva a ordem final dos itens.
    for (let i = pending.length - 1; i >= 0; i--) {
      const id = pending[i];
      work.splice(work.indexOf(id), 1);
      const at = gap === 0 ? 0 : work.indexOf(kept[gap - 1]) + 1;
      work.splice(at, 0, id);
      moves.push({ playerProfileId: id, targetPosition: at + 1 });
    }
    cursor = end + (gap < kept.length ? 1 : 0);
  }
  return moves;
}

/** Maior subseqüência comum: os itens que já estão na ordem relativa certa e não precisam de POST. */
function longestCommonSubsequence(a: string[], b: string[]): Set<string> {
  const dp: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const keep = new Set<string>();
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      keep.add(a[i]);
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      i++;
    } else {
      j++;
    }
  }
  return keep;
}

/** Move um item uma posição para cima (-1) ou para baixo (+1); fora dos limites, devolve a mesma ordem. */
export function moveItem<T>(list: T[], index: number, delta: -1 | 1): T[] {
  const to = index + delta;
  if (to < 0 || to >= list.length) return list;
  const next = [...list];
  [next[index], next[to]] = [next[to], next[index]];
  return next;
}
