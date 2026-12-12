FROM node:22-bookworm-slim

WORKDIR /app

COPY package*.json ./

ENV NODE_ENV=production

RUN npm ci --omit=dev

COPY . .

CMD ["npm","start"]
