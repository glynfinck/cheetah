import assert from 'node:assert';
import { Cheetah, Model } from '../../src';

describe('Test Error Handling for Model static function `Model.validateName()`', function () {
  for (const name of ['54', '1trades', 'trades$', 'trades2$']) {
    it(`Test for a invalid input name \`${name}\``, function () {
      assert.throws(() => Model.validateName(name), {
        message:
          'Invalid model name. Must be alphanumeric and have a letter for the first character.',
      });
    });
  }
});

describe('Test Error Handling for `cheetah.model()`', function () {
  it('Test when a schema is used with an invalid schema', async function () {
    await assert.rejects(new Cheetah().model('Trade', 5 as never), {
      message:
        'The 2nd parameter to `cheetah.model()` should be a Schema or a valid JavaScript object which will be converted to a Schema.',
    });
  });
  it('Test for a model that was not registered', async function () {
    await assert.rejects(new Cheetah().model('Trade'), {
      name: 'MissingSchemaError',
    });
  });
  it('Test when there is no connection', async function () {
    await assert.rejects(new Cheetah().model('Trade', {}), /cheetah.connect/);
  });
});
