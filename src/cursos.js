// Lista de cursos aceitos pela API para sincronização de histórico.
// Ao incluir um curso novo no estudos-conteudo, acrescente o id aqui.
export const CURSOS = new Set([
  "conhecimentos",
  "fundamental-1-ano",
  "ms-pss-2026-analista",
  "bcb-2026-auditor-gerais",
  "bcb-2026-auditor-dados",
  "bcb-2026-auditor-seguranca",
]);

export function resolverCurso(req, res, next) {
  const id = req.params.cursoId;
  if (!CURSOS.has(id)) return res.status(404).json({ erro: "Curso não encontrado" });
  req.cursoId = id;
  next();
}
