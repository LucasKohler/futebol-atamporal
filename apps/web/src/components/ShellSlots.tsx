"use client";

import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";

/**
 * app-navigation / decisão 1: a moldura (`AppShell`) vive uma vez em `app/(app)/layout.tsx`.
 * As subpáginas não criam outra moldura: publicam título e slot à direita por este contexto leve,
 * e o layout repassa os valores ao `AppShell`.
 */
export type ShellSlotValues = {
  /** Título da subpágina em fonte display (obrigatório no modo `subpage`). */
  title?: string;
  /** Slot à direita do título da subpágina (selo, ação). */
  right?: ReactNode;
  /** Rota pai usada pelo voltar quando não há histórico do app (link direto ou push). */
  backHref?: string;
};

/**
 * Publicação presa a uma visita: a rota e um contador que muda a cada navegação.
 * Voltar para a mesma rota é uma visita nova; por isso a publicação antiga não vale na volta.
 * `token` identifica o publicador para a limpeza não apagar o que outra página publicou.
 */
type PublishedSlots = ShellSlotValues & {
  pathname: string;
  visit: number;
  token: object;
};

type PublishSlots = (token: object, slots: ShellSlotValues) => void;
type ClearSlots = (token: object) => void;
type SlotWriter = { publish: PublishSlots; clear: ClearSlots };

/** Valores vigentes para o `AppShell`; só o frame do layout consome (as páginas não re-renderizam por ele). */
const SlotsContext = createContext<PublishedSlots | null>(null);
/** Visita atual (rota + contador): invalida a publicação assim que a navegação começa. */
const VisitContext = createContext<{ pathname: string; visit: number } | null>(null);
/** Canal estável de escrita: as páginas consomem só este, evitando laço entre página e moldura. */
const WriterContext = createContext<SlotWriter | null>(null);

export function ShellSlotsProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  // A visita muda a cada navegação, inclusive A → B → A: a publicação da visita anterior
  // continua guardada, mas deixa de casar com a visita atual e cai no fallback da rota.
  const [route, setRoute] = useState(() => ({ pathname, visit: 0 }));
  if (route.pathname !== pathname) {
    setRoute({ pathname, visit: route.visit + 1 });
  }
  const visit = route.pathname === pathname ? route.visit : route.visit + 1;
  const [slots, setSlots] = useState<PublishedSlots | null>(null);

  const publish = useCallback<PublishSlots>(
    (token, next) => {
      setSlots((current) => {
        if (
          current?.token === token &&
          current.pathname === pathname &&
          current.visit === visit &&
          current.title === next.title &&
          current.right === next.right &&
          current.backHref === next.backHref
        ) {
          return current;
        }
        return { ...next, pathname, visit, token };
      });
    },
    [pathname, visit],
  );

  // Limpa só a publicação do próprio publicador: a página que saiu não pode apagar no mesmo
  // commit o que a página que entrou acabou de publicar.
  const clear = useCallback<ClearSlots>(
    (token) => setSlots((current) => (current?.token === token ? null : current)),
    [],
  );

  const writer = useMemo<SlotWriter>(() => ({ publish, clear }), [publish, clear]);
  const currentVisit = useMemo(() => ({ pathname, visit }), [pathname, visit]);

  return (
    <WriterContext.Provider value={writer}>
      <VisitContext.Provider value={currentVisit}>
        <SlotsContext.Provider value={slots}>{children}</SlotsContext.Provider>
      </VisitContext.Provider>
    </WriterContext.Provider>
  );
}

/** Valores publicados que valem para a visita atual (ignora o que sobrou de outra visita). */
export function useShellSlotValues(): ShellSlotValues {
  const pathname = usePathname();
  const visit = useContext(VisitContext);
  const slots = useContext(SlotsContext);
  if (!slots || !visit || slots.pathname !== pathname || slots.visit !== visit.visit) return {};
  return slots;
}

/**
 * Publica título/slots da subpágina na moldura compartilhada. Não renderiza nada e,
 * sem provider (testes de página renderizados isolados), permanece inerte.
 */
export function ShellSlots({ title, right, backHref }: ShellSlotValues) {
  const writer = useContext(WriterContext);
  const [token] = useState(() => ({}));
  const clear = writer?.clear;

  // Layout effect: o título/o slot entram antes da pintura, sem o cabeçalho trocar visivelmente.
  useLayoutEffect(() => {
    writer?.publish(token, { title, right, backHref });
  }, [writer, token, title, right, backHref]);

  // Só na saída do publicador (a identidade de `clear` é estável): numa navegação em que ele
  // continua montado, o efeito acima republica para a visita nova sem limpar no meio.
  useLayoutEffect(() => () => clear?.(token), [clear, token]);
  return null;
}
