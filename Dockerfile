# syntax=docker/dockerfile:1
# Static container alternative. VPS uses Caddy + systemd; see docs/vps-release.md.
FROM node:22-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
# Credentials are mounted only for the build and never copied into a layer.
RUN --mount=type=secret,id=atrani_env,target=/app/.env,required=true npm run build:release

# --- Production stage ---
FROM nginx:alpine AS production

COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
