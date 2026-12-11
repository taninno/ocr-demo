export class ClientError extends Error {
  constructor(message: string, readonly kind: "timeout" | "http" | "network" | "aborted" | "parse") {
    super(message);
  }
}
