# Version « projet » : mêmes étapes que le Dockerfile du TP3 (COPY package.json, COPY app.js, CMD node app.js), mais :
#  - base node:alpine
#  - build en 2 étapes et `npm ci` (versions figées par package-lock.json)
#  - utilisateur non-root (utilisateur "node" fourni par l'image).

FROM node:20-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

FROM node:20-alpine
# Sécurité (constaté au scan Trivy) :
#  1) `apk upgrade` applique les correctifs Alpine publiés depuis la construction de l'image de base ;
#  2) npm, yarn et corepack sont retirés : l'application s'exécute avec `node app.js`, elle n'en a pas besoin, et leurs
#     dépendances embarquées concentraient la quasi-totalité des vulnérabilités Node.js détectées.
RUN apk upgrade --no-cache \
 && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
           /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
           /usr/local/bin/yarn /usr/local/bin/yarnpkg /opt/yarn-*
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json app.js ./
ARG APP_VERSION=dev
ARG FAULT=none
ENV APP_VERSION=$APP_VERSION FAULT=$FAULT NODE_ENV=production
USER node
EXPOSE 3000
HEALTHCHECK --interval=5s --timeout=2s --retries=3 CMD wget -qO- http://127.0.0.1:3000/health || exit 1
CMD ["node", "app.js"]
