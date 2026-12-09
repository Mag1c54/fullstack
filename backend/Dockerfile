# ---------- base (all dependencies) ----------
FROM node:22-alpine AS base

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --legacy-peer-deps

# ---------- development (used by docker-compose) ----------
FROM base AS dev

COPY tsconfig.json tsconfig.build.json nest-cli.json ./
COPY src ./src

CMD ["npm", "run", "start:dev"]

# ---------- build (production) ----------
FROM base AS builder

COPY tsconfig.json tsconfig.build.json nest-cli.json ./
COPY src ./src
RUN npm run build

# ---------- runtime (production) ----------
FROM node:22-alpine AS runner

WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --legacy-peer-deps && npm cache clean --force

COPY --from=builder /app/dist ./dist

EXPOSE 3000
CMD ["node", "dist/src/main.js"]
