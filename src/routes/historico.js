// Histórico de questões sincronizado entre aparelhos (exige login na conta única).
//
//   POST /historico/:cursoId   { lote: { id, itens: { idQuestao: { vezes, acertos, ultima } }, zerar } | null }
//     -> { questoes, zeradoEm }
import express from "express";
import { exigirLogin } from "../autenticacao.js";
import { resolverCurso } from "../cursos.js";
import { ErroLote, paraResposta, validarLote } from "../historico/aplicar.js";

export function rotasHistorico({ repo, chavePublica }) {
  const router = express.Router();
  router.use(express.json({ limit: "1mb" }));

  router.post("/:cursoId", exigirLogin(chavePublica), resolverCurso, async (req, res, next) => {
    try {
      let lote;
      try {
        lote = validarLote(req.body?.lote);
      } catch (erro) {
        if (erro instanceof ErroLote) return res.status(400).json({ erro: erro.message });
        throw erro;
      }
      const doc = await repo.sincronizar(req.usuario.id, req.cursoId, lote);
      res.set("Cache-Control", "no-store");
      res.json(paraResposta(doc));
    } catch (erro) {
      next(erro);
    }
  });

  return router;
}
