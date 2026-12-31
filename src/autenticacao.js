// Login pela conta única (contas-api).
// Valida o JWT ES256 com a chave pública da contas-api exigindo aud contendo "estudos".
import jwt from "jsonwebtoken";

const EMISSOR = "contas-api";
export const APP = "estudos";

/** Na Vercel e no .env as quebras de linha da chave chegam como "\n" literal. */
export function lerChavePublica(valor = process.env.CONTAS_CHAVE_PUBLICA) {
  return valor ? valor.replace(/\\n/g, "\n").trim() : null;
}

/** Middleware: exige "Authorization: Bearer <token>" e coloca a conta em req.usuario. */
export function exigirLogin(chavePublica) {
  return (req, res, next) => {
    if (!chavePublica) {
      return res.status(503).json({ erro: "Login desativado: CONTAS_CHAVE_PUBLICA não configurada no servidor" });
    }
    const [tipo, token] = (req.get("authorization") ?? "").split(" ");
    if (tipo !== "Bearer" || !token) return res.status(401).json({ erro: "Faça login para continuar" });
    try {
      const dados = jwt.verify(token, chavePublica, { algorithms: ["ES256"], issuer: EMISSOR, audience: APP });
      req.usuario = { id: dados.sub, nome: dados.nome };
      next();
    } catch {
      res.status(401).json({ erro: "Sessão expirada. Faça login novamente" });
    }
  };
}
