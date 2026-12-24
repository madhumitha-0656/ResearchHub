FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json bun.lock* ./
RUN npm install --no-audit --no-fund

COPY . .

# Public Firebase Web SDK client configuration is required for builds/runtime
# unless overridden via VITE_FIREBASE_* and FIREBASE_PROJECT_ID at build/run time.
# Never bake private service-account keys into the image.
RUN if [ ! -f firebase-applet-config.json ]; then \
      echo "ERROR: firebase-applet-config.json is missing." >&2; \
      echo "Provide your public Firebase Web App config as firebase-applet-config.json (see LOCAL_SETUP.md / DEPLOYMENT.md)." >&2; \
      echo "Do NOT place private service-account credentials inside this file or image." >&2; \
      exit 1; \
    fi

RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000

COPY package.json bun.lock* ./
RUN npm install --no-audit --no-fund

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/server.ts ./server.ts
COPY --from=builder /app/src ./src
COPY --from=builder /app/drizzle ./drizzle
COPY --from=builder /app/tsconfig.json ./tsconfig.json
COPY --from=builder /app/firebase-applet-config.json ./firebase-applet-config.json

EXPOSE 3000
CMD ["npm", "start"]
