import { EventBridgeHandler } from "aws-lambda";

export const handler: EventBridgeHandler<string, any, void> = async (event) => {
  console.log("Event triggered: ", event);
};
