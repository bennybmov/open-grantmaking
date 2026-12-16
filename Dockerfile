# One container for a hosted instance: the Next.js app plus the utilities it calls. Google Cloud Run and Azure App Service
# both run it as is (recipes/3-put-it-online.md). It listens on port 8080 and reads everything else from the environment.
FROM node:24-slim AS build
WORKDIR /srv/crm/app
COPY app/package.json app/package-lock.json ./
RUN npm ci
COPY app/ ./
RUN npm run build

FROM node:24-slim
ENV NODE_ENV=production PORT=8080 NEXT_TELEMETRY_DISABLED=1
WORKDIR /srv/crm
COPY reference/source reference/source
COPY utilities/package.json utilities/package-lock.json utilities/
RUN cd utilities && npm ci --omit=dev
COPY utilities/src utilities/src
COPY utilities/templates utilities/templates
COPY utilities/mappings utilities/mappings
COPY --from=build /srv/crm/app app
WORKDIR /srv/crm/app
EXPOSE 8080
CMD ["node", "node_modules/next/dist/bin/next", "start", "-p", "8080"]
