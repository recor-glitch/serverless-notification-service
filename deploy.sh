#!/bin/bash
set -e

# Get AWS Account ID and Region
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
REGION=$(aws configure get region)

# Login to ECR
echo "Logging in to ECR..."
aws ecr get-login-password --region $REGION | docker login --username AWS --password-stdin $ACCOUNT_ID.dkr.ecr.$REGION.amazonaws.com

# Build the Docker image
echo "Building Docker image..."
docker build -t notification-service .

# Tag the image for ECR
ECR_REPO_URI="$ACCOUNT_ID.dkr.ecr.$REGION.amazonaws.com/notification-service"
docker tag notification-service:latest $ECR_REPO_URI:latest

# Push the image to ECR
echo "Pushing image to ECR..."
docker push $ECR_REPO_URI:latest

echo "Deployment completed successfully!"
echo "ECR Repository URI: $ECR_REPO_URI"
echo "To deploy the stack, run: cdk deploy"
