import { createLinkBuffer } from '../src/navigation/linkBuffer';

it('delivers a warm link received during restoration once navigation subscribes', async () => {
  const buffer = createLinkBuffer();
  const listener = jest.fn();
  buffer.receive('easywork://invite/example');
  buffer.subscribe(listener);
  await Promise.resolve();
  expect(listener).toHaveBeenCalledTimes(1);
  expect(listener).toHaveBeenCalledWith('easywork://invite/example');
  buffer.receive('easywork://email-confirmed');
  expect(listener).toHaveBeenLastCalledWith('easywork://email-confirmed');
});

it('delivers a buffered link before a newer warm link', async () => {
  const buffer = createLinkBuffer();
  const listener = jest.fn();
  buffer.receive('easywork://invite/first');
  buffer.subscribe(listener);
  buffer.receive('easywork://invite/second');
  await Promise.resolve();
  expect(listener.mock.calls).toEqual([['easywork://invite/first'], ['easywork://invite/second']]);
});

it('keeps multiple links received while restoration is pending in arrival order', async () => {
  const buffer = createLinkBuffer();
  const listener = jest.fn();
  buffer.receive('easywork://invite/first');
  buffer.receive('easywork://reset-password?code=example');
  buffer.subscribe(listener);
  await Promise.resolve();
  expect(listener.mock.calls).toEqual([
    ['easywork://invite/first'], ['easywork://reset-password?code=example'],
  ]);
});

it('preserves a pending link if navigation unsubscribes before delivery', async () => {
  const buffer = createLinkBuffer();
  const old = jest.fn();
  const next = jest.fn();
  buffer.receive('easywork://reset-password?code=example');
  buffer.subscribe(old)();
  buffer.subscribe(next);
  await Promise.resolve();
  expect(old).not.toHaveBeenCalled();
  expect(next).toHaveBeenCalledTimes(1);
});
