FROM node:20-bookworm-slim

WORKDIR /app

# Dependências de sistema necessárias para Prisma + OpenSSL + Fuso Horário Brasil
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates tzdata && rm -rf /var/lib/apt/lists/*
ENV TZ=America/Sao_Paulo

# Instala dependências do backend e do frontend (incluindo Vite/Prisma CLI mesmo com NODE_ENV=production no build)
COPY package*.json ./
RUN npm ci --include=dev

COPY web/package*.json ./web/
RUN npm --prefix web ci --include=dev

# Copia todo o projeto e compila o frontend React/Vite
COPY . .
RUN npm run web:build

# Gera o Prisma Client com provider PostgreSQL na imagem de produção
RUN node -e "const fs=require('fs');const p='prisma/schema.prisma';fs.writeFileSync(p,fs.readFileSync(p,'utf8').replace('provider = \"sqlite\"','provider = \"postgresql\"'));" \
 && npx prisma generate

# Pasta persistente de uploads (montar volume em /app/uploads no Coolify)
RUN mkdir -p /app/uploads

ENV NODE_ENV=production
ENV PORT=3000

EXPOSE 3000

CMD ["sh", "-c", "node scripts/ensure_db.js && node src/server.js"]
