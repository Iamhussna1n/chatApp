# Stage 1: Build static React + Vite bundle
FROM node:20-alpine AS build

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build

# Stage 2: Serve static bundle + reverse proxy via Nginx
FROM nginx:alpine

ENV AUTH_SERVICE_HOST=localhost
ENV AUTH_SERVICE_PORT=4001
ENV MESSAGES_SERVICE_HOST=localhost
ENV MESSAGES_SERVICE_PORT=4002

RUN rm -f /etc/nginx/conf.d/default.conf
COPY nginx/default.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
