import express from "express";
import cors from "cors";
import { lerChavePublica } from "./autenticacao.js";
import { rotasProgresso } from "./routes/progresso.js";
import { rotasHistorico } from "./routes/historico.js";

/**
 * Monta o app. `repos` permite trocar o Firestore pela memória (testes e npm run dev:memoria).
 * `chavePublica` pode ser injetada nos testes sem mexer em process.env.
 */
export async function criarApp({ repos, chavePublica = lerChavePublica() } = {}) {
  if (!repos) {
    const { db } = await import("./firebase.js");
    const { criarRepositoriosFirestore } = await import("./repositorios.js");
    repos = criarRepositoriosFirestore(db);
  }

  const app = express();
  app.disable("x-powered-by");
  app.use(cors());

  app.get("/", (req, res) => {
    res.json({ ok: true, servico: "estudos-api" });
  });

  app.use("/progresso", rotasProgresso({ repo: repos.progresso, chavePublica }));
  app.use("/historico", rotasHistorico({ repo: repos.historico, chavePublica }));

  app.use((req, res) => {
    res.status(404).json({ erro: "Rota não encontrada" });
  });

  app.use((err, req, res, next) => {
    if (err.type === "entity.parse.failed") return res.status(400).json({ erro: "JSON inválido" });
    if (err.type === "entity.too.large") return res.status(413).json({ erro: "Requisição grande demais" });
    console.error(err);
    res.status(500).json({ erro: "Erro interno" });
  });

  return app;
}

let instancia;
export default async function handler(req, res) {
  instancia ??= await criarApp();
  return instancia(req, res);
}
