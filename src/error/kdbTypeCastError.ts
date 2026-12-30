import CheetahError from './cheetahError';

export default class KdbTypeCastError extends CheetahError {
  constructor(Type: { name: string }, validInputType: { name: string }) {
    super(
      `The input to the \`${Type.name}\` constructor must be of type \`${validInputType.name}\`.`
    );
    this.name = 'KdbTypeCastError';
  }
}
