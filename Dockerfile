FROM node:20-slim

WORKDIR /app

# Install moltlaunch CLI globally
RUN npm install -g moltlaunch

COPY package*.json ./
RUN npm install

COPY tsconfig.json ./
COPY src/ ./src/

RUN npm run build

# No PORT needed — this is a worker, not a web server
CMD ["node", "dist/index.js"]
