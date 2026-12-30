export default class CheetahError extends Error {
  constructor(
    message: string,
    readonly code?: string | number
  ) {
    super(message);
    this.name = 'CheetahError';
  }
}
