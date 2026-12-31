# syntax=docker/dockerfile:1
#
# Your own copy of BitKit in a small web server. See "Docker" in README.md.
#
#   docker build -t bitkit .
#   docker run --rm -p 8080:8080 bitkit

# The result is plain files, the same for every processor, so it is built once
# on the machine's own and not under emulation.
FROM --platform=$BUILDPLATFORM node:26-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
# The address in canonical links, the sitemap and link previews.
ARG SITE_URL=https://bitkit.pages.dev
ENV SITE_URL=$SITE_URL
RUN npm run build && node docker/apache-config.mjs dist bitkit.conf

FROM httpd:2.4-alpine
COPY docker/httpd.conf /usr/local/apache2/conf/httpd.conf
COPY --from=build /app/bitkit.conf /usr/local/apache2/conf/bitkit.conf
COPY --from=build /app/dist /usr/local/apache2/bitkit
USER www-data
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s CMD wget -q --spider http://127.0.0.1:8080/ || exit 1
