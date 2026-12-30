import CheetahError from './cheetahError';

export default class SchemaColumnMissingKey extends CheetahError {
  constructor(columnName: string, missingKey: string) {
    super(
      `The column with name "${columnName}" must have a ${missingKey} key in its Object.`
    );
    this.name = 'SchemaColumnMissingKey';
  }
}
