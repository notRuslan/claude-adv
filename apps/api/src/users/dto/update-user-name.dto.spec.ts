import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdateUserNameDto } from './update-user-name.dto';

describe('UpdateUserNameDto', () => {
  it('accepts a non-empty name', async () => {
    const dto = plainToInstance(UpdateUserNameDto, { name: 'New Name' });

    const errors = await validate(dto);

    expect(errors).toHaveLength(0);
  });

  it('rejects an empty name', async () => {
    const dto = plainToInstance(UpdateUserNameDto, { name: '' });

    const errors = await validate(dto);

    expect(errors).not.toHaveLength(0);
  });

  it('rejects a whitespace-only name', async () => {
    const dto = plainToInstance(UpdateUserNameDto, { name: '   ' });

    const errors = await validate(dto);

    expect(errors).not.toHaveLength(0);
  });

  it('trims surrounding whitespace from a valid name', async () => {
    const dto = plainToInstance(UpdateUserNameDto, { name: '  New Name  ' });

    const errors = await validate(dto);

    expect(errors).toHaveLength(0);
    expect(dto.name).toBe('New Name');
  });
});
