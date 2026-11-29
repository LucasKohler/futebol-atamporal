/**
 * Controlador monotônico de sessões do checkout Pix.
 * Garante que respostas ou erros assíncronos tardios de gerar/regenerar Pix nunca reabram
 * uma folha já fechada nem sobrescrevam um checkout mais recente.
 */
export interface CheckoutSessionController {
  /** Inicia uma nova sessão para `key` e retorna seu token único crescente. */
  start(key: string): number;
  /** Encerra a sessão ativa, invalidando qualquer operação assíncrona em andamento. */
  close(): void;
  /** Retorna `true` somente se `token` ainda corresponde à sessão ativa (não fechada nem substituída). */
  isCurrent(token: number): boolean;
  /** Chave da sessão ativa, ou `null` quando fechada. */
  activeKey(): string | null;
}

export function createCheckoutSessions(): CheckoutSessionController {
  let seq = 0;
  let currentToken: number | null = null;
  let currentKey: string | null = null;

  return {
    start(key: string): number {
      seq += 1;
      currentToken = seq;
      currentKey = key;
      return seq;
    },
    close(): void {
      currentToken = null;
      currentKey = null;
    },
    isCurrent(token: number): boolean {
      return currentToken !== null && currentToken === token;
    },
    activeKey(): string | null {
      return currentKey;
    },
  };
}
