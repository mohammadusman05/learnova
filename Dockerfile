# ============================================================
# Learnova — a second way to run the portal (system engineering), besides GitHub Pages.
# Stage 1 builds the app with Node (same "npm run build" as the GitHub Pages deploy);
# stage 2 serves the finished files with nginx. There is still no Learnova server logic or database:
# the container only delivers the app's files, and each learner's browser calls Claude with their own key.
#
#   Build:  docker build -t learnova .
#   Run:    docker run --rm -p 8080:80 learnova
#   Open:   http://localhost:8080/learnova/        (stop with Ctrl+C)
# ============================================================
# pdfjs-dist 6 needs Node 22.13 or newer
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY index.html vite.config.js ./
COPY src ./src
RUN npm run build

FROM nginx:1.27-alpine
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html/learnova
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO /dev/null http://127.0.0.1/learnova/ || exit 1
