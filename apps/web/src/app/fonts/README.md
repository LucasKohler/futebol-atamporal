# Fontes locais (design system)

Arquivos WOFF2 Latin oficiais para o build não depender de requisições a
`fonts.googleapis.com`/`fonts.gstatic.com` (causa da falha do PR #15).
Extraídos da API do Google Fonts em 2026-12-08 com User-Agent de navegador
moderno; as licenças vieram do repositório oficial `github.com/google/fonts`.

| Família | Peso/estilo | Arquivo | Origem | Licença |
|---|---|---|---|---|
| Barlow Condensed | 700 italic | `barlow-condensed-700-latin-italic.woff2` | https://fonts.gstatic.com/s/barlowcondensed/v13/HTxyL3I-JCGChYJ8VI-L6OO_au7B6xTrY3Tmu4kG.woff2 | OFL-1.1 |
| Barlow Condensed | 800 italic | `barlow-condensed-800-latin-italic.woff2` | https://fonts.gstatic.com/s/barlowcondensed/v13/HTxyL3I-JCGChYJ8VI-L6OO_au7B6xTrf3fmu4kG.woff2 | OFL-1.1 |
| Barlow Condensed | 700 normal | `barlow-condensed-700-latin.woff2` | https://fonts.gstatic.com/s/barlowcondensed/v13/HTxwL3I-JCGChYJ8VI-L6OO_au7B46r2z3bWuQ.woff2 | OFL-1.1 |
| Barlow Condensed | 800 normal | `barlow-condensed-800-latin.woff2` | https://fonts.gstatic.com/s/barlowcondensed/v13/HTxwL3I-JCGChYJ8VI-L6OO_au7B47b1z3bWuQ.woff2 | OFL-1.1 |
| Inter | 400 800 normal | `inter-latin.woff2` | https://fonts.gstatic.com/l/font?kit=UcCB3FwrK3iLTeHuS_nVMrMxCp50SjIw2boKoduKmMEVuLyfU5NJeWUdIOjBeTHFXZdND2M&skey=c491285d6722e4fa&v=v20 | OFL-1.1 |
| Permanent Marker | 400 normal | `permanent-marker-400-latin.woff2` | https://fonts.gstatic.com/s/permanentmarker/v16/Fh4uPib9Iyv2ucM6pGQMWimMp004La2Cfw.woff2 | Apache-2.0 |
| Roboto Mono | 400 normal | `roboto-mono-400-latin.woff2` | https://fonts.gstatic.com/s/robotomono/v31/L0xuDF4xlVMF-BfR8bXMIhJHg45mwgGEFl0_3vq_ROW4.woff2 | OFL-1.1 |

## Verificação

| Arquivo | SHA-256 |
|---|---|
| `barlow-condensed/barlow-condensed-700-latin-italic.woff2` | `3e91132781a58039c31d419b741d75de86107897428f95680323ff5ce279fee6` |
| `barlow-condensed/barlow-condensed-800-latin-italic.woff2` | `59b48100622b2dea5b10bbf9e98d02eecf20ea8ae000821877f2d470ec16ee55` |
| `barlow-condensed/barlow-condensed-700-latin.woff2` | `3787a5a419171630e6890cfa47c4da067474d005cd0ff8dc11ec090fdc3ee2b8` |
| `barlow-condensed/barlow-condensed-800-latin.woff2` | `2515494e8cc2ca07c86ea78766cfa104b796aa6ed5d66821c01d51dbb0b52bce` |
| `inter/inter-latin.woff2` | `4ce3dc1af0117e2edfd9c8c5fb978251018f5f4d3ef88325796abfc3e680ef18` |
| `permanent-marker/permanent-marker-400-latin.woff2` | `4884fec2c73aa52a2461073c1b87d1ceb80f400520391b43f97ca7d3c39eeb24` |
| `roboto-mono/roboto-mono-400-latin.woff2` | `e03013e0baa5690a803c188da2214d920c3245b25ad78421ecc8ae86cd842ae9` |

Não editar os binários. Para atualizar, baixe novamente da origem acima e
atualize os hashes.
