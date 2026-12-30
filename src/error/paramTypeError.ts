import CheetahError from './cheetahError';

export default class ParamTypeError extends CheetahError {
  constructor(
    functionName: string,
    paramName: string,
    typeInput: string,
    correctType: string,
    className?: string
  ) {
    const subject = className
      ? `The \`${className}\` class method \`${functionName}\``
      : `The function \`${functionName}\``;
    super(
      `${subject} requires that the parameter \`${paramName}\` has type \`${correctType}\` and \`${typeInput}\` was given.`
    );
    this.name = 'ParamTypeError';
  }
}
