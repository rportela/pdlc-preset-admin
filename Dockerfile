FROM node:22-slim AS web-build
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY web/package.json web/package.json
COPY reference-app/runner/package.json reference-app/runner/package.json
RUN pnpm install --frozen-lockfile
COPY web web
COPY api/openapi.json api/openapi.json
RUN pnpm --filter web api:gen && pnpm --filter web build

FROM python:3.13-slim AS runtime
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
RUN pip install --no-cache-dir uv==0.8.22
COPY api/pyproject.toml api/uv.lock api/
RUN uv sync --directory api --locked --no-dev
COPY api/app api/app
COPY --from=web-build /app/web/dist web/dist
ENV WEB_DIST=/app/web/dist
EXPOSE 8080
CMD ["uv", "run", "--directory", "api", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8080"]
