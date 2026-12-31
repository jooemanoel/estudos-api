import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import jwt from "jsonwebtoken";
import { criarApp } from "../src/app.js";
import { criarRepositoriosMemoria } from "../src/repositorios.js";
import { transformarDadosUsuario } from "../scripts/migrar-usuarios.js";

const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const chavePublicaPem = publicKey.export({ type: "spki", format: "pem" });

function assinar(aud = ["estudos"], sub = "joao") {
  return jwt.sign({ sub, nome: "João" }, privateKey, { algorithm: "ES256", issuer: "contas-api", audience: aud, expiresIn: "1h" });
}

async function comServidor(fn) {
  const repos = criarRepositoriosMemoria();
  const app = await criarApp({ repos, chavePublica: chavePublicaPem });
  const server = app.listen(0);
  await once(server, "listening");
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  try {
    await fn({ base, repos });
  } finally {
    server.close();
  }
}

test("GET / responde saúde e rotas exigem token com aud estudos", async () => {
  await comServidor(async ({ base }) => {
    const r0 = await fetch(`${base}/`);
    assert.equal(r0.status, 200);
    assert.deepEqual(await r0.json(), { ok: true, servico: "estudos-api" });

    const rSemToken = await fetch(`${base}/progresso`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    assert.equal(rSemToken.status, 401);

    const rAudErrado = await fetch(`${base}/progresso`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${assinar(["aulas"])}` },
      body: "{}",
    });
    assert.equal(rAudErrado.status, 401);
  });
});

test("POST /progresso mescla por atualizadoEm e leitura vazia não grava", async () => {
  await comServidor(async ({ base, repos }) => {
    const headers = { "Content-Type": "application/json", Authorization: `Bearer ${assinar()}` };
    const t1 = Date.now() - 5000;
    const t2 = Date.now() - 1000;

    // Leitura pura não grava
    const rLeitura = await fetch(`${base}/progresso`, { method: "POST", headers, body: JSON.stringify({ aulas: {}, geral: null }) });
    assert.equal(rLeitura.status, 200);
    assert.equal(repos.progresso.gravacoes, 0);

    // Gravação inicial
    const r1 = await fetch(`${base}/progresso`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        aulas: { "conhecimentos/1.3.1": { frase: 12, frases: 50, concluida: false, modo: "voz", atualizadoEm: t1 } },
        geral: { ultima: "conhecimentos/1.3.1", curso: "conhecimentos", velocidade: 1.25, atualizadoEm: t1 },
      }),
    });
    assert.equal(r1.status, 200);
    assert.equal(repos.progresso.gravacoes, 1);

    // Envio mais antigo não sobrescreve nem grava
    const rAntigo = await fetch(`${base}/progresso`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        aulas: { "conhecimentos/1.3.1": { frase: 2, frases: 50, atualizadoEm: t1 - 1000 } },
        geral: null,
      }),
    });
    const dAntigo = await rAntigo.json();
    assert.equal(dAntigo.aulas["conhecimentos/1.3.1"].frase, 12);
    assert.equal(repos.progresso.gravacoes, 1);

    // Envio mais novo vence
    const rNovo = await fetch(`${base}/progresso`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        aulas: { "conhecimentos/1.3.1": { frase: 50, frases: 50, concluida: true, atualizadoEm: t2 } },
        geral: null,
      }),
    });
    const dNovo = await rNovo.json();
    assert.equal(dNovo.aulas["conhecimentos/1.3.1"].concluida, true);
    assert.equal(repos.progresso.gravacoes, 2);
  });
});

test("POST /historico/:cursoId soma lotes, é idempotente e rejeita curso desconhecido", async () => {
  await comServidor(async ({ base, repos }) => {
    const headers = { "Content-Type": "application/json", Authorization: `Bearer ${assinar()}` };
    const agora = Date.now() - 1000;

    const r404 = await fetch(`${base}/historico/cgu-2026`, { method: "POST", headers, body: JSON.stringify({ lote: null }) });
    assert.equal(r404.status, 404);

    const lote = { id: "lote_teste_001", itens: { "1.1.1-01": { vezes: 2, acertos: 1, ultima: agora } } };
    const r1 = await fetch(`${base}/historico/conhecimentos`, { method: "POST", headers, body: JSON.stringify({ lote }) });
    assert.equal(r1.status, 200);
    assert.deepEqual((await r1.json()).questoes["1.1.1-01"], { vezes: 2, acertos: 1, ultima: agora });

    // Reenvio do mesmo lote não duplica
    const r2 = await fetch(`${base}/historico/conhecimentos`, { method: "POST", headers, body: JSON.stringify({ lote }) });
    assert.deepEqual((await r2.json()).questoes["1.1.1-01"], { vezes: 2, acertos: 1, ultima: agora });
    assert.equal(repos.historico.gravacoes, 1);

    // Zerar limpa histórico anterior
    const r3 = await fetch(`${base}/historico/conhecimentos`, {
      method: "POST",
      headers,
      body: JSON.stringify({ lote: { id: "lote_teste_002", zerar: agora + 500, itens: {} } }),
    });
    const d3 = await r3.json();
    assert.deepEqual(d3.questoes, {});
    assert.equal(d3.zeradoEm, agora + 500);
  });
});

test("transformarDadosUsuario descarta cgu-2026 nas aulas e remapeia questões aproveitadas", () => {
  const res = transformarDadosUsuario(
    {
      progressoAntigo: {
        aulas: {
          "cgu-2026/1.1.1": { posicao: 100, atualizadoEm: 1000 },
          "conhecimentos/1.3.1": { concluida: true, atualizadoEm: 2000 },
        },
        geral: { ultima: "cgu-2026/1.1.1", concurso: "cgu-2026", velocidade: 1.5, atualizadoEm: 2000 },
      },
      historicosAntigos: {
        conhecimentos: { questoes: { "1.1.2-10": { vezes: 1, acertos: 1, ultima: 1000 } }, zeradoEm: null, lotes: [] },
        "cgu-2026": {
          questoes: {
            "1.1.4.1-01": { vezes: 2, acertos: 1, ultima: 3000 },
            "3.1.2.1-01": { vezes: 5, acertos: 4, ultima: 3000 },
          },
          zeradoEm: null,
          lotes: [],
        },
      },
    },
    { "1.1.4.1-01": "1.1.2-10" }
  );

  assert.deepEqual(Object.keys(res.progresso.aulas), ["conhecimentos/1.3.1"]);
  assert.equal(res.progresso.geral.ultima, undefined);
  assert.equal(res.progresso.geral.curso, undefined);
  assert.equal(res.progresso.geral.velocidade, 1.5);
  assert.deepEqual(res.historicos.conhecimentos.questoes["1.1.2-10"], { vezes: 3, acertos: 2, ultima: 3000 });
  assert.equal(res.resumo.aulasDescartadas, 1);
  assert.equal(res.resumo.questoesRemapeadas, 1);
  assert.equal(res.resumo.questoesCguDescartadas, 1);
});
