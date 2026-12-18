FROM node:22-alpine AS builder
WORKDIR /app
COPY client/package*.json ./client/
RUN npm --prefix client ci || npm --prefix client install
COPY client ./client
RUN npm --prefix client run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY server/package*.json ./server/
RUN npm --prefix server ci --omit=dev || npm --prefix server install --omit=dev
COPY server ./server
COPY scripts ./scripts
COPY --from=builder /app/client/dist ./client/dist
COPY .env.example ./.env.example

RUN mkdir -p /app/data/uploads && chown -R node:node /app/data
USER node
EXPOSE 4000
CMD ["node", "server/src/index.js"]
