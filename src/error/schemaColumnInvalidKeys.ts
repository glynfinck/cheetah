import CheetahError from './cheetahError';
import { stringListToString } from '../utils';

export default class SchemaColumnInvalidKeys extends CheetahError {
  constructor(
    columnName: string,
    invalidKeys: Iterable<string>,
    whitelist: Iterable<string>
  ) {
    super(
      `The column with name \`${columnName}\` must only have the following keys: ${stringListToString(whitelist)}. The following keys are not allowed: ${stringListToString(invalidKeys)}.`
    );
    this.name = 'SchemaColumnInvalidKeys';
  }
}
