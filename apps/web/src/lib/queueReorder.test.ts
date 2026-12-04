import { describe, expect, it } from "vitest";
import { moveItem, reorderMoves } from "./queueReorder";

/** Aplica os movimentos como a API faz (remove e insere na posição 1-based). */
function apply(list: string[], moves: { playerProfileId: string; targetPosition: number }[]) {
  const w = [...list];
  for (const m of moves) {
    w.splice(w.indexOf(m.playerProfileId), 1);
    w.splice(m.targetPosition - 1, 0, m.playerProfileId);
  }
  return w;
}

function permutations<T>(items: T[]): T[][] {
  if (items.length <= 1) return [items];
  return items.flatMap((item, i) =>
    permutations([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [item, ...rest]),
  );
}

describe("Reordenar fila", () => {
  it("3º vira 1º com um movimento", () => {
    const moves = reorderMoves(["a", "b", "c", "d"], ["c", "a", "b", "d"]);
    expect(moves).toEqual([{ playerProfileId: "c", targetPosition: 1 }]);
  });

  it("qualquer permutação chega na ordem desejada", () => {
    const from = ["a", "b", "c", "d", "e"];
    const to = ["e", "c", "a", "d", "b"];
    expect(apply(from, reorderMoves(from, to))).toEqual(to);
  });

  it("colapsa movimentos que se anulam: mover um item para baixo resolve o bloco", () => {
    expect(reorderMoves(["a", "b", "c", "d"], ["b", "c", "a", "d"])).toEqual([{ playerProfileId: "a", targetPosition: 3 }]);
    expect(reorderMoves(["a", "b", "c", "d"], ["b", "c", "d", "a"])).toEqual([{ playerProfileId: "a", targetPosition: 4 }]);
    expect(reorderMoves(["a", "b", "c", "d"], ["c", "d", "a", "b"])).toHaveLength(2);
  });

  it("a sequência mínima chega na ordem desejada em qualquer permutação de 5", () => {
    const base = ["a", "b", "c", "d", "e"];
    for (const from of permutations(base)) {
      for (const to of permutations(base)) {
        expect(apply(from, reorderMoves(from, to))).toEqual(to);
      }
    }
  });

  it("mesma ordem não gera movimento", () => {
    expect(reorderMoves(["a", "b"], ["a", "b"])).toEqual([]);
  });

  it("fila mudou no servidor: recusa em vez de aplicar ordem antiga", () => {
    expect(() => reorderMoves(["a", "b", "c"], ["a", "b"])).toThrow(/recarregue/);
    expect(() => reorderMoves(["a", "b"], ["a", "x"])).toThrow();
  });

  it("setas não passam das pontas", () => {
    expect(moveItem(["a", "b", "c"], 0, -1)).toEqual(["a", "b", "c"]);
    expect(moveItem(["a", "b", "c"], 2, 1)).toEqual(["a", "b", "c"]);
    expect(moveItem(["a", "b", "c"], 1, -1)).toEqual(["b", "a", "c"]);
  });
});
