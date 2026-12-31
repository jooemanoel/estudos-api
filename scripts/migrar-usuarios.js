// Migra progresso (aulas_usuarios) e histórico (questoes_usuarios) para estudos_usuarios.
// - Descarta aulas de cgu-2026.
// - Remapeia o histórico das questões de cgu-2026 aproveitadas em conhecimentos (scripts/mapa-cgu.json).
// - Não apaga nada das coleções antigas; idempotente.
//
// Uso:
//   npm run migrar -- --simular   (apenas lê e imprime o resumo, sem gravar)
//   npm run migrar                (grava em estudos_usuarios)
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CURSOS } from "../src/cursos.js";

const PASTA_SCRIPTS = resolve(fileURLToPath(import.meta.url), "..");
export const mapaCguPadrao = JSON.parse(readFileSync(resolve(PASTA_SCRIPTS, "mapa-cgu.json"), "utf8"));

/** Soma dois registros de histórico da mesma questão. */
function somarItem(a, b) {
  if (!a) return { ...b };
  return {
    vezes: a.vezes + b.vezes,
    acertos: a.acertos + b.acertos,
    ultima: Math.max(a.ultima ?? 0, b.ultima ?? 0),
  };
}

/**
 * Função pura: transforma os dados antigos de um usuário para o formato de estudos_usuarios.
 * @param {{ progressoAntigo: object | null, historicosAntigos: Record<string, object> }} entrada
 * @param {Record<string, string>} mapaCgu  id antigo na cgu-2026 -> id novo em conhecimentos
 */
export function transformarDadosUsuario({ progressoAntigo, historicosAntigos = {} }, mapaCgu = mapaCguPadrao) {
  // 1. Progresso das aulas (mantém só cursos ativos)
  const aulas = {};
  let aulasDescartadas = 0;
  for (const [id, dados] of Object.entries(progressoAntigo?.aulas ?? {})) {
    const curso = id.split("/")[0];
    if (CURSOS.has(curso)) aulas[id] = { ...dados };
    else aulasDescartadas++;
  }

  let geral = null;
  if (progressoAntigo?.geral) {
    const g = { ...progressoAntigo.geral };
    const curso = g.curso ?? g.concurso ?? (g.ultima ? g.ultima.split("/")[0] : null);
    if (g.ultima && !CURSOS.has(g.ultima.split("/")[0])) delete g.ultima;
    delete g.concurso;
    if (curso && CURSOS.has(curso)) g.curso = curso;
    else delete g.curso;
    geral = g;
  }

  // 2. Histórico das questões (mantém cursos ativos e remapeia CGU -> conhecimentos)
  const historicos = {};
  let questoesRemapeadas = 0;
  let questoesCguDescartadas = 0;

  for (const cursoId of CURSOS) {
    const doc = historicosAntigos[cursoId];
    if (!doc) continue;
    historicos[cursoId] = {
      questoes: structuredClone(doc.questoes ?? {}),
      zeradoEm: doc.zeradoEm ?? null,
      lotes: Array.isArray(doc.lotes) ? [...doc.lotes] : [],
    };
  }

  const cguDoc = historicosAntigos["cgu-2026"];
  if (cguDoc?.questoes) {
    for (const [oldId, item] of Object.entries(cguDoc.questoes)) {
      const novoId = mapaCgu[oldId];
      if (!novoId) {
        questoesCguDescartadas++;
        continue;
      }
      if (!historicos.conhecimentos) {
        historicos.conhecimentos = { questoes: {}, zeradoEm: null, lotes: [] };
      }
      const zerado = historicos.conhecimentos.zeradoEm;
      if (zerado && (item.ultima ?? 0) <= zerado) continue;
      historicos.conhecimentos.questoes[novoId] = somarItem(historicos.conhecimentos.questoes[novoId], item);
      questoesRemapeadas++;
    }
  }

  return {
    progresso: Object.keys(aulas).length || geral ? { aulas, geral } : null,
    historicos,
    resumo: {
      aulasMantidas: Object.keys(aulas).length,
      aulasDescartadas,
      questoesRemapeadas,
      questoesCguDescartadas,
      cursosHistorico: Object.keys(historicos).length,
    },
  };
}

async function main() {
  const simular = process.argv.includes("--simular");
  const { db } = await import("../src/firebase.js");

  const aulasSnap = await db.collection("aulas_usuarios").get();
  const questoesSnap = await db.collection("questoes_usuarios").get();

  const usuarios = new Set([...aulasSnap.docs.map((d) => d.id), ...questoesSnap.docs.map((d) => d.id)]);
  const aulasPorUsuario = new Map(aulasSnap.docs.map((d) => [d.id, d.data()]));

  console.log(`Modo: ${simular ? "SIMULAÇÃO (sem gravação)" : "MIGRAÇÃO REAL"}`);
  console.log(`Usuários encontrados: ${usuarios.size}`);

  for (const usuarioId of [...usuarios].sort()) {
    const histSnap = await db.collection("questoes_usuarios").doc(usuarioId).collection("historico").get();
    const historicosAntigos = Object.fromEntries(histSnap.docs.map((d) => [d.id, d.data()]));
    const { progresso, historicos, resumo } = transformarDadosUsuario({
      progressoAntigo: aulasPorUsuario.get(usuarioId) ?? null,
      historicosAntigos,
    });

    console.log(
      `- ${usuarioId}: aulas=${resumo.aulasMantidas} (desc. ${resumo.aulasDescartadas}), ` +
        `cursosHist=${resumo.cursosHistorico}, cguRemap=${resumo.questoesRemapeadas} (desc. ${resumo.questoesCguDescartadas})`
    );

    if (!simular) {
      const refUsuario = db.collection("estudos_usuarios").doc(usuarioId);
      if (progresso) await refUsuario.set({ ...progresso, atualizadoEm: new Date() });
      for (const [cursoId, doc] of Object.entries(historicos)) {
        await refUsuario.collection("historico").doc(cursoId).set({ ...doc, atualizadoEm: new Date() });
      }
    }
  }
  console.log("Concluído.");
}

if (import.meta.main) {
  await main();
}
