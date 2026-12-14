# ---- Stage 1: Dependencies & Prisma Client ----
FROM node:20-alpine AS builder

WORKDIR /app

# Install native build dependencies (for bcrypt) and OpenSSL (for Prisma)
RUN apk add --no-cache openssl python3 make g++

COPY package.json  ./
COPY prisma ./prisma/

RUN npm install --omit=dev && npx prisma generate

# ---- Stage 2: Production Runtime ----
FROM node:20-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production

# Prisma runtime requires OpenSSL on Alpine
RUN apk add --no-cache openssl

# Create non-root user and group
RUN addgroup -S appgroup && adduser -S appuser -G appgroup

COPY --from=builder /app/node_modules ./node_modules
COPY package.json ./
COPY prisma ./prisma/
COPY src ./src/
COPY docs ./docs/

RUN chown -R appuser:appgroup /app

USER appuser

EXPOSE 5000

CMD ["npm", "start"]
