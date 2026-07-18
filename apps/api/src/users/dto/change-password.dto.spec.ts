import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ChangePasswordDto } from './change-password.dto';

describe('ChangePasswordDto', () => {
  it('accepts a valid payload', async () => {
    const dto = plainToInstance(ChangePasswordDto, {
      currentPassword: 'oldPassword1',
      newPassword: 'newPassword1',
    });

    const errors = await validate(dto);

    expect(errors).toHaveLength(0);
  });

  it('rejects a newPassword shorter than 8 characters', async () => {
    const dto = plainToInstance(ChangePasswordDto, {
      currentPassword: 'oldPassword1',
      newPassword: 'short',
    });

    const errors = await validate(dto);

    expect(errors).not.toHaveLength(0);
  });

  it('rejects an empty currentPassword', async () => {
    const dto = plainToInstance(ChangePasswordDto, {
      currentPassword: '',
      newPassword: 'newPassword1',
    });

    const errors = await validate(dto);

    expect(errors).not.toHaveLength(0);
  });
});
