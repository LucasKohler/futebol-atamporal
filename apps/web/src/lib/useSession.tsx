"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  api,
  bootstrappedUserId,
  clearApiCache,
  consumeHomeBootstrap,
  discardHomeBootstrap,
  Group,
  hasHomeBootstrap,
  invalidateCurrentGroupCache,
  User,
  warmUpApi,
} from "@/lib/api";

type Session = {
  user: User | null;
  group: Group | null;
  loading: boolean;
  error: string | null;
  isAdmin: boolean;
  refresh: () => Promise<void>;
  applyUser: (me: User) => Promise<void>;
};

const SessionContext = createContext<Session | null>(null);

/** Resultado da leitura do grupo, capturado no disparo para não derrubar a identidade vinda de `/me`. */
type GroupRead = { ok: true; group: Group | null } | { ok: false; error: unknown };

/**
 * Dispara `/me` e `/api/groups/current` juntos. O grupo vira sucesso/erro desde o disparo: uma
 * falha dele não pode impedir que a identidade confirmada por `/me` (troca de conta ou 401) seja
 * aplicada assim que chega.
 */
function readSession() {
  const me = api.me();
  const group = api.currentGroup().then(
    (group): GroupRead => ({ ok: true, group }),
    (error: unknown): GroupRead => ({ ok: false, error }),
  );
  return { me, group };
}

function sessionErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Erro de sessão";
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [group, setGroup] = useState<Group | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  /** Conta da última sessão aplicada: detecta logout e troca de usuário. */
  const sessionUserId = useRef<string | null>(null);
  const sessionVersion = useRef(0);
  /** O aquecimento é uma vez por abertura (montagem) do provider, não a cada render. */
  const warmedUp = useRef(false);
  /** O bootstrap pré-hidratado já aquece a API; não dispara `/api/health` em paralelo. */
  const bootstrapAtMount = useRef(hasHomeBootstrap());

  // Decisão 3: acorda a API (Cloud Run a frio) na fronteira comum a Login e ao app. Sem `await`:
  // a falha é absorvida e nenhum conteúdo espera pelo health. Com bootstrap em voo no cold load
  // ele já é a chamada de aquecimento e não duplicamos `/api/health`.
  useEffect(() => {
    if (warmedUp.current) return;
    warmedUp.current = true;
    if (bootstrapAtMount.current) return;
    void warmUpApi().catch(() => undefined);
  }, []);

  /**
   * Aplica a sessão confirmada por `/me`. A identidade da versão ainda ativa é tratada antes de
   * consumir o grupo: uma troca de conta (ou um 401) vale mesmo que a leitura paralela do grupo
   * falhe. Logout ou troca limpa o cache da aba e o grupo da sessão anterior; um refresh da mesma
   * conta preserva os dados conhecidos se o grupo falhar. `api.me()` continua sem cache para
   * refletir login/logout recentes (push).
   */
  const applySession = useCallback(async (me: User | null, groupRead: Promise<GroupRead>, version: number) => {
    if (version !== sessionVersion.current) return;
    const previous = sessionUserId.current;
    if (!me) {
      // 401 confirmado por `/me`: descarta usuário, grupo e o cache da conta anterior. O erro de
      // leitura do grupo não importa aqui — a sessão já não existe. Sem identidade anterior, o
      // grupo paralelo é tentativo: o snapshot/em voo dele não pode contaminar a próxima conta.
      if (previous !== null) {
        clearApiCache();
        discardHomeBootstrap();
      } else invalidateCurrentGroupCache();
      sessionUserId.current = null;
      setUser(null);
      setGroup(null);
      setError(null);
      return;
    }
    if (previous === me.id) {
      // Mesma conta: atualiza o usuário e consome o grupo. Falha transitória preserva o grupo em
      // tela e vira erro recuperável; a próxima tentativa limpa o erro ao voltar a ler.
      setUser(me);
      const outcome = await groupRead;
      if (version !== sessionVersion.current) return;
      if (outcome.ok) {
        setGroup(outcome.group);
        setError(null);
      } else {
        setError(sessionErrorMessage(outcome.error));
      }
      return;
    }
    // Primeira sessão autenticada desta aba ou troca de conta. Na 1ª sessão da aba o cache do
    // bootstrap (ou o grupo já lido) é preservado; só logout/troca de conta limpa o cache inteiro
    // e descarta promessa de bootstrap em voo para dados da conta anterior não vazarem.
    const switchingAccount = previous !== null && previous !== me.id;
    const bootstrapped = bootstrappedUserId();
    if (switchingAccount || (previous === null && bootstrapped !== null && bootstrapped !== me.id)) {
      clearApiCache();
    }
    if (switchingAccount) discardHomeBootstrap();
    sessionUserId.current = me.id;
    setUser(me);
    setGroup(null);
    setError(null);
    const outcome = await groupRead;
    if (version !== sessionVersion.current) return;
    if (!outcome.ok) {
      // O grupo da sessão atual falhou: expõe o erro e deixa a próxima tentativa recuperar.
      setError(sessionErrorMessage(outcome.error));
      return;
    }
    if (previous === null && outcome.group) {
      // Primeira sessão autenticada desta aba com grupo já lido de forma autenticada: aproveita.
      setGroup(outcome.group);
      return;
    }
    // Troca de conta: o grupo paralelo pode ter sido disparado sob a sessão anterior e não é
    // confiável. Leitura nula também é ambígua (401 anônimo em voo x 404 legítimo): relê com a
    // sessão já aplicada.
    try {
      const freshGroup = await api.currentGroup();
      if (version === sessionVersion.current) setGroup(freshGroup);
    } catch (err) {
      if (version === sessionVersion.current) setError(sessionErrorMessage(err));
    }
  }, []);

  async function refresh() {
    const version = ++sessionVersion.current;
    const { me, group: groupRead } = readSession();
    try {
      // Sessão e grupo em paralelo (decisão 4). A identidade de `/me` é aplicada assim que chega;
      // o grupo é consumido depois, já sob a identidade da versão ativa.
      const currentUser = await me;
      if (version !== sessionVersion.current) return;
      await applySession(currentUser, groupRead, version);
    } catch (err) {
      // `/me` sem resposta: mantém o que já era conhecido e registra a mensagem para a ação de
      // recuperação. A próxima tentativa limpa o erro se recuperar. Sem identidade confirmada, o
      // grupo lido em paralelo é tentativo e sai do cache: a tentativa seguinte relê o grupo da
      // conta que confirmar, nunca o snapshot da tentativa sem identidade.
      if (version === sessionVersion.current) {
        if (sessionUserId.current === null) invalidateCurrentGroupCache();
        setError(sessionErrorMessage(err));
      }
    } finally {
      if (version === sessionVersion.current) setLoading(false);
    }
  }

  /**
   * Aplica a identidade recém-confirmada pelo POST (login/cadastro/configuração inicial). A
   * leitura do grupo que segue é pós-login: falha dela vira erro recuperável da sessão
   * (`error` + retry), nunca erro do formulário — credenciais inválidas já foram rejeitadas
   * pelo POST, antes desta chamada, e não devem ser repetidas. Conta nova não herda grupo da
   * anterior; a mesma conta preserva o grupo em tela se a releitura falhar.
   */
  async function applyUser(me: User) {
    const version = ++sessionVersion.current;
    const previous = sessionUserId.current;
    if (previous !== me.id) {
      // Login (a sessão anterior era anônima) ou troca de conta: nada da conta anterior pode ser
      // reaproveitado. Na 1ª sessão da aba o cache do bootstrap é preservado quando a conta é a
      // mesma; em qualquer troca/limpeza o bootstrap em voo é descartado.
      const bootstrapped = bootstrappedUserId();
      if (previous !== null || (bootstrapped !== null && bootstrapped !== me.id)) clearApiCache();
      discardHomeBootstrap();
      setGroup(null);
    }
    sessionUserId.current = me.id;
    setUser(me);
    setError(null);
    try {
      const freshGroup = await api.currentGroup();
      if (version === sessionVersion.current) setGroup(freshGroup);
    } catch (err) {
      if (version === sessionVersion.current) setError(sessionErrorMessage(err));
    } finally {
      if (version === sessionVersion.current) setLoading(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    const version = ++sessionVersion.current;

    const runLegacy = async (me: Promise<User | null>, groupRead: Promise<GroupRead>) => {
      try {
        // decisão 4: as duas leituras saem juntas, antes de qualquer uma responder. O grupo
        // (`/api/groups/current`) passa pelo cache por aba; `me` continua sem cache para refletir
        // login/logout recentes. Sem sessão, o resultado do grupo é descartado.
        const currentUser = await me;
        if (!cancelled) await applySession(currentUser, groupRead, version);
      } catch (err) {
        if (!cancelled && version === sessionVersion.current) {
          if (sessionUserId.current === null) invalidateCurrentGroupCache();
          setError(sessionErrorMessage(err));
        }
      } finally {
        // Uma versão anterior não pode encerrar o loading de uma leitura mais nova em voo.
        if (!cancelled && version === sessionVersion.current) setLoading(false);
      }
    };

    if (!hasHomeBootstrap()) {
      const { me, group: groupRead } = readSession();
      void runLegacy(me, groupRead);
      return () => {
        cancelled = true;
      };
    }

    (async () => {
      const result = await consumeHomeBootstrap();
      if (cancelled || version !== sessionVersion.current) return;
      if (result.kind === "ok") {
        const previous = sessionUserId.current;
        if (previous !== null && previous !== result.data.user.id) clearApiCache();
        sessionUserId.current = result.data.user.id;
        setUser(result.data.user);
        setGroup(result.data.group);
        setError(null);
        setLoading(false);
        return;
      }
      if (result.kind === "unauthorized") {
        // 401: anônimo. Nada do bootstrap entra no cache; o requireAuth encaminha ao /login.
        const previous = sessionUserId.current;
        if (previous !== null) clearApiCache();
        else invalidateCurrentGroupCache();
        sessionUserId.current = null;
        setUser(null);
        setGroup(null);
        setError(null);
        setLoading(false);
        return;
      }
      // 404 (deploy escalonado) ou erro/rede: fallback transparente para /me + grupo atuais.
      const { me, group: groupRead } = readSession();
      await runLegacy(me, groupRead);
    })();
    return () => {
      cancelled = true;
    };
  }, [applySession]);

  const isAdmin = user?.memberships.some((m) => m.role === "Admin") ?? false;

  return (
    <SessionContext.Provider value={{ user, group, loading, error, isAdmin, refresh, applyUser }}>
      {children}
    </SessionContext.Provider>
  );
}

export function useSession(requireAuth = true) {
  const ctx = useContext(SessionContext);
  const router = useRouter();
  if (!ctx) throw new Error("useSession fora do SessionProvider");

  useEffect(() => {
    // Só uma sessão confirmadamente anônima (sem erro de leitura) vai ao Login. Um timeout sem
    // usuário confirmado mantém a rota autenticada apta a mostrar a ação de recuperação.
    if (requireAuth && !ctx.loading && !ctx.user && !ctx.error) {
      router.replace("/login");
    }
  }, [requireAuth, ctx.loading, ctx.user, ctx.error, router]);

  return ctx;
}

export function matchStatusLabel(status: string) {
  const map: Record<string, string> = {
    Draft: "Rascunho",
    RegistrationOpen: "Inscrições abertas",
    RegistrationClosed: "Inscrições encerradas",
    Drawn: "Times sorteados",
    InProgress: "Em andamento",
    AwaitingClose: "Aguardando fechamento",
    Completed: "Concluída",
    Cancelled: "Cancelada",
  };
  return map[status] ?? status;
}

export function registrationStatusLabel(status: string | null | undefined) {
  if (!status) return "Não inscrito";
  const map: Record<string, string> = {
    Confirmed: "Confirmado",
    Waitlisted: "Na fila",
    Withdrawn: "Desistiu",
    Removed: "Removido",
    Absent: "Ausente",
    Participated: "Participou",
  };
  return map[status] ?? status;
}
