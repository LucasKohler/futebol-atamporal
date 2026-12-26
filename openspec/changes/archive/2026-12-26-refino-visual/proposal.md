# refino-visual
Trilha: Curta
Orquestrador: Claude · Revisor: Claude (pedido do Lucas: só Claude, sem Orca)
## Contrato
Problema: as telas tinham o visual certo, mas muito peso igual: um card por item, um selo por linha e dourado em tudo. Ficava difícil ver o que importa primeiro.
Cenários:
1. WHEN qualquer tela é aberta THEN há no máximo um card em destaque e as listas ficam num card só, com divisórias
2. WHEN a tela tem 320 px de largura THEN não há rolagem horizontal da página nem nome cortado
3. WHEN o usuário faz qualquer ação que já existia THEN o fluxo e o resultado são os mesmos de antes
4. WHEN o aparelho pede menos movimento THEN nada novo se move
Fora de escopo: API, regras de negócio, rotas e textos legais.
Risco e como desfazer: `git revert` basta.
Dependências novas: nenhuma
Migração: nenhuma
## Notas técnicas
Referência: projeto do Stitch "Futebol Atemporal — Refino visual (dez/2026)" (`9158218036007085522`), 12 telas. Os projetos anteriores não mudaram.
Regras e componentes novos: `docs/DESIGN.md`.
