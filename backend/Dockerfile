# ---------- base (all dependencies) ----------
FROM node:22-alpine AS base

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --legacy-peer-deps

# ---------- builder (compile all monorepo services) ----------
FROM base AS builder

COPY tsconfig.json tsconfig.build.json nest-cli.json ./
COPY apps ./apps
COPY libs ./libs
COPY scripts ./scripts
RUN npm run build:all

# ---------- runtime (production) ----------
FROM node:22-alpine AS runtime

WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --legacy-peer-deps && npm cache clean --force

COPY --from=builder /app/dist ./dist
# gRPC proto is resolved at runtime from libs/contracts/grpc (see EMPLOYEE_GRPC_PROTO_PATH).
COPY libs/contracts/grpc ./libs/contracts/grpc

EXPOSE 3002 3003 3004 3005 3010 50051

CMD ["node", "dist/apps/api-gateway/main.js"]
