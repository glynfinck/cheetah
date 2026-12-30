import CheetahError from './cheetahError';

export default class MissingSchemaError extends CheetahError {
  constructor(name: string) {
    super(
      `Schema hasn't been registered for model "${name}".\nUse cheetah.model(name, schema)`
    );
    this.name = 'MissingSchemaError';
  }
}
