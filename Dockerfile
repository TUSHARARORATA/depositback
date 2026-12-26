FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json server.mjs ./
COPY lib lib
COPY public public
USER node
CMD ["node","server.mjs"]
