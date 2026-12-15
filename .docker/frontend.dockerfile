# Static build for HF Space or any static hosting
FROM node:22-slim AS build

WORKDIR /app

COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci

COPY frontend/ ./
ARG VITE_MODEL_BASE=https://huggingface.co/carpelan/htr-onnx-models/resolve/main
ARG VITE_DISABLE_BACKEND=true
RUN npm run build

FROM nginx:alpine
COPY --from=build /app/build /usr/share/nginx/html

# SPA fallback. nginx's own type table has no .mjs: the ONNX Runtime's loader (ort/<version>/*.mjs) is
# imported as a module, which a browser refuses unless it is served as JavaScript.
RUN echo 'server { listen 80; root /usr/share/nginx/html; include /etc/nginx/mime.types; types { application/javascript mjs; } location / { try_files $uri $uri/ /index.html; } }' \
    > /etc/nginx/conf.d/default.conf

EXPOSE 80
