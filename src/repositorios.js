// Persistência no Firestore e em memória (testes / dev:memoria).
//
// Firestore:
//   estudos_usuarios/{NOME}                       { aulas: {...}, geral: {...}, atualizadoEm }
//   estudos_usuarios/{NOME}/historico/{cursoId}   { questoes: {...}, zeradoEm, lotes, atualizadoEm }
import { mesclar, trazNovidade } from "./progresso.js";
import { aplicarLote } from "./historico/aplicar.js";

const progressoVazio = () => ({ aulas: {}, geral: null });

export function criarRepositoriosFirestore(db) {
  const docUsuario = (usuarioId) => db.collection("estudos_usuarios").doc(usuarioId);
  const docHistorico = (usuarioId, cursoId) => docUsuario(usuarioId).collection("historico").doc(cursoId);

  return {
    progresso: {
      async sincronizar(usuarioId, recebido) {
        const documento = docUsuario(usuarioId);
        return db.runTransaction(async (t) => {
          const snap = await t.get(documento);
          const dados = snap.exists ? snap.data() : null;
          const atual = dados ? { aulas: dados.aulas ?? {}, geral: dados.geral ?? null } : progressoVazio();
          if (!trazNovidade(atual, recebido)) return atual;
          const novo = mesclar(atual, recebido);
          t.set(documento, { ...novo, atualizadoEm: new Date() });
          return novo;
        });
      },
    },
    historico: {
      async sincronizar(usuarioId, cursoId, lote) {
        const documento = docHistorico(usuarioId, cursoId);
        if (!lote) {
          const snap = await documento.get();
          return aplicarLote(snap.exists ? snap.data() : null, null).doc;
        }
        return db.runTransaction(async (t) => {
          const snap = await t.get(documento);
          const { doc, mudou } = aplicarLote(snap.exists ? snap.data() : null, lote);
          if (mudou) t.set(documento, { ...doc, atualizadoEm: new Date() });
          return doc;
        });
      },
    },
  };
}

export function criarRepositoriosMemoria() {
  const progressos = new Map();
  const historicos = new Map();
  let gravacoesProgresso = 0;
  let gravacoesHistorico = 0;

  return {
    progresso: {
      get gravacoes() {
        return gravacoesProgresso;
      },
      async sincronizar(usuarioId, recebido) {
        const atual = progressos.has(usuarioId) ? progressos.get(usuarioId) : progressoVazio();
        if (!trazNovidade(atual, recebido)) return structuredClone(atual);
        const novo = mesclar(atual, recebido);
        progressos.set(usuarioId, structuredClone(novo));
        gravacoesProgresso++;
        return structuredClone(novo);
      },
    },
    historico: {
      get gravacoes() {
        return gravacoesHistorico;
      },
      async sincronizar(usuarioId, cursoId, lote) {
        const chave = `${usuarioId}/${cursoId}`;
        const { doc, mudou } = aplicarLote(historicos.get(chave) ?? null, lote);
        if (mudou) {
          historicos.set(chave, structuredClone(doc));
          gravacoesHistorico++;
        }
        return structuredClone(doc);
      },
    },
  };
}
