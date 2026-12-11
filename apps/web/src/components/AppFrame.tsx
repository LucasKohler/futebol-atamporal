"use client";

import { useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { ShellSlotsProvider, useShellSlotValues } from "@/components/ShellSlots";
import { Icon } from "@/components/icons/Icon";
import { Button } from "@/components/ui/Button";
import { subpageShell } from "@/lib/shell";
import { useSession } from "@/lib/useSession";

/**
 * app-navigation / decisão 1: a moldura do app (cabeçalho, sino e barra inferior) monta uma vez
 * para todas as rotas do grupo `(app)` — trocar de aba não remonta o shell, o sino mantém o
 * contador e a cápsula da barra inferior desliza. O grupo não entra na URL.
 *
 * O modo `subpage` (Avisos, Aberturas, Reordenar fila) vem da rota; o título e o slot à direita
 * chegam da página pelo `ShellSlots`, com o padrão da rota para a primeira carga.
 */
function ShellFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const page = subpageShell(pathname);
  const slots = useShellSlotValues();
  // Sem `requireAuth`: quem encaminha o 401 confirmado ao Login é o `useSession()` da página.
  // A moldura só observa para trocar os filhos pela recuperação quando a leitura da sessão
  // falhou sem o mínimo que a rota precisa (usuário confirmado e, com usuário, o grupo).
  const { user, group, error, refresh } = useSession(false);
  const [retrying, setRetrying] = useState(false);

  // Fora da Home (que já tem o próprio "Tentar de novo"): erro de sessão sem usuário confirmado
  // ou sem grupo mostra o alerta no lugar dos filhos, mantendo URL, navegação, título da
  // subpágina e cabeçalho. Com usuário e grupo em tela, a falha transitória preserva os dados
  // da mesma conta e os filhos seguem renderizando; sem erro (401 confirmado ou 404 legítimo
  // sem grupo), a moldura não bloqueia nada.
  const showSessionError = pathname !== "/" && Boolean(error) && (!user || !group);

  async function retrySession() {
    if (retrying) return;
    setRetrying(true);
    try {
      await refresh();
    } finally {
      setRetrying(false);
    }
  }

  return (
    <AppShell
      variant={page ? "subpage" : "app"}
      title={slots.title ?? page?.title}
      backHref={slots.backHref ?? page?.backHref}
      right={slots.right}
    >
      {showSessionError ? (
        <div
          role="alert"
          className="flex flex-col items-start gap-3 rounded-card border border-danger/40 bg-danger-bg p-4 text-danger"
        >
          <p className="flex items-start gap-2 text-body">
            <Icon name="warning" size={18} />
            <span className="text-pretty">{error}</span>
          </p>
          <Button variant="secondary" loading={retrying} onClick={() => void retrySession()}>
            Tentar de novo
          </Button>
        </div>
      ) : (
        children
      )}
    </AppShell>
  );
}

export function AppFrame({ children }: { children: ReactNode }) {
  return (
    <ShellSlotsProvider>
      <ShellFrame>{children}</ShellFrame>
    </ShellSlotsProvider>
  );
}
