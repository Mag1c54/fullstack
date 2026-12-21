import { PasswordService } from './password.service.js';

describe('PasswordService', () => {
  const service = new PasswordService();

  it('hashes passwords and verifies only the correct value', async () => {
    const hash = await service.hash('StrongPass1');

    expect(hash).not.toBe('StrongPass1');
    await expect(service.verify('StrongPass1', hash)).resolves.toBe(true);
    await expect(service.verify('WrongPass1', hash)).resolves.toBe(false);
  });

  it('uses a unique salt per hash', async () => {
    const first = await service.hash('StrongPass1');
    const second = await service.hash('StrongPass1');

    expect(first).not.toBe(second);
  });
});
