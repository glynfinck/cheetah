import CheetahError from './cheetahError';

export default class SchemaColumnError extends CheetahError {
  constructor(columnName: string) {
    super(`The column with name \`${columnName}\` must be of type Object.`);
    this.name = 'SchemaColumnError';
  }
}
