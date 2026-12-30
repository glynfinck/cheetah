import CheetahError from './cheetahError';

export default class SchemaColumnTypeError extends CheetahError {
  constructor(columnName: string, typeName: string) {
    super(
      `The column with name \`${columnName}\` must have a \`type\` key that is one of the valid types defined in \`cheetah.types\`. The type \`${typeName}\` was given.`
    );
    this.name = 'SchemaColumnTypeError';
  }
}
