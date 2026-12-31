# estudos-api

API de sincronização de progresso das aulas e histórico de questões do ecossistema **Estudos**.

## Rotas

- `GET /` — saúde (`{ ok: true, servico: "estudos-api" }`)
- `POST /progresso` — sincroniza progresso das aulas (`Authorization: Bearer <JWT>`)
- `POST /historico/:cursoId` — sincroniza histórico de questões (`Authorization: Bearer <JWT>`)
