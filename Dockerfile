# Use the official Node.js 18 image
FROM public.ecr.aws/docker/library/node:18-alpine

# Create app directory
WORKDIR /usr/src/app

# Copy package files
COPY package*.json ./

# Install dependencies
RUN npm install --production

# Bundle app source
COPY . .

# Compile TypeScript
RUN npm run build

# Expose the port your app runs on
EXPOSE 4000

# Command to run the application
CMD ["node", "dist/src/index.js"]
