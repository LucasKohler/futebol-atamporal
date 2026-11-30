# Fluxo de PR e Proteção da `main`

## 1. Fluxo diário de entrega (simples)
1. Crie uma branch de feature a partir de `origin/main` (`feat/...` ou `fix/...`).
2. Faça alterações, rode testes locais e envie para o remoto (`git push -u origin <branch>`).
3. Abra um Pull Request para `main`.
4. Aguarde o check obrigatório **`ci-required`** (GitHub Actions) concluir em verde:
   - `dotnet-backend`: restore, build Release e `dotnet test` (`.NET 10.0.x`).
   - `web-frontend`: `npm ci`, `lint`, `typecheck`, `test`, `build` e E2E Playwright (quando `playwright.config.*` existir na branch).
   - `security-scanners`: `gitleaks`, `semgrep` e `trivy`.
5. Revisão humana e aprovação (Portão **G5**) — **sem automerge** e **sem bypass**.
6. Merge humano na `main`.

---

## 2. Checklist de Branch Protection (UI do GitHub — aplicar manualmente após o primeiro PR com `ci-required`)

> **Importante:** Não ative `ci-required` antes de rodar o workflow ao menos uma vez em um PR, para o GitHub registrar o check com origem **GitHub Actions**.

No repositório (`LucasKohler/futebol-atamporal`): **Settings → Branches → Add branch protection rule** para `main`:

- [ ] **Require a pull request before merging**
  - [ ] **Require approvals:** `1` (observação: no GitHub, o autor do PR não pode aprovar o próprio PR; se você for o único mantenedor humano, ajuste conforme sua política de revisão antes de travar).
  - [ ] **Dismiss stale pull request approvals when new commits are pushed**
  - [ ] **Require approval of the most recent reviewable push**
- [ ] **Require status checks to pass before merging**
  - [ ] **Require branches to be up to date before merging**
  - [ ] Selecionar o check **`ci-required`** (origem: **GitHub Actions**).
- [ ] **Require conversation resolution before merging**
- [ ] **Do not allow bypassing the above settings** (aplicar a administradores)
- [ ] Manter **Allow force pushes** e **Allow deletions** desativados.
