import * as cdk from "aws-cdk-lib";
import { Stack, StackProps } from "aws-cdk-lib";
import * as ec2 from "aws-cdk-lib/aws-ec2";
import * as ecr from "aws-cdk-lib/aws-ecr";
import * as ecs from "aws-cdk-lib/aws-ecs";
import * as elbv2 from "aws-cdk-lib/aws-elasticloadbalancingv2";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as eventSources from "aws-cdk-lib/aws-lambda-event-sources";
import { NodejsFunction } from "aws-cdk-lib/aws-lambda-nodejs";
import * as rds from "aws-cdk-lib/aws-rds";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as sqs from "aws-cdk-lib/aws-sqs";
import path from "path";

export class NotificationStack extends Stack {
  constructor(scope: cdk.App, id: string, props?: StackProps) {
    super(scope, id, props);

    // Creata a VPC
    const vpc = new ec2.Vpc(this, "Vpc", {
      maxAzs: 2,
    });

    // Create DLQ, SNS Topic, etc. as needed
    const dlq = new sqs.Queue(this, "NotificationDLQ", {
      retentionPeriod: cdk.Duration.days(14),
    });

    // 1️⃣ Create an SQS queue
    const notificationQueue = new sqs.Queue(this, "NotificationQueue", {
      visibilityTimeout: cdk.Duration.seconds(60),
      deadLetterQueue: {
        queue: dlq,
        maxReceiveCount: 3,
      },
    });

    // Create RDS postgres instance
    const rdsSg = new ec2.SecurityGroup(this, "RdsSG", {
      vpc,
      allowAllOutbound: true,
      securityGroupName: "NotificationRdsSG",
    });

    // Create ECS task security group
    const ecsSg = new ec2.SecurityGroup(this, "EcsServiceSG", {
      vpc,
      allowAllOutbound: true,
      securityGroupName: "NotificationEcsSG",
    });

    // Allow ECS tasks to access RDS
    rdsSg.addIngressRule(
      ecsSg,
      ec2.Port.tcp(5432),
      "Allow PostgreSQL access from ECS tasks"
    );

    const rdsInstance = new rds.DatabaseInstance(this, "NotificationDatabase", {
      vpc,
      vpcSubnets: { subnetType: ec2.SubnetType.PRIVATE_WITH_EGRESS },
      securityGroups: [rdsSg],
      instanceType: ec2.InstanceType.of(
        ec2.InstanceClass.T3,
        ec2.InstanceSize.MEDIUM
      ),
      engine: rds.DatabaseInstanceEngine.POSTGRES,
      credentials: rds.Credentials.fromGeneratedSecret("postgres"),
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoMinorVersionUpgrade: true,
      allocatedStorage: 20,
      storageType: rds.StorageType.GP2,
      multiAz: true,
      backupRetention: cdk.Duration.days(7),
      deletionProtection: true,
    });

    const lambdaSg = new ec2.SecurityGroup(this, "LambdaSG", {
      vpc,
      allowAllOutbound: true,
      securityGroupName: "NotificationLambdaSG",
    });

    // 2️⃣ Create a Lambda function
    const notificationLambda = new NodejsFunction(this, "NotificationLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      entry: path.join(__dirname, "../dist/lambda/lambda.js"),
      handler: "handler",
      environment: {
        TWILIO_ACCOUNT_SID: "AC580d6c3df93bc4cadc092693aea6cbc2",
        TWILIO_AUTH_TOKEN: "d6212cdbcbd164060f13eef61b0af92c",
        TWILIO_FROM_NUMBER: "+16812573337",
        SENDGRID_API_KEY:
          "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",
        EMAIL_FROM: "no-reply@example.com",
      },
      timeout: cdk.Duration.seconds(30),
      vpc: vpc,
      vpcSubnets: { subnetType: ec2.SubnetType.PRIVATE_WITH_EGRESS },
      securityGroups: [lambdaSg],
      events: [
        new eventSources.SqsEventSource(notificationQueue, { batchSize: 1 }),
        new eventSources.SqsEventSource(dlq, { batchSize: 1 }),
      ],
    });

    rdsInstance.connections.allowFrom(
      lambdaSg,
      ec2.Port.tcp(5432),
      "Allow Lambda to access RDS"
    );

    // Create S3 Bucket
    const bucket = new s3.Bucket(this, "NotificationBucket", {
      bucketName: `notification-bucket-${this.account}-${this.region}`,
      encryption: s3.BucketEncryption.S3_MANAGED,
      versioned: true,
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      enforceSSL: true,
      removalPolicy: cdk.RemovalPolicy.DESTROY, // Change to RETAIN in production
    });

    // Create VPC Endpoint for S3
    vpc.addGatewayEndpoint("S3Endpoint", {
      service: ec2.GatewayVpcEndpointAwsService.S3,
      subnets: [{ subnetType: ec2.SubnetType.PRIVATE_WITH_EGRESS }],
    });

    // Create ECR Repository
    const repository = new ecr.Repository(this, "NotificationRepository", {
      repositoryName: "notification-service",
      imageScanOnPush: true,
      removalPolicy: cdk.RemovalPolicy.DESTROY, // Change to RETAIN in production
    });

    // Create ECS Cluster
    const cluster = new ecs.Cluster(this, "NotificationCluster", {
      vpc,
      containerInsights: true,
    });

    // Create Task Definition
    const taskDefinition = new ecs.FargateTaskDefinition(
      this,
      "NotificationTaskDef",
      {
        memoryLimitMiB: 1024,
        cpu: 512,
      }
    );

    // Grant ECS task role access to the S3 bucket
    bucket.grantReadWrite(taskDefinition.taskRole);

    // Add container to task definition
    const container = taskDefinition.addContainer("NotificationContainer", {
      image: ecs.ContainerImage.fromEcrRepository(repository, "latest"),
      environment: {
        SQS_QUEUE_URL: notificationQueue.queueUrl,
        S3_BUCKET_NAME: bucket.bucketName,
        NODE_ENV: "production",
        PORT: "80",
      },
      logging: ecs.LogDrivers.awsLogs({ streamPrefix: "notification-service" }),
    });

    container.addPortMappings({
      containerPort: 4000,
      protocol: ecs.Protocol.TCP,
    });

    // Create Fargate Service
    const service = new ecs.FargateService(this, "NotificationService", {
      cluster,
      taskDefinition,
      desiredCount: 2,
      assignPublicIp: false,
      vpcSubnets: { subnetType: ec2.SubnetType.PRIVATE_WITH_EGRESS },
      healthCheckGracePeriod: cdk.Duration.seconds(60),
      securityGroups: [ecsSg],
    });

    // Create Application Load Balancer
    const alb = new elbv2.ApplicationLoadBalancer(this, "NotificationALB", {
      vpc,
      internetFacing: true,
      vpcSubnets: { subnetType: ec2.SubnetType.PUBLIC },
    });

    // Add ALB Listener
    const listener = alb.addListener("HttpListener", {
      port: 80,
      open: true,
    });

    // Add target group and attach to service
    const targetGroup = listener.addTargets("NotificationTargets", {
      port: 4000,
      protocol: elbv2.ApplicationProtocol.HTTP, // Explicitly set HTTP protocol
      targets: [service],
      healthCheck: {
        path: "/health",
        interval: cdk.Duration.seconds(30),
        timeout: cdk.Duration.seconds(5),
        healthyThresholdCount: 2,
        unhealthyThresholdCount: 3,
      },
    });

    // Grant SQS permissions to the task role
    notificationQueue.grantSendMessages(taskDefinition.taskRole);

    // Output useful information
    new cdk.CfnOutput(this, "EcrRepositoryUri", {
      value: repository.repositoryUri,
      description: "ECR Repository URI for pushing Docker images",
    });

    new cdk.CfnOutput(this, "S3BucketName", {
      value: bucket.bucketName,
      description: "Name of the S3 bucket for file storage",
    });

    new cdk.CfnOutput(this, "LoadBalancerDNS", {
      value: alb.loadBalancerDnsName,
      description: "DNS name of the Application Load Balancer",
    });

    // 4️⃣ Output the queue URL (for producers)
    new cdk.CfnOutput(this, "NotificationQueueUrl", {
      value: notificationQueue.queueUrl,
    });
  }
}
