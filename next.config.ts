import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Cache Components desligado: todas as telas dependem do usuário logado
  // e de dados em tempo real (vagas), então são sempre dinâmicas.
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
