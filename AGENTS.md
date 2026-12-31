# Instruções do projeto — estudos-api

## Visão geral

- API unificada de sincronização do ecossistema **Estudos** (`estudos-web` e `estudos-mobile`), publicada na Vercel.
- Stack: Node.js 20+ (ESM, `"type": "module"`), Express 4, `firebase-admin` (Firestore), `jsonwebtoken`, `cors`; testes com `node:test`.
- Autenticação delegada à conta única (`contas-api`): valida JWT ES256 com a chave pública exigindo `aud` contendo `estudos`.
- Conteúdo (cursos, tópicos, aulas e questões) **não passa por esta API** — é servido estaticamente pelo `estudos-conteudo` no GitHub Pages.

## Comandos

| Comando | Quando usar |
| --- | --- |
| `npm run dev` | Servidor local em `http://localhost:3002` com Firestore real (`.env`). |
| `npm run dev:memoria` | Servidor local em memória (sem Firestore). |
| `npm test` | Testes automatizados (`node --test`). Obrigatório antes de concluir. |
| `npm run migrar -- --simular` | Simula a migração de `aulas_usuarios` e `questoes_usuarios` para `estudos_usuarios`. |
| `npm run migrar` | Executa a migração real (não apaga as coleções antigas). |

## Mapa da arquitetura

- `src/app.js`, `src/index.js`, `api/index.js` — Express, servidor local e entrada Vercel.
- `src/autenticacao.js` — verificação JWT ES256 (`aud: estudos`).
- `src/cursos.js` — lista de cursos aceitos no histórico.
- `src/progresso.js`, `src/routes/progresso.js` — `POST /progresso` (mescla por `atualizadoEm`; leitura vazia não grava).
- `src/historico/aplicar.js`, `src/routes/historico.js` — `POST /historico/:cursoId` (lotes idempotentes).
- `src/repositorios.js`, `src/firebase.js` — Firestore (`estudos_usuarios/{usuario}` e subcoleção `historico/{cursoId}`) e memória.
- `scripts/migrar-usuarios.js`, `scripts/mapa-cgu.json` — migração única dos dados antigos.
