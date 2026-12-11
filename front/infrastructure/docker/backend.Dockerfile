FROM node:22-alpine

WORKDIR /app

# Dépendances (cache Docker)
COPY package.json package-lock.json ./
COPY backend/package.json backend/
COPY shared/package.json shared/
RUN npm ci

# Code source
COPY backend ./backend
COPY shared ./shared
COPY scripts ./scripts
COPY database ./database

ENV NODE_ENV=production
EXPOSE 4000

# Migrations idempotentes puis démarrage de l'API.
CMD ["sh", "-c", "npm run migrate --workspace backend; npm run start --workspace backend"]
