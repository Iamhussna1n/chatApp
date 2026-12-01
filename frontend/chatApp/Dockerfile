FROM node:25-alpine@sha256:bdf2cca6fe3dabd014ea60163eca3f0f7015fbd5c7ee1b0e9ccb4ced6eb02ef4 AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginxinc/nginx-unprivileged:stable-alpine@sha256:f5116ed4606f3eb015dd4a8e28cb9b351476dc0ad4bc6e9f93b19cec130cdf03 AS runtime
# Apply published fixes while the upstream image tag still contains old packages.
USER 0
RUN apk add --no-cache --upgrade \
    --repository https://nginx.org/packages/alpine/v3.24/main \
    nginx=1.30.8-r1 \
    nginx-module-geoip=1.30.8-r1 \
    nginx-module-image-filter=1.30.8-r1 \
    nginx-module-njs=1.30.8.1.0.2-r1 \
    nginx-module-xslt=1.30.8-r1 \
    brotli-libs=1.2.1-r0 \
    curl=8.23.0-r0 \
    libcurl=8.23.0-r0 \
    libexpat=2.11.0-r0 \
    libxml2=2.13.9-r5 \
    libxslt=1.1.43-r4 \
    musl=1.2.6-r3 \
    musl-utils=1.2.6-r3 \
    zlib=1.4-r0
ENV NGINX_VERSION=1.30.8 \
    AUTH_SERVICE_HOST=localhost \
    AUTH_SERVICE_PORT=4001 \
    MESSAGES_SERVICE_HOST=localhost \
    MESSAGES_SERVICE_PORT=4002
COPY --chown=nginx:nginx nginx/default.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build --chown=nginx:nginx /app/dist /usr/share/nginx/html
USER 101:101
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 CMD ["wget", "--quiet", "--tries=1", "--spider", "http://127.0.0.1:8080/healthz"]
CMD ["nginx", "-g", "daemon off;"]
