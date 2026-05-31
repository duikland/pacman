# ─────────────────────────────────────────────────────────────────────────────
# pacman — static Pac-Man game served by nginx
# ─────────────────────────────────────────────────────────────────────────────
FROM nginx:stable-alpine

ARG APP_VERSION=dev
ENV APP_VERSION=${APP_VERSION}

COPY index.html     /usr/share/nginx/html/
COPY script.js      /usr/share/nginx/html/
COPY gameLogic.js   /usr/share/nginx/html/
COPY uxAudio.js     /usr/share/nginx/html/
COPY ghostWorker.js /usr/share/nginx/html/

# Write version.js (sets window.__APP_VERSION__ for the ES module to read) and
# patch the static version string in index.html so it shows correctly before JS.
RUN echo "window.__APP_VERSION__ = '${APP_VERSION}';" > /usr/share/nginx/html/version.js && \
    sed -i "s|>v[0-9][0-9]*\.[0-9][0-9]*\.[0-9][0-9]*<|>v${APP_VERSION}<|g" /usr/share/nginx/html/index.html

EXPOSE 80
