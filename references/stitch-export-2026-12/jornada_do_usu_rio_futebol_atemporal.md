# Futebol Atemporal — Jornada do Usuário &amp; Mapa da Revisão

> Documento vivo ao lado do Design System para acompanhar todas as **6 etapas** da pelada semanal de quinta-feira e as telas refinadas nesta revisão.

---

## 1. Fluxo semanal em 6 etapas

| Etapa | Jogador | Sistema / App | Admin |
| --- | --- | --- | --- |
| **1 · Acesso** | Entra com celular e senha ou cria a conta (`01`, `19`) | Sessão ativa por 14 dias; logout encerra no servidor | Configura o grupo, vínculos e convite para instalar (`24`, `24b`, `08`) |
| **2 · Lista e fila** | Confirma presença em 1 toque ou entra na fila (`03-P1`, `04s`) | Ordena lista/fila e promove o 1º da fila ao abrir vaga | Abre a lista, configura aberturas e reordena a fila (`04a`, *Aberturas*, *Reordenar fila*) |
| **3 · Dia de jogo** | Vê os 3 times (Laranja, Preto, Verde) e o placar (`03-P2`, `04s`) | Súmula atualiza placar e artilharia em tempo real | Sorteia as 3 cores e lança gols em 1 toque com desfazer (`15`, `16b`) |
| **4 · Fechamento** | Vê o resumo do dia e a diária lançada (`03-P3`) | Ao concluir o dia, lança R$ 25,00 para avulsos presentes | Checa partidas, escolhe Melhor Jogador/Goleiro e fecha (`17`, `18b`) |
| **5 · Pagamento** | Paga com Pix na folha inferior; aguarda confirmação (`07`, `07d`) | Servidor confirma Pix (a cada 5 s ou em "Verificar") | Acompanha diárias, mensalidades, Pix e correções (`10`, `11`, `12`) |
| **6 · Pós-jogo** | Consulta rankings e central de avisos (`05`, `21`, `22`, `23`, `20`) | Envia avisos no sininho e push no aparelho | Gerencia elenco, notas e comunicados (`09`, `14`) |

---

## 2. Regras de ouro aplicadas em todas as telas

- **Diária só após o jogo:** nenhuma tela exibe botão de pagamento antes do admin concluir o dia (`Concluir dia`).
- **3 cores fixas de time:** **Laranja** (`#FF6A13`), **Preto** (`#0A0A0A` com contorno claro) e **Verde** (`#22C55E`). Cores de time nunca indicam status.
- **Um único CTA dourado por tela:** `#FFC20E` aponta sempre a ação principal da etapa; ações destrutivas ficam protegidas em menu ou confirmação.
- **Súmula de beira de campo:** alvos de `56 px`, gol lançado tocando no jogador e **Desfazer** sempre acessível.
- **Sem cortes de texto:** rótulos, subtítulos e nomes quebram naturalmente sem reticências (`...`) desnecessárias.
- **Sem emojis como ícones de UI:** toda a interface usa **Material Symbols Outlined**.

