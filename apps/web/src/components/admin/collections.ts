/**
 * A API pode devolver `null` ou um objeto no lugar de uma lista. Estas leituras defensivas
 * transformam o valor ausente em lista vazia, e a tela segue para o estado vazio previsto.
 */
export function asList<T>(value: readonly T[] | null | undefined): T[] {
  return Array.isArray(value) ? [...value] : [];
}
