# payments-pix-ui Specification

## Purpose

Define os pagamentos do jogador e a folha do Pix com todos os estados (`07`, `07d`), o financeiro do admin (`10`, `11`, `12`) e a simulação de expiração em ambiente de teste.

## Requirements

### Requirement: Meus pagamentos
A tela SHALL mostrar "MEUS PAGAMENTOS", o aviso de ambiente de teste quando o Pix é simulado, e as cobranças agrupadas (Mensalidade, Diárias, Multas) com selo de status, valor, prazo e um primário "Pagar R$ x com Pix" só na cobrança pendente mais antiga.

#### Scenario: Diária paga
- **WHEN** a diária foi paga por Pix
- **THEN** a linha mostra selo "Diária paga" e "Pago via Pix em dd/mm/aaaa", sem botão

#### Scenario: Ambiente de teste
- **WHEN** o provedor Pix está em modo simulado
- **THEN** a tela mostra "Ambiente de teste: os Pix gerados aqui são simulados."

### Requirement: Folha do Pix
O pagamento SHALL abrir em folha inferior com `scrim` a 64%, mostrando descrição, valor, "Expira em", QR Code, código copia e cola em mono com "Copiar código Pix", "Já paguei / Verificar agora" e o texto "Consulta automática a cada 5 s.". O foco SHALL ficar preso na folha e voltar ao botão de origem ao fechar.

#### Scenario: Copiar código
- **WHEN** o jogador toca "Copiar código Pix"
- **THEN** o código vai para a área de transferência e o botão confirma "Copiado"

#### Scenario: Fechar com Esc
- **WHEN** a folha está aberta e o usuário pressiona Esc
- **THEN** a folha fecha em 160 ms e o foco volta ao botão "Pagar"

### Requirement: Estados da cobrança Pix
A folha SHALL mostrar os estados: verificando (ponto âmbar que respira no selo), confirmado (anel e ícone com celebração de 480 ms, "Pagamento confirmado · Diária quitada!", "Voltar para Meus Pagamentos") e expirado (código esmaecido a 40%, mensagem e primário "Gerar novo Pix").

#### Scenario: Confirmação por polling
- **WHEN** a consulta automática retorna aprovado
- **THEN** a folha passa ao estado confirmado e a lista marca a cobrança como paga

#### Scenario: Expirado
- **WHEN** o Pix expira com a folha aberta
- **THEN** o código esmaece, o polling para e "Gerar novo Pix" vira o primário

### Requirement: Simular expiração em teste
A API SHALL oferecer a simulação de expiração de uma cobrança Pix pendente apenas quando o modo de simulação estiver ativo; fora dele SHALL responder 404. A folha SHALL mostrar "Simular expiração" só nesse modo.

#### Scenario: Simulação em teste
- **WHEN** o modo simulado está ativo e o jogador toca "Simular expiração"
- **THEN** a cobrança passa a "Expirado" e a folha mostra o estado expirado

#### Scenario: Produção
- **WHEN** o modo simulado está desligado e a rota é chamada
- **THEN** a API responde 404 e a cobrança não muda

### Requirement: Mensalidades do admin
A aba "Mensais" SHALL mostrar um card com a competência (seletor), quantos já pagaram, valores recebido e pendente e "Cobrar pendentes (n)" (envia lembrete de pagamento), e as linhas por mensalista separadas em Pendentes e Pagos, com status, valor, estado do Pix e "Marcar pago".

#### Scenario: Cobrar pendentes
- **WHEN** o admin toca "Cobrar pendentes (5)"
- **THEN** o lembrete de pagamento é enviado só aos 5 pendentes, sem valores na mensagem

### Requirement: Diárias da rodada do admin
A aba "Diárias da rodada" SHALL permitir escolher a rodada, mostrar contadores (pagas via Pix, baixa manual, pendentes, recebido) e as linhas com status, "Marcar pago", correções de presença e "Confirmar devolução" quando houver devolução pendente; multas da rodada aparecem na mesma lista com rótulo "Multa".

#### Scenario: Devolução pendente
- **WHEN** a presença de um avulso pago foi corrigida para ausente
- **THEN** a linha mostra "corrigido para ausente · Devolução pendente" e "Confirmar devolução"

### Requirement: Transações Pix do admin
A aba "Transações Pix" SHALL listar cobranças com pagador, tipo, status (Confirmado, Aguardando, Expirado), valor, data ou tempo restante e id do provedor; mostrar "Valores do grupo" (mensal, diária, validade do Pix em minutos) e o primário "Atualizar status Pix".

#### Scenario: Atualizar status
- **WHEN** o admin toca "Atualizar status Pix"
- **THEN** a reconciliação roda e a lista reflete os status novos
