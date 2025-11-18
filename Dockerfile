# Build stage
FROM public.ecr.aws/docker/library/node:18-alpine AS builder

WORKDIR /usr/src/app

# Copy package files
COPY package*.json ./

# Install all dependencies including devDependencies
RUN npm ci

# Copy source code
COPY . .

# Build the application
RUN npm run build

# Production stage
FROM public.ecr.aws/docker/library/node:18-alpine

WORKDIR /usr/src/app

# Copy package files
COPY package*.json ./

# Install only production dependencies
RUN npm ci --only=production

# Copy built files from builder
COPY --from=builder /usr/src/app/dist ./dist

# Copy any other necessary files (like .env, public, etc.)
# COPY --from=builder /usr/src/app/public ./public

# Expose the port your app runs on
EXPOSE 4000

# Command to run the application
CMD ["node", "dist/src/index.js"]
