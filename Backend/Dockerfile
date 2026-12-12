FROM node:22-bookworm-slim

WORKDIR /app

COPY package*.json ./

ENV NODE_ENV=production

RUN npm ci --omit=dev

COPY . .

# Run as the unprivileged "node" user (uid 1000) instead of root. The code
# stays owned by root, so the app cannot modify itself; it only writes to the
# mounted uploads folders, which must be owned by uid 1000 on the host.
USER node

CMD ["npm","start"]
