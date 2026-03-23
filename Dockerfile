FROM node:20-alpine

WORKDIR /app

# Copiar dependencias del backend
COPY backend/package*.json ./backend/

RUN cd backend && npm install --omit=dev

# Copiar todo el proyecto (frontend + backend)
COPY . .

EXPOSE 8080

CMD ["node", "backend/server.js"]
