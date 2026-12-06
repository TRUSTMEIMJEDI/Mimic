FROM node:24-slim AS build

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY tsconfig.json ./
COPY src ./src
RUN npm run bundle

FROM node:24-slim

WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY --from=build /app/dist ./dist

# The SQLite database is written to the working directory; mount a volume here to keep it.
VOLUME /app/data
WORKDIR /app/data

EXPOSE 51001
CMD ["node", "/app/dist/index.js"]
